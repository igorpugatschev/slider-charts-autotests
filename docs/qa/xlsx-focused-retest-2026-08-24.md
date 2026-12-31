# Focused-ретест XLSX formats и refresh — 24.08.2026

## Test basis

- scope: SliderDiagram / Р-7 Презентации / Windows / «Гистограмма с накоплением» / FREE;
- `slider-charts-core`: `efcc782178fbb90de094c9acf5e1edd657532248`;
- `slider-charts-ms-office`: `228b928bb246e0c6cfc38ef7d5fdda87ccc3e8bc`;
- framework baseline: `cf3fa2560b83a3881f3b04af9b1cf7b4c457d561`;
- установленный payload: тот же текущий test payload, версия не используется как release oracle.

SocratiCode: product-индексы `green`; индекс `charts-autotests` помечен
`INDEX_STALE`, потому что incremental update завершился `fetch failed`.
Linked search был остановлен после длительного ожидания. `fallback_reason`:
актуальные product commits подтверждены Git, алгоритмы и тесты проверены
точечным чтением. OpenCode Router first завершился `exit_1`, применён локальный
fallback.

## Алгоритм и risk model

Путь refresh: XLSX cells → `getDataHash` (value/display/background) →
`updateChartDataFromLink` → spreadsheet adapter → компактный лист → OLE save →
новый процесс → пользовательский read-back. Путь formats: XLSX `z/w/v/t` →
`xlsxToCellObject` → `ct.fa/m/v` → serializer → OLE restore → компактный лист.

Карточки: `K-KULIKOV-STATE-SEQUENCE`,
`K-COPELAND-EQUIVALENCE-VALID-INVALID`, `K-KANER-ORACLE-INDEPENDENT`,
`K-TANG-E2E-USER-RESULT`, `K-KANER-REPRODUCIBLE-DEFECT`,
`K-KHORIKOV-TEST-ISOLATION`. Конфликты отсутствуют.

Primary layer — Windows E2E. Независимый oracle — видимые
`display/format/background` компактного Excel-подобного листа. Link hash,
source cells, OLE model и OOXML используются как supporting evidence.

## Результаты

| Rule/class | OLE reopen | Process restart | Verdict |
| --- | --- | --- | --- |
| `BAR-A114`, integer `#,##0` | PASS | PASS | PASS |
| `BAR-A117`, decimal `#,##0.00` | PASS | `#,##0` | EXPECTED_FAILURE |
| `BAR-A116`, color-only refresh | hash/source PASS | открытый лист не обновлён | EXPECTED_FAILURE runtime |
| `BAR-A116`, value-only refresh | hash/source PASS | открытый лист сохраняет старые value/background | EXPECTED_FAILURE runtime |

Evidence:

- `artifacts/bar-xlsx-format-matrix-1787552428810.json` и `.pptx`;
- `artifacts/bar-xlsx-color-hash-1787552350785.json` и `.pptx`.

Процессы Р-7 после обоих прогонов закрыты. Wave содержит три класса:
integer, decimal и color/value refresh sequence. Integer и decimal разделены
на самостоятельные правила, поскольку текущая сборка доказала разные verdict.

## Conditional formatting wave

Отдельный следующий wave проверил три класса `BAR-A055`:

| Class | Import | OLE reopen | Restart |
| --- | --- | --- | --- |
| threshold rules | 1 цвет, FAIL | 1 цвет, FAIL | 1 цвет, FAIL |
| Excel color scale | 1 цвет, FAIL | 1 цвет, FAIL | 1 цвет, FAIL |
| R-7 color scale | 0 цветов, FAIL | 0 цветов, FAIL | 0 цветов, FAIL |

Ожидание: минимум 3 различимых цвета для threshold rules и 7 для color scale.
Evidence: `artifacts/bar-xlsx-conditional-1787552856355.json` и `.pptx`.
`BAR-A055` остаётся автоматизированным `EXPECTED_FAILURE` по decision,
runtime, persistence и restart.

## Formula wave

Три атомарных класса выполнены посимвольным CDP keyboard-вводом:

| Класс | Runtime | OLE reopen | Restart |
| --- | --- | --- | --- |
| `=10+5-7` | вычисление/formula bar PASS; cell canvas FAIL | PASS/FAIL | PASS/FAIL |
| `=СУММ(10,5; 9,5)` | вычисление/formula bar PASS; hint и cell canvas FAIL | PASS/FAIL | PASS/FAIL |
| `=НЕСУЩЕСТВУЕТ(1)` | `#NAME?` и expression PASS | expression FAIL | expression FAIL |

Новый независимый visual oracle сравнивает внутренние пиксели формульной
ячейки с одинаково оформленными литералами результата и прежнего значения.
Формульные ячейки совпали с прежними `1`/`2`, а не с результатами `8`/`20`.
Добавлены `BAR-A146` и `BUG-R7-BAR-024`. Evidence:
`artifacts/bar-formulas-1787555217381.json` и `.pptx`.
