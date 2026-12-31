# Пошаговый план масштабирования автотестов SliderDiagram

Актуально на 2026-08-26. План развивает
`docs/qa/chart-capability-reuse-matrix.md` и не расширяет текущий scope на
Microsoft PowerPoint или macOS. Продуктовые исходники остаются read-only.

## 1. Цель масштабирования

Создать единый поддерживаемый фреймворк регрессии всех 20 пользовательских
диаграмм SliderDiagram в редакторе презентаций Р-7 Офис на Windows, не
копируя набор «Гистограммы с накоплением» для каждого типа.

Полнота определяется не количеством tests/specs, а закрытием актуального
source-derived знаменателя:

- каждое применимое алгоритмическое правило сопоставлено с obligations;
- проверены значимые классы входов, решения, состояния и переходы;
- у каждой проверки есть независимый пользовательский oracle;
- подтверждены применимые criteria: `decision`, `runtime`, `persistence`,
  `restart`, `negative`, `role`, `visual`, `migration`;
- `unmapped = 0`, `stale = 0`, `ORACLE_REQUIRED = 0` либо есть формально
  принятое исключение;
- `automation coverage = 100%` для утверждённого знаменателя;
- product failures не маскируются: они остаются `EXPECTED_FAILURE` с
  evidence, bug report и ручным сценарием.

## 2. Архитектурный принцип

Фреймворк разделяется на четыре уровня:

1. `office-runtime` — Р-7, CDP, PPTX, слайды, процессы, лицензия, роли;
2. `chart-editor` — создание, компактный лист, история, сохранение, привязки,
   формулы и общие команды редактора;
3. `chart-family` — адаптеры модели данных, выделения и геометрии семейства;
4. `chart-capability` — manifest конкретного типа с применимостью правил,
   fixtures, selectors, transitions и oracle.

Тест переносится без изменений только если пользовательский результат и
oracle одинаковы. Общий workflow с другим expected result считается
параметризацией или новым family oracle, а не готовым покрытием.

## 3. Обязательный цикл для каждого этапа

Каждый этап выполняется одним и тем же research-first loop:

1. Зафиксировать commits product sources, установленный payload и требования.
2. Через SocratiCode восстановить `input → transformation → state → output`,
   symbols, flows, dependencies, impact и связанные тесты.
3. Точечно сверить найденное с исходниками и реальным UI.
4. Построить capability/risk/state/domain model.
5. Разделить ожидания на `CONFIRMED`, `APPLICABLE`, `NOT_APPLICABLE`,
   `UNKNOWN`, `ORACLE_REQUIRED`, `TESTABILITY_GAP`.
6. Сформировать атомарные rules и obligations с evidence.
7. Выбрать самый быстрый достаточный primary layer для каждой проверки.
8. Реализовать fixtures, adapters, tests и evidence contract.
9. Выполнить static gates, unit/component tests и необходимый R-7 runtime.
10. Обновить inventory, transitions, PROJECT_STATUS и codemap.
11. Сделать commit и push в `charts-autotests/main`.

## 4. Этапы реализации

### Этап 0. Зафиксировать baseline масштабирования

Действия:

- создать machine-readable реестр 20 пользовательских `chartType`;
- для каждого типа зафиксировать семейство, направления, scale ids, data
  model, доступные меню, ограничения и текущий статус исследования;
- исключить внутренние `histogram`, `legend`, `table` из пользовательского
  denominator;
- перенести подтверждённые exclusions, включая отложенное скругление
  «Бабочки»;
- добавить validator уникальности типов и source evidence.

Артефакты:

- `src/scenarios/charts/chart-type-catalog.ts`;
- `docs/qa/chart-capability-catalog.json`;
- unit-тесты каталога.

Gate выхода: 20/20 типов известны, каждый имеет family и evidence; неизвестные
возможности помечены `UNKNOWN`, а не угаданы.

### Этап 1. Выделить общий `office-runtime` contract

Действия:

- отделить от `bar` запуск/закрытие Р-7, application lock, CDP connection,
  управление слайдами, save/reopen/restart и cleanup;
- параметризовать создание и повторное открытие OLE по `chartType` и
  hydration signature;
- отделить общие FREE/ENTERPRISE transitions и watermark policy;
- сохранить обратную совместимость текущего полного `bar` regression.

Gate выхода:

- существующее покрытие «Гистограммы с накоплением» не изменилось;
- общий smoke создаёт, сохраняет, перезапускает и повторно открывает минимум
  один представитель каждого family;
- все тестовые процессы Р-7 закрываются.

### Этап 2. Выделить общий `chart-editor` contract

Действия:

