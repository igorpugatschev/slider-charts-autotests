# MS Office: actual Gantt integration

`tests/desktop-office/ms-gantt-integration.spec.ts` покрывает product menu
handlers28304/28486 и GANTT-001 primary defaults на фактически установленном
MS редакторе. Primary layer integration; native creation/selection/menu hit,
Save/reopen, legacy и всецветовыеproperty не принимаются этим тестом.

Basis: canonical CP `ms-office-gantt-table-style-research-2026-10-15.md`,
контрактыhide/showдатывехи, selected taskdatelabel formatting и наследования
первой новойвехой последних настроек. Core8270b9b2, desktop2855c837;
payload→commit UNKNOWN. РезультатыР7 не evidence MS.

## Actual seams

Существующий unique actual SliderChartEditor instance найден Runtime.queryObjects.
`e.chartEditor.getChartController()` — actual GanttChartController. Fixture
подготавливаетсяpublic CRUD(add/removeTask/Milestone,setDefaults) до baseline.
`currentChartData.restore`+awaitactualcontroller.update восстанавливает original
на томжеmodel; fullserialized structural equality обязательна.

Меню квалифицируютсяпо targetElementFilter semanticparameters:
sg-milestone-mark, sg-milestone-date, sg-date-label и selection/task.
Минифицированныеconstructornames не используются. Вызываютсяactual getContext
и actual option.action/setters, callbackнеобходим. Никакой заменыcontext,
renderer, мокаbridge или R7API нет.

Taskdatemenu читает actual selectionManager.selection, поэтому integration
временно задаёт synthetic items, получаетactualcontextсactualCRUDentities и
возвращаетselectionдоsetter. Cases0/1/2items:0 имеетsourcefallbackкдатеподanchor,
это не сценарийпустогонажатия. NativeCtrl/hover/hit-testing отдельноNOT_COVERED.

Visibility oracle: actualdateDOM появляется/исчезает, числоваядата/интервалы и
соседи неизменны. Dateformat yyyy-MM-dd сравнивается с независимой localGregorian
датойfrom, неproductformatter. Colorinheritance: actualcomputedmarkerborder
rgb255/125/49 для изменённой и первой новойвехи плюс modelstyle; неизменённая
вторая стараявеха — negativecontrol. Snapshotсравнение не копируетфункциюproduct.

## Безопасный запуск

Оператор готовит собственный несвязанный native Gantt, безвыделения/редактирования,
сactualvisible dateRange минимум10дней. Тестнеоткрывает/несохраняет/незакрываетhost.
Он снимает originalsnapshot, только затемготовит3tasks/2milestonesвvisible range.
Guards: optin,localhostendpoint,exactinstalled editorpath,unique actualtarget и
facadeinstance,exactSHA256исходноймодели,chartTypegantt,0links/dependencies,
restorefunction, непустыеряды,novisibleedit/modal/selection.

```powershell
$env:MS_OFFICE_GANTT_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335/'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 actual Gantt getSerializedData()>'
npx playwright test tests/desktop-office/ms-gantt-integration.spec.ts --project=desktop-office --workers=1 --output=artifacts/ms-gantt-runtime
```

Cleanup всегда awaited. Если originalserializedsnapshot не восстановлен,
CLEANUP_FAIL markerблокируетследующиезапускисэтимhash; операторпроверяетсессию.
No-auto-retry. Evidence/PNGпишутсявсобственныйoutput; existingrootoutputsнеочищать.
Ignoredрезервныекопиитрёхсозданныхфайлов: artifacts/ms-gantt-code-backup/.

## Покрытие и границы

- EP:visible/hidden milestone, marker/date routes,0/1/2selecteddates, allhidden/shown.
- Domain:actual menucontext→controllerCRUD→model/defaults→actualDOM, old/newmilestone.
- BVA:firstnewmilestone,unselectedneighbor,subset2из3,0selectionfallback.
- Positive:markerhide/show,texthide,firstcolor+visibilityinheritance,dateformat,
  subset/allhideиshowчерезactualtaskoption.
- Negative:no-op actualcontextconstruction, соседняястараявеха/задача, неизменные
  from/to,invalidsession/cleanupguardsfailclosed.

Source GanttMilestoneMenu dateToggle option click button/keepAfterAction/namefunction;
textcontext.hideDate. GanttTaskTimeStampMenu.getContext106→activeTasks capture→
setLabelFormat/offDateLabelVisibility; GanttTaskMenu contextmenu dynamicbutton
меняетenabled иupdateTask. СтатическоеAST getContext→map неоднозначно; actual
source проверен, polymorphiccallbacks DYNAMIC_RUNTIME.

