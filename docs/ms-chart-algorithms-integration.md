# MS common: rounding, стрелки и изоляция отрезков

15.10.2026. Primary layer **integration actual installed MS**. Спецификация:
`tests/desktop-office/ms-chart-algorithms-integration.spec.ts`,8cases.
Программные fixture/selection/annotation seams не являются native E2E.
Не проверяются native click/Ctrl lifecycle, host Save/restart или миграция.
PASS этой серии не означает полную приёмку четырёх карточек.

## Research gate и test basis

Core8270b9b2, desktop2855c837; пакет14.10MS12.0.0/runtime12.0.0-rc.1,
payload→commit UNKNOWN. Источник требований —28554/28428/28306/27740/28074,
контекст и подтверждения в control-plane task-specific research/verdict docs.
Предыдущие Р‑7 receipts — supporting evidence, не PASS для MS.

SocratiCode health OK, core green3709chunks, graph1189files/4373edges,
watcher active. Context search нашёл принятый source-backed contract28306
и уточнения28428. Linked search нашёл BarContextMenu/barChartUtils,
LineSegmentContextMenu и arrow renderer. Symbols выполнены для BarContextMenu,
CreateDiffArrowOption, LineSegmentContextMenu. Flows:

- BarContextMenu.getContext→getRoundedBarColumns/getAllRoundedBarColumns→
  getSelectionReferenceRadius→setRoundedBarPercent→refreshRoundedBarPreview.
- CreateDiffArrowOption.action→beginDiffArrowCreation→annotationsStore;
  native pointer lifecycle в этих integration cases не исполняется.
- LineSegmentContextMenu.getContext→getSelectedLineSegments→
  applyLineSegmentColor/Border→controller.setSegmentOption/Options→update.
  flow applyLineSegmentBorder не разрешает polymorphic call глубже:
  DYNAMIC_RUNTIME, exact source проверен.

Graph: lineSegmentContextMenu11imports/index consumer; diffArrow option9imports,
vertical/index consumers. BarChartUtils impact depth1 возвращает0, но graph
показывает index consumer; это ограничение symbol/barrel graph, не отсутствие
использования. Через source подтверждены bar data service и menu calls.
Точечное чтение после поиска: core menus/barContextMenu.ts,
utils/chartjs/barChartUtils.ts, menus/lineChart/lineSegmentContextMenu.ts,
lineSegmentMenuUtils.ts, linePointContextMenu.ts,
controllers/chart/base/lineChartControllerBase.ts,
services/label/diffLabelTypeFormatService.ts и customannotations/diffArrow.js.

FW codemap прочитан перед изменением: revision915e1ad устарел относительно
текущего дерева, новый MS module отсутствует. Root обновляет собственную карту;
этот подэтап её не генерирует. Product source не изменяется.

Методология: прочитаны K-TANG-VISUAL-STABLE-PROPERTIES,
K-TANG-TEST-DATA-ISOLATION, K-TANG-STATE-INTEGRATION,
K-TANG-MOCK-LIMIT, K-TANG-ASYNC-CONVERGENCE; conflicts пустой.
State/persistence карточка определяет остаток native Save/restart, а не
обещание его прохождения integration. Think-cell extension прочитано;
сравнительные контракты NOT_APPLICABLE: используются подтверждения Slider.

## Input → transformation → state → output и независимые ожидания

### 28428

Numeric stacked datasets→actual BarElement dimensions→actual menu
setBarRounded→style/dataset percents→actual corner options.
Подтверждено пользователем: all→minimum, subset→maximum. Форма зависит от
ширины/высоты крайних сегментов, а не полной суммы столбца. Нет требования
полного полукруга по ширине.

Fixture: два ряда12/12/36 и20/70/20. Из actual геометрии независимо измеряются
верхний/нижний внешние сегменты каждого столбца. Геометрический предел
каждого — min(abs(width),abs(height))/2. Shared reference — минимум пределов
внешних концов; subset reference — максимум выбранных колонок. Expected
каждого внешнего угла ограничен геометрией **его сегмента**. Production helper
не вызывается для expected. Невыбранный столбец сохраняет прежние углы.
Переходы all0→all50→subset100→subset0.

### 28306