- обобщить команды создания, отмены, изменения типа, сохранения и закрытия;
- выделить reusable transitions `default → A → B → reset → undo → redo →
  save → reopen → restart`;
- отделить compact-sheet workflow от bar-specific координат и структуры;
- сформировать интерфейсы для formulas, formats, links и serialized read-back;
- запретить общему слою утверждать chart-specific mapping данных.

Gate выхода: общие workflow тестируются unit/component-уровнем; chart-specific
oracle обязателен и не может быть пропущен capability manifest-ом.

### Этап 3. Ввести `family adapter` и capability manifests

Семейства:

- `bar-like`;
- `line-area`;
- `xy`;
- `circular`;
- `radar`;
- `gantt`.

Каждый adapter определяет:

- data fixture schema и mapping компактного листа;
- selection targets и menu seams;
- element identity и geometry read-back;
- scale/legend/label/annotation applicability;
- serialized model assertions;
- visual stable regions и dynamic masks.

Gate выхода: тест не запускается, если capability объявлено применимым, но для
него отсутствуют fixture, transition или oracle.

### Этап 4. Pilot — 100% гистограмма с накоплением

Почему первая: контроллер максимально близок к `bar`, но нормализация 100%
требует нового независимого oracle и проверяет корректность архитектурного
разделения.

Покрыть:

- positive/negative/zero и пустые категории;
- нормализацию и сумму долей;
- четыре направления;
- Stack geometry и скругление;
- подписи абсолютных/процентных значений;
- оси, легенду, таблицу данных, annotations;
- compact sheet, formulas, formats и links;
- history, save/reopen/restart, roles и visual;
- миграцию `bar ↔ 100percent`, если подтверждена как product contract.

Gate выхода: собственный source-derived catalog закрыт на 100%; повторный
полный `bar` regression PASS/EXPECTED_FAILURE без новых отклонений.

### Этап 5. Гистограмма с группировкой

Фокус:

- независимые элементы вместо Stack;
- категории, серии и группировка;
- Element rounding;
- различия segment legend и labels;
- grouped annotations и table mapping;
- четыре направления и сортировка.

Gate выхода: 100% собственного denominator и доказательство, что Stack-oracle
не используется для grouped geometry.

### Этап 6. Каскадные диаграммы парой

Типы: «Каскадная диаграмма» и «Каскадная диаграмма по убыванию».

Фокус:

- приращения, начальное/конечное состояние и total bar;
- положительные/отрицательные переключения знака;
- connectors, сортировка и промежуточные итоги;
- asc/desc metamorphic relation;
- отсутствие обычной таблицы данных;
- миграция между двумя вариантами.

Gate выхода: общий family catalog плюс отдельные obligations различающихся
ветвей; оба типа закрыты без дублирования одинаковых правил.

### Этап 7. Диаграммы Мекко парой

Типы: «Диаграмма Мекко 100%» и «Диаграмма Мекко с единицами».

Фокус:

- ширина категории как дополнительная размерность;
- percent/non-percent transformations;
- Edge rounding и специальные scale labels;
- zero/negative/очень узкие категории;
- скрытые строки/столбцы;
- отсутствие data table по runtime guard.

Gate выхода: отдельно доказаны width, height и label mapping; обычный Stack
oracle не подменяет Edge semantics.

### Этап 8. Комбинированные диаграммы

Типы: обычная и с группировкой.

Фокус:

- bar/line тип каждой серии и смена типа;
- primary/secondary `y/y2` scales;
- смешанные labels, legends, formatting и sorting;
- stacked против grouped bar-part;
- таблица данных только там, где реально зарегистрирована;
- миграция в bar/line и обратно без потери данных.

Gate выхода: покрыты cross-component decision rules `dataset type × scale ×
orientation × persistence`; обе модели имеют независимый read-back.

### Этап 9. Диаграмма «Бабочка»

Начинать только после решения владельца продукта по отложенному скруглению.

Фокус:

- две стороны данных и controllers;
- `x/x2` или `y/y2`, центральная category scale;
- асимметричные значения, подписи и легенды;
- независимое редактирование сторон;
- migration старых диаграмм;
- скругление — только по утверждённому контракту.

Gate выхода: нет unresolved product decision; dual-side persistence и visual
oracle подтверждены.

### Этап 10. Семейство линий и областей

Порядок: `line` → `areaUnstacked` → `area` → `100percentArea`.

Сначала выделить общий line-area adapter, затем покрыть различия:

- points, line style, smoothing и interpolation;
- fill и overlap областей;
- unstacked/stacked/100% transformations;
- labels, legends, axes и annotations без CAGR;
- negative/zero/gap/null data;
- migration внутри семейства.

