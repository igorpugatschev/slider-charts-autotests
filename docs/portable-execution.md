# Запуск без привязки к исполнителю

Исследование, регресс и вспомогательные runtime-инструменты принадлежат
`charts-autotests`. Пользователь, CI и агент запускают одни команды. Codex,
OpenCode, MCP, персональный skill и NodeRepl не являются обязательными
зависимостями прогона. Запуск доступен из терминала и через проектный GUI;
GUI использует тот же планировщик, отчёты и правила ресурсов.

## Подготовка и быстрый запуск

Из корня клона с установленными Node.js/npm, Git и Python3 (для технических
controls helper). На Windows команда Python — `python`, на macOS/Linux —
`python3`; другой executable задаётся `CHARTS_PYTHON`. Это стандартный runtime,
проектные сценарии и координация остаются на TypeScript:

```sh
npm ci
npm run lint
npm run typecheck
npm run qa:portable
npm run test:framework
npm run test:architecture:inventory
```

`test:framework` выбирает framework-узлы архитектурного реестра.
`test:architecture:inventory` только собирает инвентарь: `COLLECT_ONLY`
не означает прохождение тестов. Product/source и native-профили требуют
своих исходников, установленного продукта и настроек стенда.
Подробности: [классификация и выбор тестов](test-architecture-migration.md).

```sh
npm run test:plan -- configs/regression-plan.framework.json
npm run test:ui -- --plan configs/regression-plan.framework.json
```

Первая команда выполняет план сразу. Вторая печатает URL вида
`http://127.0.0.1:<порт>/`: его можно открыть обычным браузером и нажать
«Запустить выбранный план». GUI показывает выбранные ID, ход выполнения,
результаты и пути evidence. Открытие GUI не является PASS. План фиксируется
при старте сервера; HTTP не принимает команды, пути или замену плана.
POST защищён точным Host/Origin, session nonce и JSON. Сервер слушает только
loopback. Повторный запуск во время активного получает409. Ctrl+C прекращает
приём новых запросов и ожидает активный прогон вместе с cleanup.

Реализация: [project-ui.ts](../src/config/project-ui.ts),
[HTML интерфейса](../src/ui/index.html),
[HTTP qualification](../tests/unit/async-project-ui.spec.ts).
Playwright `--ui` с `--test-list` не применяется: установленный Playwright
не переносит этот selector в UI-mode, что допускает выбор лишних тестов.

## Слои и асинхронность

1. Unit, contracts и file/model проверки — быстрый основной регресс.
2. Реальный editor/component/integration — headless браузер с отдельными
   contexts и подтверждённым bundle/bridge.
3. Native E2E — компактные проверки интеграции host, файлов, лицензии,
   Save/reopen/restart. Windows включает Excel, PowerPoint и обе Р-7
   специализации; результаты каждого host независимы.

Mock bridge квалифицирует harness, а не приложение. Headless Chromium
не заменяет Office/Р-7; свёрнутое окно Office не является headless режимом.
Независимые сценарии проектируются с собственными документами, каталогами,
портами, отчётами и cleanup. Все сценарные I/O и старты — async/await.
Зависимые действия внутри host выполняются последовательно.

## План независимых jobs

Схема и исполнитель: [regression-plan.ts](../src/config/regression-plan.ts).
В плане `version:1`, `concurrency:1..8`, непустой `jobs`.
Каждый job задаёт:

- уникальный `id`, literal `command`/`args`; `$node` означает текущий Node;
- `dependsOn`: следующий шаг начинается только после PASS всех зависимостей;
- `resources`: одинаковые имена исключают пересечение внутри этого плана;
  ведущие и хвостовые пробелы в имени отвергаются;
- относительный `report`, `reportKind:playwright|architecture|receipt`;
- `native`, и при необходимости процессный `env`.

`{runRoot}` в argv/env разворачивается в собственный каталог job. Планировщик
также задаёт `CHARTS_RUN_ROOT`, `CHARTS_JOB_REPORT` и отдельный путь JSON reporter.
Старый runner, использующий другую переменную каталога, должен явно получить
её через `env`; собственный UUID планировщика сам по себе не изолирует все
побочные эффекты legacy-команды.

