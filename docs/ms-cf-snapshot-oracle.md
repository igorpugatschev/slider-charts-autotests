# Проверка CF snapshot без изменения редактора

`src/desktop-office/ms-cf-snapshot-oracle.ts` сравнивает предоставленный
нормализованный snapshot с независимым literal oracle. Это чистый helper;
он не открывает Office, не читает CDP, не вызывает getters/serialization
и не подтверждает native импорт, сохранение или перезапуск.

Запуск guard-тестов из корня:

```powershell
npx playwright test tests/unit/desktop-office/ms-cf-snapshot-oracle.spec.ts --project=unit --workers=1 --retries=0 --reporter=line
```

Вызывающий код явно задаёт ID собственной диаграммы, точный source path/range,
все значения, количество нулевых контрольных рядов и ожидаемые цвета.
Ожидания нельзя вычислять алгоритмом продукта. Нормализация raw receipts
пока внешняя: нельзя подставлять отсутствующие fromTable/origin/readonly flags.
Helper проверяет заявленные поля, но не доказывает происхождение receipt.

Состояния результата:

- `TEST_PRECONDITION`: ownership/scope/values, геометрия, bitmap bounds,
  уникальность или opacity проб не квалифицированы. Это не продуктовый FAIL.
- `FAIL`: квалифицированный snapshot расходится с независимым ожиданием.
- `QUANTIZATION_REVIEW`: для явно разрешённой ячейки обнаружена разница
  одного уровня RGB; она не превращается в PASS. Режим не разрешает произвольный допуск.
- `PASS`: только проверенный объём данного snapshot. `coverage` отдельно
  различает RASTER/MODEL_ONLY/MIXED; ноль требует явного model-only.

Для растрового сегмента нужны три разные непрозрачные точки внутри его
прямоугольника и canvas. Полностью непрозрачное выделение/текст могут дать
корректные координаты с неверным смыслом: screenshot review остаётся обязательным.
Прямоугольная bar геометрия здесь не переносится на pie/line/gradient.

Basis: релиз28554, функционал28132; Windows Office16.0.20430.20146,
MS12.0.0-rc.1, установленный editor SHA631775820A1C2A9A3F82BBE1B226E94E087CC6A05908E1E8875572ECEFBDFCD3.
Source research core8270b9b2/desktop2855c837, поздний core10385a28 не меняет
исследованный top% evaluator; mapping payload→commit UNKNOWN.
Трасса XLSX→preview/vendor→link→colorCells→renderer и Save/reopen подтверждается
отдельным native evidence, не этим helper.

Native Excel DisplayFormat задаёт oracle для custom anchors0/4/10 и top/bottom10%:
значение4 зелёное, на2/5/8 выделены max8/min2. Actual PP receipts подтверждают
CF-SCALE-ANCHORS-001 и CF-TOP-PERCENT-001. Серый128/127 остаётся review.
Native reference допустим в принятом контракте переноса цвета ячеек;
полное совпадение отложенных сложных CF формул этим не требуется.

Research: SocratiCode health/status GREEN; context search FW сообщает отсутствие
context artifacts (fallback: актуальные статусы/runbooks), linked search нашёл
msCfBatchCells. Symbols/flow buildMsCfBatchFixtures→msCfBatchCells/column/make;
impact/graph: CLI, unit и facade integration. Новый helper не меняет эти callers.
Его новые связи: unit→helper, подтверждены exact import; после catch-up root подтвердил symbols compareSnapshot:17 и flow→check/
finite/canonicalPath, graph_query — единственный unit caller. Windows file hint
работает; POSIX hint ранее дал NO_SYMBOL и не трактуется как отсутствие кода. AST не доказывает динамический CDP seam.

Методология qa-test-design: K-KANER-ORACLE-INDEPENDENT,
K-COPELAND-BOUNDARY-TRIPLE, K-KULIKOV-EQUIVALENCE-REPRESENTATIVES,
K-KULIKOV-STATE-SEQUENCE, K-KULIKOV-INVALID-CLASS. Technique IDs сверены
с taxonomy; conflicts пуст. Think-cell extension здесь NOT_APPLICABLE:
независимый reference — Excel, а не недоказанный контракт другого продукта.
Primary слой helper — unit; реальные действия остаются E2E с ручным выполнением.

Позитивные/негативные классы и границы unit: exact/расхождение,
RGB1/большая разница, alpha255/ниже255, внутри/вне bitmap и сегмента,
верный/чужой ID, scope/path, нулевые/ненулевые control rows, duplicate/missing
probes, malformed basis. Все unit входы синтетические. Native regression
на следующем пакете, обе платформы и состояния Save/restart остаются отдельными gates.
