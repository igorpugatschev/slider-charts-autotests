# План: traceability number-format и честный contract scale-break

> **Для agentic workers:** REQUIRED SUB-SKILL: использовать `executing-plans` для последовательной реализации задач. Шаги отмечаются checklist-ами.

**Цель:** добавить 12 именованных criterion obligations и обязательство совместного full-12 прогона, сохранив identity/variants, а для `line` зафиксировать `ORACLE_REQUIRED` относительно bar contract без удаления строки.

**Архитектура:** литеральный каталог number-format становится общим test basis для physical spec, manifest traceability и чистого fail-closed verifier. Manifest получает отдельные строгие структуры criterion/cohort/variant contract; они не создают subset variants и не превращают fixture в product receipt. Scale-break policy сохраняет `bar`, `groupedBar`, `line`, но снимает с `line` ложную независимую attestation и оставляет явный blocker.

**Стек:** TypeScript, Playwright unit runner, существующие platform-parity parser/audit/codemap.

**Spec:** `.reports/platform-parity-20261029/supervisor/decision-23-case-traceability-scope-2026-11-03.json` (control-plane), STEER `msg_1a0523243001fpJHIMlFQKrFo7`.

## Общие ограничения

- База framework: `d4e4346c117b362b377ed7feea8fd7224465cbea`; control-plane: `9cc9aa8ef023894564186d3b06e78a4faad39c72`.
- Сохранить scenario/legacy IDs, aliases, entrypoints, chart-type variants и CLI.
- Не создавать 4096 subset variants; selector contract не доказывает product PASS.
- `importedModelFormat` и `ooxmlModelFormat` остаются diagnostic evidence.
- `line` не удалять и не объявлять `N/A`; product/runtime не квалифицировать.
- GUI/native/install/licenses/SharedKeyLedger/Bitrix не запускать; commit/push запрещены до отдельного решения.

## Review focus

- Потерянный, неизвестный, повторный или relabelled case обязан блокировать соответствующий criterion/cohort.
- `status=passed` у filtered run не должен закрывать full-12.
- Наличие полей без `editorAfterImport`, `editorAfterOleReopen`, `reopenedAfterProcessRestart` не должно давать PASS.
- Stale/wrong-target/wrong-payload evidence должно блокировать cohort.
- Общий model storage не должен превращать `line` в подтверждённый bar contract.

---

### Задача 1: RED — owner-boundary controls

**Файлы:**
- Modify: `tests/unit/async-platform-parity.spec.ts`

**Интерфейсы:**
- Consumes: будущие `NUMBER_FORMAT_CASE_OBLIGATIONS`, `verifyNumberFormatCohortEvidence()`, `SCALE_BREAK_VARIANT_CONTRACTS`.
- Produces: RED controls loss/duplicate/relabel/phase/subset/binding/line.

- [x] Добавить positive fixture с 12 cases, тремя обязательными phases, одним document, точным target/payload/revision.
- [x] Добавить независимые mutations: потеря case/criterion/evidence, duplicate, relabel, filtered-as-full, stale/wrong-target/wrong-payload.
- [x] Добавить control: `line` остаётся variant, имеет `ORACLE_REQUIRED`, не получает `INDEPENDENT_CONFIRMED`.
- [x] Запустить owner test и подтвердить RED из-за отсутствующих interfaces/поведения.

### Задача 2: GREEN — литеральный каталог и verifier

**Файлы:**
- Create: `src/scenarios/bar/number-format-traceability.ts`
- Modify: `product-tests/component-integration/windows/r7-desktop/bar-xlsx-number-format-matrix.spec.ts`

**Интерфейсы:**
- Produces: `NUMBER_FORMAT_CASE_OBLIGATIONS`, `NUMBER_FORMAT_FULL_COHORT`, `verifyNumberFormatCohortEvidence(value, expectedBinding)`.

- [x] Перенести 12 literal expected contracts без вызова проверяемого formatter.
- [x] Переиспользовать каталог physical spec через `RegExp(displayPattern)`; не усиливать diagnostics до assertions.
- [x] Реализовать pure verifier с per-case result и отдельным cohort result.
- [x] Добиться GREEN owner controls.

### Задача 3: GREEN — manifest schema и scale-break truth

**Файлы:**
- Create: `src/scenarios/bar/scale-break-contract.ts`
- Modify: `src/config/platform-parity.ts`
- Modify: `scripts/audit-platform-parity.ts`
- Modify: `tests/unit/async-platform-parity.spec.ts`

