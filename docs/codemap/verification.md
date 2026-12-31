# Проверка связей macOS автотестов — 15.10.2026

## Подготовка надстройки после обновления — 04.12.2026

База `87750ff`, Graphify `--ensure charts-autotests`: CURRENT/PARTIAL,
7905 узлов. `query_graph("macos office addin launch")` обрезан;
`get_neighbors(scripts_macos_office_native_office_nativeoffice_press)`
подтвердил прежний AX helper. Новые authored files проверены исходниками.
Точечный запрос `ensureMacOfficeAddin|withOfficeHelperSession|launch_addin_entry`
в трёх файлах подтвердил CLI → shared startup → GUI session и helper →
`launch_addin_entry`. В существующий `ms-macos-python` добавлены entrypoint
и evidence, без новых неподтверждённых межмодульных рёбер.
Owner unit: `tests/unit/ms-macos-native-helper.spec.ts` (compat resolver →
`framework-tests/unit/shared/unit/ms-macos-native-helper.spec.ts`).
UI_READY не доказывает loaded identity, холодный native startup или release PASS.

## Qualification V1 Р-7 Mac — 05.11.2026

База `4124e505`, реальный Graphify `get_node(validNativeRuntime)` вернул
`src_qualification_qualification_receipt_validnativeruntime`, source line 384.
Exact source: `verifyQualificationReceiptV1 → verifyNativeEvidence →
validNativeRuntime → validMacR7Runtime`; ветки Windows/Linux сохранены.
Новый Mac contract проверяет только runtime/normal quit; owner test —
`framework-tests/component-integration/shared/unit/qualification/qualification-receipt.spec.ts`.
Новые межмодульные рёбра не добавлены: helpers внутри прежнего файла verifier.
Связь с действующим `MacR7Application` пока основание контракта, не новый
runtime call: producer/emission ещё не реализован. Карта не доказывает native PASS.

## PPTX snapshot/file-oracle — 02.11.2026

База `a782d3e`, Graphify после `--ensure charts-autotests`: 7165 nodes / 18314
edges, EXTRACTED 96%. Узлы `inspectSliderShapes()` и
`inspectSlideImageFingerprints()` указывают на `src/ooxml/pptx-inspector.ts`;
первый имеет многочисленных Windows/macOS callers, поэтому старые path API
сохранены. Exact imports/calls подтверждают новый внутренний поток:
`observePptxFile → createPptxSnapshot → unzipArchive`, затем тот же snapshot
передаётся `inspectSliderShapesFromSnapshot` и
`inspectSlideImageFingerprintsFromSnapshot`. `parseOoxmlRelationships` вызывают
только strict readers; permissive legacy wrappers не получают новые bounds.

Карта расширяет существующий узел `ooxml`: новые primary nodes/межплатформенные
edges не добавляются. Evidence — `src/ooxml/pptx-snapshot.ts`,
`pptx-file-observation.ts`, `relationships.ts`; owner test остаётся
`tests/unit/ooxml/pptx-inspector.spec.ts`. Связи доказывают framework flow, но
не normal close, native runtime, migration или product oracle. Lock paths только
наблюдаются read-only; lifecycle adapters не менялись.

## 21.10: завершён mixed split (база 2131661)

Health/status GREEN перед работой; context/linked search, symbols/flow
classifyInventory, graph/impact scenario-source и exact проверки описаны в
[отчёте](../test-architecture-mixed-migration.md). После edits INDEX_STALE
отмечен отдельно; новые runtime связи подтверждены collection controls.

Отдельный `rg -n` для каждого перечисленного source подтвердил:
`scripts/run-r7-macos-windows-candidates.ts` вызывает prepareWindowsCandidateSources;
`src/r7/macos/windows-candidate-bundle.ts` импортирует/вызывает resolveScenarioSources
и transformWindowsCandidate; `scripts/generate-codemap.ts` вызывает
resolveScenarioSources; `src/scenarios/bar/bar-algorithm-inventory.ts` вызывает
readScenarioSource. Старые test evidence теперь читаются через все объявленные
части; import targets нормализуются от actual source origin.
CF/rounding shared state и serial configure подтверждены отдельными запросами
по их support/legacy files. В карту не добавляются выдуманные Markdown AST edges.
Обе платформы сохраняют собственные runtime verdicts; Windows collection не Mac PASS.

Framework basis: 0df8e8247b8cf5f793abdb9847a832d4240cb5e8 + текущий diff.
Старые связи сохранены; новые связи ниже подтверждены exact-content запросами
авторского кода. SocratiCode navigation/flow/impact для прежнего launcher описаны
в [research gate](../dev_guide/r7-macos-automation.md). Для вновь созданных файлов
индекс ещё не служит доказательством свежести (`result-missing`/новый authored source).

| Связь | Запрос подтверждения | Найденный вызов |
| --- | --- | --- |
| r7-macos-tests → r7-macos-runtime | `rg -n 'new MacR7Application' tests/r7-macos/bar-persistence.spec.ts` | openPresentation перед созданием и после restart |
| r7-macos-tests → slider-driver | `rg -n 'new SliderDiagramDriver' tests/r7-macos/bar-persistence.spec.ts` | управление первой и повторной сессией |
| r7-macos-tests → presentation | `rg -n 'createBlankPresentation' tests/r7-macos/bar-persistence.spec.ts` | создание тестовой PPTX |
| r7-macos-tests → ooxml | `rg -n 'inspectSliderShapes' tests/r7-macos/bar-persistence.spec.ts` | чтение сохранённой OLE-модели |
| r7-macos-runtime → cdp | `rg -n 'CdpClient.connect' src/r7/macos/r7-application.ts` | подключение к проверенному loopback target |
| r7-macos-runtime → runner-scripts | `rg -n 'r7-registration.swift' src/r7/macos/r7-application.ts` | сборка native helper; known Continue и штатный quit |

