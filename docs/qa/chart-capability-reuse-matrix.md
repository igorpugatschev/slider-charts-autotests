# Матрица возможностей диаграмм и переиспользования автотестов

Актуально на 2026-08-26. Матрица построена по исходникам
`slider-charts-core` commit `efcc782178fbb90de094c9acf5e1edd657532248`,
индексу SocratiCode и текущему фреймворку `charts-autotests/main`.

## Назначение и границы

Цель документа — определить, какие проверки «Гистограммы с накоплением» можно
переносить на другие диаграммы без изменения пользовательского oracle, где
нужна параметризация, а где требуется отдельный source-derived каталог правил.

Статусы возможностей:

- `ДА` — подтверждено регистрацией контроллера или меню в исходниках;
- `УСЛОВНО` — общий механизм существует, но применимость или data mapping
  зависит от типа диаграммы и требует runtime-проверки;
- `Н/П` — функция неприменима к модели диаграммы;
- `НЕТ` — функция явно исключена или соответствующее меню не зарегистрировано;
- `UNKNOWN` — исходников недостаточно для пользовательского verdict.

Source code используется как implementation evidence, а не как единственный
expected result. Перед переносом каждого функционального блока всё равно
обязательны runtime audit и независимый пользовательский oracle.

## Полный пользовательский каталог Р-7

В экране создания доступны 20 диаграмм:

| Семейство | Пользовательское название | `chartType` | Направления | Модель данных |
| --- | --- | --- | --- | --- |
| Столбчатые | Гистограмма с накоплением | `bar` | вверх/вниз/влево/вправо | сегменты в стеках |
| Столбчатые | 100% гистограмма с накоплением | `100percent` | 4 направления | нормализованные стеки |
| Столбчатые | Каскадная диаграмма | `waterfall` | 4 направления | приращения, итог |
| Столбчатые | Каскадная диаграмма по убыванию | `waterfallDesc` | 4 направления | убывающие приращения, итог |
| Столбчатые | Гистограмма с группировкой | `groupedBar` | 4 направления | независимые столбцы в группе |
| Столбчатые | Диаграмма Мекко 100% | `mekko` | 4 направления | нормализованные стеки переменной ширины |
| Столбчатые | Диаграмма Мекко с единицами | `mekkoNonPercent` | 4 направления | стеки переменной ширины в единицах |
| Комбинированные | Комбинированная диаграмма | `compositeBar` | вверх/вниз | столбцы с накоплением + линии, `y2` |
| Комбинированные | Комбинированная диаграмма с группировкой | `compositeGroupedBar` | вверх/вниз | группированные столбцы + линии, `y2` |
| Столбчатые | Диаграмма «Бабочка» | `butterflyBar` | 4 направления | две стороны данных, оси `x2/y2` |
| Линейные | Линейная диаграмма | `line` | вверх/вниз | линии и точки |
| Области | Диаграмма с областями | `areaUnstacked` | вверх/вниз | независимые области |
| Области | Диаграмма с областями и накоплением | `area` | вверх/вниз | области с накоплением |
| Области | 100% диаграмма с областями | `100percentArea` | вверх/вниз | нормализованные области |
| XY | Пузырьковая диаграмма | `bubble` | нет | X/Y и размер пузырька |
| XY | Точечная диаграмма | `scatter` | нет | X/Y и маркер |
| Круговые | Круговая диаграмма | `pie` | нет | доли круга |
| Круговые | Кольцевая диаграмма | `doughnut` | нет | доли кольца и внутренний радиус |
| Радиальные | Диаграмма «Радар» | `radar` | нет | серии на радиальных осях |
| Планирование | Диаграмма Ганта | `gantt` | нет | задачи, строки, даты и зависимости |

Не включены в пользовательский знаменатель:

- `histogram` — зарегистрированный legacy/web fallback, отсутствует в меню
  создания;
- `legend` — служебный тип внешней легенды;
- `table` — зарегистрирован, но исключается в non-embed runtime Р-7.

Диаграмма Ганта доступна при создании, но исключена из диалога смены типа.

## Сравнение функциональных возможностей

