# Перенос CF проверок в TypeScript —20.10.2026

По новому прямому указанию пользователя основной исполняемый слой TS/JS.
Python развитие остановлено; исходные файлы пока сохранены для сверки и не
считаются обязательным runtime. Эта миграция не является полным Office E2E.

## Основа и связи

FW basis `59a52291`, ранее подтверждённые CF receipts и карточка28132 в составе
28554. Product evidence: core10385a28, desktop2855c837, старый installed
12.0.0-rc.1; это исторический basis, не доказательство новой сборки.
Существующие отчёты фиксируют inclusive/percent/custom-scale FAIL и ограничение
старого fg-only batch29. Новые книги требуют native Excel qualification.

SocratiCode health/status GREEN; graph на момент исследования старый (~402755s).
Поиск с includeLinked нашёл CF parser tests и существующие R7 tests; symbol
NativeOffice найден без callers. Поэтому полнота графа не предполагается:
exact-content verification подтверждает динамический импорт из scenario.py.
Карта codemap.json содержит ms-cf-python и отдельный ms-macos-python.
Новые рёбра для следующей генерации карты:
`ms-cf-fixtures.ts → ms-cf-batch-fixture.ts` (import двух существующих функций),
`ms-cf-fixtures.spec.ts → ms-cf-fixtures.ts` (import и вызовы).
Product algorithms здесь не меняются и не выполняются.
Context search: `NOT_APPLICABLE` — artifacts в FW не настроены; historical
basis проверен точечным чтением ранее найденных документов, без создания
новой конфигурации индекса.

Новый `src/desktop-office/ms-cf-fixtures.ts` создаёт extra12, edges20,
custom-scale и remaining29 асинхронно. Remaining29 использует прежний
`buildMsCfBatchFixtures` и `msCfBatchCells`: алгоритм правил не дублируется.
Обёртка добавляет fg+bg, сортирует ZIP entries, фиксирует ZIP timestamp/STORE,
возвращает SHA256 и manifest с прежними snake_case именами полей.
Ожидаемые цвета — литералы независимого native reference; код продукта не
используется для вычисления expected. Remaining29 сохраняет ограниченный basis.

Поток: имя сценария → независимый literal catalog → XLSX/CF rules → normalized
ZIP → atomic `wx` запись → manifest. Выход не перезаписывает существующий файл;
родительский каталог задаёт caller. Внутренние временные файлы batch29 изолированы
через mkdtemp; cleanup проверяет абсолютную область. Состояния: новый файл,
существующий файл, одновременные writers, невалидный каталог/extension/число.
Нули model-only; custom midpoint точный; соседние interpolated цвета и128/127
сохраняют quantization-review. Cross-sheet отсутствует до квалификации x14.

## Соответствие прежним22 unit cases

Обозначение EXISTING означает переиспользование имеющегося TS покрытия, а не
написание второго comparator. PARTIAL/GAP запрещают удалять соответствующий
Python basis как будто полная функциональная эквивалентность уже доказана.

