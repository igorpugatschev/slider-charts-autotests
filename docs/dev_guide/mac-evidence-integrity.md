# Фактическая проверка Mac evidence

20.10.2026. Установка, GUI и продуктовые прогоны не выполнялись.

## Проверяемые данные и доверенный контекст

`src/macos/evidence-verifier.ts` асинхронно читает реальные файлы и вычисляет
SHA256 из байтов. `MacEvidenceExpected` задаётся вызывающим кодом отдельно от
проверяемого receipt: runId, scenarioId, artifactRoot, startedAt, host,
documentPath, phase. `MacEvidenceReference` содержит абсолютный path proof и
его SHA256, закреплённый producer после записи. Нельзя восстанавливать expected
или его SHA из того же проверяемого proof и считать это независимым oracle.

`case-identity.json` внутри canonical workspace должен совпасть с ожидаемыми
runId/scenarioId/artifactRoot/startedAt. Workspace создаёт UUID и startedAt до
записи первого тестового файла. Старые case identity без startedAt не дают
нового VERIFIED; исходные исторические результаты не переписываются.

Proof schemaVersion1 содержит ожидаемые поля, recordedAt и files:
`{role,path,sha256,size}`. Обязателен raw receipt с role=receipt;
снимок документа имеет role=document-snapshot. Capture создаёт отдельный
immutable снимок: SHA source до/после копирования и snapshot должны совпасть.
Повторный Save не перезаписывает старое доказательство.

Проверяются:

- отдельно закреплённый SHA256 самого proof, фактические SHA256/size файлов;
- точные run/scenario/host/document/phase, declared ownership raw receipt;
- startedAt/recordedAt/capturedAt и mtime в окне запуска; будущие даты отклоняются;
- срок текущего запуска не более24часов на момент проверки; это политика текущего
  прогона, не оценка исторического архива;
- canonical path внутри workspace, отсутствие symlink во всём внутреннем пути,
  regular file и nlink=1; directory/FIFO/devices/hardlinks не принимаются;
- fd/path identity, size, mtimeNs/ctimeNs до и после чтения; proof/identity
  повторно читаются после обхода. O_NOFOLLOW/O_NONBLOCK и проверка fd до read
  исключают чтение подменённой ссылки и зависание на FIFO.

Границы: proof JSON не более1MiB, обычный файл не более512MiB,
не более4096ссылок и2GiB суммарно, глубина artifact index не более32.
Timestamp tolerance1ms применяется только к FS mtime; чужие IDs и SHA
не нормализуются. Пустой raw receipt/document snapshot отклоняется; пустой
входной fixture может быть обычным artifact, его нулевой размер хешируется.

## Р-7

Native writer сохраняет proof для каждого raw session receipt. После
подтверждённого native Save barrier и закрытия процесса дополнительно делает
снимок документа. Промежуточный startup/registration receipt не выдаётся за
доказательство сохранённой диаграммы. Поздние startup capturedAt допустимы
только в текущем run window.

Mac auto-fixture после teardown повторно проверяет зарегистрированные native
proofs и создаёт `artifact-index.json`: SHA/size всех существующих файлов case,
включая PNG, XLSX/PPTX, model JSON, raw receipts и proof snapshots.
Индекс также имеет pinned reference/expected. Его технический subject —
case-identity.json с phase=workspace-files, а не бизнес-документ диаграммы.
Audit/status/index не включают собственные байты; `evidence-verification.json`
и `case-status.json` записываются после seal. Index закрепляет состав на момент
seal; произвольные файлы, добавленные позже вне framework, не приобретают
статус VERIFIED. Отдельно фиксируется status native proofs, поэтому пустой
набор native receipts остаётся NOT_TESTED даже при успешном FS index.

При ошибке сохраняется REJECTED receipt, ошибка evidence проваливает fixture.
Ошибки выполнения/очистки не превращаются в product PASS. Исходные Windows
сценарии используют Mac auto-fixture только через candidate transformer;
Windows runtime path этим изменением не подменяется.

## Office

`evaluateSaveRestart` требует независимый expected scope с startedAt и proofs
трёх фаз: beforeRestart, afterRestart, secondSave. Все три проверяются общим
verifier. Snapshots beforeRestart/afterRestart обязаны иметь одинаковый SHA;
текущий документ обязан совпасть с secondSave snapshot. Переставленные proofs,
чужой файл и изменение live документа после Save дают FAIL.

CLI:

```sh
npm run qa:ms:mac:save-restart -- --receipts /absolute/receipts.json --scope /absolute/expected-scopes.json
npx tsx scripts/audit-mac-evidence.ts --expected /absolute/expected-one-proof.json
```

Первый scope-файл — объект `{PowerPoint:MacEvidenceScope,Excel:MacEvidenceScope}`
с отдельными case contexts. Каждый scope содержит runId/artifactRoot/startedAt,
`documents:{Excel,PowerPoint}` и `proofs:{beforeRestart,afterRestart,secondSave}`;
каждый proof reference — `{path,sha256}`. `_scope` внутри receipts игнорируется.
Без ожидаемого scope/физических proofs старый Office audit остаётся NOT_TESTED;
предоставленные, но неверные файлы/хеши дают FAIL. Exit0 только при успешном
полном receipt audit обоих hosts, exit1 при неполной/неуспешной оценке.

Второй JSON содержит `{reference:MacEvidenceReference,expected:MacEvidenceExpected}`.
CLI возвращает layer=PHYSICAL_INTEGRITY/status=VERIFIED либо exit1 с отказом.
Он только читает files. Для повторной проверки после teardown взять reference
и expected из отдельно сохранённого результата producer; не доверять изменённому
proof как источнику собственного expected.

## Что это не доказывает

SHA256 подтверждает целостность конкретных байтов, не правильность диаграммы,
книги или пользовательского действия. Файловый snapshot не заменяет проверку
OOXML-модели, визуальный oracle, native input, Save/reopen и host/payload identity.
Office слой всё ещё RECEIPT_AUDIT, native qualification TESTABILITY_GAP.
Не добавлена цифровая подпись: полная подмена одновременно trusted context,
reference hashes и файлов вне модели доверия. Изменение файла после завершения
проверки требует новой проверки. GUI и установка остаются на паузе.

## Unit проверки

Добавлены32теста: actual binary SHA, tamper с восстановленным mtime, missing/
empty/outside, hardlinks/symlinks/FIFO, stale/future timestamps, foreign identity,
phase swap, raw receipt replay, PNG/custom JSON index, Office snapshot/live-file
guards и CLI (embedded scope не oracle). На Mac symlink/FIFO выполняются;
для Windows такие OS-dependent проверки не заявляются как native Windows PASS.

```sh
npm run typecheck
npm run test:unit
npx playwright test --project=unit tests/unit/framework/mac-evidence-verifier.spec.ts tests/unit/ms-macos-save-restart.spec.ts
```

Полный Mac unit874/874 PASS (11.2s), scoped lint PASS. Новый warning observer
unit первоначально падал из-за Windows-only C:/positive paths; тестовые пути
сделаны native через path.resolve, продуктовый guard не ослаблялся.
