# Четвёртый async batch: lifecycle CLI —21.10.2026

## context_gate_v1

Перед началом fetch обоих main: FW3f4f015, CP3e8337c; новых commits origin/main
нет, оба дерева чистые. Прочитаны актуальные PROJECT_STATUS и AGENTS обоих
проектов. Предыдущие Mac03fb189/eb0f26e учтены через общий helper/guards;
Mac PASS не переносится на Windows. Product sources и native builds неизменны.

SocratiCode1.12.0 health OK; FW GREEN2563chunks/498files/1179edges, watcher
active, последний incremental2files/3chunks24.8s. CP GREEN784chunks/92files/
81edges,11context artifacts835chunks. Indexed commit UNKNOWN. Context search
нашёл актуальный FW status и предыдущий Windows report. Linked source search
нашёл close-without-save/data-undo-redo/break-restore wrappers. Symbols:
runSubprocess line20; flow append→emit, abort→stop. Graph helper19importers.
Impact символа вернул0 вопреки graph: IMPACT_RESULT_INCOMPLETE. Graph отдельного
старого wrapper RESULT_MISSING, top-level entrypoint NO_SYMBOL; exact source
и package.json подтверждают CLI caller. Native связь DYNAMIC_RUNTIME/NOT_RUN.
Карта FW3f4f015 содержит прежний lock03fb189/dirty; новые imports проверяются
собственным генератором, CP использует только свой генератор. Изменения общего
helper/locks не нужны: не меняются ни API, ни все существующие callers.

## Модель и oracle до реализации

Пять простых wrappers: percent-close-without-save, percent-data-undo-redo,
percent-crash-recovery, percent-free-watermark, percent-xlsx-break-restore.
Первые4: args test,spec,--project=r7-desktop,--workers=1; последний:
test,--project=r7-desktop,spec. Spec первого bar-close-without-save-diagnostic;
остальные одноимённые percent spec. enabled=true у всех, только close задаёт
SLIDER_CLOSE_CHART_TYPE=100percent. Inherited FREE/ENTERPRISE, cwd и literal
sentinel должны сохраниться. Нет нового lock/таймера/отмены/параллельного GUI.
Один child→его close→exit; последовательность шагов внутри specs неизменна.

Test basis: буквальная матрица argv/env прежних CLI, заданная до переноса.
Независимый oracle: безопасный Node stub отражает реальные argv/env и журнал
start/end; ожидаемые selectors не вычисляются из новой реализации.
Классы: exit0/7, inherited FREE/ENTERPRISE; границы parent/child close и exit;
negative настоящий ENOENT executable и отдельный MODULE_NOT_FOUND CLI.
Два независимых stub invocation используют разные tmp dirs/PID, Promise.all
применяется только к ним. Существующий ordered FREE→ENTERPRISE/lock/busy/fail-
stop controls остаются. Реальные licenses не выдаются и hosts не запускаются.

Методики: K-KULIKOV-STATE-SEQUENCE, K-KULIKOV-EQUIVALENCE-REPRESENTATIVES,
K-MOHAN-FASTEST-SUFFICIENT-LAYER, K-TANG-MOCK-LIMIT,
K-TANG-TEST-DATA-ISOLATION; taxonomy/conflicts сверены. Primary layer framework
unit/subprocess integration, не продуктовый E2E. Достаточность: каждый CLI
пересекает обе роли/exit0/7 и обе разные launch errors; typed guards проверяются
настоящим ESLint API, baseline уменьшается лишь на5перенесённых записей.
Signal/null mapping остаётся source parity; process-tree cleanup не доказан.
Atomics wrappers отложены: нужен observable release predicate/deadline.

## Изменения и ограничения

Перенесены ровно5CLI; typed scope src/config, async unit, fastCLI и21CLI
(20percent+ordered regression). Legacy baseline100identities/104calls,
удалены ровно5записей, не пересоздавался. Общий runSubprocess не менялся.
Четыре wrapper используют process.exitCode после close вместо process.exit,
break-restore сохраняет условие nonzero. При настоящем spawn rejection общий
helper теперь выводит ошибку; старые первые4CLI её не печатали. Exit остаётся1,
byte-identical stderr этого старого launch failure не обещается. Обычные child
stdout/stderr и exit0/7 сохранены. Новый timeout/cancellation не добавлен.

tests/unit/async-windows-cli.spec.ts расширен без конкурирующего helper:
общий Node stub дополнен closeType, прежние ordered role/lock checks сохранены.
Literal CLI controls55PASS18.0s на Windows10.0.26220, Node22.22.0,
Playwright1.61.0; framework base3f4f015. Полный lint/typecheck PASS.
Повторный focused95×2:186PASS/4POSIXSKIP1.1m; полный unit1021:
1016PASS/5SKIP1.5m. SKIP не включены в PASS:2POSIX signal tests и3Mac
filesystem tests (два symlink и FIFO). Логи в
artifacts/async-lifecycle-batch-20261021/{focused,repeat,unit,lint,typecheck}.log.
Команды: npm run lint; npm run typecheck; npm run test:unit -- --workers=2
--reporter=line; focused async-subprocess/async-safety/async-windows-cli/
fast-regression-runner с --project=unit --workers=2 --repeat-each=2.
Независимое source/oracle review не выявило блокирующих ошибок. Входящий
SLIDER_CLOSE_CHART_TYPE=line→100percent проверен source, отдельный env collision
runtime control не добавлялся; normal closeType отражён stub в обеих ролях.
Native Windows/Mac и реальные spec routes NOT_RUN; GUI/установка/Bitrix не
выполнялись. Этот framework PASS не означает приёмку продукта или ускорение
полного продуктового регресса.