| Python unit | TS соответствие | Статус |
| --- | --- | --- |
| fixtures/deterministic_all_catalogs_and_real_numeric_zeros | Новый async catalog test:4case, SHA, числа/нули, fg+bg, ExcelJS read | MIGRATED |
| fixtures/extra_inclusive_and_literal_oracle | Новый inclusive/strict test | MIGRATED |
| fixtures/custom_scale_padding_and_numeric_anchors | Новый custom-scale test | MIGRATED |
| fixtures/edges_native_literals_and_nonstandard_cases | Новый percent/ties/font-only test | MIGRATED |
| fixtures/no_overwrite_or_invalid_case | Новые race и invalid case tests | MIGRATED |
| fixtures/catalog_rejects_bool_string_and_nonfinite | Новый invalid input test | MIGRATED |
| oracle/pass_and_failure | ms-cf-snapshot-oracle.spec.ts stored/raster checks | EXISTING |
| oracle/guards | Existing comparator + artifact verifier actual source SHA/receipt SHA/unavailable source | MIGRATED |
| oracle/quantization | Точный FAIL и явный1LSB review уже есть | EXISTING |
| oracle/zero | Ноль с явным model-only и отказ raster уже есть | EXISTING |
| oracle/opc | Artifact verifier: identical mirrors, conflicting models, duplicate ZIP, PPTX/XLSX title | MIGRATED |
| scenario/prepare_creates_own_parent_and_refuses_second_run | prepare CLI parent/manifest/wx и no-overwrite test | MIGRATED |
| scenario/generated_case_basis_is_explicit_and_pinned | makeCfArtifactBasis exact ID/SHA/cells | MIGRATED |
| scenario/malformed_receipt_is_precondition_not_product_failure | TEST_PRECONDITION + NOT_PROVEN_BY_REPLAY, verify CLI metadata | MIGRATED |
| scenario/manifest_shape_mismatch_cannot_silently_drop_cells | Manifest strict lengths/types | MIGRATED |
| scenario/capture_module_does_not_import_or_connect_native_on_import | Pure installed-editor target guard и отсутствие GUI imports | MIGRATED_UNIT_ONLY |
| native/integer_property | Python pywin32 binding в TS не используется; добавлен pure ownership contract | CONTRACT_REPLACED; NATIVE_SEAM_NOT_RUN |
| native/zero_argument_method_called_once | То же | NOT_APPLICABLE_BINDING |
| native/signed_long_preserves_handle_bits | То же | NOT_APPLICABLE_BINDING |
| native/rejects_invalid_property_and_method_results | То же | NOT_APPLICABLE_BINDING |
| native/missing_property_is_precondition | То же | NOT_APPLICABLE_BINDING |
| native/dispatch_failure_preserves_cause | То же | NOT_APPLICABLE_BINDING |

Готовность Windows PID/start/FullName/native save/restart/Edit не следует из
этих unit. assertCfOwnership проверяет exact host/PID/start/document/chart ID,
unique и window PID, но supplied receipt не доказывает реальное чтение host.
Mac отдельный native adapter и его GUI остаются отдельным scope.
Не переносить R7 process backend в Office без подтверждения ownership.

## Запуск и результаты

Из корня репозитория:

```powershell
npx playwright test --project=unit tests/unit/ms-cf-fixtures.spec.ts tests/unit/desktop-office/ms-cf-snapshot-oracle.spec.ts --reporter=line --output=artifacts/ms-cf-ts-migration-20261020/test-results
npm run typecheck
npx eslint src/desktop-office/ms-cf-fixtures.ts tests/unit/ms-cf-fixtures.spec.ts
```

36/36 unit PASS (6новых+30существующих,6workers). После исправления lint
no-unsafe-finally новый набор повторно6/6 PASS. Typecheck PASS, targeted ESLint
PASS. NO_COLOR/FORCE_COLOR warning относится только к консоли runner.
Никаких Office/GUI/CDP действий. Новые документы NATIVE_NOT_RUN.
Имя файла `.spec.ts` выбрано по существующему Playwright unit testMatch.

Все4независимых каталога запускаются через Promise.allSettled с собственными
mkdtemp, каждый результат проверяется. Отдельный race test намеренно делит
один output и доказывает ровно одного победителя без изменения его bytes.
Независимые тесты runner выполняет параллельно; глобальный GUI фокус сюда
не вовлечён. Карты/commits выполняет основной агент после объединения.

## Дополнительный artifact verifier

`ms-cf-artifact-verifier.ts` переиспользует существующий compareSnapshot;
добавляет асинхронную проверку actual source SHA, строгий manifest adapter,
прямой raw receipt adapter, явный legacy offline и saved model comparison.
readCfSavedModel использует существующую fflate; pptx-inspector не расширяется,
так как его shape/OLE контракт отличается от поиска зеркал модели.
Duplicate ZIP parts проверяются filter callback до dictionary overwrite.
Размеры OPC ограничены; DTD, неоднозначные/повреждённые target models отклоняются.
XML извлечение узкое: JSON в attributes/text известных tags/slide/drawing parts;
это не универсальный XML validator и не доказательство unique native shape.

При prepare резервируется manifest через wx; неудачная генерация может оставить
пустой reserved manifest как диагностический partial artifact. Автоматического
удаления или перезаписи таких файлов нет: повторять в новом own output.
Новые source hashes отличаются от Python книг; прежнее evidence нельзя
проверять новым manifest. Legacy offline всегда NOT_PROVEN_BY_REPLAY.

