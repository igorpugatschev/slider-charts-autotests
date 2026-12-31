# Async guards и перенесённые CLI —21.10.2026

## Что защищено

`npm run lint` использует те же guards, отдельный обязательный этап не добавлен.
Typed правила: no-floating-promises (ignoreVoid:false), no-misused-promises,
await-thenable. Scope перечислен в eslint.config.js: src/config, async unit tests,
fast-runner CLI,29мигрированных percent CLI и ordered run-r7-regression.ts. Остальные файлы не объявляются
прошедшими полный typed async аудит. Расширять scope следующими проверенными
батчами; новую самостоятельную сценарную зону включать явно.

Потерянный Promise, void Promise, забытый await Playwright assertion, async
forEach и Promise callback вместо void отвергаются. await Promise.all и
обработанный catch допускаются. Чистые вычисления не обязаны возвращать Promise.

AST правило async-safety/no-blocking-io работает во всех src/**/*.ts и
scripts/**/*.ts: именованные/alias/namespace/default imports node:fs/fs,
node:child_process/child_process, fflate; вызовы *Sync и глобальный Atomics.wait.
Поддержан статический computed member fs['readFileSync']; strings/comments
не анализируются как код, локальные затенённые identifiers не считаются imports.

## Legacy baseline

configs/async-blocking-baseline.json содержит91идентичность/95вызовов после
пятого batch. Это не95багов: среди записей есть синхронный генератор карты.
Ключ: относительный путь + API + SHA256 точного текста AST call (trim краёв),
значение: разрешённая кратность. Новый/изменённый/дублированный вызов в том же
legacy файле вызывает lint error. Нет blanket file ignore и автоматического
обновления baseline при lint. Содержимое исключений проверяется code review;
при переносе убирать соответствующие записи, не регенерировать их ради PASS.

Windows21.10: CRLF перед hash нормализуется в LF, соответствуя Git checkout.
Другие пробелы/аргументы не нормализуются; реальный ESLint control проверяет
CRLF positive и duplicate/changed negative. Baseline не пересоздавался.
Из общего lint исключены только локальный Python runtime .local/python-ms-cf
и сохранённая копия .local/shared-ledger-preserved; src/scripts не исключены.

Граница: динамические require/import, передача sync function через переменную
и сторонние пакеты не квалифицированы этим rule. Также он не доказывает
отсутствие CPU-heavy циклов/JSON/raster работы. Это статический guard известных
I/O APIs, а не runtime profiler. Baseline не блокирует все изменения вызовов
вне AST CallExpression; нужна инженерная проверка зависимостей.

## Перенесённые CLI

Второй batch: run-r7-percent-external-legend.ts,
run-r7-percent-annotation-lines.ts, run-r7-percent-annotation-edit.ts,
run-r7-percent-annotation-delete.ts, run-r7-percent-gap-connector.ts.
Сохранены spec/env, включая annotation-delete-history.spec.ts. Только ожидание
процесса заменено на await runSubprocess; native parallelism/timeout не включены.
Команды package.json неизменны. Предыдущие5CLI и live progress сохранены.

## Повторение без GUI

Windows batch: percent-core, percent-label-format, percent-label-layout,
percent-scale-range, percent-xlsx-lifecycle и ordered run-r7-regression.
Всего16CLI. FREE→ENTERPRISE остаётся последовательным; enterprise lock
удерживается до close и освобождается в finally при nonzero/spawn error.
tests/unit/async-windows-cli.spec.ts проверяет literal args/env/exit0/7,
настоящий ENOENT executable, missing CLI MODULE_NOT_FOUND, занятый lock,
fail-stop, независимые temp dirs/PID и typed guards каждого из6файлов.
Pre-abort control helper исправлен: Node получает marker path; positive
control доказывает работоспособность marker до проверки отсутствия запуска.
Fast-runner дополнен spawn rejection/siblings/progress control.
Atomics wrappers отложены до квалификации observable resource predicate.

```sh
npm run lint
npm run typecheck
npx playwright test tests/unit/async-safety.spec.ts tests/unit/async-subprocess.spec.ts tests/unit/fast-regression-runner.spec.ts --project=unit --workers=2 --reporter=line
```

Async-safety unit вызывает настоящий ESLint API на bad/good snippets; snippets
не исполняются. Проверяются rule IDs, а не строки самой конфигурации.
Legacy negative controls: точный один вызов разрешён, второй и изменённый
отклоняются. CLI transport тест запускает10wrapper через временную заглушку
Playwright с exit0/7 и literal stdout/stderr; установленный host не открывается.
Windows native/реальные GUI маршруты NOT_RUN, установка/GUI остаются на паузе.

## Результаты Mac21.10

Полный unit963/963PASS22.0s; focused37×2=74PASS12.9s; полный npm run lint
и typecheck PASS.14новых guard cases. Логи artifacts/async-guards-review/
unit.log,repeat.log,lint.log (ignored). Ускорение полного продуктового регресса
не измерялось; это квалификация transport и статических guards.

## Результаты Windows21.10

Простые percent CLI завершены: [пятый batch](async-cli-batch5.md).
Текущий typed scope30CLI+fastCLI, src/config и async unit. Из percent остаются
две составные enterprise-session/license-expiry-session, не простые wrappers.

Следующий lifecycle batch и его test basis: [четвёртый batch](async-cli-batch4.md).
Текущий typed scope21CLI; ниже сохранены результаты предыдущего checkpoint16CLI.

Windows10.0.26220/Node22.22.0/Playwright1.61.0, framework base03fb189.
Шесть новыхCLI:24PASS18.6s; финальные focused64×2:124PASS/4POSIXSKIP1.3m;
полный unit990:985PASS/5SKIP1.7m; полный lint/typecheck PASS.
Логи artifacts/async-windows-batch-20261021/{unit,repeat,lint,typecheck}.log.
Это transport/guard qualification; SKIP не PASS, native Windows и Mac нового
batch NOT_RUN. Product regression speedup не измерялся.
