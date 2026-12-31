# Перенос сценариев Office Mac на TypeScript

Сценарии перенесены в [TypeScript](../../src/scenarios/ms-macos-save-restart.ts).
Все точки запуска и tests асинхронны. Два прежних Python-сценария и8 guards
перенесены с сохранением идентификаторов и ожиданий. Ранее локальные проверки
native/OOXML helpers тоже перенесены в async Playwright unit tests.

```sh
npm run qa:ms:mac:save-restart -- --list
npm run qa:ms:mac:save-restart -- --receipts /absolute/path/scenario-receipts.json --scope /absolute/path/expected-scopes.json
npx playwright test --project=unit tests/unit/ms-macos-save-restart.spec.ts tests/unit/ms-macos-native-helper.spec.ts
```

Receipt audit не запускает GUI. Missing→NOT_TESTED, mismatch→FAIL; exit1 при
неполной/неуспешной оценке, exit2 при некорректном input. Исторические факты
не пересчитываются в новые продуктовые PASS только из-за переноса языка.

Python остался внутренним [helper](../../scripts/macos/office/helper.py):
ctypes Accessibility/Quartz и read-only OOXML. TypeScript вызывает его через
spawn без shell, с timeout и JSON transport. SLIDER_PYTHON задаёт executable.
Native helper не квалифицирован для автономного E2E, PowerPoint backend NOT_RUN.
Глобальные события разрешены пользователем15.10 только с проверкой PID/path/
frontmost перед каждым событием; это разрешение не означает runtime PASS.
GUI/установка и предрелизные прогоны остаются на паузе.

Сохранён прежний positive basis: PP87→123→124, Excel87→135→136, соседи178/76.
Actual clean Excel ретест15.10 был смешанным CUA/Python и подтвердил136/390
после нового PID; автономным Python/TS E2E он не является.
Windows Python CF слой другого писателя сохранён: перенос его workflow
требует отдельного анализа зависимостей Windows, этот Mac commit его не меняет.


Физический аудит20.10: отдельный `--scope PATH` содержит объект с полями
`PowerPoint`/`Excel`, каждое — ожидаемый MacEvidenceScope своего сценария:
`runId`, `artifactRoot`, `startedAt`, `documents` и `proofs`.
`proofs.beforeRestart/afterRestart/secondSave` — `{path,sha256}` независимо
сохранённых файловых proofs. Самопровозглашённый `_scope` из receipts игнорируется.
Каждый host receipt по-прежнему содержит `evidence_binding` с точными IDs/path.
Сверяются реальные файлы, SHA256 immutable snapshots и текущего документа.
Без proofs — NOT_TESTED; чужой/устаревший/подменённый proof — FAIL.
[Формат и ограничения](../../docs/dev_guide/mac-evidence-integrity.md).
Native action helper сериализован общей Mac GUI lane; timeout/output limit
ожидают фактический close собственного child. GUI и установка остаются на паузе.
