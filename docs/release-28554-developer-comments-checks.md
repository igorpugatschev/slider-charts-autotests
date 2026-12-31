# Проверки замечаний разработчиков к релизу 28554

## Текущий срез 14.10.2026

Этот раздел имеет приоритет над историческими результатами 09.10 ниже.
Новый source basis: core `36c00b5c63e02a6f6a188bb069a2471e722a4423`, desktop
`2855c8374574c6d5cff44056a25d521ee457d851`. Установленный config плагина
проверен readonly: **12.0.0-rc.1**. Payload→source commit UNKNOWN:
идентификация версии не означает доказанного соответствия бинарника source feed.
[Контекст и новые решения](../../slider-charts-control-plane/docs/slider-diagram-autotests/task-28554-update-2026-10-14.md),
[числовой research gate](../../slider-charts-control-plane/docs/slider-diagram-autotests/retest-numeric-research-2026-10-14.md).

Канонический [отчёт текущего ретеста](../../slider-charts-control-plane/docs/slider-diagram-autotests/release-28554-retest-2026-10-14.md)
содержит точные receipts и ограничения. Установка Windows пакета12.0.0-rc.1
прошла exit0, подтверждены203файла/config version; полный installer qualification
не заявляется. GUI выполняет только основной агент последовательно.

| Направление | Результат14.10 и граница |
| --- | --- |
| Девять прежних неисправностей | **9 PASS**: LINE-002, GANTT-001, BAR-024, BAR-031, DATE-001/002, CF-001/002/003; native действия, соседние контроли и supporting save/restart в объёме канонического отчёта |
| DEV-01/04 | PASS: focus/placement/Alt и relative/absolute/scalar copy/paste, overlays/recovery, save/restart |
| DEV-02 | Первичное исправление PASS: cell ribbon/manager/editor, change/no-change/save/restart. Slide refresh также получает11/21/31; новый durable дефект выделен отдельно |
| DEV-03 | Primary linewidth PASS: baseline3.333/2.215/3.382→refresh3.327/2.372/3.360→editor3.327/2.362/3.360, bounds≤1px. Extra persistence semantic no-op остаётся INCONCLUSIVE, не новый баг |
| DEV-05/06/07 CF | **20/20 PASS** в принятом объёме:12preview+8DEV06. Numeric/quoted/text, листы/recovery/оригиналы и native reopen/save/restart. Boolean/computed цвета диагностические, полная поддержка не заявляется |
| Calendar1900/1904 | PASS: serial0/1/59/60/61, fractions/AMPM/quoted literal, точный disk/restart; финальный1904calendar повтор PASS |
| Cancel file1042044 | PASS: настоящий системный dialog Cancel/Escape, сразу доступны метки/меню, данные и links неизменны |
| REFRESH-SAVE-001 | **CONFIRMED_PRODUCT_DEFECT**: actual-import slide/bar/ribbon11/21/31, native CtrlS оставляет disk10/20/30 при modified/canSave=false. Отдельный native CtrlM включает dirty; следующий Save записывает11/21/31 — positive control общего Save, не исправление refresh-only FAIL |
| TEXT-HEIGHT-001 | FAIL подтверждён отдельным native GUI: три Enter/четыре literal строки → дополнительные пустые строки, mixed plain6/rich8 и uniform rich6; HTML leading1 vs canvas1.2, exact SDK=disk. Evidence1791977605286. Пять native автосценариев всё ещё TESTABILITY_GAP; их opening ошибки не подменяют ручной verdict |

[REFRESH-SAVE-001: ручное воспроизведение и evidence](../../slider-charts-control-plane/docs/slider-diagram-autotests/BUG-R7-REFRESH-SAVE-001-ribbon-update-not-dirty.md),
[source/save исследование](../../slider-charts-control-plane/docs/slider-diagram-autotests/retest-refresh-save-research-2026-10-14.md),
[TEXT research и qualification](../../slider-charts-control-plane/docs/slider-diagram-autotests/multiline-label-editor-height-research-2026-10-14.md).
Manual prefix1791971951266 содержит до/после CtrlS, отдельный CtrlM и positive
Save snapshots; helper закрыл собственную сессию exit0. Предупреждение регистрации
пользователь разрешил закрыть и продолжить; причинность лицензии не доказана,
ENVIRONMENT_BLOCKED не применяется. Конвертер принят пользователем; прежние
исключённые MIGRATION/FONT не переоткрываются этим срезом. Mac установка вне
данного Windows этапа. В Bitrix ничего не отправляется.