Actual controller.addAnnotation→модель diffArrow с raw origins→
lineChartController.resolveLineDiffArrowDatasetIndexes/getDiffArrow→
DiffLabelTypeFormatService→actual annotation linePoints/label.
Создание стрелки мышью не проверяется. Fixture K1→K3 одной line серии:
20/35/50→+30;50/35/20→−30;20/25/20→+0. Это принятый пользователем08.10
source-backed contract, зафиксированный ранее в
`line-arrows-source-contract-release.spec.ts`; не новое предположение о знаке.
Exact source getAbs вычисляет end−start и default signFormatalways.
Expected литералы не вычисляются продуктовым formatter.
ABS0 General/accuracy0/no currency/multiplier1/no customtemplate — precondition.

### 27740

0/1/2пустых начальных ряда→raw A/B origins→actual runtime remapping→
LEVEL annotation. A20/25/30, B50/55/60; средняя категория25→55 даёт+30.
Затем существующие начальные пустые строки скрываются/восстанавливаются
actual contextService. Raw arrow origins и данные неизменны; actual visible
annotation сохраняется. Последние linePoints остаются внутри допустимого
расстояния от actual marker centers: radius+2px. Это marker-bound attachment
oracle, а не скопированный getStackTop.

Residual: area/заполненные скрываемые строки, endpoint hide, native create/cancel,
перемещение и disk/restart отдельны. Line-only PASS их не закрывает.

### 28074

Own line10/20/30/40→selection с actual LineElement/extras→actual
LineSegmentContextMenu.getContext→setColorFillProp/setBorderDash→
actual Chart.js line.segments styles. Цвет/толщина/пунктир меняются только
переданным отрезкам. Сначала segment1 magenta/width6/dash4,2; затем1и3
green/width8/dash6,3. Средний отрезок и numeric data остаются прежними.
Expected выбранный color — literal swatch, scope — конкретные индексы;
не выполняется прямой setSegmentOption вместо menu handler.

Residual: первый/второй клик, Ctrl toggle, keyboard cancellation, raster
цвет середины линии, legacy и native persistence здесь не проверены.

## Пять техник и sufficient scope

| Техника |28428|28306|27740|28074|
|---|---|---|---|---|
| Классы | all/subset, unequal geometry | positive/negative/zero delta |0/1/2blank leading rows | single/multiple/unselected |
| Домен | percent×scope×upper/lower dimensions |same series/different categories, ABS0 | raw origin×runtime index×hide state | actualmenu×color/width/dash×segment |
| Границы |0/50/100%, first/last columns |first/last point,+/−/0 |0/1/2offset, hide/restore |first/last segment,1/2selected |
| Позитивные | actual finite rounded corners |caption/visible/finitegeometry |visible+30 at real markers |chosen styles on selected segments |
| Негативные |unselected unchanged;0reset |zero remains+0;data unchanged |hideothers preserves origins/data |middle neighbor unchanged;data unchanged |

Негативные guards:wrongpath/hash,ambiguousinstance,links/dependencies,activeedit
останавливают выполнение до fixture mutation. Не объявляются product FAIL.
Три/восемь прошедших assertions не заменяют остаточный task scope выше.

## Подготовка и команды

Сначала вручную открыть **одноразовую собственную** MS презентацию и редактор
bar, отдельно затем line. Не менять тип пользовательской диаграммы через
private facade. Шаблон guard/ownership соответствует
[MS layout integration](ms-office-layout-integration.md).
В редакторе нет links/dependencies/активных modal или ввода. Точный SHA256
берётся с UTF-8 actual getSerializedData() без reformat/newline.

```powershell
$env:MS_OFFICE_ALGORITHMS_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CHART_KIND='bar'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 собственной exact serialized модели>'
npx playwright test tests/desktop-office/ms-chart-algorithms-integration.spec.ts --project=desktop-office --workers=1 --grep '28428'
```

После ручной подготовки отдельной line сессии обновить KIND и ownedhash:

```powershell
$env:MS_OFFICE_CHART_KIND='line'
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 нового собственного line fixture>'
npx playwright test tests/desktop-office/ms-chart-algorithms-integration.spec.ts --project=desktop-office --workers=1 --grep '28306|27740|28074'
```

Discovery без CDP/GUI:

```powershell
npx playwright test tests/desktop-office/ms-chart-algorithms-integration.spec.ts --project=desktop-office --list
```

