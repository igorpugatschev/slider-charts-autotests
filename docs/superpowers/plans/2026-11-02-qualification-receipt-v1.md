# План блока 2: QualificationReceiptV1

## Цель и границы

Добавить отдельный строгий контракт `QualificationReceiptV1` для runtime qualification.
Legacy JSON существующих Windows/Linux runner-ов сохраняется без изменения; рядом может
записываться новый V1-артефакт. `ParityReceipt` не расширяется. Native/GUI/install/activation
не запускаются, host lifecycle и normal Quit не меняются, file-oracles блока 3 не добавляются.

Source checkpoint: `charts-autotests` `39f05b30c270c5dc3cedb2e94dece255659d6591`,
Graphify 7049 nodes / 17972 edges. Исследованные callers:

- `qualifyOwnedHostShutdown()` → `scripts/qualify-owned-windows-host.ts`;
- `scripts/qualify-r7-windows-default.ts` (forced taskkill, не normal Quit);
- `qualifyLinuxHost()` (TERM/KILL, не normal Quit);
- `parseCapabilityRegistry()` / `assessAdapterCapability()` — production consumer ссылки.

## Согласованный контракт

1. Builder создаёт запись, но не вычисляет `QUALIFIED`.
2. Parser строго проверяет форму и неизвестные поля, но не проверяет фактические bytes.
3. Verifier принимает ожидаемый target/manifest/capability/framework/source/scope и только
   после безопасного чтения evidence возвращает `QUALIFIED` либо `NOT_QUALIFIED` с blockers.
4. Receipt раздельно хранит:
   - manifest revision и SHA256;
   - platform/profile/host/payload target и platform автора runtime;
   - capability и точный adapter file/symbol/SHA256;
   - framework SHA/dirty-state и hashes существенных framework source files;
   - payload binding (`CONFIRMED` с product `sourceRef` и ссылкой на отдельный
     хэшированный `PAYLOAD_BINDING` evidence либо `UNBOUND`);
   - legacy execution counts/status, cleanup и evidence descriptors;
   - узкие claims и наблюдения `NORMAL_QUIT`, `FORCED_CLEANUP`, `SAVE_BARRIER`,
     `REOPEN_NEW_PID`, плюс limitations.
5. `frameworkSha` никогда не используется как product `sourceRef`. Receipt не включает
   собственный файл в framework hashes, поэтому его запись не создаёт самореферентный drift.
6. `PASS`, parse success, synthetic evidence, `UNBOUND`, dirty/stale/wrong-target/
   wrong-adapter/missing/hash-mismatch, SKIP/XFAIL, cleanup FAIL, неполный count и
   ненаблюдавшийся required claim блокируют qualification.
7. Platform автора должна совпадать с target: Windows-писатель не создаёт Mac/Linux verdict.
8. Legacy adapter не выводит наблюдение из boolean `PASS`: observations передаются явно.
   Forced-cleanup runner не получает claims normal Quit/save/reopen.

## Задачи TDD

## Исправление по независимой приёмке D13–D16/N13/N14

До изменения verifier зафиксированы следующие границы доверия:

1. `PAYLOAD_BINDING` evidence V1 содержит строгие `declared`, `observed` и исходные
   `provenance` bytes. Trusted registry не входит в receipt или evidence и передаётся
   verifier-у через `QualificationVerificationContext`. Verifier повторно вызывает
   принятый `verifyPayloadSourceBinding()` и сверяет полученные `sourceRef`/`buildId`
   с верхним receipt. Самозаявленные `CONFIRMED` и совпавший SHA файла недостаточны.
2. Поддержанное `NATIVE_RUNTIME` evidence — только фактический legacy JSON одного из
   трёх существующих runner-контрактов: Windows default R7, Linux R7 lifecycle или
   owned Windows host. Контракт выбирается по target+capability, затем сверяет
   platform/host, cases/readiness или postconditions, counts, status и cleanup.
   Произвольный JSON, synthetic и `PAYLOAD_BINDING` не подтверждают runtime claim.
3. `framework.sha` сохраняется как информационная commit identity. Содержательная
   свежесть задаётся полным обязательным `requiredFrameworkFiles` из доверенного
   verification context: набор должен точно совпасть с receipt, а bytes каждого файла
   повторно хэшируются. Изменение только ожидаемого commit SHA не блокирует receipt;
   изменение обязательного source файла блокирует.
