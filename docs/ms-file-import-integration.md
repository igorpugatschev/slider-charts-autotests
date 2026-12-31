# MS Office — независимый closed XLSX preview и placement

`tests/desktop-office/ms-file-import-integration.spec.ts` выполняет actual MS integration: файл читается установленной надстройкой, открываются настоящие LS preview/placement, применяются штатные обработчики кнопок. R7driver, mockfilesystem/renderer, native GUI и host Save не используются. Это не E2E файлового picker и не проверка persistence после Office restart.

## Основание и версии

Задачи28132/28142/28200/28604/28302/28802/28484 дают отдельные кандидаты input/CF/formula/format coverage; PASS12строк не равен приёмке всех перечисленных задач. Sourcecore8270b9b2, desktop2855c837; пакетMS14.10.2026 MSI12.0.0/runtime12.0.0-rc.1, точный payload→commit UNKNOWN. Основной агент сопоставляет текущий package hash с release receipt. Warning следующей сборки остаётся NOT_RUN на старом пакете. Если API нового warning уже присутствует, этот suite останавливается с TEST_PRECONDITION для квалификации нового UX; отсутствие warning старого пакета не объявляется багом.

SocratiCode health OK, coreGREEN3709chunks/graph1189/4373, watcheractive. Linked search `addDataLink import file XLSX preview placement` выполнен; context basis — CP `ms-office-input-routes-research-2026-10-15.md` и прежний actual MS receipt `artifacts/ms-formulas-1792029063655/results.json`. По точному identifier найден `ChartEditor.openXLSXSpreadsheetPreview`, flow с file-disambiguation подтверждает getScope→XLSXController.getFileSheetsData→preview.addSheet→openLinksMergeWindow→ChartSpreadsheetController.applyChanges. Graph24imports,4importers; impact0 у C#-независимого файла ограничен индексированием и не доказывает отсутствия пользователей. Первичный linked search был медленным; точечное чтение известного из предыдущего исследования identifier использовано для exact-content verification во время ожидания. Dynamic native filesystem bridge — DYNAMIC_RUNTIME.

Public seams: `SliderChartEditor.registry.getEditorController().openXLSXSpreadsheetPreview({path,isAbsolutePath:true})`, `luckysheet.setSheetActive/setRangeShow`, actual DOMclick `#btApplyExternalRangeSelection`, previewCancel `#btBreakExternalRangeSelection`, placementSave `#btApplyRangeMerge`, placementCancel `#btBreakRangeMerge`. Promise preview завершается только после решения пользователя: запуск без await внутри CDP, ожидание наблюдаемого UI. Данные и CF берутся из actual LS, не из переисполнения evaluator в тесте. Public actual `setDatasetOption(...,'color',solidFillFromTable)` включает filefill для проверки raster. Это integration seam настройки, а не native checkbox coverage.

## Данные и oracle

Ignored генератор: `artifacts/prepare-ms-file-fixtures.ts`, запуск из FW `node --import tsx artifacts/prepare-ms-file-fixtures.ts`. Он использует установленный ExcelJS и создаёт12собственных XLSX в `artifacts/ms-file-import-independent-20261015/`, manifest сSHA256, sheet/range/литеральными expected. Программное создание не выдаётся за сохранение Excel. Перед выполнением root проверяет XML и независимые expected; suite сверяет каждую fileSHA с manifest.

Все источники: лист «Данные», диапазонA1:D2, верхняя строка меток, один ряд чисел. Basefill#123456. CF имеет fixed literal oracle:

| ID | Числа/вход | Expected |
| --- | --- | --- |
| cf-priority-boundaries |2,5,6;priority1<6blue,priority2>2red | blue,blue,red |
| cf-no-match-reset |3,2,1;>2red | red,base,base |
| cf-not-equal |4,5,6;!=5red | red,base,red |
| cf-not-between-low |1,2,3;outside[2,6]red | red,base,base |
| cf-not-between-high |5,6,7;outside[2,6]red | base,base,red |
| sum-expression |10,20,SUM(B2:C2) cache30 |10,20,30; preview=SUM(B2:C2), applied=СУММ(B2:C2) для ru-RU, refs строго неизменны |
| unsupported-cached |UNKNOWN_FUNCTION(1) cache42,0,−1;0.00 |42,0,−1; preview сохраняет source f; nextbuildwarning отдельно |
| general-numeric |0,0.5,−1;General | те же числа |
| date-1900 |41689.604166666664;dd.mm.yyyy hh:mm |19.02.2014 14:30 |
| date-1904 |40227.604166666664;тот жеformat | тот же календарь, serial1462разницы допустим |
| time-1900/time-1904 |0,0.5,0.6041666666666666;hh:mm |00:00,12:00,14:30 |