Все запросы выполнены; driver/CDP/persistence связи дополнительно подтверждены
успешным реальным прогоном. Произвольные product/source связи не добавлялись.
Карта содержит 16 первичных узлов. Тройка создаётся только `npm run docs:codemap`.

Финальная runtime серия: 3/3 повтора lifecycle PASS; inherited x2t/zombie допускается только как pending до единственного main listener. Новых связей модели эта delta не добавляет.

## Payload и native Save — 15.10.2026

`rg -n 'verifyMacPayload' tests/r7-macos/bar-persistence.spec.ts` подтверждает
проверку пакета до GUI; новый verifier находится в существующем Mac runtime node.
`rg -n 'savePresentationThroughMenu' src/r7/macos/r7-application.ts tests/r7-macos/bar-persistence.spec.ts`
подтверждает Mac-only действие. Swift helper выбирает enabled «Файл → Сохранить»;
`.native-save.json`, disk/reopen и два реальных прогона подтверждают DYNAMIC_RUNTIME.
`inspect-r7-package.py` создаёт reference, не запускает installer scripts.
Отдельный Mac oracle: literal данные + независимый OOXML read-back; Windows verdict
не используется. Payload→source commit UNKNOWN; не приписывать Mac исходники v12.

## Mac pre-release 15.10.2026

SocratiCode health/status/search/symbol/flow/impact/graph receipts зафиксированы
в control-plane macos-prerelease-research. Mac candidate application delegates
MacR7Application; tests mac-test-support→launcher/payload/OOXML, chart-types и
 data-format-import→support. Новые tests покрывают20type roundtrip,4trusted
keyboard values,fill иXLSX. Windows candidate runner сохраняет assertions/source
hashes и сверяет336/336 collection; Windows expected-fail становится annotation.
5AST unit защищают strings/comments/multiline traceability,17runtime unit —
ownership/discovery. Карта сохраняет16primarynodes: новые entrypoints внутри
существующих Mac/runner модулей, неподтверждённые новые связи не добавлены.

15.10 shared ledger: SocratiCode graph enterprise-key-pool consumers activation/transitions/unit, impact3. Symbols acquire/status/markUsed; старый flow acquire→readCandidates. Новый exact import pool→SharedKeyLedger; child_process fetch→read→commit-tree→nonforce push — DYNAMIC_RUNTIME, проверен искусственным bare remote. Новые evidence в существующем slider-driver. README→fixtures/licenses/README.md — явная ссылка.

## MS installed integration — протокол отдельного исследования 15.10.2026

Канонический FW `C:/home/qa/slider/charts-autotests`. На старте проверки
HEAD71c90f1d165340a6a6988e4dbc3b878ed14bf306, lock.commit924f5cfe5a099f0c51ec29b97887da54c3fbb4d1:
карта устарела. Эта секция подтверждает предлагаемую новую курируемую связь,
сама по себе не означает, что root уже обновил generator/html/json/lock.

SocratiCode health OK. Первоначальный FW status green2106chunks с incremental
embedding0/131, watcher active; graph379/961 не содержал новых MS specs.
Для этого состояния записан INDEX_STALE: query четырёх файлов вернул
No dependency information, symbols/flow withOwned — NO_SYMBOL.
Context search FW — нет context artifacts, NOT_APPLICABLE.
Штатный codebase_graph_build выполнен без изменения embedding/config/коллекций:
READY388files/967edges,2274symbols/27289call edges,65%unresolved,12.7s.
После сборки status green2106chunks без in-progress; linked search нашёл
MS layout/fonts docs и core MS-specific editor. Watchers не останавливались.

| Подтверждённая связь | Отдельный SocratiCode запрос | Exact-content проверка |
| --- | --- | --- |
| MS layout spec → CDP | graph_query tests/desktop-office/multiline-label-layout-integration.spec.ts:1import | CdpClient import и connect/evaluate/call |
| MS algorithms spec → CDP | graph_query tests/desktop-office/ms-chart-algorithms-integration.spec.ts:1import | CdpClient import и withOwned→connect/evaluate/call/close |
| MS file import spec → CDP | graph_query tests/desktop-office/ms-file-import-integration.spec.ts:1import | CdpClient import и actual preview/placement evaluate |
| MS fonts spec → CDP | graph_query tests/desktop-office/ms-embedded-fonts-integration.spec.ts:1import | CdpClient import и read-only actual font snapshot |

Во всех четырёх единственный внутренний импорт —
`../../src/r7/cdp/cdp-client.js`. Путь находится в historical r7 namespace,
но используется transport, без SliderDiagramDriver/R7Application/host запуска.
Symbols algorithms нашёл withOwned/seed/values/rounding/settledBarCanvas/
assertRoundedRaster/addArrow. Flow withOwned depth2 подтвердил CdpClient.connect,
evaluate,call,close и собственные canonical/stable/sort. Отдельный flow
bindActualFacade нашёл entrypoint, но dynamic Runtime calls не разрешил:
DYNAMIC_RUNTIME, подтверждены exact source. Impact CDP depth1:74consumers,
в том числе все четыре specs; дополнительно видны новые Gantt/table MS suites.
Эти два sibling suite не включены в минимальный четырёхфайловый scope этой
секции; root может расширить evidence после их отдельного review.

Предлагаемый узел `ms-office-integration-tests` имеет path tests/desktop-office,
но курируемый список из четырёх specs, один calls edge →cdp с четырьмя evidence.
Ручной native opener — внешний DYNAMIC_RUNTIME precondition; нет импорта или
вызова, поэтому edge opener→tests не добавляется. Flow хранит ручную подготовку
в trigger, steps только [ms-office-integration-tests,cdp], JSON/PNG evidence —
outcome. Не добавлять вымышленные узлы native-opener/evidence или ребро к
slider-driver/r7-runtime. Наличие integration spec не означает native E2E,
Save/restart или продуктовый PASS.

## Включение семи MS suites в собственную карту — 15.10.2026