| Дополнение | Проверяемый путь и граница | Статус документационного среза |
| --- | --- | --- |
| [excel-1900-compatibility-release.spec.ts](../tests/r7-desktop/excel-1900-compatibility-release.spec.ts) |4 случая calendar/fractions × 1900/1904; serial 0/1/59/60/61, weekday, fractions/AMPM, quoted literal, General-1, XML/SHA; native host Save и точная OLE/restart | PASS после финального1904calendar повтора; evidence final-cf-calendar-table.json |
| [refresh-imported-link-durability-release.spec.ts](../tests/r7-desktop/refresh-imported-link-durability-release.spec.ts) | Настоящий XLSX import создаёт product dataLink, затем native ribbon refresh 10/20/30→11/21/31, host Save, точная disk OLE и restart | Refresh PASS, durable FAIL; ручной actual-import контроль подтвердил REFRESH-SAVE-001, а не только прежний fixture link API |

Excel1900 — намеренная совместимость по сообщению 1043154: 00.01.1900,
сдвиг weekday и 29.02.1900 не являются автоматически найденными багами.
Золотые ожидаемые значения не вычисляются вызовом продуктового formatter/SSF.
1904 нормализует только даты, General контроль должен остаться неизменным.
В ранней попытке 1904 calendar raw/display корректны, но SDK save gate увидел
несколько OLE/слайдов. Добавлены baseline 1 slide / 0 OLE и снимки SDK до/после create/Save;
лишние объекты не удалялись, count/model expected не ослаблены. Причина раннего
отказа UNKNOWN; финальный повтор завершён PASS и имеет приоритет над ним.

### Слои и происхождение baseline

Оба новых файла — **hybrid integration с native business действиями и supporting
persistence**, а не чистый E2E. Создание графика, исходной матрицы, передача пути
XLSX в preview и отдельные выборы/чтения — fixture/integration seams. Native Save,
лента и проверка диска не превращают API подготовку/файловый picker в проверенный GUI.
В imported-link spec dataLinks вручную не создаются: baseline формирует настоящий
продуктовый импорт и подтверждает записанную OLE до изменения источника.
OS picker остаётся NOT_ATTESTED. Аналогично существующие формульные/date/CF specs
имеют собственные integration seams; их supporting restart не следует называть
полностью пользовательским E2E путём.

### CF inventory и актуальный contract

Текущий developer-cf-comments-release.spec.ts содержит **20 cases**:
12 preview variants из cfVariants плюс 8 DEV06 случаев (4 operand ×2 позиции).
В прежних выборочных receipts12 preview + 4 native давали 16 выполнений;
это число исполненных cases, а не полная текущая inventory и не 20 обязательных
поддерживаемых CF функций. Перечень cases не является результатом тестов.

По ответам 1042702/1042956 и дальнейшему обсуждению сложные/string/boolean/formula
CF не становятся обязательными только из-за расхождения с Excel. Для unsupported
ветвей нужны безопасный fallback, понятное предупреждение при согласованном UX,
сохранность обычных данных и независимых листов; точный финальный warning UX UNKNOWN.
Старые сравнения цвета всех unsupported operands — историческое characterization,
а не самостоятельный новый FAIL этой сборки. Supported numeric/negative правила,
приоритеты и reset проверяются независимо от unsupported fallback. Excel oracle
readonly и SHA относятся только к своему точному XLSX; их наличие не расширяет
утверждённую область поддержки.

### Точечные повторные запуски из charts-autotests

