# QualificationReceiptV1

`QualificationReceiptV1` — отдельный контракт runtime qualification. Он не
заменяет cell-level `ParityReceipt` и не меняет legacy JSON существующих
qualification runner-ов.

Исследование, решения и команды checkpoint зафиксированы в
[плане блока 2](superpowers/plans/2026-11-02-qualification-receipt-v1.md).

## Три независимых шага

1. `buildQualificationReceiptV1()` создаёт строгую запись утверждений runner-а.
2. `parseQualificationReceiptV1()` проверяет только форму и связи внутри JSON.
3. `verifyQualificationReceiptV1()` сверяет target, manifest, adapter, framework,
   product source binding, scope и фактические evidence bytes. Только verifier
   возвращает `QUALIFIED` или `NOT_QUALIFIED`.

Валидный JSON, legacy `PASS` и успешный parse не являются qualification.
`adaptLegacyQualificationReceiptV1()` переносит status/counts/cleanup, но не
выводит observation из boolean `PASS`: не переданный явно native claim остаётся
`NOT_RUN`.

## Обязательные привязки

Receipt хранит:

- revision и SHA256 parity manifest;
- platform/profile/host/payload target и platform runtime-производителя;
- capability и точный adapter file/symbol/SHA256;
- информационный framework SHA, dirty-state и SHA256 существенных source files;
- payload binding с отдельным product `sourceRef` либо `UNBOUND`;
- execution counts/status, cleanup, evidence descriptors и limitations;
- отдельные observations `ADAPTER_RUNTIME`, `NORMAL_QUIT`, `FORCED_CLEANUP`,
  `SAVE_BARRIER`, `REOPEN_NEW_PID`.

`framework.sha` не подменяет product `sourceRef`. Receipt-файл не входит в
framework source hashes, поэтому его запись не создаёт самореферентный drift.
`CONFIRMED.reference` — это ID отдельного evidence класса `PAYLOAD_BINDING`.
Его bytes содержат строгий `PAYLOAD_SOURCE_BINDING_V1`: declaration, observed
identity и исходные provenance bytes в base64. Trusted provenance registry не
берётся из receipt/evidence, а передаётся verifier-у доверенным caller-ом.
Verifier повторно вызывает `verifyPayloadSourceBinding()` блока 1 и сверяет
target, `sourceRef` и `buildId`. Совпавший SHA произвольного файла и верхний
`CONFIRMED` binding не доказывают. Runtime legacy evidence не может подменить
provenance/binding evidence.

`framework.sha` не участвует в staleness verdict. Доверенный caller передаёт
полный `requiredFrameworkFiles`; набор обязан точно совпасть с receipt, после
чего verifier пересчитывает SHA256 каждого файла. Поэтому сдвиг commit без
изменения обязательных bytes допустим, а неполный недоверенный список или drift
любого обязательного source блокирует qualification.
Для `REOPEN_NEW_PID` observed receipt обязан содержать разные положительные
`priorPid` и `newPid`.

## Fail-closed verifier

Qualification блокируют:

- stale receipt/evidence;
- wrong target, producer platform, capability или adapter;
- missing/unsafe/hash-mismatched manifest, adapter, source или evidence;
- dirty framework tree, отсутствующий/неполный trusted source set или source drift;
- `UNBOUND` или другой product `sourceRef`;
- непроверенный block-1 payload binding либо отсутствующий/неверного класса/hash-mismatched evidence;
- runtime claim без семантически проверенного `NATIVE_RUNTIME` evidence либо
  claim, которого нет в доказанном scope этого evidence;
- `FAIL`, `NOT_RUN`, `SKIP`, `XFAIL`, cleanup FAIL и неполные counts;
- synthetic evidence в production-проверке;
- ненаблюдавшийся либо ограниченный required claim.

Поддерживаются только фактические legacy-контракты четырёх runner-ов. Windows
default сверяет `win32`, counts/status/cleanup, два case и соответствующие
CDP+OS readiness. Linux сверяет `linux`, counts/status/cleanup, case postconditions
и реально записанные cleanup signals. Owned Windows сверяет aggregate `PASS`,
точный target-host subset receipt-ов и отсутствие PID/family после normal close.
Неизвестный JSON, несовместимый adapter/target, synthetic или `PAYLOAD_BINDING`
evidence не подтверждает runtime независимо от совпавшего hash.

Semantic verifier возвращает не общее множество валидных файлов, а отображение
`evidenceId → доказанные claims`. Required observation принимается только если
каждый указанный native evidence ID доказывает именно этот claim. Верхний
`OBSERVED` не расширяет scope actual bytes. Для неподдержанного утверждения
verifier возвращает
`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:<claim>`. Текущая таблица scope:

| Native contract | Доказанные claims |
| --- | --- |
| Windows default Р-7 | `ADAPTER_RUNTIME`, `FORCED_CLEANUP` |
| Linux lifecycle Р-7 | `ADAPTER_RUNTIME`, `FORCED_CLEANUP` |
| Owned Windows shutdown | `ADAPTER_RUNTIME`, `NORMAL_QUIT` |
| Р-7 Mac lifecycle | `ADAPTER_RUNTIME`, `NORMAL_QUIT` |

Ни один текущий контракт не доказывает `SAVE_BARRIER` или `REOPEN_NEW_PID`.

Receipt и evidence читаются bounded reader-ом с проверкой type/link/race. Ошибка
JSON не включает содержимое файла.

## Совместимость текущих runner-ов

