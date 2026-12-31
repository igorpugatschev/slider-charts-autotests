# MS Office — переносимый CF batch29 и facade integration

## Объём и evidence

Релиз28554, Windows MS PowerPoint и Excel исследуются раздельно. Базис: core8270b9b2/desktop2855c837; установленный MSI14.10.2026 12.0.0, runtime12.0.0-rc.1, Office16.0.20430.20146. Payload→sourcecommit UNKNOWN. Родительский native этап выполнил исходный Python-fixture отдельно на PP/Excel: импорт→filefill→nativeSave→полный restart→editorreopen, все29цветов и87пикселей на каждой платформе. Ignored evidence: `artifacts/ms-{pp,excel}-cf-batch-native-{applied,reopened}.json/png`. Это результаты родительского native этапа, **не запуск нового TSгенератора или нового spec**.

Новый `tests/desktop-office/ms-cf-batch-integration.spec.ts` — facade integration уже импортированной собственной диаграммы без явных команд изменения данных. `getSerializedData()` синхронизирует LS caches в модель, поэтому это не буквально чистое чтение. В evidence сохраняются directmodel до/после каждого facade snapshot и cacheSyncObserved. Контракт ограничен стабильностью сериализации открытой сессии; он не доказывает nativeRibbon, CtrlS, dirty state или запись на диск. Он не вызывает файловый preview, placement, restore, hostSave, native UI, не создаёт и не подменяет renderer. Переиспользуется только транспорт CdpClient из src/r7. Existing12-case suite не менялся.

## Research gate

SocratiCode health OK; coreGREEN3709chunks, граф1189/4373, watcheractive. Linked search conditional formatting/duplicateValues/relative reference нашёл evaluator и numeric CFtests. Symbol+flow `parseWorkbookConditionalFormats`→parseDxfs/parseSheetConditionalFormats/parseCfRule; impactparser3потребителя: xlsxConditionalFormatting и2tests. Graph evaluator3imports/8importers, включая chartEditor/chartSpreadsheetController/spreadsheetLinkService. Публичный runtime seam — текущий actualfacade через prototype/queryObjects; чтение настоящего Chart.js canvas и context. Source eval не вызывается в expected. Exact-content native probe root подтвердил primarydatasetorigin.datasetIndex0&&!isSystem, geometry и3left-interior pixels. Это независимый visual oracle, storedcontexts только supporting evidence. Native host/COM events — DYNAMIC_RUNTIME.

Методология qa-test-design: EP valid/invalid, decisiontable, boundaryтройки, state/reset, testability и pyramid. Conflicts пуст. Домен — CFscope×priority×numericthreshold×row×host. Positive: match/scale/top/duplicate; negative: nomatch/notEqual/notBetween/outside; границы2/5/6±1, min/mid/maxscale. Литералы задаются отдельно от продукта, без копии evaluator. State reset3→2→3 подготовлен отдельным файлом; этот facade spec его НЕ выполняет.

## Файлы

- `src/fixtures/ms-cf-batch-fixture.ts`:29литеральных oracles, генерация baseline/source/reset XLSX иmanifest.
- `scripts/build-ms-cf-batch-fixtures.ts`: CLI с явным новым каталогом.
- `tests/unit/fixtures/ms-cf-batch-fixture.spec.ts`: exact29expected, OOXML/rules/styles/order, zeros, hash изащита live source от перезаписи.
- `src/desktop-office/ms-native-error-log.ts`: только чтение Application/Slider_AI во временном интервале теста.
- `tests/desktop-office/ms-cf-batch-integration.spec.ts`: opt-in model+87rasterassert, Runtime/EventLog health и quarantine.

## Генерация

```powershell
node --import tsx scripts/build-ms-cf-batch-fixtures.ts --output artifacts/ms-cf-batch-new-own-run
```

Каталог должен отсутствовать. Повторный запуск с существующим output завершается FAIL до записи файлов; даже пустой существующий каталог не переиспользуется. Нельзя указывать каталог текущего связанного source. Родительский каталог создаётся при необходимости. Никаких абсолютных machinepaths в коде/manifest нет; файлы именуются относительно каталога manifest.