После дополнительного исследования минимальный scope расширен с4 до7specs.
Health OK, FW status green2243chunks; штатный graph rebuild завершился READY
390files/968edges,2297symbols/27577calls,65.1%unresolved,11.7s.
Отдельные graph_query подтвердили ещё три связи:
`ms-table-alignment-integration.spec.ts`→CDP,
`ms-gantt-integration.spec.ts`→CDP,
`ms-copy-style-integration.spec.ts`→CDP; у каждого ровно1internalimport.
Copy первоначально отсутствовал в старом graph, после rebuild найден:
symbols semantic/settle/bindActualFacade/canonical; exact import+connect на6/28.
Table import+connect6/31, Gantt6/28. Это подтверждения source связи, не native
runtime PASS и не AST-доказательство методов внутри evaluate strings.

В generator добавлен узел ms-office-integration-tests со всеми7specs,
один calls edge→cdp с семью отдельными import/call evidence и flow из двух
подтверждённых узлов. Native opener остаётся внешним DYNAMIC_RUNTIME trigger;
не добавлены ребра к R7host/driver, native-opener или вымышленному evidence node.
Idempotent guard не дублирует узел/ребро/flow при повторной генерации.

Перед изменением README проверен существующий document_graph:layout/algo/fonts/
table уже связаны явными README ссылками, algo дополнительно ссылается наlayout.
Для существующих file/Gantt/copy runbooks добавлены реальные README ссылки;
document_graph получит их штатно из Markdown. Ручные document nodes/edges не
вписываются. Существующие изменения других MS/Mac подэтапов сохранены.

Проверки включения: собственный `npm run docs:codemap` успешен;17primarynodes,
27edges,36flows, MS tests7/edge evidence7; все7MSrunbooks достижимы в document
graph, unresolved0/isolated0. Markdown-graph unit2PASS, TypeScript и scoped
ESLint генератора PASS, git diff --check PASS. Независимая сверка lock с HEAD
71c90f1 и повторный расчёт всех module fingerprints PASS; dirty:true отражает
общий незакоммиченный diff. В FW нет отдельного режима generator --check:
проверяются HTML/JSON equality, пути, ребра, ссылки и fingerprint read-back.
Результаты проверяют карту, не объявляют native MS runtime или релиз принятыми.

15.10 Mac formula revalidation: graph_query MacCase подтвердил6imports и4Mac
consumers, impact MacR7Application depth2 —9файлов. Exact-content verified:
MacCase импортирует qualifyMacCategoryFormulaSlots из src/r7/macos/persistence-model.ts;
только formula-display передаёт explicit opt-in.13 negative/positive pure tests
сохраняют strict данные и не разрешают нормализацию datasetLabels. Generator
добавляет symbol/test evidence в существующий r7-macos-runtime node, новых
primary nodes нет. Late registration использует существующий Swift helper и
точный owned PID; группа55hooks и521framework unit не являются product oracle.

15.10: audit-r7-macos-run.ts импортирует auditMacCandidateRun; pure auditor покрыт mac-candidate-run-audit.spec.ts (10tests). Источник связи: явный import, не динамический вывод.

15.10 resume308: runner imports readMacCandidateRun/planMacCandidateResume;
reader imports audit and merge; candidateapplication registers owned process;
AST rewrite maps process-backend import and exact Ctrl+S loop only.
58 targetedunit PASS includes resume/merge/reader/target/backend/AST guards.


## MS CF batch — 15.10.2026

FW HEAD55eb1663. Health OK; index GREEN2289chunks/watch active. Первый graph_query нового spec: INDEX_STALE. Штатный graph_build READY408files/995edges,2404symbols/29117calls (65.4% unresolved). Context artifacts отсутствуют: NOT_APPLICABLE. Linked search нашёл fixture/unit/runbook.

Отдельные graph_query: integration → CdpClient, ms-cf-batch-fixture, ms-native-error-log; CLI build-ms-cf-batch-fixtures → fixture; unit → fixture и native-error-log. Symbols fixture: buildMsCfBatchFixtures/msCfBatchCells/column/make/compare. Flow buildMsCfBatchFixtures → msCfBatchCells/column/make → compare. Impact native-error-log depth1: integration и unit. Exact imports сверены чтением. Новый узел ms-office-native-diagnostics отражает src/desktop-office; unit покрывает quarantine path, не настоящий EventLog. Внешние PowerShell/EventLog и actual facade через CDP — DYNAMIC_RUNTIME, AST-рёбра продукта не добавлены.

Сохранены прежние 7 MS suites; восьмой CF batch имеет 3 квалифицированных imports. Fixtures и runner-scripts дополнены evidence; README связывает runbook. getSerializedData синхронизирует LS cache: facade integration не является чистым чтением или доказательством native Save. Новый TS fixture и spec native NOT_RUN; прежний Python native receipt не переносится на новые байты.

Проверки этого обновления: pre-edit hook PASS; собственный npm run docs:codemap дважды PASS (18 nodes/29 edges/37 flows, второй запуск без изменённых модулей). HTML/JSON/document graph unit2 PASS и CF fixture/quarantine unit3 PASS; tsc --noEmit, scoped ESLint generator, git diff --check PASS. Независимая проверка всех15 module fingerprints PASS; MS8specs, unresolved0/isolated0. У FW генератора нет отдельного --check: проверка выполнена указанными unit/fingerprint gates. GUI/CDP/native не запускались, Git index/commit/push не менялись.
15.10 corpus53: exact import/call `readLegacyCorpus` и `compareCorpusModels`
в tests/r7-macos/legacy-corpus-conversion.spec.ts подтверждают Mac-tests→fixtures;
`inspectSliderShapes` в src/fixtures/legacy-conversion-corpus.ts подтверждает
fixtures→OOXML.53/21 inventory и8pureguards, не product acceptance.
Runner→recoverOwnedCandidateHang подтверждён import/call в
scripts/run-r7-macos-windows-candidates.ts;24guards запрещают unknownPID.
Native focus: Page.bringToFront + exact CDP target + Swift AXDocument/unique title;
новые4unitguards, Swift compile. AX и CEF связь DYNAMIC_RUNTIME до GUI квалификации.

