# Подтверждение CDP-узла — 06.10.2026

## Инвентарь релизных проверок — 07.10.2026

Основание: framework HEAD `b33fb935512e08cfd4320e40fef90da46dad3ada`,
рабочее дерево с незакоммиченными релизными проверками. `codemap.lock` относится
к 06.10; список tests в существующем `r7-tests` не включал новые файлы.
SocratiCode health: Docker/Qdrant и native Ollama доступны. Status framework:
green, 2022 chunks, watcher active; последний incremental завершён, граф
330 файлов / 790 рёбер. Snapshot графа примерно на 22 минуты старше текущих
правок тестов: `INDEX_STALE` для неподтверждённых последних изменений,
`fallback_reason`: точное чтение текущих imports, а не перенос runtime-выводов
из старого индекса. Указанная модель embedding относится только к поисковому
индексу, не к дополнительным вызовам генеративных моделей.

`codebase_graph_query(src/fixtures/synthetic-ms-migration-fixture.ts)` подтвердил
imports `src/ooxml/pptx-inspector.ts`, `src/presentation/blank-presentation.ts`
и consumers `migration-size-release.spec.ts`,
`tests/unit/fixtures/synthetic-ms-migration-fixture.spec.ts`.
`codebase_search(includeLinked=true, query="synthetic MS migration fixture createSynthetic migration")`
вернул helper и его unit-тест, подтвердив тот же импорт и явную attestation.
Точечное чтение текущих файлов
подтвердило imports и exports `createSyntheticMSMigrationFixture`,
`migrationDataHash`. Helper и оба теста добавлены к прежнему узлу `fixtures`.
Синтетический общий JSON не является оригинальным MS-файлом.

`codebase_graph_query(tests/r7-desktop/partial-label-text-release.spec.ts)`
подтвердил 6 imports: config, presentation, inspector, CDP, slider driver,
R7Application. Точное чтение всех 27 текущих `*-release.spec.ts` подтвердило
явный import `../../src/r7/windows/r7-application.js`. Генератор теперь
добавляет эти существующие tracked/untracked nonignored файлы в `r7-tests`
с проверкой реального import и evidence его пути; неизвестный новый import
вызывает ошибку вместо выдуманного подтверждения. Старые curated entries
сохранены. Это устраняет пропуски categories/data links, conditional colors,
full copy style, date/time, трёх eyedropper suites, formulas preview,
двух arrow suites, трёх linked formula suites, Mac/migration size,
milestone creation и partial label text.

Новые межмодульные рёбра не добавлены. Подтверждённые зависимости helper
перечислены выше, без расширения краткой курируемой модели этого подблока.
Символы/flow/impact: `NOT_APPLICABLE` для добавления инвентаря существующих
тестов без изменения выполняемого продукта или сценариев. Runtime PASS из
наличия файла не выводится. GUI не запускался; согласованную генерацию
`codemap.html/json/lock` выполняет основной агент отдельно.

До правок SocratiCode codebase_symbols(file=src/r7/cdp/cdp-client.ts)
и codebase_flow(entrypoint=receive,file=src/r7/cdp/cdp-client.ts,depth=3)
подтвердили транспорт и лист receive; WebSocket callback — DYNAMIC_RUNTIME.
codebase_graph_query(filePath=src/r7/cdp/cdp-client.ts) показал импорт в
R7Application и прежний unit-тест; codebase_impact(target=src/r7/cdp/cdp-client.ts,depth=2)
указал 73 затронутых файла. Точечное чтение подтвердило фильтрацию responses.

Новый символ captureEvents добавлен в тот же существующий cdp-узел.
Связь теста подтверждается его явным импортом CdpClient из указанного файла.
Краткая карта отражает транспорт, его потребителей и оба unit-набора.
Новые межмодульные рёбра не добавлены: API расширено внутри существующей границы.
Собственный npm run docs:codemap обновляет все три файла вместе.

06.10 после source catch-up: graph_query новых copy-style-data-invariants
и conditional-priority-release подтвердил явные imports config, presentation,
slider driver, R7Application; у CF также XlsxPreviewDriver и CdpClient.
Это тесты внутри существующего r7-tests узла; новых межмодульных рёбер нет.
Map добавляет эти тесты и free-label-position к существующим узлам.