Exact installed file URL/единственный target/unique actual facade обязательны.
Self-contained Runtime.queryObjects привязывает временный __msAlgorithmsEditor.
Перед мутацией сохраняется original-model.json. Fixture использует actual
same-type changeDataPointsCount/changeDatasetsCount/resolve. После каждого case
finally восстанавливает full same-type snapshot через verified actual
currentChartData.restore(JSON.parse(snapshot),true), update и structural equality.
CleanupFAIL marker блокирует дальнейшие cases даже после worker restart.
Native history/selection не обещается; сессия disposable, закрывает оператор
без сохранения. Host launch/Save/close, R‑7driver и mocks отсутствуют.

Evidence.json содержит input,actual state/oracles и restored. Assertions FAIL
отделены от TEST_PRECONDITION/INCONCLUSIVE и CLEANUP_FAIL. Source unit developer
и исторические Р‑7 tests — supporting evidence, **NOT_RUN в этом подэтапе**.
Новые runtime MS verdicts появляются только после запуска root.

## Квалификация fixture после первого MS запуска

Receipt `artifacts/ms-bar-algorithms-20261015/.../ms-algorithms/evidence.json`
остановился на TEST_PRECONDITION: два ожидаемых ряда плюс дополнительный `[]`.
Cleanup restored:true. Это ошибка fixture guard, не продуктовый FAIL.
Exact source `ChartJSChartDataBase.getDatasets(includeFinals=true):111` добавляет
`contexts.data.finalsDataset` — отдельный контейнер стиля итоговых меток.
`getDatasets(false)` возвращает сам `data.datasets`. Исправленный seed заполняет
только этот подтверждённый primary array. Values guard проверяет его identity,
точное число all/primary, identity finals и отсутствие числовых finals values.
Произвольные дополнительные строки не отбрасываются через slice/filter.

`BarChartDataServiceBase.internal_getDatasets:42` читает all datasets, отделяет
last/finals style и строит отдельный runtime totals dataset с origin.isSystem.
Rounding selection/geometry исключают только этот подтверждённый system branch;
перед действием проверяется ровно primary rows×categories real elements и
принадлежность каждого raw origin настоящему primary dataset. Поэтому system
total geometry не подменяет высоту крайнего реального сегмента.

Menus source IDs отдельно подтверждены: `BarContextMenu.static id` строка77,
`LineSegmentContextMenu.static id` строка25. Никакого выбора первого action/menu
или догадки по имени minified constructor здесь нет. Source identity остаётся
seam precondition установленного payload, а не обещанием наличия любого ID
в любом другом типе диаграммы.

## Квалификация final renderer после v2

`artifacts/ms-bar-algorithms-20261015-v2/.../evidence.json`: INCONCLUSIVE,
restored:true. Raw options.borderRadius63.58 при высоте сегмента24px не
доказывает нарушение clamp: это requested radius до final drawing.
Installed bundle `static/js/87.js`, actual BarElement.draw, ограничивает каждую
corner radius через min(width/2,height/2) и borderSkipped/enableBorderRadius.
Source BorderDashDrawer.drawBarBorder:375 дополнительно использует
toTRBLCornersLimited с тем же геометрическим пределом. Опции — supporting,
не final contour oracle. Product source node_modules отсутствуют, поэтому
exact drawing dependency сверена по установленному bundle, не по иной версии
Chart.js из интернета. Payload→source commit остаётся UNKNOWN.

Zero→rounded может менять chart padding/scale. Expected reference теперь
строится по **текущей settled геометрии фазы**, не устаревшей zero геометрии.
Неизменность невыбранной колонки не требует exact equality requested radius:
v2 изменение6.383→6.035px укладывается в фиксированный1CSSpx raster margin.

Актуальный oracle — actual canvas corner pixels. До чтения ждём совпадения
current/final element props и повторяющегося canvas hash/geometry в трёх
наблюдениях, не отключая animation и не подменяя options. Геометрическая
модель quarter-circle проверяет interior/exterior pixels при ожидаемом
геометрически ограниченном радиусе; production clamp не вызывается для expected.
Фактический opaque solid fill используется только как locator контура.
Boundary antialias полоса1CSSpx исключается заранее, не расширяется по ошибкам.
Для радиуса≥4 нужны и inside, и outside samples; square0 — положительный
контроль заполнения угла. Raw options остаются только diagnostics.
Новая raster проверка ещё требует root runtime квалификации; v2 не является
продуктовым FAIL и не становится PASS от одного исправления автотеста.