15.10 Save capability: exact optional declaration CdpConnection/SliderCdp,
SliderDiagramDriver.savePresentation проверяет nativeDocumentSave перед прежним
Windows SDK; MacR7Application Object.assign связывает ownedcallback с тем же
CdpClient.3unit покрывают native/reject/Windowsfallback. Это DYNAMIC_RUNTIME
callback, не новый недоказанный file-import edge.
Corpuslayout:6дополнительных guards разрешают только Gantt aspectRatio5e-7 и
milestone.labelWidth5e-5; остальные данные и strictdefault не меняются.


## Mac selection seam, 15.10.2026

Framework beeb8a8 + текущий authored delta. MCP health OK, watcher active,
3906 chunks/412 graph files/1007 edges до delta; indexed Git SHA UNKNOWN.
Concept search generator нашёл scripts/generate-codemap.ts:113–134; graph1import
markdown-graph, impact0 (CLI consumers этим не исключаются), symbol updateNode.
Graph new src/r7/macos/slider-diagram-driver.ts подтвердил imports shared driver
и selection-modifiers, consumers native selection spec и4 delegation unit.
Связь r7-macos-runtime→slider-driver подтверждена super.selectBarColumnsForRounding;
никаких новых неподтверждённых consumers не добавлено. Generated import routing
— DYNAMIC_RUNTIME, квалифицируется AST unit и отдельным actual run.
MacCase conceptual fileFilter search RESULT_MISSING; graph/symbol дали exact
helper и4consumers. Flow selection: clearBarSelection→CDP click→read exact
selection→visible control. Trusted native events подтверждаются runtime receipt,
не выводятся из AST. Карта после delta генерируется тройкой из этого проекта.


## 15.10.2026 — чистое сравнение CF snapshot

SocratiCode health/status FW GREEN; context artifacts отсутствуют (fallback:
актуальные docs/status), linked search msCfBatchCells найден. Symbols/flow
buildMsCfBatchFixtures→msCfBatchCells/column/make; impact/graph fixture:
CLI, существующий unit и facade integration. Они не менялись этим блоком.
Новый graph_query src/desktop-office/ms-cf-snapshot-oracle.ts подтвердил
единственный caller tests/unit/desktop-office/ms-cf-snapshot-oracle.spec.ts;
exact import ../../../src/desktop-office/ms-cf-snapshot-oracle.js проверен.
Ранний symbols был NO_SYMBOL; после catch-up найден compareSnapshot:17.
Root повторил symbols и flow с Windows file hint: compareSnapshot→check/finite/
canonicalPath; graph_query подтвердил единственный unit caller. POSIX file hint
ранее давал NO_SYMBOL — ограничение retrieval, не отсутствие символа.
Exact source и import повторно проверены. В существующий diagnostics node добавлены entrypoint/test/evidence,
новые межмодульные рёбра не добавлялись. README→ms-cf-snapshot-oracle.md —
явная ссылка, не AST связь. Helper чистый, не native E2E/CDP/Save driver.
30/30 синтетических unit PASS, typecheck и scoped ESLint PASS. Реальное native
покрытие и версии описаны в control-plane CF отчёте; unit их не заменяет.

## Mac write/select-all composition перед runtime integration

15.10.2026, framework0dc99cb + isolated helpers. Два отдельных graph_query
подтвердили по одному unit consumer для native-save-write-barrier.ts и
native-text-select-all.ts; live application imports на этом этапе отсутствуют.
Metadata карты добавляет реальные entrypoints и19/13 unit, не объявляет GUI PASS.
Перед existing Mac application edit тройка регенерирована с fingerprints delta;
после интеграции повторяется генерация и проверка собственным framework generator.


## Mac Python Save/restart15.10.2026

SocratiCode graph_query scripts/generate-codemap.ts: import markdown-graph,
иных зависимостей не показано. Concept search Python Office adapter RESULT_MISSING;
добавлен самостоятельный19-й узел ms-macos-python. Новых cross-module edges нет.
Точная проверка: CLI main вызывает evaluate; unit импортирует SCENARIOS/evaluate.
Caller — явно запущенный PythonCLI/unittest, влияние — только оценка receipts,
покрытие —8unittest guards. GUI runner не реализован, E2E связь unknown.

##20.10.2026 async TS Mac перенос

SocratiCode search нашёл прежнийsave_restart_scenarios.py; impact подтвердил
caller test_save_restart_scenarios.py. Послепереноса CLI и unit импортируют
src/scenarios/ms-macos-save-restart.ts; helper transport вызывает
scripts/macos/office/helper.py черезspawn. Existing node ms-macos-python
обновлён собственнымгенератором, новыхпервичныхузловнет(20). NativeGUIнепроверялся.

##20.10.2026 общий async run lock

SocratiCode search: lock/tests; impact:14direct/155depth2. Точные импорты и AST
подтвердили11 runners, Windows R7Application и MacR7Application; acquire/release
ожидаются черезawait. Runtime node constraints/tests дополнены. Полученные
3CFportable nodes сгруппированы в существующие Office diagnostics/tests:
entrypoints/tests/evidence/edges/flows сохранены; primary limit20 восстановлен.
Связи TS test→lock подтверждены imports; GUI не запускался.

## Async зависимости — 20.10.2026

Basis FW465de72 + текущий diff. SocratiCode search/impact и MCP health выполнены;
подробности context gate в docs/async-mac-dependencies.md. Новых первичных узлов
и межмодульных рёбер нет. В OOXML/guards узлы добавлены unit evidence.
Exact `rg -n 'unzipArchive|zipArchive' src/ooxml src/fixtures tests/r7-desktop`
подтверждает общий async helper; `rg -n 'getProductRepoStatuses|getGitPorcelainStatus'
src scripts` — цепочку await Git guard. Статический unit обходит Mac imports;
796/796 unit PASS, typecheck/scoped lint PASS. GUI не запускался.
##20.10.2026 Windows CF capture

