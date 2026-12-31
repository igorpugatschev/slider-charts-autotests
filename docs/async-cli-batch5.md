# Завершение простых percent CLI —21.10.2026

## context_gate_v1

Fetch обоих main: FW e72a901, CP9ef76bb, новых commits origin/main нет,
деревья чистые. Статусы/AGENTS прочитаны; предыдущие Mac и Windows batches
сохранены. Переиспользуются runSubprocess и реальный ESLint guard; нового
helper/исключений нет. Native/GUI/установка/Bitrix запрещены этим scope.

SocratiCode1.12.0 health OK, FW GREEN2570chunks/498files/1184edges,
watcher active; последний incremental1file/1chunk5.8s. Context search вернул
актуальный FW status batch4. Linked search нашёл formulas/xlsx-formulas/
format-matrix; exact-content остальных известных wrappers выполнен по их
именам. Symbols runSubprocess:20, flow append→emit/abort→stop, graph24importers.
Impact0 противоречит graph — IMPACT_RESULT_INCOMPLETE, не нулевой blast.
Top-level wrappers: NO_SYMBOL; внешний caller — package.json scripts.
Лицензионные составные sessions не входят в batch. Locks/API/helper неизменны,
новые импорты CLI отражаются в существующем runner-scripts→config ребре.
Обе карты генерируются собственными генераторами; lock до commit — dirty
snapshot предыдущей ревизии. Indexed SHA UNKNOWN, source→payload NOT_APPLICABLE.

## Модель до реализации

Оставшиеся9простых wrappers: formulas, invalid-key, opened-workbook, visual,
xlsx-color-hash, xlsx-format-matrix, xlsx-formulas, xlsx-local-link, xlsx-path-change.
Каждый запускает ровно1child и ждёт close. Нет нового Promise.all внутри
wrapper, lock, timeout/abort или остановки дерева. Enterprise-session и
license-expiry-session остаются отдельными ordered flows на следующий этап.

Oracle: literal args/env прежних CLI, заданные до изменения; безопасный Node
stub отражает фактически полученные args, cwd,6разрешённых chart env и role.
Expected не вычисляется чтением новой реализации. Все env initially=line:
требуемая переменная переопределяется100percent, остальные наследуются.
Классы:FREE/ENTERPRISE×exit0/7, настоящий ENOENT executable, отдельный missing
CLI MODULE_NOT_FOUND. Границы:close до exit и отсутствие журнала при launch
error; visual --missing/без него, повтор --missing и посторонний флаг.
Специальный порядок args сохранён: formulas/color workers перед spec;
xlsx-formulas workers после spec/project; прочие project перед spec.
При --missing visual добавляет один --update-snapshots=missing, прочие args
не пересылаются. xlsx-formulas сохраняет прежние локальные process.env
присваивания (исполняется отдельным процессом), child helper копирует env.

Primary layer: framework unit/subprocess integration. Методы предыдущих batches:
state-transition, equivalence-partitioning, layered-functional-testing и scenario-
testing; карточки K-KULIKOV-STATE-SEQUENCE/EQUIVALENCE-REPRESENTATIVES,
K-MOHAN-FASTEST-SUFFICIENT-LAYER, K-TANG-MOCK-LIMIT/TEST-DATA-ISOLATION,
taxonomy/conflicts повторно применимы. Изолированные tmp dirs/PID/evidence,
Promise.all только независимым stub jobs; ordered lock tests сохранены.
Достаточность: каждая transport ветвь и special env покрыты literal oracle,
guard controls используют настоящий ESLint API. Native Windows/Mac, signal/null
mapping runtime и process-tree cleanup NOT_RUN; source parity не E2E proof.

## Реализация и проверки

Перенесены9CLI, typed scope расширен9записями (29percent+regression, также
fastCLI/src/config/async unit). Baseline уменьшен ровно9ключами до91/95;
новых исключений/regen нет. xlsx-formulas при spawn rejection теперь печатает
ошибку helper (раньше только exit1); обычные streams/exit сохранены.
Независимое source/oracle review не выявило ошибок. Guard/runtime helper и
составные sessions не менялись. Все тесты используют настоящий Node child,
включая ENOENT; missing module проверяется отдельно, не называется spawn error.

Windows10.0.26220/Node22.22.0/Playwright1.61.0, base FW e72a901:
CLI114PASS39.3s; полный lint/typecheck PASS. Повторный focused154×2:
304PASS/4POSIXSKIP1.5m; полный unit1080:1075PASS/5SKIP1.5m. SKIP не PASS:
2POSIX signal cases, два Mac symlink cases и Mac FIFO case.
Команды: npm run lint; npm run typecheck; npm run test:unit -- --workers=2
--reporter=line; focused async-subprocess/async-safety/async-windows-cli/
fast-regression-runner --project=unit --workers=2 --repeat-each=2. Evidence:
artifacts/async-percent-final-20261021/{focused,repeat,unit,lint,typecheck}.log.
Native/GUI/установка/Bitrix не выполнялись; Mac нового batch NOT_RUN.