4. Linux target принимает только точные поддержанные границы: Debian `12`/`12.x`,
   ALT `11`/`11.x` с профилем p11 и RED OS `8`/`8.x`. Значения `120`, `110`, `80`
   и иные major отклоняются до native запуска.
5. Дополнительный V1 path, включая git/source metadata, выполняется внутри одной
   compatibility boundary. Его ошибка выдаёт стабильный warning, но не меняет уже
   вычисленные legacy JSON и exit semantics.
6. Runner observations выводятся из фактических legacy cases/readiness/execution и
   cleanup/postconditions. `FAIL`, `NOT_RUN` и generic summary без этих полей не создают
   `OBSERVED`; соответствующие claims остаются `NOT_RUN`.

Исправления выполняются отдельными RED→GREEN controls в порядке D13, D14/N14, D15,
D16, N13. После каждого блока запускается owner-boundary test; полный default unit и
остальные gates выполняются только после закрытия всех независимых controls.

### 1. RED: owner-boundary contract

Файлы:

- создать `framework-tests/component-integration/shared/unit/qualification/qualification-receipt.spec.ts`;
- создать compat-entry `tests/unit/qualification/qualification-receipt.spec.ts`;
- зарегистрировать тест в `configs/test-architecture-unit.json` как framework/unit,
  shared Windows/macOS, synthetic, hosts none.

Проверить table-driven cases: parse не квалифицирует; happy-path verifier проверяет bytes;
каждый blocker из п. 6; различие четырёх lifecycle observations; platform author boundary;
безопасное чтение receipt/evidence без утечки содержимого. Запустить targeted test и
подтвердить ожидаемый RED из-за отсутствующего production module.

### 2. GREEN: минимальный contract module

Создать `src/qualification/qualification-receipt.ts`:

- типы V1 и verification result;
- `buildQualificationReceiptV1()`;
- `parseQualificationReceiptV1()`;
- `readQualificationReceiptV1()` через `readSafeMetadataFile()`;
- `verifyQualificationReceiptV1()` с пересчётом SHA256 evidence и всех согласований.

Не добавлять registry write/update API. Добиться GREEN targeted contract tests.

### 3. GREEN: compatibility adapter и runner wiring

Создать `src/qualification/legacy-qualification-adapter.ts` с преобразованием legacy
counts/status/cleanup в V1 execution без вывода observations из `PASS`.

Минимально подключить sibling V1 output к трём существующим qualification paths, сохранив
legacy JSON и exit code. Metadata V1 собирается из уже имеющихся source/runtime данных;
при отсутствии trusted provenance записывается `UNBOUND`. Windows default и Linux получают
только `FORCED_CLEANUP`; owned Windows normal-shutdown path получает только фактически
наблюдённые claims. Интеграцию проверить чистыми unit inputs, не вызывая main/native IO.

### 4. Документация и derived artifacts

Обновить русскую документацию qualification, test architecture registry и codemap через
штатный `npm run docs:codemap`. Не менять production capability registry на `QUALIFIED`.

### 5. Проверка checkpoint без commit/push

Запустить targeted tests, default `npm run test:unit`, architecture collection,
typecheck, lint, `qa:quality:changed`, negative controls, parity audit `--check` и
`--completeness` (ожидаемый INCOMPLETE/exit 2), `git diff --check`, hooks и проверить diff.
Native runner-ы не запускать. Новые изменения не commit/push до отдельной приёмки.

## Точечное исправление D14 после повторной приёмки

Повторная проверка обнаружила, что semantic verifier сводил валидные native
contracts к `Set<evidenceId>`, поэтому верхний receipt мог сам добавить
произвольный `OBSERVED`. Исправление сохраняет доказанный scope как
`evidenceId → Set<QualificationClaim>` и проверяет каждый required claim против
actual contract. Windows default и Linux lifecycle допускают только
`ADAPTER_RUNTIME`/`FORCED_CLEANUP`; owned Windows shutdown — только
`ADAPTER_RUNTIME`/`NORMAL_QUIT`. Supporting contract для `SAVE_BARRIER` и
`REOPEN_NEW_PID` не добавлялся.

TDD: три независимых Windows default mutations для `NORMAL_QUIT`,
`SAVE_BARRIER`, `REOPEN_NEW_PID` сначала дали `QUALIFIED` (RED), затем точный
`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:<claim>` (GREEN). Owner-boundary
контроли также проверяют положительные Linux/owned scopes и взаимные подмены.