SocratiCode linked search и exact imports подтверждают capture→CdpClient и
capture→verifyCfArtifact; CLI→runCfCaptureCommand; unit→capture/verifier.
Read-only runtime использует unique editor prototype/queryObjects и own chart ID;
это DYNAMIC_RUNTIME, не статический AST вызов продуктового контроллера.
Source SHA и immutable direct serialization проверяются до verdict.
Capture unit/mock не доказывают GUI. Root отдельно выполнил native Links Refresh,
SaveChart/SaveAs и новый PowerPoint process; evidence в ignored artifacts.
Новая карта строится собственным FW generator; удалённые Mac изменения группировки
и async lock будут сохранены при объединении main.

##20.10.2026 квалификация Windows unit

SocratiCode поиск formula-hint/BAR-A112 и exact matcher подтвердили связь
claim→bar-formulas-regression marker и completion-gate audit. Удалён ложный
known-failure claim; native review остаётся NOT_RUN. Новых модулей/рёбер нет.
Отдельные symbol/graph/impact для transformWindowsCandidate подтвердили два
consumer: candidate runner и unit. POSIX paths теперь сохраняются на Windows.
Readiness unit использует own lockroot и логические часы; product guards
не изменены. Итог807unit PASS, Mac native не запускался.


## Изоляция Mac GUI/data/evidence —20.10.2026

FW basis6d35f61 + авторский diff. Health OK; green4129 chunks, watcher active,
последний incremental completed до чтения. Indexed SHA UNKNOWN.
SocratiCode search по GUI/evidence, context_search (artifacts отсутствуют),
symbol officePythonHelper, flow openPresentation, impact/graph_query для
Mac application/candidate runner/source/Office helpers выполнены до правок.
Новые authored modules проверены exact diff/unit; не объявляются найденными
в старом индексе. Product source/payload не менялись, GUI runtime NOT_APPLICABLE.

| Новая связь | Exact проверка |
| --- | --- |
| fixtures→Mac runtime/shared GUI | `rg -n 'coordinator.fixture|withMacWorkspace' src/fixtures/macos-gui-fixtures.ts` |
| Office Mac→shared GUI (в узле Mac runtime) | `rg -n 'macGui.operation' src/scenarios/ms-macos-python-helper.ts` |
| application→workspace session history | `rg -n 'createMacEvidenceWriter|sessionQueue|macGui.hold' src/r7/macos/r7-application.ts` |

20 первичных узлов сохранены: src/macos сгруппирован с Mac runtime;
новые intermodule edges fixtures/Office→shared Mac coordinator подтверждены
импортами/вызовами. Ограничения receipt-only слоя остаются явными.
##20.10.2026 warning fixtures/observer и hint keyboard — подготовка карты

Basis FW6a95bcd + текущий локальный diff. MCP health OK; status green2289,
graph462files/1082edges, возраст878s. Linked source search нашёл новый
unsupported-formula-warning-fixture.ts и его unit, а также CP warning research.
`codebase_symbols(query=probeHintKeyboard)` → NO_SYMBOL;
отдельные graph_query warning-observer.ts и hint-keyboard-probe.ts → нет
dependency information. Это NEW_FILES_NOT_YET_INDEXED/INDEX_STALE graph gap,
а не недоступность SocratiCode. До актуального AST exact-content verification
использует подтверждённые imports и реальные calls; новый reindex не запускался.

Новые primary nodes не создаются: сохранены20существующих групп. Соответствие:

| Группа | Добавленная metadata | Проверенное основание |
| --- | --- | --- |
| fixtures | prepareWarningFixture, fixture unit | exported function; unit и prepare CLI вызывают prepareWarningFixture |
| ms-office-native-diagnostics | observeMsWarning, validators и DOM expressions | observer импортирует CdpClient/isCfInstalledEditorTarget и вызывает их |
| ms-office-integration-tests | warning integration и observer unit | integration импортирует CDP/validator/observer и вызывает connect/validate/target guard |
| runner-scripts | prepare-formula-warning-fixtures, warning-observer-snapshot | первый вызывает prepareWarningFixture, второй observeMsWarning |
| slider-driver/r7-tests | hint-keyboard-probe, его unit и bar-formulas-regression | driver импортирует probeHintKeyboard и вызывает его из editFormulaCellThroughUi |

Каждое новое межгрупповое calls ребро проверяется отдельной записью
warningRelations в собственном generate-codemap.ts: exact import path и call
обязательны одновременно. Точные пары:

1. prepare-formula-warning-fixtures.ts → unsupported-formula-warning-fixture.ts:
   import `../src/fixtures/unsupported-formula-warning-fixture.js`, вызов prepareWarningFixture.
2. warning-observer-snapshot.ts → warning-observer.ts:
   import `../src/desktop-office/warning-observer.js`, вызов observeMsWarning.
3. warning-observer.ts → cdp-client.ts:
   import `../r7/cdp/cdp-client.js`, вызов CdpClient.connect.
4. warning-observer.ts → ms-cf-artifact-verifier.ts:
   import `./ms-cf-artifact-verifier.js`, вызов isCfInstalledEditorTarget.
   Оба файла принадлежат существующей diagnostics группе; self edge не создаёт
   новый primary node и не означает рекурсивный вызов функции.
5. ms-formula-warning-integration.spec.ts → warning-observer.ts:
   import `../../src/desktop-office/warning-observer.js`, вызов validateWarningObserverOptions.
6. тот же integration → ms-cf-artifact-verifier.ts:
   import `../../src/desktop-office/ms-cf-artifact-verifier.js`, вызов isCfInstalledEditorTarget.

Внутригрупповые import/call проверки дополнительно подтверждают
slider-diagram-driver.ts → hint-keyboard-probe.ts и unit → probe,
fixture unit → prepareWarningFixture. Нового ребра R7Application → hint probe
нет: это не подтверждённый caller. Runtime client.call/evaluate, iframe DOM,
Luckysheet validator и openXLSXSpreadsheetPreview — DYNAMIC_RUNTIME; статический
AST graph не доказывает UI готовность, warning count или trusted input.
Hint observer удаляется finally; описание этого механизма не является GUI PASS.