```powershell
npx playwright test --project=unit tests/unit/ms-cf-artifact-verifier.spec.ts --reporter=line --output=artifacts/ms-cf-ts-migration-20261020/artifact-tests-final
npx tsx src/desktop-office/ms-cf-artifact-verifier.ts prepare --case extra12 --output artifacts/own-new-run/source.xlsx
npx tsx src/desktop-office/ms-cf-artifact-verifier.ts verify --manifest artifacts/own-new-run/source.manifest.json --source artifacts/own-new-run/source.xlsx --chart-id OWNED-ID --receipt artifacts/own-new-run/receipt.json --output artifacts/own-new-run/result.json
```

Verify CLI exit codes:0 PASS snapshot,1 FAIL,2 TEST_PRECONDITION,3 review;
output wx, без изменения source. Необязательные `--document PATH` и
`--legacy-offline true` имеют явный scope. Capture/reopen здесь отсутствуют.

Artifact verifier:12/12 unit PASS,6workers; npm typecheck и targeted ESLint
PASS. Дополнительно проверено отсутствие required saved fields: два отсутствия
не считаются MATCH. Шестнадцать переносимых Python unit cases имеют TS
соответствие; шесть pywin32 binding cases не требуют копирования Python COM
механизма. Вместо него pure contract покрывает ownership; native producer
остаётся незавершённой отдельной интеграцией. Ещё30existing comparator cases
и6fixture cases PASS указаны выше; это отдельные запуски, не единый E2E.

Следующий шаг: квалифицировать новые XLSX через native Excel и использовать
существующие Office lifecycle seams для полного ретеста с новыми версиями.
Механизмы pywin32 не копируются в TS; реальный native receipt producer, полный
restart/capture остаются NOT_RUN. Python пока сохранён как historical basis.

## Проверка карты и остаточные ограничения guards

Собственный `scripts/generate-codemap.ts` дополнен двумя module nodes и группой
unit tests. Каждое из пяти новых calls рёбер требует exact import и вызов
соответствующей функции; import сам по себе не считается call evidence.
Потоки prepare/replay разделены; GUI не приписывается artifact verifier.
Тройку карты генерирует основной агент после объединения. Навигация добавлена
в docs/README.md; Python/Mac узлы сохранены.

Code review: OPC part regex полностью ограничен ppt/tags/tagN.xml,
ppt/slides/slideN.xml и xl/drawings/drawingN.xml. Идентичные JSON зеркала
сравниваются по отсортированным ключам; duplicate ZIP определяется до overwrite.
Риск false precondition Windows регистра устранён с unit: sameCfLocalPath
нормализует drive-qualified Windows paths/slashes без учёта регистра;
POSIX/Mac paths сохраняют регистр. Это применяется к installed-editor target
и ownership document. Проверены позитивный Windows и отрицательный Mac case.
Контракт источника comparator остаётся exact observed source spelling.

## Read-only capture на TypeScript

`src/desktop-office/ms-cf-capture.ts` экспортирует captureMsCfSnapshot.
Это узкий TS эквивалент Python capture с существующим CdpClient и artifact
verifier; новый desktop framework не вводится. GUI активации, native import,
Save/restart, façade getSerializedData и setters не используются.

Basis проверки: SocratiCode health/status GREEN, graph444/1042 (323s);
linked search и точное чтение ignored read-ms-cf-direct.ts, Python capture и
существующего CdpClient. Направление source hash + target discovery независимо
через Promise.allSettled; один выбранный editor далее исследуется последовательно:
exact installed local file target → own loopback9335 websocket → prototype →
queryObjects → ровно один editor/own chart ID → direct serialize before/after
→ единственная visible primary origin0 → три различные непрозрачные внутренние
canvas probes → PNG → object-group release → отсоединение своего websocket.
Нулевые элементы требуют нулевой высоты и не получают raster probes.

До подключения нужны guiSlotOwned=true, exact chart/source/basis SHA и новый
absolute JSON output. Флаг не заменяет реальное согласование Windows слота.
Source SHA проверяется до и после capture; verifier повторяет artifact gates.
JSON/PNG резервируются wx и записываются асинхронно. Partial own artifacts при
сбое не перезаписываются: следующий прогон использует новый output.
Никогда не вызываются Browser.close/Target.close; закрывается только свой CDP
socket, releaseObjectGroup выполняется finally даже при ошибке чтения.

