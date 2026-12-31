# Source-derived модель покрытия «Гистограммы с накоплением»

## Назначение

Единственный знаменатель покрытия состоит из атомарных правил, восстановленных
из исходников SliderDiagram и проверяемого поведения установленного плагина.

Исполняемая модель находится в
`src/scenarios/bar/bar-algorithm-inventory.ts`, а её синхронный снимок — в
`docs/qa/bar-algorithm-inventory-v3.json`.

## Единица покрытия

Одно правило содержит:

- алгоритм или развилку решения;
- значимые классы входов;
- ожидаемый наблюдаемый результат и основание ожидания;
- обязательные критерии: decision, runtime, persistence, restart, negative,
  role, visual или migration;
- независимые oracle;
- точные `source path + symbol`;
- claims существующих автотестов.

Каждая пара `rule × required criterion` образует отдельное obligation. Статус
рассчитывается автоматически. Наличие файла теста само по себе ничего не
доказывает: matcher проверяет точный marker и различает `PASS`,
`EXPECTED_FAILURE`, `NOT_RUN` и `ORACLE_REQUIRED`. Известный дефект может быть
автоматизирован, но не считается product PASS; source-characterization без
независимого oracle всегда остаётся `ORACLE_REQUIRED`, даже если наблюдение уже
автоматизировано.

Метрики имеют разные знаменатели и не взаимозаменяются:

- `automation coverage` — obligations с `PASS` или полным
  `EXPECTED_FAILURE`;
- `rule coverage` — правила, у которых автоматизирован каждый обязательный
  criterion;
- `product pass rate` — только obligations с фактическим `PASS`;
- `unmapped source rules` — правила без активного test claim;
- `stale claims` — claims, чей точный marker больше не найден в тесте.

Широкий claim нельзя использовать для разных результатов одного алгоритма.
Например, `#NAME?` до сохранения и persistence исходной неизвестной формулы,
либо hash значений/форматов и hash conditional colors — отдельные правила.

## Границы

В знаменатель входят Windows, редактор презентаций Р-7, роли FREE и ENTERPRISE,
тип «Гистограмма с накоплением». Другие диаграммы, PowerPoint, macOS и
«Бабочка» остаются в backlog.

Общие bar-утилиты фильтруются по фактической применимости. Subtotal-вычисления
реализованы для waterfall, а `HundredPercentBarChartDataService` обслуживает
отдельный тип «100% с накоплением»; поэтому они не входят в знаменатель обычной
«Гистограммы с накоплением».

## Обновление

```powershell
npm run qa:bar-algorithms
npm run test:unit
```

После обновления SliderDiagram нужно:

1. обновить commit baseline исходников;
2. повторить source review изменённых модулей;
3. добавить или изменить атомарные правила;
4. сопоставить claims по фактическим assertions тестов;
5. сгенерировать JSON и выполнить unit gates;
6. только после GUI-прогона прикладывать runtime evidence.

Для `BAR-A064` независимый runtime-oracle читает финальные hitbox подписей,
проверяет отсутствие пересечений и выхода за canvas, а также сохранность
наблюдаемых значений на плотных и negative/boundary данных до и после полного
restart. PNG сохраняются как evidence, но visual criterion засчитывается только
после отдельного пользовательского утверждения pixel baseline.