Предыдущие807full-unit PASS относятся к уже проверенному блоку. Новые fixture,
warning и hint unit/spec результаты учитываются отдельным запуском основного
агента. На этапе подготовки карты native warning acceptance не объявляется
PASS: integration имеет opt-in, public preview setup, trusted clicks и Cancel,
но OS picker/placement/Save/restart не аттестует. Продуктовые исходники не менялись.
Тройку HTML/JSON/lock генерирует основной агент последовательно после review.
# Windows20.10: разделение hint и вычисления

Exact проверка SliderDiagramDriver.probeFormulaHintThroughUi и caller
bar-formulas-regression.spec.ts: native grid click/F2/Ctrl+A → probeHintKeyboard
→ immediate receipt callback → Escape → unchanged-cell guard. Затем отдельный
editFormulaCellThroughUi с3аргументами. Новых межмодульных рёбер нет; используется
существующая связь r7-tests→slider-driver. GUI квалифицирует основной сеанс,
unit PASS не означает autocomplete PASS.

Warning native health: exact import/call readMsNativeErrors из integration
подтверждён отдельной warningRelations записью генератора. Reader использует
EventLogQuery/Reader(Properties/ToXml), информационные/license events отбрасывает
до вывода. Command/parser3unit и Promise completion1unit PASS. Windows native
warning v5 с health guards PASS; старый getContext остаётся INCONCLUSIVE.
После объединения Mac e962b60 и Windows блока842/842 unit PASS58.1s;
карта20nodes/38edges/40flows, обе платформенные metadata сохранены.

## Physical evidence Mac —20.10.2026

context_gate_v1: target FW e6bdc48 (после безопасного FF новых Windows commits).
SocratiCode health OK; исходный green index4196 chunks/watch active относится
к e962b60; indexed SHA UNKNOWN. После FF search сообщил incremental in progress
(INDEX_STALE для новой delta). Навигационные receipts search/context_search
(no artifacts), impact evidence-writer/scenario-workspace/Office audit/
candidate-run-reader выполнены до правок; точный authored diff использован
для новой реализации. Product source/payload/GUI не исследовались (NOT_APPLICABLE).

Связи проверены `rg -n 'captureMacEvidence|verifyMacEvidenceReceipt|sealMacArtifactIndex'
src/macos src/scenarios/ms-macos-save-restart.ts src/fixtures/macos-gui-fixtures.ts`:
Office→общий Mac verifier, fixture→native proofs/index, native writer→capture.
`rg -n 'verifyMacEvidenceReceipt' scripts/audit-mac-evidence.ts` подтверждает
новый read-only CLI flow. Модуль сгруппирован в существующий Mac runtime узел;
20 primary сохранены. Windows warning unit path-only fix не меняет product flow.

## Windows20.10: stateful TEXT input и контроль Enter

Изменения внутри существующего r7-tests: openLabel подтверждает none→две
метки/меню→одна own метка/input, source guard EditLabelTemplateOption.action>1
проверен exact. MoveLabelPositionOption graph8imports/2consumers;
LabelsSelectionController5imports/1consumer; ChartJSSelectionController15imports/
40consumer entries (не40уникальных файлов). DYNAMIC_RUNTIME menu callbacks,
нулевой symbol impact не означает отсутствие вызовов. Новых curated edges нет.
Press отправляется без ожиданияACK; DOM mousedown+2rAF, release finally,
allSettled drain, strictactualhold<200ms. Unit исполняет реальный extracted
helper: single/multi/unqualified/duration/barrier-error/press-error. Enter helper
keyDown сCR/keyUpfinally сравнен с локальным Playwright Chromium adapter;
10focusedPASS4s; full848PASS1min предшествует Enter helper. Product source
не менялся. Report v10 native PASS; Enter v3 TEXT-NEWLINE FAIL в отдельном
hidden-value scope, Save/restart этого дефекта NOT_RUN. Обе Mac/Windows секции
и metadata сохранены; основной агент генерирует собственную карту проекта.

## Windows20.10: pure oracle локального приоритета CF

SocratiCode framework status GREEN2509chunks/watch active; graph475/1120 при
первом исследовании. codebase_search(includeLinked:true) нашёл существующие
capture/verifier tests. codebase_graph_query для нового
src/desktop-office/ms-cf-priority-transition-oracle.ts подтвердил единственный
caller tests/unit/ms-cf-priority-transition-oracle.spec.ts, imports самого
oracle отсутствуют. Exact import и вызов verifyPriorityTransitions подтверждены
rg; генератор дополнительно проверяет оба. Динамических product связей нет:
NOT_APPLICABLE. Новый oracle сгруппирован в ms-office-native-diagnostics,
unit в ms-office-integration-tests; добавлена только подтверждённая calls связь
между ними с evidence import+call. Это не связь с product GUI/capture producer.
Mac узлы/ограничения сохранены. Scope target13 exact model/raster, controls12/14
MODEL_ONLY/NOT_ATTESTED; отсутствующий restart не PASS. Реальные receipts:
baseline/cancel/confirm PASS, restarted FAIL; эта проверка не принимает
первоначальные импортированные цвета за независимый Excel oracle.

[Scope и команды priority oracle](../ms-cf-priority-transition.md).

## Windows20.10: host binding и headless fast runner