06.10 новые graph_query подтвердили embedded-font-release (4 imports) и
Gantt milestone (6 imports), включая существующие config/presentation/driver/
R7Application, для Gantt также CDP и inspector. Rounding selection graph
подтверждает 8 imports, в том числе CdpClient для настоящих Home/End и Ctrl+S.
Добавленный alignment E2E остаётся внутри r7-tests; импорты проверяются отдельно.
Новые документы связаны явными ссылками из docs/qa/README.md; font-fixture README
связан из embedded-font-release.md. Это curated document links, не AST граф Markdown.

06.10 table-alignment-release graph_query подтвердил 6 imports:
config, CDP, blank-presentation, inspector, slider driver, R7Application.
Связи добавлены внутри прежнего r7-tests узла; новые module edges не нужны.

Собственный генератор исключает только codemap.html/json/lock; рукописный
cdp-events-verification.md включён в документальные ссылки. Graph_query
scripts/generate-codemap.ts подтвердил scripts/markdown-graph.ts; impact0
означает отсутствие AST callers, package.json явно запускает генератор.

06.10 graph_query line-legend-color-release и line-segment-release подтвердил
6 imports каждого: config, CDP, presentation, inspector, driver, R7Application.
line-cell-fill-release: 5 imports, включая XlsxPreviewDriver. Все в прежнем
r7-tests узле; новых межмодульных рёбер нет. line-release-checks связан из
docs/qa/README и явно ссылается на fixture README.

06.10 graph_query unavailable-link-release подтвердил 6 imports: config,
presentation, inspector, driver, XlsxPreviewDriver, R7Application. Cell fill
после усиления также импортирует inspector. Все внутри r7-tests. QA README
явно связан с unavailable-link-release.md; новых module edges нет.

06.10 повторный graph_query unavailable-link-release после native Ctrl+S:
7 imports, добавлен существующий CdpClient. Новых module edges нет.

06.10.2026 SocratiCode graph_query: gantt-task-date-selection-release.spec.ts —
6 imports (config, CDP, presentation, inspector, driver, R7Application);
local-sheet-unavailable-release.spec.ts и r7-spreadsheet-local-probe.spec.ts —
5 imports (config, CDP, cdp-targets, driver, R7Application). Новых product зависимостей нет;
все входят в r7-tests. WindowsTargetDiscovery используется локальными наследниками,
общий runner не менялся. Новый QA-документ связан из docs/qa/README и с fixture README.

07.10 checkpoint29/33: actual SocratiCode health green; framework graph rebuild
READY337files/836edges. Отдельные graph_query после rebuild подтвердили по6
imports у arrows-family-regression-release и copy-style-incompatible-release:
config, blank-presentation, inspector, CDP, slider driver, R7Application.
Migration-size-release:6 imports config/CDP/targets/driver/R7Application/
synthetic-ms-migration-fixture. Exact-content дополнительно подтверждает ExcelJS
для собственной пустой XLSX fixture; внешняя библиотека не выдаётся за product
source dependency. Новые tests остаются в прежнем r7-tests; module edges прежние.

Новые типы/подрежимы family19 и custompaint source guard — изменения test design,
не новые product modules. Native GUI runs ещё идут. 27740/28684 PASS и28686FAIL
сверены по receipts; line arrow test disk защищает projection стрелок/данных,
hide/family — full model. Whole release green не объявлен.
08.10 checkpoint31: граф framework штатно перестроен7.4s READY338files842edges; новые WindowsTargetDiscovery/PortOwnerCdpNotReady символы совпали с exact source. Qualified owner flow остаётся NO_SYMBOL/AST gap. Graph query Windows launcher:6 internalimports/117 consumers, impact103; width spec6imports config/CDP/presentation/inspector/driver/R7Application. Существующий r7-runtime дополнен подтверждёнными entrypoints/evidence/constraints; внутренних новых рёбер нет, node:http — builtin. State0 owner и PID0 loopback TIME_WAIT подтверждены boundeddiagnostics/nativeIPHelper; unit457PASS поддерживает guards, не заменяет GUI. Документация port-owner-state-research хранит версии/proofs/ограничения. 28622 threewidthPASS и28552 19PASS проверены отдельно;28180/28306 ещёOPEN.

08.10 final33: healthOK/frameworkgreen2089chunks graph340files854edges;
отдельныйgraph_query line-arrows-lifecycle-release подтвердил6imports config,
presentation,inspector,CDP,driver,R7Application. Новыхmoduleedges нет.
Source-backedfixedfixture captions family19/Area−25 подтверждены runtime;
SDK/disk/restart/fullmodel guards сохранены. Документы и testentrypoints
остаются в существующем r7-tests контуре. Следующийgen выполняется ownnpmcommand.