**Интерфейсы:**
- Produces: strict `criterionTraceability`, `cohortObligations`, `variantContracts`; `VARIANT_CONTRACT_UNRESOLVED` blocker.

- [x] Добавить strict parser и exact references: traceability ID обязан существовать в `criteria`, contracts — ссылаться на существующие variants.
- [x] Для number-format сохранить `scenario-assertions`, добавить ровно 12 criterion IDs и один full-12 obligation со status `NOT_RUN`.
- [x] Для scale-break сохранить четыре текущих variants (`bar`, `default`, `groupedBar`, `line`); `bar/default/groupedBar=SOURCE_SUPPORTED`, `line=ORACLE_REQUIRED`.
- [x] Снять только ложную `INDEPENDENT_CONFIRMED` attestation у `line`; добавить fail-closed readiness issue.
- [x] Подтвердить GREEN и exact-set legacy/variant preservation.

### Задача 4: derived artifacts, docs и checkpoint

**Файлы:**
- Regenerate: `configs/platform-parity-manifest.json`
- Regenerate: `docs/codemap/codemap.html`, `docs/codemap/codemap.json`, `docs/codemap/codemap.lock`
- Modify: `PROJECT_STATUS.md`
- Modify if required by map verification: `docs/codemap/verification.md`

- [x] Штатно собрать manifest, затем запускать `--check` только как read-only freshness gate.
- [x] Проверить сохранность 340 scenario IDs и 518 variant IDs, рост criteria ровно на 12, full cohort `NOT_RUN`, line blocker.
- [x] Запустить targeted, D1–D19/negative controls, default unit без worker override, collection, typecheck, lint, quality, FRESH, ожидаемый INCOMPLETE, diffcheck и hooks.
- [x] Проверить cleanup временных fixtures и представить checkpoint без commit/push.

---

## Corrective delta verdict-24: D20–D22

**Spec:** `.reports/platform-parity-20261029/supervisor/verdict-24-number-format-checkpoint-2026-11-03.json` (control-plane).

**Решение:** semantic phase использует raw `cells` и существующий
`inspectBarXlsxCells`; `{supported:true}` без raw readback остаётся legacy
structural evidence и даёт `INCOMPLETE`. Binding расширяется реальными
`runId`/`startedAt`/`completedAt`; case и каждая phase обязаны совпадать с одним
run/document/payload и иметь `observedAt` внутри run window. Consumer получает
artifact и expected binding только из явных файлов, ничего не выводит из
checkout или текущего времени.

### Задача 5: RED — semantic readback и provenance controls

**Файлы:**
- Modify: `tests/unit/async-platform-parity.spec.ts`

**Интерфейсы:**
- Consumes: `verifyNumberFormatCohortEvidence()` и supervisor D20/D21 fixtures.
- Produces: RED для missing expected, derived-only phase, WRONG cells,
  foreign run/document/payload и observedAt вне run window.

- [x] Добавить положительный fixture с raw cells и согласованной provenance для
  всех 12 cases × 3 phases.
- [x] Подтвердить RED: legacy `{supported:true}` не считается semantic contract.
- [x] Подтвердить RED: missing `expectedFormat` и WRONG actual cells блокируются.
- [x] Подтвердить RED: case/phase foreign identity и stale timestamp блокируются.

### Задача 6: GREEN — общий cell oracle и строгий cohort contract

**Файлы:**
- Modify: `src/scenarios/bar/number-format-traceability.ts`
- Modify: `product-tests/component-integration/windows/r7-desktop/bar-xlsx-number-format-matrix.spec.ts`

**Интерфейсы:**
- Produces: `inspectNumberFormatPhase(cells, obligation)` поверх
  `inspectBarXlsxCells`; расширенные binding/case/phase evidence types.

- [x] Вынести expected-cell construction из physical spec в общий module без
  нового formatter и переиспользовать его в spec и verifier.
- [x] Требовать raw actual cells; самостоятельно заявленный `supported` не
  использовать как oracle.
- [x] Проверять обязательный `caseId`, expected format, case/phase provenance и
  bounded `observedAt`; diagnostics не повышать до assertion.
- [x] Добавить producer metadata аддитивно: фактический run/document/time и
  только явно переданные profile/manifest/payload identity; отсутствие identity
  оставляет artifact `INCOMPLETE`.