Exact source/callers проверены перед генерацией: capture импортирует и
создаёт WindowsTargetDiscovery, owner proof вызывает readonly execFile через
promisify; fast CLI импортирует/calls runFastRegression. Последний использует
default spawnFastChild и node:child_process.spawn. Внешние Node builtin не
изображены как вымышленные repo modules: import/call tokens сохранены в
node.evidence/constraints. Fast unit импортирует/calls настоящий runner;
self-edge config объединяет implementation и его test, не product GUI.
R7 four-host helper imports/calls R7Application, SliderDiagramDriver,
unzipArchive; spec imports/calls WindowsTargetDiscovery и XlsxPreviewDriver.
Внутренний helper импорт того же r7-tests group подтверждён exact source;
runtime selection/CDP transitions остаются DYNAMIC_RUNTIME, не импортными
вызовами. Все новые calls edges генератор проверяет по import+call tokens.
Общие20primary groups и Mac evidence сохраняются. Native MS parallel v3
qualification отдельно в ms-cf-typescript-migration, fast skip не productPASS.

## Windows20.10: общий lifecycle собственного host

SocratiCode health OK; поиск/flow/impact старого R7Application подтвердили
close → WindowsProcessBackend.terminate (taskkill), 135 затронутых callers.
Это legacy forced cleanup, его нельзя выдавать за штатное завершение.
Context search FW: NO_CONTEXT_ARTIFACTS. Для новых файлов graph_query ещё
NO_INFORMATION/INDEX_STALE во время incremental; exact-content fallback:
CLI импортирует/calls runOwnedWindowsHost; core импортирует/calls
withResourceLifecycle/acquireWindowsHostLease; factory создаёт
WindowsOwnedHostBackend для readonly HWND/PID/exe/start proof. Оба реальных
MS integration spec используют withResourceLifecycle; qualification вызывает
тот же runOwnedWindowsHost. Импорты и calls отдельно проверяются генератором.
Sky client передаётся из NodeRepl: DYNAMIC_RUNTIME, не вымышленный import edge.
Все новые файлы сгруппированы в существующих Office/runner узлах; Mac не менялся.
У native shutdown собственный scope; он не доказывает CF/TEXT release PASS.

Повторный graph build20.10.2026 завершён:492files/1150edges; graph_query core
подтвердил импорты owned-host-lease/resource-lifecycle и4callers: CLI, Sky factory,
native qualification, unit. Предыдущий INDEX_STALE относится к более раннему
WIP checkpoint; runtime Sky связь по-прежнему DYNAMIC_RUNTIME. Default adapter
сверяет реальный Get-Process MainWindowHandle с возвращённым Sky handle и
PID/exe/start (CIM precision1us), не подменяет их заголовком окна.

CF suite и read-only profile recovery также импортируют/calls тот же
withResourceLifecycle: restore, close и запись evidence разделены, ошибка
restore не пропускает close. Три qualified XLSX сохранены в fixtures с исходными
SHA256; map edges относятся к code calls, не объявляют бинарные данные алгоритмом.


21.10.2026 async subprocess pilot, FW85fe974: SocratiCode health OK,
status4379chunks/493files1157edges watcheractive; indexed SHA UNKNOWN.
Search нашёл fast runner и специализированный Mac helper. Graph/impact:
fast-runner→CLI/unit2callers; простой percent-grid graph RESULT_MISSING,
exact source подтверждает внешнюю CLI entrypoint связь (package.json script).
Новая authored связь fastRunner→async-subprocess и5wrapper→helper подтверждена
imports + runSubprocess call; helper→node spawn shell:false/close callback.
Тесты tests/unit/async-subprocess.spec.ts и fast-regression-runner.spec.ts.
Все внутри существующих config/runner-scripts nodes, лимит20 не расширен.
Старые spawn evidence обновлены собственным генератором. GUI/install NOT_RUN.


21.10 async guards batch2, база eb0f26e. Health OK, FW4389chunks495files1164edges,
watcheractive/indexedSHA UNKNOWN. Search нашёл helper и async-dependencies,
impact helper7callers. Exact imports/calls пяти новыхCLI→runSubprocess и
eslint.config→blockingRule/baseline подтверждены authored source. Typed guard
scope перечислен в конфигурации; unit async-safety проверяет bad/good snippets
через реальный ESLint API. Config node расширен evidence JS/MJS/JSON, tests и
constraints; новый primary node не добавлен. GUI/install NOT_RUN.

21.10 Windows batch6, база03fb189: health OK, FW2559chunks497files1171edges
после catch-up190.9s; indexedSHA UNKNOWN. Linked search и symbols/flow helper,
graph с backslash path подтвердил12importers до миграции. Impact0 (включая
backslash) противоречит graph: RESULT_INCOMPLETE, нулевой blast не принят.
Exact imports/calls шести новыхCLI→runSubprocess и regression→license lock
проверены source и literal stub journal. Общие locks15callers, flow mutation/
readOwner/isProcessAlive/release; изменение lock API не требуется.
Typed scope расширен6CLI, config node связывает новый async-windows-cli unit;
guard callers eslint.config.js и async-safety unit проверены точными imports.
CRLF→LF hashing покрыт real ESLint positive/changed/duplicate; baseline105/109.
Generator проверяет imports в обоих видах кавычек, старые spawn evidence заменены.
Три файла карты создаются только этим генератором. Новых primary nodes нет.
Windows unit985PASS/5SKIP; focused124PASS/4SKIP; native routes NOT_RUN.

21.10 batch4, база3f4f015: GREEN2563chunks498files1179edges, watchers active,
indexedSHA UNKNOWN; контекст CP вернул текущий FW status и предыдущий report.
Linked search нашёл старые lifecycle wrappers; symbols/flow helper подтверждены.
Graph helper19importers, symbol impact0 — RESULT_INCOMPLETE (не нулевой blast).
Отдельный old-wrapper graph RESULT_MISSING, exact package.json scripts + source
подтверждают внешние CLI entrypoints. Пять новых imports/calls→runSubprocess
внесены в существующее runner-scripts→config ребро собственным генератором;
новые nodes/flows не нужны. Typed scope+5, baseline100/104. Unit fixture
async-windows-cli сохранён и расширен literal roles/exit/error controls;
общие helper/locks/fast-runner не менялись, native routes NOT_RUN.