Не включайте два jobs с общим изменяемым документом или GUI-фокусом как
независимые. Общий desktop input требует одного resource, например
`windows-desktop-input`; разные family leases не защищают общий фокус.
Внешние процессы и отдельные планы дополнительно защищаются существующими
host/license leases. `resources` не заменяет эти locks. Cleanup FAIL помещает
ресурс в quarantine до конца плана, следующие конфликтующие jobs — NOT_RUN.
Независимые siblings завершаются даже после ошибки одного из них.
Автоматический timeout/kill дерева Office/Р-7 не включается.

В `artifacts/regression-plan/<UUID>/` сохраняются `summary.json`,
`progress.ndjson`, а в подкаталогах jobs — `process.log` и отчёт.
Текст output ограничен; итоговый отчёт проверяется отдельно.
События `job-start`, `output`, `job-end` дают раннюю обратную связь.
Callback progress может вернуть `void` или `Promise<void>`: observer вызывается
по очереди событий, его завершение ожидается до summary. Ошибка observer
сохраняется в `progressErrors` и запрещает общий PASS.

| Результат | Значение |
|---|---|
| PASS | Есть реальные passed проверки, валидный полный отчёт, процесс0, cleanup подтверждён при его необходимости |
| FAIL | Ошибка теста/процесса, flaky, cleanup или progress |
| INCOMPLETE | SKIP, пустой denominator или collection-only; это не PASS |
| RUN_ERROR | Ошибка запуска, чтения или структуры отчёта; продуктовый баг не доказан |
| NOT_RUN | Зависимость не PASS либо ресурс quarantined |

Общий exit0 возможен только для всех PASS; exit1 — ошибка, exit2 — неполное
выполнение без ошибки. UI отображает ровно этот результат, не создаёт
самостоятельный продуктовый вердикт.

## Исследовательский контекст из Git

```sh
npm run qa:research -- --source ../slider-charts-core --base BASE_SHA --head HEAD
npm run qa:research -- --source ../slider-charts-ms-office --base BASE_SHA --out artifacts/research
```

Сначала refs разрешаются в точные commits, затем diff и Git blobs читаются
по этим SHA. Исходники не изменяются. Пакет содержит changes, hashes,
TS/JS imports, symbols и синтаксис вызовов с номерами строк. Это структурные
сведения, а не доказанные semantic call edges или oracle. Dynamic calls
помечаются `DYNAMIC_RUNTIME`; C#/VSTO AST не поддержан, требуется отдельный
анализ исходников и runtime. Dirty checkout отмечается, однако содержимое
незакоммиченных правок не анализируется: вход — `COMMITTED_GIT_BLOBS`.
Активные env/auth/credentials не читаются; текст blob целиком в пакет не пишется.
`CONTEXT_READY` не является результатом тестирования.

Graphify и другие исследовательские средства агента могут давать дополнительный
контекст по правилам управляющего проекта. Их отсутствие не препятствует
пользовательскому запуску исследовательского CLI и регресса.

## Project-owned инструменты качества

Нужны Git, Python3.11+ и npm. На Windows по умолчанию вызывается `py -3.12`,
на macOS/Linux — `python3`; `--python` задаёт иной executable.

```sh
npm run qa:tools:setup -- --dry-run
npm run qa:tools:setup -- --apply
npm run qa:quality
npm run qa:quality:changed
npm run qa:coverage
```

При обычном `npm run` путь npm CLI берётся из `npm_execpath`.
Для прямого запуска setup можно явно передать `--npm-cli /path/npm-cli.js`.
Dry-run не устанавливает пакеты. Apply требует доступа к GitHub/PyPI/npm и
загружает закреплённые [lock-файлом](../configs/quality-tools.lock.json)
crapper/dryer commits, Python packages, parser cache и c8 с npm lock.
Каталог по умолчанию — ignored `tools/quality` внутри проекта, включая venv
и parser cache. Несовпадающий или изменённый existing checkout отвергается:
installer не выполняет reset/clean и не удаляет чужие файлы. Полная
герметичность Python build backend этим lock не заявлена.
`UB_TOOLS_DIR` сохранён только как явный override; автоматической зависимости
от соседнего `../ub-tools` нет. Python здесь — техническая инфраструктура.

## Windows native lifecycle

На Windows дополнительно требуется PowerShell7 (`pwsh`) и установленные hosts.

