# Быстрый headless регресс

Все runtime-инструменты прогона принадлежат `charts-autotests`; Codex/OpenCode,
MCP, skills и NodeRepl не требуются. Для пользовательского CLI/GUI с единым
планировщиком и setup качества см. [переносимое выполнение](portable-execution.md).
`npm run test:plan -- configs/regression-plan.framework.json` запускает
независимые jobs асинхронно. `npm run test:ui -- --plan configs/regression-plan.framework.json`
показывает их в проектном локальном GUI с теми же verdicts и ресурсами.
Наличие GUI не меняет primary layer проверки и не означает native PASS.

Строгий self-check по архитектурному реестру: `npm run test:framework`.
[Слои, платформы, CLI и миграция](test-architecture-migration.md).
Ниже сохранён совместимый legacy fast-runner: его project-группы смешивают
framework и product source checks; это не чистый профиль framework.

Запуск из корня charts-autotests:

```powershell
npx tsx scripts/run-fast-regression.ts --workers 6,2,2
```

Для снижения нагрузки параллельно с native QA: `--workers 3,1,1`.
Без параметра используются6/2/2; допустимы1..8workers на группу и не более10
суммарно. Значения не являются обещанием ускорения: сравнивать нужно реальные
durationMs на сопоставимой машине/build/coverage, без вывода о скорости по
одному прогону.

## Три независимые группы быстрого прогона

1. unit: переносимые функции, oracles, adapters с изолированными fixtures.
2. contract/inventory/config: контракты, наличие сценариев и настройки.
3. webview-chromium: Playwright headless Chromium; работающий target editor
   требуется bootstrap-сценарию отдельно.

Это группы запуска, а не замена архитектурным слоям. Обязательная архитектура
из AGENTS.md: быстрые unit/contract/file проверки, реальный headless
editor/component/integration и компактный native E2E четырёх Windows-хостов.
Нынешние mock webview tests не заполняют пробел реального editor regression.

API `runFastRegression({root,artifactRoot?,workers?,env?}, injectedSpawn?)`
находится в src/config/fast-regression-runner.ts. CLI вызывает локальный
node_modules/@playwright/test/cli.js через текущий Node process.execPath,
без shell и без глобальных env изменений. Три children запускаются
асинхронно, `Promise.allSettled` дожидается всех, включая failures.
Child считается завершённым после close, когда stdout/stderr закончены;
process kill и desktop jobs отсутствуют.

Каждый запуск получает UUID-каталог artifacts/fast-regression/<UUID>.
В каждой группе: results/, process.log(до1MiB), report.json. JSON reporter
получает отдельный PLAYWRIGHT_JSON_OUTPUT_NAME, CLI reporter=line,json
заменяет общие HTML/JUnit reporters. Нет перезаписи общей отчётности.
summary.json содержит результаты, exitCode и startedAt/endedAt/durationMs
запуска и каждой группы. UTC timestamps служат для журнала;
монотонный performance.now — для длительности, без зависимости от перевода
системных часов. Старые receipts без этих полей не дополняются вымышленными
измерениями задним числом.

## Значение результата

- PASS: process0, валидный отчёт, есть passed tests, нет fail/flaky/skip.
- FAIL: nonzero/signal, неожиданные failures, flaky либо report.errors.
- PARTIAL_SKIP: выполненная часть без failures, но остались skips.
- NOT_RUN: валидный пустой отчёт без выполненных проверок.
- REPORT_MISSING: отсутствующий/невалидный JSON или счётчики.
- RUN_ERROR: ошибка запуска/чтения процесса, не продуктовый баг.

Общий exit0 только для всех PASS; exit1 для FAIL/REPORT_MISSING/RUN_ERROR;
exit2 для неполного выполнения без таких ошибок. Bootstrap SKIP при
недоступном SLIDER_EDITOR_BASE_URL не превращается в продуктовый PASS.
Платформенные Mac-only skips на Windows также сохраняются в отчёте.

## Квалификация и первая реальная проверка

Unit используют injected spawn с barrier: каждый из трёх children ждёт
появления остальных. Проверяются уникальность output разных запусков,
fail propagation, missing report, skip и worker budget. Это квалификация
планировщика, не запуска браузера/Office.