| Типы | Оси/шкалы | Подписи | Легенда | Аннотации | Таблица данных | Специальные возможности |
| --- | --- | --- | --- | --- | --- | --- |
| `bar` | ДА | сегмент/итог | внутренняя, элементы, внешняя | полный bar-набор | ДА | стеки, сортировка, скругление Stack |
| `100percent` | ДА | сегмент/итог, проценты | ДА | percent-вариант | ДА | нормализация 100%, скругление Stack |
| `groupedBar` | ДА | значения столбцов | ДА | полный bar-набор | ДА | группировка, скругление Element |
| `waterfall*` | ДА | сегмент/итог | ДА | полный bar-набор | НЕТ | нарастающий/убывающий итог, total bar |
| `mekko*` | ДА, специальные category labels | сегмент/итог | ДА | percent-вариант | НЕТ по runtime guard | переменная ширина, скругление Edge |
| `compositeBar` | ДА + `y2` | столбцы и линии | ДА | полный набор | ДА | смена типа серии bar/line, вторая шкала |
| `compositeGroupedBar` | ДА + `y2` | столбцы и линии | ДА | полный набор | НЕТ в controller menu | grouped bar/line, вторая шкала |
| `butterflyBar` | две стороны, `x2/y2` | сегмент/итог | ДА | полный bar-набор | НЕТ | две независимые стороны; скругление отложено владельцем продукта |
| `line` | ДА | точки/значения | ДА | полный общий набор | НЕТ в controller menu | форма/размер точек, линия, сглаживание |
| `area*` | ДА | значения | ДА | общий набор без CAGR | НЕТ в controller menu | fill; unstacked/stacked/100% semantics |
| `bubble`/`scatter` | ДА | bubble/point labels | ДА | НЕТ в style panel | НЕТ | X/Y, размер пузырька либо стиль точки |
| `pie`/`doughnut` | Н/П | подписи долей | ДА | только сумма/segment-specific | НЕТ | отделение/сортировка сегмента, вращение; inner radius для doughnut |
| `radar` | радиальная шкала | значения/точки | ДА | НЕТ в style panel | НЕТ | радиальная заливка, прозрачность, точки и линии |
| `gantt` | временная ось, не Chart.js scales | task/milestone labels | Н/П | отдельные сущности Ганта | notes table, не chart data table | 18 меню: задачи, milestones, зависимости, диапазоны, строки, timeline, brackets |

Общая регистрация всех 20 типов через `ChartEditorWithSpreadsheet`
подтверждает единый компактный Excel-подобный редактор. Формулы, форматы и
привязки используют общий инфраструктурный контракт, но их пользовательский
результат зависит от chart-specific spreadsheet adapter. Поэтому переносить
workflow можно, а ожидаемое отображение и mapping данных — только после
отдельного исследования каждого семейства.

## Матрица переиспользования текущего MVP

| Проверочный блок `bar` | Без изменений | Параметризация | Новый oracle/fixture | Отдельный suite |
| --- | --- | --- | --- | --- |
| Запуск/подключение Р-7 и CDP | все 20 | — | — | — |
| Создание слайда, save/reopen/restart, cleanup | все 20 | chart type | hydration signature | — |
| PPTX/OOXML/OLE presence и persistence | все 20 | serialized chart type | chart-specific model assertions | — |
| FREE/ENTERPRISE, watermark, activation lifecycle | все 20 | chart type | visual baseline каждого типа | — |
| Компактный Excel-подобный лист, формулы, локаль | все 20 | data coordinates | chart-specific mapping | Gantt/XY требуют особых fixtures |
| XLSX links и number formats | все 20 условно | range/shape | adapter и отображение каждого семейства | при несовместимом mapping |
| Undo/redo и default→A→B→reset | все 20 как workflow | menu seam | property-specific state oracle | Gantt entity transitions |
| Легенда | все Chart.js типы | позиции/элементы | круговые/radar/XY semantics | Gantt — Н/П |
| Оси | bar-like, line/area, composite, XY, radar | scale ids/direction | radial/XY/y2 oracle | pie/doughnut/Gantt — Н/П или отдельный |
| Подписи | все Chart.js типы | label kind | collision/placement per geometry | Gantt labels отдельно |
| Аннотации | bar-like, line/area, composite | applicable menu set | geometry-specific oracle | XY/radar/pie/Gantt отдельно или Н/П |
| Заливка/обводка/тень | Chart.js families | element selector | arc/point/line/area oracle | Gantt entities отдельно |
| Скругление | 9 подтверждённых столбчатых типов | `Stack/Element/Edge` | target/corner/geometry oracle | Butterfly отложена |
| Таблица данных | `bar`, `100percent`, `groupedBar`, `compositeBar` | chart type | table layout | остальные НЕТ/отдельно |
| Pixel comparison | технический capture общий | baseline key | отдельный baseline на тип/данные/роль | Gantt отдельная маска динамических дат |