```sh
npx tsx scripts/run-owned-windows-host.ts config.local.json scenario.ts
npm run qa:hosts:prepare -- artifacts/own-host-new-run
npm run qa:hosts:qualify -- artifacts/own-host-new-run/manifest.json
```

Перед qualification проверьте executable/launcher в подготовленном manifest:
prepare содержит локальные Windows defaults и только создаёт документы.
Qualify реально запускает hosts, поэтому исполняется на свободном стенде.
Можно выбрать `--hosts=powerpoint,excel`; обе Р-7 специализации разделяют family.

По умолчанию используется проектный Win32 adapter: проверяет собственные
PID/executable/start/HWND/title и адресно отправляет WM_CLOSE. Он реализует
`assertDocument` и `requestClose`; произвольные действия GUI, импорт и полный
продуктовый сценарий автоматически не переносит. Scenario-модуль должен
использовать проектные adapters. Сохраняются family leases, ownership и
quarantine; неожиданный Save prompt — cleanup FAIL без kill/discard.
Трёхаргументная форма `config bridge scenario` и injected Sky bridge сохранены
для legacy-совместимости. Зависимый от Sky сценарий требует миграции и не
считается квалифицированным переносимым сценарием только из-за нового caller.
Подробности: [контракт lifecycle](owned-windows-host.md).

## Доказательства и границы

Переносимые controls: [HTTP GUI](../tests/unit/async-project-ui.spec.ts),
[plan/report guards](../tests/unit/async-regression-plan.spec.ts),
[исследование](../tests/unit/async-research-context.spec.ts),
[bootstrap](../tests/unit/async-quality-tools-setup.spec.ts),
[native CLI](../tests/unit/async-native-host-cli.spec.ts).
Новые измерения и native receipts фиксируются в
[PROJECT_STATUS](../PROJECT_STATUS.md) с platform/build/coverage и путями artifacts.

Native macOS в этом блоке — NOT_RUN; Windows PASS на Mac не переносится.
Linux owned-PID lifecycle проверен отдельно:2/2PASS на Debian12/WSL2 через
штатный private DBus launcher, с подтверждённым cleanup. Это не полный
продуктовый регресс и не проверка чистого Linux npm ci. Установка quality
tools на чистой macOS/Linux среде требует самостоятельной проверки. Наличие
платформенных runners не означает покрытия всего Windows набора; время или
ускорение без сопоставимых прогонов не обещаются.


## Проверка предупреждения регистрации Р-7

Общая политика пользователя Windows/Linux: [known-ui-notices.json](../configs/known-ui-notices.json).
Точное предупреждение о регистрации закрывается OK, сценарий продолжается.
Windows adapter использует собственный PID/executable/start и dialog owner;
UIA и native class проверяются раздельно, действие — адресный BM_CLICK.
Прежний MS helper Close-ModalDialogs изучен, его generic первая кнопка
не заменяет точную политику Р-7. Linux adapter использует собственный transport;
его verdict и факт появления предупреждения указаны отдельно в PROJECT_STATUS.

Для проверки синтетического Windows close-контракта есть явный native opt-in:

```powershell
npm run qa:hosts:control -- artifacts/own-close-control --allow-native
```

Этот профиль создаёт собственные WinForms окна; обычный headless framework
его не запускает. Receipt отправки WM_CLOSE не является доказательством выхода:
общий lifecycle отдельно ждёт PID/family/launcher и сохраняет cleanup failure.

## Linux native lifecycle

Linux lifecycle запускается обычным пользователем из отдельного Linux
checkout с собственными node_modules. Обе npm команды ниже используют
проектный private DBus launcher:

```sh
bash scripts/linux/setup-runner-dependencies.sh --dry-run
# Git-only установка при необходимости и явном разрешении оператора:
sudo bash scripts/linux/setup-runner-dependencies.sh --apply
npm run qa:r7:linux:lifecycle
# Отдельный продуктовый профиль; не входит в lifecycle scope:
# npm run test:r7:linux
```

Раннеру нужны Git, Node/npm, Python3/libatspi для notice helper,
dbus-run-session и Xvfb/X11 utils,
Р-7 и установленный плагин. Проектный bootstrap не устанавливает продукт.
Git helper ограничен Debian/apt и Git-зависимостями; другие distro требуют
своей установки Git. Linux application lock по умолчанию лежит в локальном
tmpdir; shared Windows/WSL mount не должен быть доменом PID-lock. Legacy Linux
entrypoints обязаны использовать тот же стабильный SLIDER_R7_ARTIFACT_ROOT.
Проверенный native lifecycle использовал штатный CDP8080; неподтверждённый
custom port нельзя считать квалифицированным. TERM/KILL cleanup отдельно
от обычного Quit. Для GUI framework controls нужен стандартный Chromium:

```sh
npx playwright install chromium
```


[Точный список49перенесённыхCLI и scope проверок](async-cli-migration-2026-10-29.md).


Linux native результат29.10.2026:2/2success/body-errorPASS, cleanupPASS на
Debian12/WSL2, UID1000, Node22.14.0, Р‑7 2026.3.1-3617, Diagram12.0.0.
Own AT-SPI tree прочитано на startup/cleanup:4×NOT_OBSERVED. Реальный ACK
регистрации — NOT_RUN, поскольку предупреждение не появилось; synthetic
controls не заменяют native interaction.

Evidence: `artifacts/portable-native-linux-normal-a11y/lifecycle-6a987ba6-26e8-4c6a-94d2-3640b930a851/qualification.json`
и `artifacts/linux-accessibility/scope-3f1815ac-2e46-413f-bb94-be1c2aaf4a8d.json`.
Второй receipt подтверждает child0, serviceCleanup=true и runtimeRemoved=true.
Измеренная toolchain: mounted Windows source/JS dependencies + отдельный
гостевой tsx4.22.4 loader; чистый Linux npm ci и native Mac остаются NOT_RUN.

[Linux: воспроизводимая qualification lifecycle, Git bootstrap и точные границы](linux-lifecycle-qualification.md).


Штатные Linux команды выше используют project launcher
`scripts/linux/run-with-accessibility.ts`: отдельная DBus-сессия и OS-local
XDG runtime0700, QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1 только процессу. Унаследованные
DBUS/AT_SPI addresses не переносятся в private child environment. Лончер ждёт
job и адресную очистку только своих AT-SPI служб; ошибка cleanup не PASS.
Он не использует agent preloads/execArgv. Обычный loader — локальный npm tsx;
`CHARTS_TSX_IMPORT` допускает явный локальный runtime override. Для WSL нужен
собственный Linux node_modules/npm ci; проверка source mount с guest loader
отдельно фиксируется как qualification toolchain, не clean install.

Проверка существующего Windows пути (default backend/factory):

```powershell
npm run qa:r7:windows:default -- --allow-native
```

Это blank PPTX/CDP/body-error/cleanup scope; старое forced session.close
не переименовано в штатный Quit. Неизвестный updater prompt даёт отдельную
startup precondition; правило OK регистрации не распространяется на обновление.


## Повторный Windows lifecycle29.10

Проектный own adapter: PowerPoint/Excel/Р-7 Презентации/Р-7 Таблицы8/8PASS
(success и intentional body-error; фактический PID/family/launcher exit).
PowerPoint повторён на новых fixtures2/2PASS. LastSaved в повторах не появился;
ветка его повторного WM_CLOSE проверена отдельными pure PS controls.
Неизвестный Save prompt/другой документ/изменение ownership остаются отказом.

Отдельное явное решение пользователя для updater2026.3.1.3617:

```powershell
npm run qa:r7:windows:default -- --allow-native --skip-update-version=2026.3.1.3617
```

Helper нажимает только проверенную «Пропустить эту версию», не скачивает
обновление. Windows default profile2/2PASS; первый SKIPPED_VERSION, следующий
NOT_OBSERVED. Registration-only hook не расширяется до generic updater handler.
Правило OK регистрации и Skip обновления распространяется на все3Linux-среды;
отсутствие диалога не доказывает выполнение действия. Отдельные результаты
платформ и границы — PROJECT_STATUS.


## Три Linux-среды: свежая проверка29.10

[Матрица lifecycle Debian12, ALT11 и RED OS8.0.3](linux-three-lifecycle-2026-10-29.md):
Debian public2/2 PASS; ALT11 limited own-host/CDP2/2 PASS, public DBus/notice
NOT_RUN; REDOS own editor запущен, CDP не готов — оба case NOT_RUN,
TEST_ENV_GAP. Во всех завершённых native attempts cleanup собственного scope PASS.
Реальные ACK/SKIP и чистый Linux npm ci не объявляются PASS.