- Windows default Р-7: `ADAPTER_RUNTIME` + `FORCED_CLEANUP` выводятся только из
  полного `PASS` с фактическими cases/readiness/postconditions; taskkill не является
  normal Quit, save barrier или reopen.
- Linux lifecycle: `ADAPTER_RUNTIME` + `FORCED_CLEANUP` выводятся только из
  полного `PASS` с cases и cleanup signals; TERM/KILL не является
  normal Quit, save barrier или reopen.
- Owned Windows host: `ADAPTER_RUNTIME` + `NORMAL_QUIT` выводятся только из
  полного `PASS` целевого host с чистыми postconditions; save barrier и reopen
  не входят в scope. При `FAIL`, `NOT_RUN` или неполных supporting fields claims
  остаются `NOT_RUN`.
- Р-7 Mac lifecycle: `ADAPTER_RUNTIME` + `NORMAL_QUIT` выводятся только из
  полного `R7_MACOS_LIFECYCLE_V1` для выбранного host: два разных PID,
  подтверждённые документ/CDP/identity, штатный Quit и чистые process/port
  postconditions. Save, reopen и forced cleanup в scope не входят.

После записи неизменённого legacy JSON runner-ы создают sibling V1:

- Windows default и Linux lifecycle — `qualification-v1.json`;
- owned Windows — `native-adapter-qualification-<host>-v1.json` отдельно для
  каждого выбранного host.
- Р-7 Mac — `qualification-v1.json` рядом с `qualification.json` отдельного
  запуска presentations либо spreadsheets.

Сбой дополнительной записи не меняет legacy JSON и его exit code: выводится
стабильный `QUALIFICATION_V1_NOT_WRITTEN` без содержимого входов. Отсутствующий
V1 не может дать `QUALIFIED`. Linux target определяется по `/etc/os-release`
только для Debian 12, ALT 11/p11 и RED OS 8; неизвестная среда отклоняется до
native запуска и не приписывается поддержанному профилю.

Эти adapters не обновляют `configs/platform-parity-capabilities.json` и не
повышают production registry. Без trusted payload provenance binding остаётся
`UNBOUND`, а verifier возвращает `NOT_QUALIFIED`.

## Р-7 Mac: первый контракт проверки, 05.11.2026

Общий verifier принимает capability `r7-macos-application` только для
`macos` / `r7-macos-pkg` и host `r7-presentations` либо `r7-spreadsheets`.
Native JSON имеет `schemaVersion: 1`,
`evidenceClass: R7_MACOS_LIFECYCLE_V1`, `platform: darwin`, целевой `host`
и те же execution counts / cleanup, что и V1. Требуются ровно два случая:
`success` и `body-error`, каждый со статусом `PASS` и отдельным положительным PID.
В каждом случае обязательны:

- `executable` штатного `/Applications/R7-Office.app/Contents/MacOS/R7-Office`,
  непустой `processIdentity`, абсолютный `documentPath` с расширением PPTX/XLSX
  соответствующего host;
- `documentVerified`, `cdpReady`, `processAbsent`, `portFree` — строго `true`;
- `quit.method: NSRunningApplication.terminate`, `quit.identityVerified: true`,
  `quit.forced: false`.

Producer `scripts/qualify-r7-macos-host.ts` теперь собирает этот контракт через
существующий неизменённый `MacR7Application`. Producer до close проверяет PID,
exact executable/start identity и document/CDP identity. Успешный прежний close
дополнительно обязан записать в уникальном workspace exact `.quit.json` от
`NSRunningApplication.terminate`; после него producer независимо проверяет
отсутствие PID и listener. Произвольные caller booleans эти поля не создают.
Запуск требует одновременно `--allow-native` и точный `--host`; без отдельного
разрешения GUI он остаётся `NOT_RUN`. Подтверждаются только claims
`ADAPTER_RUNTIME` и `NORMAL_QUIT`; `SAVE_BARRIER`, `REOPEN_NEW_PID` и
`FORCED_CLEANUP` этим контрактом не доказываются. Boolean-поля документа не
заменяют независимый oracle содержимого или сохранения. Trusted payload binding
остаётся отдельным обязательным условием; фикстура с `UNBOUND` не квалифицируется.

Основание до изменения: `MacR7Application.openPresentation` проверяет собственный
PID/executable/start identity, документ и CDP, а cleanup использует штатный helper
`NSRunningApplication.terminate` без force kill. Ранее `validNativeRuntime`
принимал только три Windows/Linux контракта. Отрицательные ожидания получены из
инвариантов владения и cleanup, не из копии нового алгоритма verifier.
V1 emission оставляет payload binding `UNBOUND`, поэтому даже фактический legacy
`PASS` без trusted provenance не даёт production qualification. Synthetic unit
fixtures проверяют producer/contract, но не являются native evidence и не меняют
applicability. Изменения MS Office и утверждение применимости Mac-сценариев в
этот блок не входят.

Проверка без GUI:
`npx --no-install playwright test tests/unit/qualification/qualification-receipt.spec.ts --project=unit`.
Тест сначала воспроизвёл `QUALIFICATION_NATIVE_EVIDENCE_INVALID` на полном
Mac-контракте; после изменения проверяет оба host, некорректные identity/cleanup/
document/counts, отсутствие payload binding и запрет приписывать save claim.
Fixtures канонизируют временный каталог через `realpath`: macOS alias `/var`
не должен ломать валидные fixtures или приводить к ослаблению строгого reader.
