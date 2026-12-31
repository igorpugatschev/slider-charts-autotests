# MS Office: actual Table alignment integration

Постоянная спецификация: `tests/desktop-office/ms-table-alignment-integration.spec.ts`.
Задача28662:9сочетаний horizontal/vertical,1/2выбранных ячейки, сохранность
соседей/данных/текста и точное same-model восстановление.

Primary layer **integration**: actual установленный MS TableChartController,
actual CellContextMenu.getContext и его setAlign/setVerticalAlign. Selection
cellsRange программная, поэтому пользовательское выделение, меню и native
Save/reopen не принимаются этим тестом. Generic CDP transport переиспользован;
R‑7 APIs, bridge mocks, launch/kill/hostSave отсутствуют.

Research: CP `ms-office-gantt-table-style-research-2026-10-15.md`, core8270b9b2,
desktop2855c837, payload→commit UNKNOWN. CellContextMenu265/271 вызывает
TableChartService.updateCells(label.align/label.vAlign), grid.changed обновляет
actual TableCell. Public ChartDataBase.restore восстанавливает snapshot на томже
model, service.clearCache/controller.update обновляют view. Наличие этого метода
проверяется до мутаций, после finally требуется полное semanticJSON равенство.

## Безопасный запуск

Оператор открывает **собственную несвязанную Table** минимум2×2 в MS editor.
Других editor.html targets и других facadeinstances быть не должно. Связи,
зависимости, видимый активный contenteditable/modal исключены. Служебные
скрытые Luckysheet contenteditable не означают редактирование. Guard проверяет
clientrect/viewport и display/visibility/opacity всех предков; actual TableCell
редактирование использует .cell-text/.cell-content через makeEditable и также
попадает в общий contenteditable guard. Ready evidence сохраняет все кандидаты,
их visibility/rect/active и actual activeElement до проверки предусловий. Нужны достаточные размеры
ячеек для текста20CSSpx: горизонтальный запас>10CSSpx, вертикальный>5CSSpx;
иначе TEST_PRECONDITION, не product FAIL. Merged/hidden cells в fixture не нужны.
Exact SHA256 берётся от actual `facade.getSerializedData()` до запуска, не от PPTX.
Exact installed editor path задаётся явно; тест не выбирает последний target.

```powershell
$env:MS_OFFICE_TABLE_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335/'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 actual serialized Table>'
npx playwright test tests/desktop-office/ms-table-alignment-integration.spec.ts --project=desktop-office --workers=1 --output=artifacts/ms-table-runtime
```

Endpoint должен принадлежать своей MS сессии. При одновременных PP/Excel
использовать совместимые process-only параметры WebView2 общего UDF; глобальное
окружение не менять. Тест не исправляет среду и не переключает владельца.

До первой мутации сохраняется exact owned model. Baseline fixture задаёт тексты
HHHH/IIII/Сосед в позициях(0,0)/(0,1)/(1,0), Arial20CSSpx.
Первые две ячейки — диапазон в одной строке, третья — независимый сосед.
Стандартная нативная таблица3×2 подходит. Пустая ячейка отдельно не покрыта. Прямой service API
используется только для подготовки baseline. Каждая проверяемая alignment
трансформация проходит через actual CellContextMenu.getContext/setters.

Oracle: DOM Range glyph bounds относительно actual cell-content paddingbox
для horizontal; linebox относительно тойже contentarea для vertical. Это
наблюдаемый alignment contract, не копия renderer. Scale/DPR-independent CSS
coordinates и допуск1.5CSSpx фиксированы. Требуется отсутствие wrap и место
для видимого различия. Все исходные значения/тексты/стили кроме выбранных
alignment свойств сравниваются целиком. Две ячейки проверяются отдельно,
третья должна сохраниться. Context construction без действия — negative
no-op; это не имитация native Escape.

finally очищает контекст и восстанавливает полную original Table, проверяет
serialized equality. CleanupFAIL создаёт marker в outputDir; последующий запуск
с этим ownedHash останавливается до мутаций, пока оператор не проверит сессию.
Автоповторы не включать. Тест не сохраняет документ и не закрывает приложение.
Evidence original-model/evidence.json/PNG находится в собственном output.

## Техники и ограничения

EP:left/center/right ×top/center/bottom, single/two/neighbor, три непустые ячейки.
Domain:actual menucontext→selectedcells→service→model→DOM. BVA1/2selected,
0actions и геометрический запас. Positive9states иtwo-cells; negative чужая
сессия/hash/path, activeedit, neighbourdelta иcleanupfailure failclosed.
Достаточность: все9state, two-cells isolation, originaldata/text сохранены,
no-op и fullrestore. Actual runtime основного агентаv3 прошёл; границы приведены ниже.

Partialrichtext28536, native selection/cancel, merged cells, строковые переносы,
inside-chart data table, PP/Excel Save/reopen — **NOT_COVERED**. Они требуют
отдельных native сценариев. T3research о fragmentstyle не считается выполненным
проверкой textretention этого теста.

Проверки кода без GUI, свой отдельный output:

```powershell
npx playwright test tests/unit/ms-table-alignment-evaluate-syntax.spec.ts --project=unit --output=artifacts/ms-table-unit-check
npx eslint tests/desktop-office/ms-table-alignment-integration.spec.ts tests/unit/ms-table-alignment-evaluate-syntax.spec.ts
npm run typecheck
```

Runtime precondition correction: первоначальный busyguard считал четыре скрытых
Luckysheet узла. Это ошибка теста, не product FAIL; исправлена проверкой actual
visibility. После обеих precondition правок основной агент выполнил успешный v3.

Menu qualification correction: TableChartMenus source index содержит ровно
CellContextMenu, но compiled constructor не имеет static id. Runtime имя
минифицировано и не используется. Guard требует ровно1 actual menu того же
chartController, actual getContext и returned setters/getters semantic contract.
Никакой замены context/renderer нет. Runtime2 получил TEST_PRECONDITION из-за
старого id selector, restored=true; это ошибка теста, не продукта.

## Фактический прогон основного агента15.10.2026

Actual MS Table integrationv3 — PASS:9состояний,2выбранныеячейки, сосед,
данные/текст и fullrestore. Дополнительно nativeGUIcellright/bottom→SaveChart→
SaveAs собственнойPPTX→полныйвыходPowerPoint→новыйPID11104→nativeEdit:
right/bottom сохранены, PASS. Это самостоятельное PP persistence evidence,
не часть integrationавтомата. Результат не распространяется на Excel или
partialrichtext28536. Положительный nativecreation entryTableвExcel не найден;
это ограничение входного пути, а не blanketN/A всейфункциональноститаблиц.