```powershell
npx playwright test --project=unit tests/unit/ms-cf-capture.spec.ts --reporter=line --output=artifacts/ms-cf-ts-migration-20261020/capture-unit-qualified
```

6/6 protocol/unit PASS,6workers,5.0s; TypeScript typecheck PASS. Проверки
выполняют browser expression в Node VM с fake chart и CDP mock. Этим unit
реальный endpoint/Office/WebView2 не открывались. Первый narrow-width negative ожидал
duplicate probes, но width1 раньше срабатывал interior guard; исправлены
тестовые данные width5, продукт не затронут. Результат artifact verifier
сохраняет NOT_PROVEN_BY_REPLAY; runtime квалификация описана отдельно ниже.

Generator дополнен capture module/tests/imports/calls; root генерирует тройку.
Для реального запуска API требуется runtime qualification, payload/host identity
и внешний native workflow. Capture API само не доказывает сохранение/перезапуск.

### Capture CLI и фактическая квалификация root

`runCfCaptureCommand` требует все семь явных flags, без default endpoint/model:

```powershell
npx tsx src/desktop-office/ms-cf-capture.ts --endpoint http://127.0.0.1:9335 --editor-file 'C:/Program Files/Slider/Slider Diagram/Source/ChartEditorWeb/editor.html' --chart-id OWNED-ID --source 'C:/own-run/qualified-source.xlsx' --basis 'C:/own-run/qualified-basis.json' --output 'C:/own-run/new-capture.json' --gui-slot-owned true
```

Все пути примерные: перед запуском задать реальные own paths/ID и согласовать
слот. Basis — JSON ArtifactBasis (chartId/sourcePath/sourceSha256/range/values/
zeroRows/cells), а не fixture manifest. В basis запрещён offlineProtocol.
Output обязан быть абсолютным, новым JSON; соседний PNG также wx.
Коды0/1/2/3 соответствуют PASS/FAIL/TEST_PRECONDITION/QUANTIZATION_REVIEW.
CLI не создаёт диаграмму, не обновляет links и не выполняет Save/restart.

Новый объединённый guard/CLI unit прогон:21/21 PASS (13artifact+8capture),
6workers,17.8s; typecheck и targeted ESLint PASS. CLI mock PASS относится только
к mock protocol. Missing/duplicate flags, false slot, implicit legacy отвергаются
до соединения; повторная запись не изменяет существующий evidence.

Root выполнил live API capture20.10.2026 после native Links Change File на тот
же источник и «Обновить», на квалифицированном custom-scale7. Exact receipt:
`artifacts/retest-ms-20261020/pp-scale-native-refresh.json/.png`,
timestamp `2026-10-20T05:13:20.840Z`, chart
`9a37b8ea-95df-4da8-bc18-d3c8a71acf03`, source SHA
`c34fb5a11f1c771ad75379008b98d1d192224e9cbe9fb646141ca6808728ab77`.
Exact-content сверка receipt: directUnchanged=true, values2/4/8/0/0/0/0,
stored#008080/#00FF00/#AA5500 +4base. Midpoint4 exactgreen PASS; крайние
интерполированные цвета отличаются от reference на1LSB: QUANTIZATION_REVIEW.
Это ограниченный refresh route, не fresh import. Native Save/restart NOT_RUN.
Первый относительный output отвергнут guard; повтор absolute успешен — ошибка
вызова инструмента не объявляется product bug. Payload/host identity root
фиксирует отдельно в основном release evidence.

### Последующий native ретест и квалификация инфраструктуры

PowerPoint rc.3 native SaveChart/SaveAs записал exact full model. После нового
процесса и native Edit цвета изменились blue/#00BF40/red; scalePoints0/4/10
на диске и в link сохранены. Native File→Сведения подтвердил own путь.
Это CF-SCALE-ANCHORS-001 FAIL, а не1LSB review. Подробный source/runtime разбор
в control-plane docs/slider-diagram-autotests/conditional-scale-reopen-2026-10-20.md.
Первый diagnostic script использовал неверные поля basis; исправленный verifier
с color/mode сохранил факт disk/snapshot mismatch, сырые captures не менялись.