ExcelJS создаёт значения/basefill, стандартный OOXML CF добавляется явно: его writer не поддерживает duplicateValues в типах/сериализации. Это обнаружил unit, ожидающий9CFblocks. NOTequal/NOTbetween также имеют неполные ExcelJSтипы; мы не маскируем это typecast. Dxfblue/red0/1 вставляются в schemaorder перед первымtableStyles/colors/extLst. Unit проверяет этот порядок и отсутствие CF в outsideT2:U2. Созданные пакеты — программные fixtures, **не nativeMicrosoftsave**. Их nativeвалидность/эквивалентность старому Pythonпакету до отдельного открытияNOT_RUN, даже если значения и правила совпадают.

Baseline/source byte-identical. Resetвариант меняет толькоB2:3→2; два нулевых ряда сохраняются. Manifest фиксирует SHA256 и29cell→expected. Исходные Pythonданные не перегенерируются и не изменяются. Внешние секреты и шрифты не нужны.

## Литеральные ожидаемые результаты

Base#123456, red#FF0000, blue#0000FF, green#00FF00. A1:AD4, лист«Данные»; CFряд2, ряды3/4 — настоящие числовые нули, чтобы незатронутые defaultseries не задавали большой stackbase.

| Группа | Значения | Expected |
| --- | --- | --- |
| no-match |>2:3/2/1 | red/base/base |
| not-equal |!=5:4/5/6 | red/base/red |
| not-between-low |outside[2,6]:1/2/3 | red/base/base |
| not-between-high |outside[2,6]:5/6/7 | base/base/red |
| reverse-priority |2/5/6, >2red раньше<6blue | blue/red/red |
| priority-extra-boundaries |1/3/7, <6blue раньше>2red | blue/blue/red |
| outside-scope |5/5, правила вне этихcell | base/base |
| color-scale |2/5/8, триfixedanchors | blue/green/red |
| top-one |2/5/8, top1 | base/base/red |
| duplicates |5/5/8 | red/red/base |

## Actual integration после native импорта

Оператор открывает собственную диаграмму, нативно импортирует source и включает filefill. Можно запускать сразу или после nativeSave/fullrestart/reopen — это два разных native receipt. Host указывается явно; spec сам не аттестует процесс Office, native PID/path записывает оператор. Для первого использования можно передать прежний Pythonmanifest: schema/cells совместимы и filehash проверяется. Это не даёт новых TSfixtures nativePASS.

```powershell
$env:MS_OFFICE_CF_BATCH_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CF_BATCH_HOST='powerpoint' # отдельный запуск excel
$env:MS_OFFICE_CF_BATCH_GUARD_DIR=(Join-Path (Get-Location) 'artifacts/ms-cf-session-guards')
$env:MS_OFFICE_CF_BATCH_MANIFEST=(Resolve-Path artifacts/ms-cf-remaining-20261015/manifest.json).Path
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 точной строки currentChartData.serialize() после квалификации собственной диаграммы>'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335/'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='<полный путь установленного MS ChartEditorWeb/editor.html>'
npx playwright test tests/desktop-office/ms-cf-batch-integration.spec.ts --project=desktop-office --workers=1 --retries=0 --output=artifacts/ms-cf-batch-pp-own-unique --reporter=line
```

Каждому запуску отдельный собственный output, поскольку Playwright очищает его в начале. Не использовать root test-results или каталог чужого прогона. Только process-localenv; после выполнения убрать заданные переменные. Без двухopt-in тестSKIP до чтенияmanifest/подключенияCDP.