Наличиеspec не означаетruntimePASS. Native save/persistence/legacy/drag and
allpositionsfonts остаютсяNOT_COVERED. ИсточникданныхfixtureCRUDнепринимает
пользовательскоесозданиевехи; этотresidualrisk нуженотдельнымnativecase.

```powershell
npx playwright test tests/unit/ms-gantt-evaluate-syntax.spec.ts --project=unit --output=artifacts/ms-gantt-unit-check
npx eslint tests/desktop-office/ms-gantt-integration.spec.ts tests/unit/ms-gantt-evaluate-syntax.spec.ts
npm run typecheck
```

## Фактический прогон основного агента15.10.2026

На установленном MS payload actual Gantt integration — PASS; evidence
`artifacts/ms-gantt-runtime-20261015-v1/`, evidence.json statusPASS/restoredtrue
проверены. Actualmenu28304/28486/defaults и очистка прошли. Это не native
Ctrlselection, native созданиевехи или disk/restart acceptance. Отдельный Excel
host ещё требует своего прогона, PP результат не переносится.

## Excel: отдельные host branches, source evidence

Fresh SocratiCode desktop GREEN2434chunks/194files268edges; source2855c837.
Excel Ribbon1.cs31/41/46 вызывает OpenEmptyChartEditor/OpenEditorWithSelectedShape/
UpdateSelectedChart. CustomChartController.OpenEditor159–219 получает данные
из activeworkbook shape или defaultinfo, затем GetControllerExcel. Factory.cs91
создаёт ChartEditorControllerExcel с темже ChartEditorForm(Editor), Initialize,
SetChart. Excelподкласс пустой и наследует основной ChartEditorController:
HTMLpage и core Gantt/line menu handlers общие, нативная цепочка сохранения — нет.

Socratic symbol OpenEditor найден; большинствоCOMcallsunresolved. Flow
GetControllerExcel вернулNO_SYMBOL; exactsource проверен. Flow ExcelPasteChart
ошибочно связал Update сChartRangeShape.Update: ASTcandidateнепринимается,
точныйsourceвзывает Model.ChartShape.Update. Graphпустогоподкласса показывает16
namespace-relateddependents, не16доказанныхruntimecaller. COM/WebViewmessages
DYNAMIC_RUNTIME.

Native Excel additional obligations дляGanttиline:

1. ОтдельнаяWorkbook.Open/New→nativeNewChart→выборGantt/line→actualuniqueEditor.
   IntegrationPPPASSнеаттестуетExcelconfiguration/selectedsheet/Exceladapter.
2. NativeSaveChart→ExcelController.Upsert/PasteChart298→existingChart.Update
   либоAddNewChart358→WorkbookChartsService.Create→ChartShapeFactory.Create.
   ExcelмодельхранитсяShape.Title, previewFill.UserPicture; данныенаsheetdrawing,
   неPPTXshape и неR7OLE. НезависимыйOOXMLoracle — xl/drawings/*.xmltitle,
   relationships и сохранённаяWorkbook/Saved state.
3. Saveworkbook→полныйвыходсвоегоExcel→новыйPID→reopen→nativeEdit. Проверить
   Ganttfrom/to/visibility/defaults иlinetype/seriesvalues/legendstyle, фактический
   render/редактируемость, не толькоTitleJSON.
4. ПриactiveSheetA/BиWorkbookA/Bобновлениепопадаетвнужныйowner. Excelcontroller
   используетActiveWorkbook/ActiveSheet: это riskboundary; сохранитьвAнеB.
5. ExcelcheckboxpastePP дополнительно вызываетCopyToPowerPoint приAddNewChart;
   checkboxoff/on — разныеветви, дляisolatedExcelвыключитьявно и записать. Нельзя
   принятьавтокопиюPPзауспешнуюзаписьExcel. Принесохранённойкниге+checkboxon
   OpenEditorпоказываетconfirmation; Cancelнеоткрываетредактор/непишетобъект.
6. Excel_UpdateSelectedChart отличаетсяотPP_UpdateChartsWithLinks; local/current
   иexternalfile links/epochпроверяютсяотдельно, интеграционный0linksguardихисключает.

Регистрацияcoretype и sharedmenus доказываютархитектурнуюдоступность, а не
ExcelruntimePASS. Gantt/lineсозданиенужноаттестоватьnative; Table отдельно:
PPимеетOpenTableChartEditorbutton, Excelentryне найден, desktopchooserисключает
Tableпри!IS_EMBED, хотяregistryподдерживаетзагрузкуexistingTable.