При объединении Mac async main полный Windows unit сначала дал8FAIL:
4 — Mac POSIX paths на Windows,4 — устаревший formula-hint claim. Затем выявлен
недетерминированный100ms readiness unit. Исправлены path adapter, реестр
NOT_RUN/human-review вместо ложного known-failure и только unit clock/lock
изоляция. Продуктовые timeout/guards не ослаблялись. Итог807/807 unit PASS54.1s:
`npx playwright test --project=unit --reporter=dot`.
Node MockTimers ExperimentalWarning относится к unit API, не продукту.
Mac runtime этим Windows unit не доказывается.

### Windows20.10: Excel и warning lifecycle

Excel rc.3 повторил CF-SCALE-ANCHORS-001: initial import/restart теряют
явные anchors0/4/10 при расчёте цветов; ChangeFile+Refresh восстанавливает
их до следующего открытия. Evidence artifacts/retest-ms-20261020/excel-scale-*.
Полная модель отличается на Save только contexts; это не отдельный save bug.

Новый warning suite: `tests/desktop-office/ms-formula-warning-integration.spec.ts`.
Команда `npx playwright test --project=desktop-office tests/desktop-office/ms-formula-warning-integration.spec.ts --workers=1 --retries=0`.
Opt-in env MS_FORMULA_WARNING_INTEGRATION=1, MS_OFFICE_HOST=excel,
SLIDER_MS_OWNED_FIXTURE=1, MS_OFFICE_CDP_ENDPOINT, MS_OFFICE_INSTALLED_EDITOR_PATH,
MS_OFFICE_OWNED_CHART_ID, MS_FORMULA_WARNING_MANIFEST обязательны.
Fixtures: `npx tsx scripts/prepare-formula-warning-fixtures.ts <new-output-dir>`;
read-only capture: `npx tsx scripts/warning-observer-snapshot.ts <options-json>`.
Точные поля options проверяет validateWarningObserverOptions; значения ключей
и credentials не используются. Source должен иметь подтверждённый SHA.

Windows Excel integration-v3: assertions прошли1test14.4s, общий результат
INCONCLUSIVE_NATIVE_ERROR после Event14985(getContext undefined) во время теста.
Причина product/test lifecycle UNKNOWN, нужен clean repeat с health guard.
Проверены4cases, повтор preview,
ACK/tab switch/Cancel, неизменные SHA и full model. OS picker NOT_ATTESTED;
placement/save/restart NOT_RUN. Native Excel lookup42→43→42 квалифицирован
отдельно только для unsupported-one. Evidence artifacts/retest-warning-20261020.
Предыдущие отказы staging-count/click-readiness/cleanup были ошибками теста.
Новые focused unit133/133 PASS12.4s; прежний807unit относится к предыдущему блоку.

Чистый повтор integration-v5 прошёл28.9s, receipt status PASS:
artifacts/retest-warning-20261020/integration-v5. Ожидается настоящий Promise
preview completion=false после Cancel; между этапами читаются native errors
и Runtime exceptions. Одиночный native picker→supported preview→Cancel также
без ошибок (native-supported-cancel-health.json). СтарыйgetContext остаётся
INCONCLUSIVE_NATIVE_ERROR быстрого lifecycle, а не закрытым дефектом.
v4 не достиг сценария: Excel запущен без диагностического9335, исправлен
только process-local WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS при новом запуске.
Отдельная медленная native попытка дала OfficeBridge timeout15009;
она не воспроизвелаgetContext и не смешивается с его вердиктом.

EventLog reader заменён на read-only EventLogReader(Properties/ToXml),
без FormatDescription: установленный provider не предоставлял message resource.
Фильтрация Editor errors выполняется до вывода, informational/license events
не попадают в результат. Reader3unit и completion contract1unit PASS.

Р-7 hint вынесен в самостоятельную native-транзакцию
SliderDiagramDriver.probeFormulaHintThroughUi: открыть panel/grid, trusted
click/F2/Ctrl+A, prefixkeyboard, немедленный receipt, Escape и unchanged cell.
Скрытый input проверяется по computedCSS top=-10000px и внеviewport;
inline style пуст и не является корректным oracle. v7 PASS1.3min вместе
с fresh calc/Save/reopen/fullrestart.10suggestions включаютСУММ.
Evidence artifacts/retest-r7-hint-keyboard-20261020-v7; RU hint/argumentHelp NOT_RUN.