Guard: exactinstalledfiletarget/единственныйeditor/локальныйendpoint/uniqueactualfacade/ownedmodelSHA/manifest29literaloracles/sourceSHA. До первого вызова getSerializedData выполняется отдельный Runtime.callFunctionOn, который возвращает только currentChartData.serialize() с проверкой uniquefacade. Его exactSHA обязан совпасть с операторским ownedSHA; mismatch останавливает case до cache-sync getter. Direct ownership snapshot сохраняется отдельно. Оператор вычисляет SHA точной directserialize после квалификации собственной диаграммы; если cache ещё не синхронизирован, legitimate mismatch — TEST_PRECONDITION, не продуктовый FAIL. Нужны3ряда, первый29точек, двадругих29нулей, однапривязка кsourceA1:AD4. Не предполагается физическийChartJSdataset0: выбирается uniquevisibleprimaryorigin0, system исключаются. Geometry ждёт750msстабильности. На каждойточке3pixels на20/25/30%width, серединаy↔base, с независимымиcanvasScaleX/Y. Малая/nonfinite/outofboundsgeometry даёт TEST_PRECONDITION сactual.json. Storedcolors сравниваются отдельно; дляPASS обязательны все87RGBApixels, альфа255. После повторной facadeсериализации modelSHA обязан оставаться прежним; возможная cacheсинхронизация явно записывается. Скриншот и geometry сохраняются.

Пассивный Runtime.exceptionThrown/console.error и read-only nativeEventLog проверяются с момента запуска. Новые ошибки/переполненныйeventbuffer → INCONCLUSIVE_NATIVE_ERROR, quarantine marker записывается в явно заданный MS_OFFICE_CF_BATCH_GUARD_DIR вне очищаемого Playwrightoutput. Поэтому он переживает смену/очистку output и запрещает повтор той же ownedSHA до решения оператора. Guardкаталог нельзя помещать внутрь Playwrightoutput; это проверяет отдельный unit. Это не подавляет callback, не изменяет обработчики и не «лечит» ранее найденный LSrace. Удалениеmarker не подтверждает восстановление; нужен rootосмотр и новаясобственная сессия. Если EventLog недоступен, нельзя считать healthPASS.

## Проверки и остаток

```powershell
npx playwright test tests/unit/fixtures/ms-cf-batch-fixture.spec.ts --project=unit --workers=1 --retries=0 --output=artifacts/ms-cf-batch-unit-own-unique --reporter=line
npm run typecheck
npx eslint src/fixtures/ms-cf-batch-fixture.ts scripts/build-ms-cf-batch-fixtures.ts tests/unit/fixtures/ms-cf-batch-fixture.spec.ts src/desktop-office/ms-native-error-log.ts tests/desktop-office/ms-cf-batch-integration.spec.ts
```

Не закрывает: nativepicker30stimeout, expressionCF/text-only/StopIfTrue/составныедиапазоны, actualrefresh3→2→3, liveCOM/clipboard, другиеcharttypes/roles. Базовый nativePASS29cases на обеихплатформах не заменяет эти исключения. Состояние моделей и pixels сравниваются независимо отР‑7.

## Саморевью перед handoff

Обнаружено и исправлено: прежнее описание «read-only» преувеличивало чистоту getSerializedData; теперь указана реальная facadecacheсинхронизация и записываются directдо/после. NativeSave/Ribbon/CtrlS не выводятся из modelhash. Старое размещение quarantine в Playwrightoutput делало его нестойким: runner очищает output перед следующим прогоном. Теперь нужен отдельный persistentown guardкаталог и строгий hash, guardпуть покрыт unit. Unit также сверяет полныйsheetXML baseline/reset с единственной заменойB2:3→2, не только массивзначений.

Родитель подтвердил native baseline29 и переход refresh3→2 на исходном Pythonfixture отдельно PP/Excel; back3 имеет отдельные diskreceipts, но здесь ему не приписывается полный повторный native reopen; текущий TSgenerator и новый integration spec ещё не выполнялись на Office. Новые байты не получают nativePASS автоматически. Эта ревизия не запускала GUI/CDP. EventLog глобален для ProviderSlider_AI: корреляция по времени не доказывает hostPID, поэтому любое новое событие — INCONCLUSIVE_NATIVE_ERROR, а не автоматический баг конкретной диаграммы. Старые события до начала probe, nativepicker/lifecycle, долгоживущие timers и здоровье до подключения этим тестом не аттестованы. Ownedhost/PID/sourcepath оператор фиксирует отдельно.

Дополнительное safetyreview: модель принадлежит оператору до любой потенциальной cache-sync операции. OwnedSHA проверяется отдельным directserialize до snapshotFacade; последующие facadehashguards сохраняются. Никакой нормализации или автоматического принятия cachemismatch нет.