## Оценка потенциала переноса

Это не процент покрытия продукта, а инженерная оценка объёма повторно
используемых компонентов:

1. **Наибольший перенос поведения:** `100percent`, `groupedBar`,
   `waterfall*`, `mekko*`, `compositeBar`, `compositeGroupedBar`,
   `butterflyBar`. Общий bar/Chart.js слой велик, но Stack/Element/Edge,
   percent, total, dual-axis и dual-side правила нельзя смешивать.
2. **Средний перенос:** `line`, `areaUnstacked`, `area`, `100percentArea`.
   Инфраструктура, scales, legends, labels, persistence и часть annotations
   общие; element и visual oracles новые.
3. **Ограниченный функциональный перенос:** `bubble`, `scatter`, `pie`,
   `doughnut`, `radar`. Harness переносится, но data domains, selection и
   geometry требуют новых моделей.
4. **Минимальный перенос поведения:** `gantt`. Переиспользуются запуск,
   Office/CDP, презентация, persistence, role и evidence. Предметная модель и
   практически весь функциональный suite создаются отдельно.

## Рекомендуемая архитектура следующего этапа

Не копировать `bar`-specs по типам. Разделить фреймворк на четыре уровня:

1. `office/runtime contract` — запуск, закрытие процессов, роли, слайды,
   save/reopen/restart;
2. `chart editor contract` — создание, spreadsheet, history, persistence,
   links/formulas;
3. `family adapters` — `bar-like`, `line-area`, `xy`, `circular`, `radar`,
   `gantt`;
4. `chart capability manifests` — применимые свойства, selectors, fixtures,
   transitions и independent oracles конкретного `chartType`.

Первый переносимый pilot после `bar` целесообразно делать для `100percent`:
он максимально близок по контроллеру, но заставляет правильно отделить общий
workflow от нового percent oracle. Затем — `groupedBar`, после него пары
`waterfall/waterfallDesc` и `mekko/mekkoNonPercent`.

## Evidence

- `slider-charts-core/src/types/index.d.ts` — полный union `ChartType`;
- `slider-charts-core/src/index.ts`, `registerDefaultCharts` — runtime
  registration и исключение `table`;
- `slider-charts-core/src/views/svelte/chartSelectionScreen/chartVariants.ts`
  — пользовательские варианты, направления и extra scales;
- `slider-charts-core/src/controllers/chart/**` — controller/menu composition;
- `slider-charts-core/src/menus/ganttChart/index.ts` — 18 меню Ганта;
- `slider-charts-core/src/chartjs/plugins/dataTable/options.ts` — exclusions
  для waterfall, mekko и butterfly;
- `charts-autotests/src/scenarios/bar/column-chart-types.ts` — действующая
  target-модель скругления девяти типов;
- `charts-autotests/docs/qa/bar-algorithm-inventory-v3.json` — текущий
  source-derived каталог `bar`;
- `charts-autotests/src/r7/**`, `tests/r7-desktop/**` — переносимый runtime,
  CDP, OOXML, persistence, role и visual harness.

## Оставшиеся UNKNOWN

- фактическая доступность каждого menu option при конкретном выделении и роли;
- chart-specific mapping формул, форматов и привязок для всех 20 типов;
- точные migration rules между каждой парой совместимых типов;
- применимость отдельных annotations внутри близких семейств;
- пользовательские visual contracts, пока не утверждены отдельные baselines.

Эти UNKNOWN должны закрываться source-derived исследованием и runtime audit до
объявления соответствующего capability автоматизированным.