CF priority проверяется в preview actual getConditionFormatCells, applied context.colorCells и actual canvas pixels. Color normalization только lowercase строк, не production evaluator. Actual dataset выбирается по origin.datasetIndex=0 и origin.isSystem!=true среди visible datasets; совпадение должно быть единственным. Индекс0 Chart.js не предполагается пользовательским. Внутри каждого столбца берётся сетка25точек на25–75% его bounds с canvas scaleX/Y. Histogram и screenshot сохраняются; dominantcolor должен занимать≥60%, иначе TEST_PRECONDITION для анализа label/layout/animation. Перед raster через actualpublic editScale задаётся тестовый yviewport0..8 и ожидается update+стабильнаяgeometry750ms. Actualpublic setDataContext(hiddenColsNRows) дополнительно скрывает другие ряды и категории вне первых3 только при raster: они иначе задают большой stackbase даже при y0..8. Ни импортированные B2:D2, ни значения соседнихE2.., ни CFусловия не меняются. До guard записывается actual-geometry.json с origins/элементами/scale/canvas для диагностики. Это делает значения1..7 различимыми. Runtime min/max восстанавливаются при cleanup отдельно от модели. Затем dominant raster цвет сравнивается с независимым expected отдельно от stored color. Малый или неоднозначный segment — проблема testability до квалификации, не автоматический продуктовый баг. General/.v и calendar/.m разные oracles. Модель и соседние значенияE2.. внеA1:D2 должны сохраняться. Suite не вызывает «очистить вне диапазонов».

`cf-no-match-reset` сейчас проверяет классы match/no-match в разных ячейках одного импорта. Это **не** доказательство refresh-перехода одной ячейки red→base; настоящий повторный refresh отдельно NOT_RUN. Поддерживаемые formula expression и unsupportedcache не объединяются: утрата неизвестной формулы в placement сама по себе не FAIL без согласованного контракта. Строка100%= исключена: по решению пользователя формулы там не поддерживаются.

## Guard и cleanup

Требуется собственная disposable unlinked bar, без dependencies/видимых активных editor/modal (включая проверку ancestors; скрытые LS nodes не блокируют), точная SHA256 сериализованной модели и единственный actual установленный MSeditor target. Guard локальныйHTTP безcredentials, exactfileURI, manifestfilehash. Test самостоятельно привязывает уникальный существующий facade через Runtime.queryObjects, не конструирует substitute. Native input picker не вызывает.

Каждый case проходит preview→Cancel→модель неизменна; preview→placement→Cancel→модель неизменна; preview→placement→Save→данные/link/CF; finally закрывает собственное preview/placement и actualrestore всего snapshot. Затем actual chartSpreadsheet.updateRanges и chartEditor.afterInit пересоздают live LS из restored data/CF: model-onlyrestore оставляет staleLS, а facade serializer синхронизирует их обратно. Это подтверждено первым harnessпрогоном: единственная разница — две CF rules вместо пустогоcontexts.spreadsheet.conditionFormats[0]. Исправление не игнорирует поле. После cleanup всегда сохраняются after-cleanup-model.json и точный cleanup-diff.json; требуется нулевая структурная разница. После equality test удаляет свой globalbinding и отпускает CDP objects. CleanupFAIL блокирует следующие строки и сохраняет marker между workerrestart. История/dirty UI не гарантируются восстановленными — поэтому только disposableсессия, native Save не выполнять. Невозможность restore — infrastructure/test failure, не баг продукта.

## Запуск из FW

```powershell
$env:MS_OFFICE_FILE_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335/'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_FILE_MANIFEST=(Resolve-Path artifacts/ms-file-import-independent-20261015/manifest.json).Path
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 строки actual facade.getSerializedData()>'
$env:MS_OFFICE_FILE_CASE='cf-priority-boundaries'
npx playwright test tests/desktop-office/ms-file-import-integration.spec.ts --project=desktop-office --workers=1 --retries=0 --output=artifacts/ms-file-case-priority-own-run --reporter=line
```

Без FILE_CASE выполняются12строк по очереди; workers1 обязателен: один native editor общий. Каждому запуску новый собственный --output, Playwright очищает указанный каталог. Нельзя очищать root test-results/чужие output. Env только process-local; после запуска убрать введённые переменные. Проверки реализации: `npm run typecheck`; `npx eslint tests/desktop-office/ms-file-import-integration.spec.ts`. Бездвухopt-in ожидается12SKIP без CDP. Новыйsourcebackup: `artifacts/ms-file-probe-source-backup/` на случай внешней синхронизации checkout.

## Достаточность