21.10 batch5, база e72a901: FW GREEN2570chunks498files1184edges; CP GREEN785
chunks92files81edges/11context835chunks. Health OK/watchers active/indexSHA
UNKNOWN. Context search актуального FW status, linked source formulas/XLSX,
symbols/flow runSubprocess и graph24importers подтверждены. Impact0 снова
RESULT_INCOMPLETE, не принят за отсутствие влияния. Exact imports/calls9CLI
добавлены в существующее runner-scripts→config ребро собственным генератором;
новых nodes/flows нет. Literal table tests проверяет roles/exit,6chart env
collisions, cwd realpath, visual missing flags. Typed scope+9, baseline91/95.
Общие locks/helper и две составные sessions не менялись; native NOT_RUN.

21.10 архитектурное исследование (базаfab4e01): новый test-architecture-plan
связан явными ссылками PROJECT_STATUS и docs/README. Это проект будущей
структуры, не новые существующие src/test nodes или implemented flows.
SocratiCode: fast runner imports/callers подтверждены; R7 Windows launcher
graph137importers включает Mac type-only imports. Impact config0 неполон,
внешний CLI loader/Playwright — DYNAMIC_RUNTIME. Remote reference32 не
добавлялся в индекс, exact GitLab API pinned a81c53ca указан в context_gate_v1.
Исполняемые модули/межмодульные границы/селекторы не менялись.

21.10 внедрение, базаa50d378: context_gate_v1 в docs/test-architecture-migration.md.
Все1513исходных ID классифицированы;233тела перенесены, legacy entries
сохранены. Source readers и own generator проверяют physical source через
resolveScenarioSource, а не текст wrappers. Генератор нормализует реальные
relative import targets, negative dependency control сохраняет неверный target.
Exact imports/calls подтверждены и добавлены собственным генератором:
run-test-suite→architecture-runner:runArchitectureSuite;
migrate-test-layout→test-architecture:loadArchitectureRules;
generate-codemap→scenario-source:resolveScenarioSource;
architecture-runner→test-architecture:classifyInventory.
Injected spawn→runSubprocess — DYNAMIC_RUNTIME, не выдуман прямой call edge.
SocratiCode flow runArchitectureSuite подтверждает classify/select/baseline/
executionPassed. Impact scenario-source нашёл8files, но incremental embedding
ещё выполнялся: INDEX_STALE/RESULT_INCOMPLETE; exact imports дополняют список
source-readers и evaluateClaim. Graph не принят за полный blast radius.
Новые roots включены в scope/fingerprints; typed scope проверяется реальным
ESLint API также на physical bodies. Собственные три outputs генерируются
вместе; карта CP создаётся отдельно его Python генератором.
Для src/r7/license-run-lock.ts отдельный graph query подтвердил16callers,
включая Windows/Mac launchers, Mac GUI coordinator и CLI. Уточнён только
release wait для Windows EPERM; dependencies/lease topology не менялись.
Exact helper/control tests и bounded retry проверены отдельно от native.


29.10.2026: runtime без зависимости от агента. Graphify ensure READY; Graphify MCP
не предоставлен tool discovery (tool-unavailable до scoped fallback). Точные
imports/calls проверены TypeScript AST и отдельной проверкой каждого evidence:
run-regression-plan→regression-plan.runRegressionPlan; open-test-ui→project-ui;
research-context CLI→createResearchContext; project-ui→parseRegressionPlan;
qualify-owned-windows-host→createWindowsNativeHostUi/qualifyOwnedHostShutdown;
Linux CLI/qualifier→withLinuxRunSessions; Linux lifecycle→withResourceLifecycle.
49CLI импортируют и вызывают общий runSubprocess. Проверено58 relations,
с добавлением Linux qualifier59; nodes20/edges49 на первом этапе. Injected default spawn/execute
и createUi отмечаются DYNAMIC_RUNTIME, прямой call edge не выдуман.
Config node включает новые plan/HTTP/research/independence controls; native
diagnostics node — default OS adapter, CLI и timestamp controls. Legacy Sky
flow остаётся дополнительным маршрутом, новый runtime его не требует.
Полный framework Windows1507PASS; все1513baseline IDs сохранены. Последующие
controls/qualification scope отдельно в PROJECT_STATUS. Карта обновляется
собственным генератором; частичная ручная правка output не используется.

Финальная платформенная сверка29.10: node r7-runtime расширен с
src/r7/windows до src/r7 и явно описывает Windows/Linux adapters; macOS
остаётся отдельным существующим узлом. Лимит20primary nodes сохранён.
Scoped source queries подтвердили imports/calls CLI→Linux owned-session,
owned-session→withResourceLifecycle, known-notice→async-subprocess, Windows
registration→windows-native-host-ui, accessibility launcher→LinuxProcessBackend.
Injected handlers/дочерние профили остаются DYNAMIC_RUNTIME.
Модель20nodes/51edges; итоговый framework receipt — PROJECT_STATUS.

Итог29.10: Windows headless framework1556/1556PASS=824+32+700,193.472s,
receipt fc185f36-1f84-40e5-9a23-d0631fddf360. Inventory1987unique,1513baseline
IDs сохранены. Late notice-only отделён от strict assert/close; native synthetic
3/3PASS не подменяет GUI продукта. Карта20nodes/51edges/45flows генерируется
собственным генератором; JSON/HTML/lock проверяются вместе.

Финальный lifecycle29.10: exact source queries подтвердили четыре relations
в lifecycle-map-metadata receipt: qualifier→windows-owned-updater import,
Linux diagnostic→owned-session import/call, native PowerShell close branch
→owned-powerpoint-close dot-source (DYNAMIC_RUNTIME), updater→runSubprocess.
Новые evidence внесены в существующие nodes/edges;20nodes/51edges/45flows.
Windows native8/8PASS+PPTrepeat2/2PASS, defaultR7updater2/2PASS; LastSaved
в новых native повторах NOT_OBSERVED, sequence oracle10PScontrolsPASS.
Общий framework1561PASS198.016s; Linux scopes/NOT_RUN отдельно в статусе.