Установить переменные перед нужной серией; один worker, без повторов, только
в свободной общей GUI lane. Имена JSON ниже — для нового самостоятельного запуска:

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
$env:PLAYWRIGHT_JSON_OUTPUT_NAME='artifacts/retest-excel1900-20261014.json'
npx playwright test --project=r7-desktop tests/r7-desktop/excel-1900-compatibility-release.spec.ts --grep 'Excel1900:' --workers=1 --retries=0 --reporter=list,json
$env:PLAYWRIGHT_JSON_OUTPUT_NAME='artifacts/retest-imported-link-durable-20261014.json'
npx playwright test --project=r7-desktop tests/r7-desktop/refresh-imported-link-durability-release.spec.ts --grep 'DEV02 imported-link:' --workers=1 --retries=0 --reporter=list,json
```

Современные даты и известные формулы сохраняют прежние expected:

```powershell
npx playwright test --project=r7-desktop tests/r7-desktop/formula-entry-native-revalidation.spec.ts tests/r7-desktop/date-time-import-release.spec.ts --grep 'BAR-024|28142/28302:' --workers=1 --retries=0 --reporter=list,json
npx playwright test --project=r7-desktop tests/r7-desktop/developer-focus-formula-comments-release.spec.ts --grep 'DEV-04:' --workers=1 --retries=0 --reporter=list,json
npx playwright test --project=r7-desktop tests/r7-desktop/developer-cf-comments-release.spec.ts --grep 'DEV05/06/07: numeric,' --workers=1 --retries=0 --reporter=list,json
```

Map gate: прочитаны собственные FW codemap.json/lock, узлы r7-tests/r7-runtime/
fixtures. Новые specs используют существующие driver/config/inspector seams.
Карта 09.10 предшествует этим файлам; root выполнит собственный генератор карты
после окончательной документации. Здесь карта, package и PROJECT_STATUS не меняются.

## Исторический срез 09.10.2026

Результаты этого исторического раздела относятся к предыдущему payload11.0.1
и не являются вердиктом установленного12.0.0-rc.1. Текущий срез14.10 выше
имеет приоритет. Отдельный TEXT раздел14.10 в конце документа — новая задача,
а не часть исторического runtime итога.


Основная задача — 28554 «Диаграммы. Релиз 12.0.0», Р‑7 Windows.
[Канонический отчёт выполнения](../../slider-charts-control-plane/docs/slider-diagram-autotests/developer-comments-execution-2026-10-09.md)
обновляется по runtime receipts и имеет приоритет при завершении текущих серий.
В Bitrix агент ничего не публикует. Конвертер закрыт пользователем, установка
на Mac находится у пользователя, внедрённые шрифты не обязательны для этого релиза.

Basis: core `9d4c1204016dbae3cdc1c1fbd6e2cf1ee772d017`, desktop
`b3ad513d45a6eca8676d56affa06e5a3b46ea56a`, Р‑7 2025.4.1.1604/plugin11.0.1.
Payload→source commit UNKNOWN. Source feeds используются только для анализа.
Новые замечания не заменяют прежние девять подтверждённых неисправностей.

## Три runtime specs: исторический результат09.10

Все семь первичных сценариев выполнены: **5 FAIL / 2 PASS**. Дополнительный
DEV-02 editor-control также PASS afterRefresh/noChange/restart 11/21/31.
Общие проверки завершены; Git-фиксацию выполняет основной агент.

| Spec | Сценарии и слой | Результат на момент записи |
| --- | --- | --- |
| [developer-focus-formula-comments-release.spec.ts](../tests/r7-desktop/developer-focus-formula-comments-release.spec.ts) | DEV01 UI: placement focus/hover/Alt/cancel/apply; DEV04 UI: relative/absolute/scalar Ctrl+C/V и dependency overlays; supporting persistence | DEV01 PASS; DEV04 FAIL: две dependency overlays после paste/Esc, при корректных формулах и числах. Scalar PASS |
| [developer-refresh-comments-release.spec.ts](../tests/r7-desktop/developer-refresh-comments-release.spec.ts) | DEV02 E2E: Р‑7 Таблицы ribbon/manager/editor и Презентации control; DEV03 E2E: внешний populated→empty→restored и exact1041784 очистка встроенных A1:D2 | DEV02 FAIL ribbon/manager; editor-control PASS после обновления, повтора и restart 11/21/31. DEV03 FAIL canonical3 → тонкая линия → editor Save восстанавливает; дополнительный disk gate INCONCLUSIVE |
| [developer-cf-comments-release.spec.ts](../tests/r7-desktop/developer-cf-comments-release.spec.ts) | DEV05/07 integration: типы CF и загрузка XLSX preview; DEV06 E2E: native открытие двух слайдов, проблемный первый/второй OLE, save/restart | DEV05/07 FAIL; DEV06 все четыре numeric/original-rules × первый/второй слайд PASS native open/save/restart, 0 ошибок открытия/UI |

DEV05: оригинальный `test_ruls.xlsx` D9 — серый [128,128,128] вместо оранжевого
[233,113,50] Excel. Quoted operand «0.5» в priority1 ошибочно стал numeric0.5;
синтетические numeric/quoted-numeric случаи независимо показывают смешение типов
числовой и текстовой ячейки. C8/D8 оригинала и независимое E2 — позитивные контроли.

DEV07: synthetic forward/missing обрывают загрузку после Sheet1; последующие
Sheet2/Sheet3 не загружены. Backward/self/literal сохраняют все именованные листы
и E2 GREEN. В оригинальном `rule_cell_ref.xlsx` оба листа загружены, но исчезает
x14 правило C4: белый вместо оранжевого. Не объединять эти симптомы утверждением
о доказанной единой причине либо падении всего приложения.

Boolean/computed CF: расхождение с Excel наблюдается, но обязательность поддержки
operands UNKNOWN. Не считать отдельными обязательными багами без установленного
контракта. Quoted-text без совпадающего «abc» проверяет только отсутствие ложной
заливки, а не полноту поддержки текстового условия.

## Граница подготовки и проверяемых действий

Fixture API допустим до baseline: создание исходного графика/матрицы, передача
пути XLSX в preview, размещение диапазона для CF и чтение evidence. Эти seams
указаны в JSON scope; они не выдаются за автоматизацию файлового диалога.
DEV06 дополнительно проверяет typed serialized operands в подготовленных OLE,
потому что дефект импорта иначе может удалить предусловие первого слайда.
Прямое исправление fixture модели до baseline явно отмечено FIXTURE_ONLY;
оно не доказывает исправление настоящего импорта.

Проверяемые business действия выполняются native CDP Input: фокус/hover/Alt,
ввод, Ctrl+C/V, лента/менеджер/обновление редактора, navigation/doubleclick OLE.
DEV01 placement — canvas Luckysheet в режиме move: проверяется принадлежность
фокуса TABLE wrapper, а не edit getRange. DEV04 обычный editor проверяет exact
selected row/column перед вводом. Родительские iframe hit checks и масштабы
проверяются; отсутствующая цель даёт TEST_PRECONDITION_FAILED/TESTABILITY_GAP.
Сохранение DEV01/04 подтверждает native host Ctrl+S, mtime и полную OLE модель
на диске; supporting повторное открытие редактора использует существующий SDK seam.

## Пять техник и достаточность покрытия

| Контур | Классы эквивалентности | Домен | Границы | Позитивные проверки | Негативные проверки |
| --- | --- | --- | --- | --- | --- |
| DEV01 | cell/header focus | focus × hover × placement open/closed | первый/повторный Alt, keydown/up, cancel/apply | данные10/20/30 и restart | основной chart menu не появляется, отмена сохраняет данные |
| DEV04 | scalar/relative/absolute | selection/copy/edit × source/destination | Enter→paste→Esc→новое edit→restart | 30→5 и30→30, dependency overlay в настоящем edit | лишние overlays вне edit, неизменность source |
| DEV02/03 | cell/slide, route, populated/empty/restored | host × route × источник × сохранённый стиль | первое/повторное обновление, пустые/восстановленные данные | числовое изменение, no-change, editor control | отсутствующий источник/recovery, сохранность толщины/соседей |
| DEV05 | numeric/string/boolean/computed operand и тип ячейки | operand × input type × preview/source | .4999/.5/.5001, blank | E2GREEN, оригинальные C8/D8, hash/oracle | ложная заливка и потеря типа |
| DEV06/07 | literal/self/backward/forward/missing; typed OLE | порядок листов/слайдов × operand × loader/open | первый/второй слайд, последующий независимый лист | backward/self/literal, два OLE, sentinel12345 | invalid-reference fallback, отсутствие потери независимых листов |

Primary layer задан отдельно для каждой группы; persistence и raster —
дополнительные evidence dimensions. Число tests не доказывает достаточность:
DEV02 editor-control завершён PASS. DEV03 primary raster
расхождение подтверждено; дополнительный полный disk/restart gate INCONCLUSIVE
и не является новым багом сохранения. DEV06 четыре случая завершены PASS; для DEV05 остаётся
отдельный риск цвета конечной диаграммы/rebind, для DEV07 — mutation ссылки.
Подтверждены только фактически выполненные строки и пользовательское расхождение.

## Независимый Excel oracle и artifacts

`artifacts/developer-cf-fixtures/<variant>.xlsx.oracle.json` содержит
sourceSha256, source cell value и фактический Excel COM DisplayFormat RGB.
Excel открывает исходник readonly с отключёнными macros; файл не пересохраняется.
Перед сравнениями spec проверяет соответствие SHA256 именно тестируемому XLSX.
После изменения DXF/данных старый sidecar недействителен и получается заново.
Значения numeric0.5 и string«0.5» независимо сверены; диаграммный parser не oracle.

Runtime JSON/screenshots/traces и бинарные PPTX/XLSX остаются в ignored artifacts.
Проверяемые receipts этого этапа:

- `developer-DEV01-1791535322310.json` — окончательный DEV01 PASS;
- `release-28554-developer-focus-formula-final-20261009.json` — DEV04 и controls;
- `release-28554-developer-cf-preview-final-20261009.json` — 12 preview cases,
  4 PASS / 8 FAIL; классификация boolean/computed требует contract;
- variant receipts1791534836768–1791535171753 и hash-bound Excel sidecars;
- DEV02 editor `developer-refresh-cell-editor-change-1791540858324.json`: complete,
  afterRefresh/noChange/restart 11/21/31;
- DEV02 ribbon `developer-refresh-cell-ribbon-change-1791536448503.json`, manager
  `developer-refresh-cell-manager-change-1791537748117.json` — прежние значения/restart;
- DEV03 `developer-refresh-slide-ribbon-embedded-empty-1791539241353.json`: default3,
  baseline coverage 3.33/2.22/3.38 → после ленты 0.28/0.22/0.27 → editor 3.33/2.36/3.36,
  bounds отличаются не более 1 px. Дополнительный disk gate INCONCLUSIVE;
- DEV06 `release-28554-developer-two-slides-numeric-final2-20261009.json` (1 PASS)
  и `release-28554-developer-two-slides-original-final-20261009.json` (3 PASS).

Скрытый безымянный defaultSheet — служебный placeholder. Старые synthetic DXF
с одним fgColor не прошли Excel positive control и исключены из evidence;
актуальные fixtures используют подтверждённые fgColor+bgColor. Exception без
пользовательского расхождения не добавляет самостоятельный bug.

## Команды из корня charts-autotests

Закрыть другие автоматизированные GUI серии перед запуском. Установить:

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
```