EP numeric/date/time/General/known/unknown/CFmatch/no-match, доменfile→preview→placement→model→raster, boundaryпорог2/5/6 ±1, положительный apply и отрицательный Cancel. Методики EP/boundary/decision/state/testability/pyramid из skill qa-test-design. Primary layer deployed integration. Не проверены: MS native picker/Excel clipboard/live COM, user refresh/reset, expressionCF/newwarning UX, date negative1900edge59/60/61, several sheets/hiddenranges, formulas relative-remap внеA1:D2, multiplelinks, conditional text-only priority/StopIfTrue/scales, native Save/restart. Их нельзя закрывать результатами этого suite или Р‑7. Runtime до запуска root — NOT_RUN.

Квалификация v1: previewCancel/placementCancel/link/cells/neighbors PASS, но raster мал из-за исходного stackdomain и cleanup staleLSCF FAIL. Это неквалифицированный прогон: ошибки harness обнаружены, но дополнительные native ошибки требуют отдельного анализа; продуктовый вердикт не получен. Точный diff: ignored artifacts/ms-file-import-v1-cleanup-diff.json. Исправленная версия до root runtime — NOT_RUN.

Квалификация v2: cleanup exact diff[]/restoredtrue; raster вышел за canvas из-за stackbase остальныхdefaultseries. Raster отражает неверно выбранный harnessdomain; однако позднее native ошибки обнаружены даже при restoredtrue. Поэтому вся сессия INCONCLUSIVE_NATIVE_ERROR до изоляции причины. v3 применяет actual hiddenColsNRows только на этапе visual measurement. SUM локализуется source importedFormulaUtils.localizeImportedFormulaFunctionNames при getLang=ru через luckysheet_function; literal expected раздельно previewSUM/appliedСУММ, числовой30 и refsB2:C2 остаются строгими.

## Поздние native ошибки и pending callbacks — уточнение

Исследование15.10: healthOK/coreGREEN3709/graph1189/4373. SocratiCode search `SpreadsheetController setSheetValues setCellValue destroy pending cellUpdated` нашёл spreadsheetController.setSheetValues/mount и placementclose. Symbols/flow setSheetValues — NO_SYMBOL, graph chartSpreadsheetController12imports/2importers. Exact installed vendor2191:52680 и source vendor оба ставят setTimeout(cellUpdated,0) с поздним чтением глобального currentflowdata[row][column], без захвата безопасного исходного row или guard существования. Source SpreadsheetController.mount:destroy→create, chartEditor placementSave: awaitapplyChanges→close/destroy→afterInit/remount. Промисы/микрозадачи способны завершаться до timer0. Это подтверждённый механизм риска, а не доказанная единственная причина каждого события. В Application/Slider_AI записаны TypeError reading0..7; точные receipts root в ignored artifacts/ms-file-import-v1-native-errors.json. В частности equality модели не доказывает здоровье сессии.

Возможны две причины: запущенные тестом remount/restore или гонка штатного Save/Cancel. До nativeGUI воспроизведения на свежем собственном документе случай не объявляется ни толькоharness, ни подтверждённымproductbug. Стандартный Save сам вызывает close/remount внутри своего обработчика; предшествующий тестовый sleep не может гарантированно исправить эту внутреннюю гонку.

Suite теперь пассивно подписывается CDP Runtime.exceptionThrown/consoleAPICalled, включает Runtime и читает только Application/Slider_AI с момента старта. OfficeMediator source windowerror/unhandledrejection отправляет native error; существующего read-only массива native ошибок в renderer не найдено, поэтому использован EventLog. Hooks, window.onerror, timers и bridge не подменяются. Новое runtime/native событие или переполнение буфера → INCONCLUSIVE_NATIVE_ERROR и quarantine следующихстрок даже при restoredtrue. EventLog недоступен → TEST_PRECONDITION, не молчаливый PASS. Данные сохраняются в evidence.nativeErrors/runtimeExceptions/consoleErrors.

Перед нашими preview/Cancel/remount добавлен drain трёх очередных timer0-проходов плюс1секунда неизменной формы всех LS sheets/currentflow и CF. Это ограниченный guard, **не доказательство отсутствия всех pending timers**: штатный публичный pendingcellupdates counter не найден (TESTABILITY_GAP). Нельзя патчить setTimeout/продуктовые error handlers, чтобы добиться зелёного результата. Нужны native прогоны по одному: previewCancel; preview→placementCancel; preview→placementSave, без программного modelrestore. Записать точный момент первого event и активный sheet. Это отделит productrace от harnesscleanup.

Дополнительная exactinstalled проверка: setCellValue функцияa7 принимает options.triggerUpdated=true по умолчанию. Поэтому отложенный callback не относится исключительно к формульным ячейкам. Проверка чтения oldcell перед scheduling защищена t.flowdata[e]&&..., но отложенное чтение новогоcell — без guard. Metadata/raster и restoredtrue не устраняют этот риск. Последний typecheck/scopedlintPASS после добавления healthfence; actual runtime NOT_RUN до root nativequalification.