Gate выхода: общий каталог семейства и отдельные obligations каждой модели;
pixel baselines утверждены на стабильных данных.

### Этап 11. XY-семейство

Порядок: `scatter` → `bubble`.

Фокус:

- X/Y numeric domains, duplicates, missing и boundary values;
- point identity вне категориальной таблицы;
- bubble size как третья размерность, включая zero/negative policy;
- axis ranges, labels, legend grouping и point styles;
- Excel mapping и формулы для трёхмерных данных;
- overlap и clipping.

Gate выхода: chart-specific spreadsheet mapping доказан end-to-end; scatter
не использует bubble-size assertions.

### Этап 12. Круговые диаграммы

Порядок: `pie` → `doughnut`.

Фокус:

- доли и сумма, zero/negative/null policy;
- сортировка, отделение и скрытие сегментов;
- подписи, legend items и sum annotation;
- rotation/offset;
- inner radius только для кольцевой диаграммы;
- migration pie ↔ doughnut с сохранением визуального смысла.

Gate выхода: arc geometry и пользовательские доли имеют независимый oracle;
неприменимые axes/data-table capabilities явно `NOT_APPLICABLE`.

### Этап 13. Диаграмма «Радар»

Фокус:

- radial scale, axes и category order;
- line/point/fill/transparency;
- multiple datasets и overlap;
- labels/legend/sorting;
- zero/negative/range behavior;
- отсутствие обычных annotations подтверждено runtime.

Gate выхода: radial geometry и scale read-back не используют Cartesian oracle.

### Этап 14. Диаграмма Ганта

Создать отдельный domain model, не наследующий функциональный каталог Chart.js.

Покрыть:

- tasks, rows, milestones и date ranges;
- dependencies и invalid cycles;
- перемещение, resize, переключение строки и сортировку;
- timeline, headers, brackets и timestamps;
- notes table и её строки/аннотации;
- форматы дат, локаль и Excel mapping;
- undo/redo, save/reopen/restart, roles, visual и migration;
- все 18 зарегистрированных меню и их reachability.

Gate выхода: 100% собственного domain denominator; общими считаются только
Office/runtime/editor contracts, но не Chart.js capabilities.

### Этап 15. Полный межтиповой regression

Действия:

- создать один smoke deck на 20 слайдов — по одному типу;
- создать отдельные family regression decks, где один test case занимает один
  слайд;
- выполнить FREE и единую дневную ENTERPRISE-сессию;
- проверить save/reopen/restart всех OLE;
- выполнить допустимые change-type и migration paths;
- выполнить visual comparison по утверждённым baselines;
- проверить отсутствие test-order зависимости и закрытие всех процессов.

Финальный gate:

- 20/20 пользовательских типов имеют актуальные catalogs;
- automation coverage каждого утверждённого denominator — 100%;
- unmapped/stale — 0;
- все UNKNOWN закрыты решением либо формальным exclusion;
- все найденные дефекты имеют expected-failure, evidence, bug report и ручной
  сценарий;
- full static/unit/component/desktop gates выполнены;
- Git чист и синхронизирован.

## 5. Планирование волн и ограничение WIP

Для сохранения диагностируемости:

- одновременно разрабатывается один chart/family block;
- в одной runtime-волне не более трёх новых obligations, если они используют
  новые UI seams;
- после каждой волны выполняются commit и push;
- следующий тип не начинается, пока предыдущий denominator не закрыт либо не
  зафиксирована доказанная внешняя блокировка;
- ENTERPRISE активируется один раз на рабочий день для всего ролевого набора и
  штатно деактивируется после проверок.

## 6. Метрики прогресса

Отчёт ведётся одновременно на четырёх уровнях:

| Метрика | Что показывает |
| --- | --- |
| Catalog coverage | сколько типов и source rules исследовано |
| Automation coverage | сколько obligations имеют исполняемую проверку |
| Transition coverage | сколько значимых state/event переходов проверено |
| Product pass rate | сколько obligations реально проходит на сборке |

Дополнительно показываются `EXPECTED_FAILURE`, `BLOCKED`, `UNKNOWN`,
`ORACLE_REQUIRED`, `TESTABILITY_GAP`, `unmapped`, `stale` и residual risk.
Процент переиспользованного кода не является метрикой продуктового покрытия.

## 7. Ближайший исполнимый блок

Начать с этапов 0–3 как одного инфраструктурного milestone, не меняющего
продуктовый denominator `bar`. Затем выполнить этап 4 — полный source-derived
pilot «100% гистограммы с накоплением». Только после его закрытия переходить к
«Гистограмме с группировкой».