DEV01 отдельно и DEV04:

```powershell
npx playwright test --project=r7-desktop tests/r7-desktop/developer-focus-formula-comments-release.spec.ts --grep 'DEV-01:' --workers=1 --retries=0 --reporter=list,json
npx playwright test --project=r7-desktop tests/r7-desktop/developer-focus-formula-comments-release.spec.ts --grep 'DEV-04:' --workers=1 --retries=0 --reporter=list,json
```

Preview DEV05/07 и отдельный native DEV06:

```powershell
npx playwright test --project=r7-desktop tests/r7-desktop/developer-cf-comments-release.spec.ts --grep 'DEV05/06/07:' --workers=1 --retries=0 --reporter=list,json
npx playwright test --project=r7-desktop tests/r7-desktop/developer-cf-comments-release.spec.ts --grep 'DEV06:' --workers=1 --retries=0 --reporter=list,json
```

DEV02/03:

```powershell
npx playwright test --project=r7-desktop tests/r7-desktop/developer-refresh-comments-release.spec.ts --workers=1 --retries=0 --reporter=list,json
```

Перед CF запуском должны существовать fixtures созданные
`tests/r7-desktop/developer-cf-fixtures.ts:createDeveloperCfFixture` и актуальные
readonly Excel oracles. Spec не заменяет отсутствующий oracle исходниками продукта.
Для сохранения отдельного JSON reporter receipt задать
`PLAYWRIGHT_JSON_OUTPUT_NAME` именем текущей серии внутри artifacts.