## TEXT native input —20.10.2026

Основной TS spec tests/r7-desktop/multiline-label-editor-height-release.spec.ts:
`npx playwright test tests/r7-desktop/multiline-label-editor-height-release.spec.ts
--project=r7-desktop --grep uniform20 --workers=1 --retries=0`.
Env SLIDER_R7_RUNNER_ENABLED=true, SLIDER_R7_ARTIFACT_ROOT=artifacts/<unique-run>.
SLIDER_TEXT_NATIVE_ENTER=1 вводит отдельные строки с keyDown Enter+CR/keyUp,
иначе legacy multiline insertText; report-proxy использует baseline template.
Собственное окно должно стать foreground в60s до native input; скрытый host
не компенсируется сменой browser settings. Реальный hold обязан быть <200ms.
Press/release ACK drain async, отпускание в finally до ожидания press ACK.
Первый click может выбрать две метки, второй отдельный qualified click — одну;
нет dblclick/retry. Core guard EditLabelTemplateOption.action возвращает при>1.

Report v10 Р-7 rc.3 PASS: четыре строки296/eg/wegi/gi,20/18/20/20→все20,
editor reopen/Save/fullrestart. Дополнительный Enter v3 uniform20 подтвердил
TEXT-NEWLINE-001 FAIL: custom-text/hideValue=true после commit/reopen получает
rich parts с двумя trailing newline при неизменном plain after; height
63.34375→76.671875px, clipped[]. Evidence artifacts/retest-r7-text-enter-20261020-v3.
MS native и Save/restart нового NEWLINE defect NOT_RUN. Это отдельный дефект,
не отрицание report-proxy PASS. Старые Enter безCR/hold>200ms — ошибки input
или TEST_PRECONDITION, не product verdict. Trim oracle не применяется.
Unit848PASS1min до Enter helper;10focusedPASS4s после, typecheck/scoped lint PASS.

## MS host binding и параллельный read-only capture —20.10.2026

В API captureMsCfSnapshot optional hostBinding={host,pid,executable} задаёт
конкретный Office process. PowerPoint использует только local9335,
Excel — только local9336. CLI к прежним7flags добавляет:

```text
--host powerpoint --host-pid <ownPID> --host-executable <absolutePOWERPNT.EXE>
--host excel --host-pid <ownPID> --host-executable <absoluteEXCEL.EXE>
```

Endpoint и websocket должны соответствовать назначенному host port.
До/после capture проверяются listenerPID/executable(msedgewebview2.exe),
непрерывная OS parent chain до exact OfficePID/path и неизменность proof.
URL query host не заменяет OS ownership. Внутри каждого port остаются
strict installed editor-file/unique target/own chartID/sourceSHA guards.
Старые7flag вызовы сохраняют legacy9335 без host attestation; legacy9336
не разрешается. Общий capture/verifier не ослаблен.

При одновременном запуске Office с разными debugging arguments обязательны
раздельные process-local WEBVIEW2_USER_DATA_FOLDER; общий UDF вызвал сбой
создания Excel WebView. Это ограничение тестового окружения, не продукта.
[Официальная WebView2 environment документация](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/webview2-idl?view=webview2-1.0.3967.48)
описывает override UDF/additional arguments и ошибку создания при
несовпадающих options общего browser process. Глобальные env/registry
для этого сценария не меняются; запуск с inherited чужим UDF недопустим.

Native qualification основного Windows-сеанса:
artifacts/four-host-ms-parallel-20261020/parallel-v3.json и
powerpoint-qualified-v3.json/.png, excel-qualified-v3.json/.png.
Два read-only capture выполнялись одновременно: PP13343ms, Excel13438ms,
wall13448ms; оба OS host proof прошли. Продуктовый verdict у обоих FAIL
stored/raster color7 на known inclusive average; это не ошибка параллельного
инструментального capture. GUI input и restart не исполнялись одновременно.
Это не четыре одновременно работающих native GUI host.
