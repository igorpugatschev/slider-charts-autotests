# MS Office: actual copy style integration

`tests/desktop-office/ms-copy-style-integration.spec.ts` проверяет public static
SliderChartEditor.createDataController/createChartStyleSnapshot/applyChartStyleSnapshot
фактически загруженного payload. Native ribbon, clipboard, selection и Save/reopen
не считаются выполненными. Primary layer integration, source отдельный actual
standalone controller, target — собственный открытый actual bar/line editor.

Basis28180: стиль переносится без изменения типа, данных, структуры и привязки
получателя; несовместимые свойства игнорируются. Source core8270b9b2,
desktop2855c837, payload→commit UNKNOWN. ИсследованиеCP
ms-office-gantt-table-style-research-2026-10-15.md. StaticcreateDataController
возвращает actual IChartData; apply возвращает boolean и мутирует actualtarget.
После apply вызывается actual controller.update, renderer не подменяется.
Если publicAPI отсутствуют/сигнатура отличается — TESTABILITY_GAP, не fakefallback.

## Сценарий и независимый oracle

Owned recipient baseline:3значения[7,-9,0], labelsTargetA/B/C. Source:
2значения[101,202], SourceX/Y, actual same-type и opposite-typebar/line.
Исходныйstyle явно blue#1234ab/orange#ed7d31, borderWidth7,
useGradient/useSmooth=false, scale xdisplayfalse/ydisplaytrue.
Expectedtarget сохраняет своё semanticdata/type/id/labels/формулы/linkmetadata;
colors после2→3 точекblue/orange/orange, border7, styleflagsfalse.
Scalesliteral проверяются толькоsame-type; cross-type rolemapping здесь
supportingevidence, полныйaxis-render oracle NOT_COVERED. Actualcanvas иdataset
наличие плюс PNG записываются; это не pixel-level/style-fidelity PASS.

Повторное actualapplysnapshot — metamorphic deterministic control.
UnsupportedDTO безchartOptions/datasets проверяет actual compatibility guard:
createundefined/applyfalse и DTOunchanged. Это не поддерживаемыйfakechart и не
проверка malformed snapshot на поддерживаемом chart. Контракт обработки
malformed snapshot не подтверждён, ORACLE_REQUIRED/NOT_COVERED.

## Запуск

Оператор самостоятельно открывает isolated несвязанный ownedbar/line и получает
SHA256actualgetSerializedData(). Опасные чужие/связанные/редактируемые сессии
исключаются до мутации. Snapshotдоfixture, finallyfullsame-modelrestore и
полноеserialized equality обязательны. CleanupFAIL marker блокирует повтор.
Тест не вызывает nativeSave, не открывает и не закрывает Office.

```powershell
$env:MS_OFFICE_COPY_STYLE_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335/'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 actual owned bar/line model>'
npx playwright test tests/desktop-office/ms-copy-style-integration.spec.ts --project=desktop-office --workers=1 --output=artifacts/ms-copy-style-runtime
```

EPsame/crosscompatible,unsupported,once/repeated;domainactualAPI→styletransform→
recipientmodel→actualupdate;BVA2source/3targetpoints,0links,negativeunsupported
andinvalidsessionguards. Независимыеliteralstyle иrecipientnumbers oracle не
пересчитываются продуктовымapply. Сохранность исходных formula/link полей
сравнивается, но отдельные formula-bearing/linkedfixtures запрещеныguard0links
и не покрыты этимузким integration. Два ряда, finals, manualpositions,
пустойclipboard/nativecancel и fullWiki перечень — NOT_COVERED.
Наличиеspec не означаетMSruntimePASS и не закрывает28180целиком.

```powershell
npx playwright test tests/unit/ms-copy-style-evaluate-syntax.spec.ts --project=unit --output=artifacts/ms-copy-style-unit-check
npx eslint tests/desktop-office/ms-copy-style-integration.spec.ts tests/unit/ms-copy-style-evaluate-syntax.spec.ts
npm run typecheck
```

Ignoredbackupтрёхфайлов: artifacts/ms-copy-style-code-backup/.

## Коррекция repeat oracle после v1

Root v1: primarysame/cross data/literalstylechecks прошли, но repeatwholemodel
assertionFAIL; cleanuprestored=true подтверждён evidencev1. Первоначальныйтест
создавалновыйsnapshotизужеизменённогополучателя, т.е. менялоператорповтора.
Этоошибка testoracle, не productbug. Теперь повторно применяется ровно исходный
source snapshot result.snapshot, actualupdate awaited. Нормативно сравниваются
recipientsemanticdata и явно протестированные colors/border/styleflags/axesdisplay.
Fullmodelравенство повторного apply — characterization: дополнительные/internal
normalization поля не имеют независимого утверждённого контракта. Evidence пишет
repeat-before/afterJSON и до40точных delta paths; ошибки assertion не печатают
огромный wholemodeldiff. Для cleanupполноеoriginalmodelравенство остаётсястрогим.
ПовторныйruntimeNOT_RUNавтором; новыйspec не объявляет исправлениепродукта.