## Проверки producer и generated JavaScript

OPC producer `tests/r7-desktop/developer-cf-two-slides.py` проверен четырьмя
unit cases. Python `-B` предотвращает создание cache файлов:

```powershell
C:/home/qa/slider/slider-charts-control-plane/.venv/Scripts/python.exe -B tests/unit/developer-cf-two-slides.test.py
```

`developer-cf-evaluate-syntax.spec.ts` извлекает реальные generated expressions
из CF spec, подставляет fixture substitutions и компилирует Node vm.Script.
Это syntax gate, а не UI выполнение и не доказательство поведения продукта.
Проверены четыре generated expressions, 4/4 PASS:

```powershell
npx playwright test --project=unit tests/unit/developer-cf-evaluate-syntax.spec.ts --workers=1
```

Source research и полный test basis находятся в CP документах
[focus/formula](../../slider-charts-control-plane/docs/slider-diagram-autotests/developer-focus-formula-runtime-research-2026-10-09.md),
[CF](../../slider-charts-control-plane/docs/slider-diagram-autotests/developer-cf-runtime-research-2026-10-09.md)
и [сценариях](../../slider-charts-control-plane/docs/slider-diagram-autotests/developer-comments-test-scenarios-2026-10-09.md).

## Общие gates завершённого этапа