Основной Windows-сеанс реально выполнил CLI с3/1/1, receipt UUID
2092828a-5ae3-4c11-89a1-f6fe8ba477b8:
unit898PASS/3SKIP, contract+inventory+config15PASS,
webview2PASS/1SKIP, unexpected0/flaky0, общий exitCode2.
Это ограниченный smoke headless pipeline; полный GUI релиза им не принят.
Этот первый receipt создан до добавления durationMs/start/end.

Mock Office bridge проверяет контракт кода при искусственном bridge и
обязан называться mock qualification. Headless Chromium и mocked Office
не заменяют native PowerPoint/Excel/Р-7: COM/VSTO/OnlyOffice plugin,
фокус, реальные файлы, installed payload, native Save/restart, лицензии и
межпроцессные ограничения требуют самостоятельных Windows GUI сценариев.
Нативные PASS/FAIL привязываются к host/build и не наследуются из fast layer.


## Поток результатов и общий subprocess —21.10.2026

CLI теперь печатает NDJSON-события group-start, output и group-end по мере
выполнения. В output содержатся текущие строки Playwright line reporter с
результатами тестов; это поток текста, не отдельный структурированный test-end.
Тот же порядок событий асинхронно сохраняется в <UUID>/progress.ndjson.
Итоговый JSON summary печатается после всех групп; промежуточный FAIL не отменяет
независимые siblings. Ошибка записи progress или observer даёт общий exit1,
даже если функциональные группы PASS; progressErrors сохраняются в summary.

spawnFastChild переиспользует src/config/async-subprocess.ts. API runSubprocess:
executable + literal args, shell:false, копия env, ignored stdin, stdout/stderr
pipe, close barrier. maxOutputBytes по умолчанию1MiB — общий лимит захвата и
трансляции output; после лимита streams продолжают дочитываться, но текст
больше не передаётся observer. Результаты group-end и summary от лимита не зависят.
Ограниченный process.log не является полным raw log большого прогона.

Опциональные timeoutMs/AbortSignal останавливают только непосредственно
созданный PID, SIGTERM и после killGraceMs SIGKILL; Promise ждёт close.
Process tree cleanup не обещается: потомки с унаследованными streams могут
задержать close. Не применять эту отмену к Office/Р7 launcher/Playwright дереву
без отдельного lifecycle. Default fast-runner и пять native wrappers не
включают timeout/cancel. code0 после timeout/abort НЕ означает успех;
вызывающий код обязан проверить timedOut/aborted. Spawn и observer errors reject.
Callback onOutput/onProgress синхронный; async callbacks не поддерживаются.
UTF8 chunk decoder, bounded capture, listeners/timers cleanup проверяются unit.

Первые CLI, переведённые без изменения spec/env/exit semantics:
run-r7-percent-grid.ts, run-r7-percent-axis-visibility.ts,
run-r7-percent-legend.ts, run-r7-percent-legend-item.ts,
run-r7-percent-data-table.ts. Их команды из package.json сохранены.
Установка, native GUI и Windows runtime этим блоком не квалифицируются.

Проверки без GUI из корня charts-autotests:

```sh
npx playwright test tests/unit/async-subprocess.spec.ts tests/unit/fast-regression-runner.spec.ts --project=unit --workers=2 --reporter=line
npm run typecheck
```

Async helper self-tests запускают только node children и temporary CLI stubs,
не Office/Р7. Полный fast CLI включает headless Chromium, поэтому при запрете
GUI/browser runtime использовать unit-квалификацию и безопасный stub pipeline.

Windows21.10: helper/fast-runner проверены вместе с16мигрированными CLI через
Node stubs и реальный ESLint API; [результаты и scope](async-safety-guards.md).
Spawn rejection обязан завершить siblings и сохранить RUN_ERROR/group-end;
pre-abort проверяет отсутствие marker после положительного marker control.
Process-tree cancellation, structured test-end и реальные native routes
этим блоком не квалифицируются. POSIX-only SKIP не включены в Windows PASS.