Первый Line run `artifacts/ms-line-algorithms-20261015/`: TOTAL3 и LEVEL3
достигли assertions PASS по runtime root;28074 остановился на spelling цвета:
`#ff00ff` и `rgb(255, 0, 255)` имеют одинаковый RGB. Это ошибка harness oracle,
не изменение продукта. Actual и baseline цвета теперь независимо приводятся
Node-функцией к RGBAhex; literal expected magentaFF00FFFF/green00AA00FF.
Невыбранные styles сравниваются после той же semantic color нормализации.
Толщина6/8 — переданные меню единицы; тест проверяет реальное увеличение и
одинаковость выбранных сегментов, не выдаёт неизвестный points→pixels за
проверенный контракт. Все результаты и cleanup повторно подтверждает root.

## Квалификация физической сетки — v4

V3 receipt `artifacts/ms-bar-rounding-20261015-v3/.../evidence.json`:
TEST_PRECONDITION на all50, restored:true. Shared12.0009px давал ожидаемый
radius6.00045px. Старые fractions0.1/0.25/0.5/0.75/1.1 после квантования
оставили у bottomRight column2 тринадцать interior и ноль exterior probes;
остальные углы имели1–3exterior. Это ошибка пригодности sampling, не бага продукта.

Radius4CSSpx не гарантирует exterior pixel при фиксированном AA exclusion1:
первый подходящий pixel center зависит от дробного положения corner. Если
дополнительно исключить прямые края rectangle на1CSSpx, ближайший центр может
иметь offsets почти2px по обеим осям при DPR≈1. Для гарантии вне круга нужна
неравенство sqrt(2)*(r−2)>r+1, то есть r>9.24px. Поэтому объявлять radius4
квалифицированным независимо от pixel phase было бы неверно.

Текущий fixture увеличивает верхние участки до12/12/36 при прежних20/70/20
нижних; остаются разные высоты и явный clamp верхнего малого сегмента.
Ненулевой effective radius должен быть≥12CSSpx; иначе TEST_PRECONDITION.
Кандидаты перечисляются по **физическим pixel centers**, не приблизительным
fractions. Из рассмотрения заранее исключены circular и rectangular AA
boundary1CSSpx. После этого для каждого ненулевого corner требуются реальные
interior/exterior кандидаты, в evidence отправляются до12 каждого вида.
Если DPR/viewport всё равно не дают таких кандидатов, тест остаётся
неквалифицированным, допуск не расширяется. Square0 проверяется отдельно.

Мелкие ненулевые радиусы<12CSSpx не объявляются raster PASS этой серией.
Для них нужен отдельный geometry/characterization сценарий и иной заранее
определённый измерительный метод; raw options не заменяют final drawing.
Проверка larger-resolvable fixture не является исправлением продукта.

Offline квалификация actual sampler (без продукта/CDP):81комбинация
3DPR×3Xphase×3Yphase×3square/shared/subsetstates, минимум9interior и12exterior
samples на ненулевой угол. Utility
`artifacts/qualify-rounding-raster-grid-v4.cjs` использует виртуальную геометрию
и синтетические ответы только для проверки достаточности sampling; это не
доказательство renderer и не продуктовый PASS. Typecheck/scoped lint,
discovery8 и parse17generatedJS PASS. Актуальный root runtime приведён ниже.

## Актуальные actual MS результаты root — 15.10.2026

Повторная сверка receipt файлов:

- `artifacts/ms-line-algorithms-20261015-v2/`:7/7PASS — TOTAL positive/negative/
  zero, LEVEL blank0/1/2 с применимым hide/restore и menu-style isolation28074.
  Во всех семи `restored:true`. Старое CSS spelling замечание устранено в
  harness, literal цвета/соседи и numeric expected не ослаблены.
- `artifacts/ms-bar-rounding-20261015-v4/`:1/1PASS, `restored:true`.
  Actual raster:zero108,all50288,subset100288,subset0168samples;
  несовпадений expectedFill/actualFill —0 во всех четырёх фазах.

Это **8PASS интеграционного объёма** actual installed MS menu/controller/
renderer, отдельно от81offline sampler checks. Не native E2E, не native
click/Ctrl/create/cancel, не Save/restart, не полная приёмка всех вариантов
четырёх задач. Мелкие ненулевые радиусы, Area/прочие семейства и legacy остаются
в перечисленном выше остатке. Все runtime действия выполнял основной агент;
подготовивший тесты агент проверил сохранённые evidence, GUI не управлял.