Typecheck PASS; scoped lint `npm run lint -- --ignore-pattern 'artifacts/**'`
PASS. Raw lint упал только на двух generated TS ignored artifacts; рабочие
source/tests прошли указанную scoped проверку. Полный unit 461/461 PASS;
Python -B producer 4/4 PASS с ожидаемым duplicate-fixture warning; generated
syntax 4/4 PASS. PowerShell helper parse PASS, семь readonly Excel COM oracles
получены без изменения SHA исходников. CP codemap --check PASS; FW generated
14 nodes / 19 edges / 34 flows, две map unit проверки PASS. Hook PASS с ожидаемыми
WARN detached source HEAD и dirty рабочего дерева. Source SocratiCode GREEN;
FW embedding catch-up ещё active, полная индексация FW не заявляется.
Штатные watchers не останавливать. Git-фиксацию завершает основной агент.

Для рабочего source/tests используется команда, которая прошла PASS:

```powershell
npm run lint -- --ignore-pattern 'artifacts/**'
```

Следующие проверки:

1. После исправленного установленного пакета уточнить version/hash/source mapping,
   выполнить delta/impact, focused bugs, соседние классы, границы/обратные
   переходы и save/restart.
2. Дополнительный DEV-03 полный disk/restart оставить INCONCLUSIVE до отдельной
   проверки; основной raster дефект подтверждён, новый баг сохранения не объявлен.
3. Получить клиентский test basis 28484 и отдельно проверить GUI heartbeat 28536;
   их BLOCKED/INCONCLUSIVE не закрыты текущим ретестом.


## TEXT-HEIGHT-001 — текущая подготовка и qualification14.10

Сообщение разработчика: редактор ниже многострочной метки при второй строке
на 2 pt меньше, различие остаётся после унификации. Первоначальный статус
DEVELOPER_REPORTED/NOT_REPRODUCED заменён ручным FAIL в текущем срезе выше.
Точный subtype исходной метки UNKNOWN. Подготовлены5native сценариев;
попытки runtime qualification завершились TESTABILITY_GAP/TEST_PRECONDITION,
а не независимым подтверждением height FAIL. Регистрационное предупреждение не считается
блокировкой: пользователь разрешил продолжить; причинность UNKNOWN.