- [x] Добиться GREEN owner controls и supervisor independent controls.

### Задача 7: RED→GREEN — штатный async consumer boundary

**Файлы:**
- Create: `src/scenarios/bar/number-format-cohort-consumer.ts`
- Create: `scripts/verify-number-format-cohort.ts`
- Create: `tests/unit/number-format-cohort-consumer.spec.ts`
- Modify: `package.json`

**Интерфейсы:**
- Produces: project-owned CLI `qa:number-format-cohort -- --artifact FILE
  --binding FILE --output FILE`, который безопасно читает JSON и всегда
  применяет verifier.

- [x] RED через реальный subprocess: positive semantic artifact должен создать
  `SUPPORTED_CONTRACT`, legacy artifact — `INCOMPLETE`.
- [x] Реализовать strict argv/read/JSON/output boundary без checkout/time
  inference и без overwrite.
- [x] Проверить, что production caller существует и unit не вызывает только
  helper напрямую.
- [x] Повторить owner/default unit, collection, typecheck, lint, quality,
  negative controls, manifest FRESH/INCOMPLETE, codemap и hooks без commit/push.

---

## Corrective delta verdict-25: D23–D24

**Spec:** `.reports/platform-parity-20261029/supervisor/verdict-25-cohort-recheck-2026-11-03.json` (control-plane).

### Задача 8: D23 — безопасная metadata boundary

- [x] RED: junction input достигает parser, malformed sentinel раскрывается в
  stderr, concurrent mutation принимается текущим `readFile`.
- [x] Переиспользовать `readSafeMetadataFile` для artifact и binding с bounded,
  type/link/stability checks и отдельной secret-like path защитой.
- [x] Возвращать закрытые content-free коды read/parse/schema/safety; неизвестный
  exception сводить к `NUMBER_FORMAT_CLI_FAILURE`.
- [x] Сохранить safe positive с absolute/relative paths и legacy `INCOMPLETE`;
  проверить junction, hardlink, secret-like, malformed, missing, oversized,
  directory и changing-file controls.

### Задача 9: D24 — однозначные raw coordinates

- [x] RED: conflicting empty duplicate B2 даёт `SUPPORTED_CONTRACT`.
- [x] До `inspectBarXlsxCells` отклонять повтор `row:column` отдельным semantic
  issue; общий oracle и его callers не менять.
- [x] Отклонять `NaN`/`Infinity` в raw-cell contract.
- [x] Проверить conflicting empty duplicate, populated duplicate, обычные
  9-cell cases и blank-cell 8+1.

### Финальная проверка D23–D24

- [x] После последнего executable edit выполнить полный default unit без worker
  override; после штатной регенерации drifted manifest повторить до GREEN.
- [x] Выполнить collection, owner, supervisor recheck, negative controls,
  typecheck, lint, quality, FRESH, ожидаемый INCOMPLETE, Graphify/codemap,
  hooks и diff без commit/push.

---

## Corrective delta verdict-26: D25 test isolation

**Spec:** `.reports/platform-parity-20261029/supervisor/verdict-26-unit-isolation-2026-11-03.json` (control-plane).

### Задача 10: RED→GREEN — scoped digest fixture и owned cleanup

- [x] Подтвердить isolated `EPERM`: `withCopy()` читает generated junction из
  чужого Playwright output, хотя D6/D7 требуют только baseline/reference.
- [x] RED: собственный generated junction воспроизводимо ломает `cp(root)`.
- [x] Копировать только `baselineRelative` и `referenceRelative` с сохранением
  relative paths; не читать runtime outputs и не ослаблять D6/D7 assertions.
- [x] Consumer safety test освобождает собственные junction/hardlink/files в
  `finally`-lifecycle; body и cleanup errors не маскируют друг друга.
- [x] Выполнить digest 5/5 и consumer 5/5 последовательно с разными output
  roots; подтвердить отсутствие собственных links/private fixture после теста.
- [x] После последней executable правки штатно пересобрать manifest и один раз
  выполнить default unit без worker override и параллельного Playwright:
  1822 PASS / 5 SKIP / 0 FAIL.
- [x] Выполнить owner 90/90, negative 19/19, collection 1831, typecheck, lint,
  quality, FRESH/INCOMPLETE, Graphify/codemap, hooks и diff без commit/push.