Spec: [multiline-label-editor-height-release.spec.ts](../tests/r7-desktop/multiline-label-editor-height-release.spec.ts).
Область: четыре bar segment label контроля — 2 строки20/20,20/18,18/20 и
3 строки20/18/20 — плюс пятый targeted4line proxy, описанный ниже.
Текст, выделение и размеры меняются native; проверяются видимость glyphs,
overflow, построчные размеры, эквивалентность fresh uniform после истории,
закрытие/открытие редактора и native CtrlS/disk OLE/restart.
До create обязательны native source path fixture + SDK1slide/0OLE; после
create — host0OLE и editor bar с id/datasets; после SaveChart — 1OLE. Чужой recovered content не удаляется, даёт TEST_PRECONDITION.
Разные bbox canvas/DOM сами по себе не дефект.

```powershell
npx playwright test tests/unit/multiline-label-evaluate-syntax.spec.ts --reporter=line
npx playwright test tests/r7-desktop/multiline-label-editor-height-release.spec.ts --workers=1 --reporter=line
```

Дешёвый template parse:1PASS; tsc/scoped ESLint PASS. Runtime не квалифицирован:
серия всех5случаев остановилась до открытия редактора. Отдельный uniform
receipt1791972901377 один раз прошёл initial edit/fresh20 visibility/size,
но остановился на повторном открытии после commit; следующий повтор также
TEST_PRECONDITION. Existing partial-label control закончился CDP timeout;
его отказ не доказывает height regression. Негативный вариант пустого
выделения пока описан в research, автоматизации нет.


Дополнительно подготовлен пятый targeted TEXT proxy по сообщению1043494
Никиты Мартюшова (14.10 16:02, chat39184, image file95610): четыре строки
296/eg/wegi/gi, protected numeric296 + template.after, подложка включена
(`hideBackground=false`). Размеры20/18/20/20 — synthetic proxy, actual размеры
скриншота UNKNOWN; stacked вид — inference. Четыре исходных контроля сохранены.
Пятый случай подготовлен и входил в неуспешную qualification5; утверждать,
что он просто ожидает первого запуска, неверно. Контроль видимости/истории не закрывает
сообщение о WYSIWYG межстрочной высоте; actual canvas diagnostics и normalized
text-block evidence добавлены отдельно без assertion равенства внешних bbox.

## TEXT-HEIGHT-001 — итог продолжения проверки

Ручной native verdict **FAIL**: четыре literal строки, три Enter без последнего,
mixed20/18 и uniform20 вводят лишние пустые строки при commit. Полная SDK модель
совпала с diskOLE после Save. [Баг-репорт, source и evidence](../../slider-charts-control-plane/docs/slider-diagram-autotests/BUG-TEXT-HEIGHT-001-multiline-label-editor-height.md).

Новый [integration spec](../tests/r7-desktop/multiline-label-layout-integration-release.spec.ts)
изолирует leading от DIV/BR ошибки. Чистые4строки HHHH, pt→px, fixture selection
и настоящий EditLabelTemplateOption.action установленного payload; programmatic
opening НЕ аттестует native click. Canvas raster bands сравниваются с DOM Range
gaps одинаковых glyphs/размеров, допуск1CSSpx. Plain PASS≤0.657px;
richuniform и richmixed FAIL5.347552px. Итог `text-height-layout-integration-qualified.json`:
**1 PASS / 2 FAIL**, без SDK readiness/precondition ошибок. Обе FAIL — один баг.

Первоначальный SDK read до loadComplete исправлен строгим polling native path,
1slide0OLE. Native5сценариев не полностью квалифицированы; эксперименты
singleclick/pressack не внесены. Исправлен size-selector, ошибочно требовавший
число вместо допустимого «Различные шрифты». Не ставить xfail и не ослаблять
допуск ради зелёного результата неисправного пакета.

Команда отдельной серии:

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
$env:SLIDER_R7_STARTUP_TIMEOUT_MS='60000'
$env:PLAYWRIGHT_JSON_OUTPUT_NAME='artifacts/text-height-layout-integration-qualified.json'
npx playwright test --project=r7-desktop tests/r7-desktop/multiline-label-layout-integration-release.spec.ts --workers=1 --retries=0 --reporter=list,json
```

Generated JS обоих TEXT spec проверяется unit syntax gate (2 PASS); это не
замена runtime. После исправления проверить также сохранность намеренных пустых
строк и protected-value ветвь.
