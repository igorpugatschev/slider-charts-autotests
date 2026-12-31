# charts-autotests

> **Публичная портфолио-версия.** Внутренние адреса, учётные данные, имена заказчиков и персональные данные обезличены или удалены. История Git не содержит рабочих коммитов.


Команды и ограничения проверок переаудита релиза28554: [документ](docs/release-28554-revalidation.md).

Перед работой откройте [текущий статус](PROJECT_STATUS.md) и [правила](AGENTS.md).

`charts-autotests` - рабочий проект автотестов для Slider Diagram.

Самостоятельный запуск из терминала или проектного GUI, исследование и setup
инструментов: [переносимое выполнение](docs/portable-execution.md).
Codex/OpenCode, MCP, skills и NodeRepl не являются зависимостями регресса.

Цель репозитория - построить независимый QA/SDET-фреймворк, который проверяет ключевые пользовательские и интеграционные сценарии Slider Diagram без внесения изменений в продуктовые исходники.

## Рабочие границы

- Проект автотестов: `C:\work\slider\charts-autotests` - полный доступ на чтение, изменение, тесты, коммиты и push.
- Исходники Office/VSTO-оболочки: `C:\work\slider\slider-charts-ms-office` - только чтение и обновление текущего состояния из remote.
- Исходники chart-editor/core: `C:\work\slider\slider-charts-core` - только чтение и обновление текущего состояния из remote.
- Control-plane Codex: `C:\work\slider\slider-charts-control-plane` - правила, agent layer и операционная документация.

## Документация

Главный вход: [docs/README.md](docs/README.md).

Карта кода этого фреймворка обновляется командой `npm run docs:codemap`.
Генератор и файлы `docs/codemap/codemap.html`, `codemap.json`, `codemap.lock`
принадлежат только `charts-autotests`; карта управляющего проекта создаётся
отдельно его собственным генератором.

Быстрые ссылки:

- [Функциональный чек-лист](docs/QA_Functional_Checklist.md)
- [Регрессионный чек-лист](docs/QA_Regression_Checklist.md)
- [Тест-кейсы и тестовые данные](docs/QA_Test_Cases_And_Data.md)
- [Модели поведения](docs/Slider_Diagram_Behavior_Models.md)
- [План UI/Desktop автоматизации](docs/UI_Automation_Plan.md)
- [QA-артефакт продукта "Диаграммы"](docs/qa/diagrams-product-qa.md)
- [Руководство разработчика автотестов](docs/dev_guide/tech_stack.md)
- [Подключение к надстройке Slider Diagram в Р‑7](docs/dev_guide/r7-addin-connection.md)
- [План реализации автотестов](docs/qa/implementation-plan.md)
- [Пошаговый план реализации фреймворка](docs/qa/framework-implementation-plan.md)
- [Правила визуальных baselines](docs/qa/visual-baseline.md)
- [Source-derived модель покрытия Гистограммы](docs/qa/bar-algorithm-coverage-model.md)
- [Identity установленного payload и source binding](docs/payload-source-binding.md)

## Быстрый старт

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm run qa:inventory
npm run qa:bar-algorithms
npm run qa:guard
```

Product repositories должны лежать рядом с этим проектом и оставаться в clean status после запусков.

Если исходники лежат в других директориях, задайте пути без секретных значений:

```powershell
$env:SLIDER_CHARTS_CORE_PATH = "D:\work\slider-charts-core"
$env:SLIDER_CHARTS_MS_OFFICE_PATH = "D:\work\slider-charts-ms-office"
```

По умолчанию source-feed репозитории ищутся рядом с `charts-autotests`.
Общий родительский каталог можно переопределить через
`SLIDER_WORKSPACE_ROOT`; абсолютные `SLIDER_CHARTS_*_PATH` имеют приоритет.

## Команды проверки

### Пилот verify для SD-29150-03

`npm run verify` запускает Р‑7 Презентации в РЕД ОС в отдельном сеансе Xvfb
с временной презентацией. Сценарий выбирает категорию «Версии программ и ОС»,
проверяет попытку сохранения в недоступный каталог и повторяет выгрузку
в доступный каталог. Playwright оценивает уведомление и содержимое ZIP.

Из Windows команда использует WSL `sd-redos8` и пользователя `slider`.
Локальные имена можно задать через `SLIDER_VERIFY_REDOS_DISTRO` и
`SLIDER_VERIFY_REDOS_USER`. Нужны заранее установленные Р‑7, активный
`slider-server` под тестовым пользователем, Node.js 22, Python 3, Xvfb,
Xauth, X11/XTest и D-Bus broker. Порт CDP 8080 должен быть свободен.

Чтобы проверить доказательства прежнего запуска, задайте
`SLIDER_DIAGNOSTIC_SAVE_RECOVERY_ZIP` путём к архиву рядом с `save.log`,
`status-during-denied.json` и `recovery-save.log`.

Итог, коды выхода и путь к отчёту сохраняются в
`artifacts/verify/29150-*/summary.json`. Нативные доказательства, версии RPM
и статус закрытия хоста лежат в том же каталоге. Режим наблюдения возвращает
код 0 и при `FAIL` или `ERROR` в отчёте. Проверок коммита команда не добавляет.

| Команда | Назначение |
|---|---|
| `npm run lint` | Статический контроль TypeScript/Playwright кода |
| `npm run typecheck` | Проверка типов без сборки |
| `npm test` | Framework-профиль по архитектурному реестру |
| `npm run test:plan -- configs/regression-plan.framework.json` | Асинхронный план независимых jobs со строгими отчётами |
| `npm run test:ui -- --plan configs/regression-plan.framework.json` | Проектный локальный GUI того же планировщика |
| `npm run qa:research -- --source ../slider-charts-core --base BASE_SHA` | Контекст точных Git blobs, AST и изменений без агентских tools |
| `npm run qa:payload:capture -- --request <fixture.json> --output <new-result.json>` | Fail-closed capture явных product-компонентов; до review реальных путей только fixtures, пустой trust registry даёт `UNBOUND` |
| `npm run qa:tools:setup -- --apply` | Установить закреплённые инструменты качества в `tools/quality` |
| `npm run test:inventory` | Source inventory и drift checks |
| `npm run test:contract` | Runtime contract schemas |
| `npm run test:webview` | WebView2 mock и editor smoke |
| `npm run test:desktop` | Исторический набор desktop-office; действующие GUI-сценарии Р‑7 находятся в `tests/r7-desktop/` и запускаются отдельными `test:r7:*` командами |
| `npm run test:r7:rounding:legacy` | Подготовить compatibility-fixture на сборке со старой пиксельной шкалой |
| `npm run test:r7:rounding` | Проверить совместимость legacy OLE и контракт процентной шкалы `0..100` |
| `npm run test:r7:rounding-selection` | Проверить общее, индивидуальное и групповое скругление, persistence и restart |
| `npm run test:r7:stack-rules` | Проверить служебную геометрию stack и hide/show строк/столбцов с persistence |
| `npm run test:r7:label-collision` | Проверить bounding boxes подписей на плотных, нулевых, отрицательных и пустых данных до и после restart |
| `npm run test:r7:scale-break-decision` | Проверить допустимый и выходящий за stack диапазон разрыва шкалы с runtime/OOXML oracle |
| `npm run test:r7:formulas` | Проверить вычисление, подсказку, ошибки и persistence формул |
| `npm run test:r7:license-transitions` | Проверить FREE → ENTERPRISE → restart → FREE и ролевой watermark |
| `npm run test:r7:license-deactivation` | Проверить активный ENTERPRISE → restart → деактивация → FREE → restart |
| `npm run test:r7:visual` | Проверить FREE pixel baselines до сохранения и после полного restart без их изменения |
| `npm run test:r7:visual:add-missing` | Добавить только отсутствующие PNG-кандидаты, не перезаписывая существующие baselines |
| `npm run test:r7:visual:update` | Явно создать кандидаты visual baseline для последующего ручного review |
| `npm run qa:inventory` | Проверка наличия ключевых файлов product repos |
| `npm run qa:bar-algorithms` | Перегенерация source-derived inventory v3 и автоматического test mapping |
| `npm run qa:guard` | Проверка clean status product repos |
| `npm run qa:env` | Безопасный environment summary для отчетов |

Проверка совместимости скругления выполняется в две фазы: на сборке со старой
пиксельной шкалой один раз создаётся compatibility-fixture командой
`test:r7:rounding:legacy`, затем любая тестируемая сборка проверяется командой
`test:r7:rounding`. Идентификатор сборки можно передать без секретов через
`SLIDER_R7_BUILD_ID`; он попадёт только в runtime manifest и не участвует в
verdict. Для точечной диагностики можно задать
перечень типов, например
`$env:SLIDER_ROUNDING_TYPES='compositeGroupedBar,mekko'`.
Матрицу можно ограничить через `$env:SLIDER_ROUNDING_MATRIX='default'` или
`'geometry-dependency'` (`'small-segments'` сохранён как совместимый alias).
Новая диаграмма должна начинаться со `100%`. Процент
проверяется вместе с вычисленной из данных геометрией `Element / Stack / Edge`;
совпадение соседних растровых состояний само по себе не является дефектом.

Матрица `test:r7:rounding-selection` проверяет отдельными слайдами выбор всех,
одного и нескольких столбцов. Для нескольких, но не всех столбцов опорный
предел задаётся максимумом их индивидуальных пределов, а каждый столбец
ограничивается собственной шириной/высотой. Отдельный
изолированный сценарий проверяет сохранение индивидуального режима после
полного перезапуска Р-7. Регулярная матрица содержит девять столбчатых типов;
«Бабочка» явно исключена до решения владельца продукта.

## Локальный пул ENTERPRISE-ключей

Однодневные ключи хранятся только в локальном файле
`.local/license/1DAY Slider Ai Key.xlsx`; каталог `.local/` исключён из Git.
Другой путь можно передать через `SLIDER_R7_KEYS_WORKBOOK`. Тест не выводит
значение ключа: после подтверждённой активации он сохраняет исходное оформление
ячейки и добавляет зачёркивание. При отсутствии незачёркнутых ключей тест
завершается ошибкой `ENTERPRISE_KEY_POOL_EXHAUSTED`, означающей, что нужен новый
пакет.

Команда `npm run test:r7:enterprise` открывает единую дневную сессию: берёт не
более одного ключа, активирует ENTERPRISE, выполняет весь ролевой regression и
обязательно деактивирует лицензию в конце. Отдельные ENTERPRISE-specs не должны
самостоятельно получать новый ключ. Неуспешная активация не зачёркивает ключ и
завершается идемпотентным возвратом в FREE. Команда
`test:r7:license-transitions:isolated` сохранена только для точечной диагностики
и отдельно расходует ключ; в регулярный regression она не входит.

Диагностика активации сохраняет только роль, терминальное UI-состояние,
наличие видимой ошибки и обезличенный lifecycle запроса: состояние, HTTP status
и длительность. Значение поля, URL, headers и request/response body в evidence
не записываются.

## Первичное решение по стеку

Проект Slider Diagram состоит из двух крупных слоев: Windows desktop add-in для Microsoft Office на .NET Framework/VSTO и TypeScript/Svelte chart editor, который в desktop-сценарии работает через WebView2. Поэтому базовый фреймворк автотестов строится как TypeScript-first:

- Node.js/TypeScript - основной язык фреймворка.
- Playwright - для web/editor smoke, визуальных проверок и WebView2-compatible UI.
- Контрактные тесты - для сообщений между Office host и editor (`window.chrome.webview`, RPC, data links, chart payloads).
- Windows/R7 E2E слой - действующий набор тестов: Р‑7 запускается с отладочным портом, интерфейс надстройки управляется через CDP. [Схема подключения и пример](docs/dev_guide/r7-addin-connection.md).

## Слои тестирования

| Слой | Что проверяет | Текущий статус |
|---|---|---|
| `inventory` | Наличие ключевых source files, drift `communication.ts`, clean status product repos | Реализован |
| `contract` | `BrowserMessage`, RPC command, `OfficeShape`, конверсия размеров | Реализован |
| `webview` | Mock `window.chrome.webview`, forwarding ошибок, editor bootstrap | Частично реализован; real editor target требует запуска |
| `desktop-office` | Исторический PowerPoint/Office E2E слой | Controlled skip; действующий Р‑7 слой - `tests/r7-desktop/` и `scripts/run-r7-*.ts` |
| `build/installer` | Сборка add-in и installer smoke | Запланирован |

## Правила ветки и исходников

- Рабочая ветка для изменений этого проекта: `main`.
- Коммиты и push выполняются только в `origin/main`.
- `slider-charts-core` и `slider-charts-ms-office` используются только для чтения и обновления текущего состояния из remote.
- Тестовые артефакты пишутся в `charts-autotests`, `test-results/`, `playwright-report/` или временные директории, но не в product repos.

## Текущий статус

Фреймворк включает TypeScript/Node/Playwright каркас, contract/static проверки, WebView2 mock и действующие GUI-сценарии Р‑7 через CDP. В `tests/desktop-office/` исторические E2E остаются controlled skip; восемь отдельных opt-in MS integration suites работают с actual установленным MS editor. [Подготовка и ограничения](docs/ms-office-layout-integration.md). Эти integration-проверки не заменяют native E2E или `tests/r7-desktop/`.

## Автотесты на Mac

Общий [пул тестовых лицензий и конкурентная выдача](fixtures/licenses/README.md)
используются одинаково Windows и Mac.

Первый macOS integration-сценарий и условия запуска описаны в [руководстве](docs/dev_guide/r7-macos-automation.md). Команда `SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac` запускает создание bar, изменение данных, Save и restart. Первый integration прошёл на реальном Mac, включая три последовательных Save/restart прогона. Перенос остальных Windows suites ещё не завершён.

- [ms-chart-algorithms-integration.md](docs/ms-chart-algorithms-integration.md)

- [ms-office-embedded-fonts-integration.md](docs/ms-office-embedded-fonts-integration.md)

- [ms-table-alignment-integration.md](docs/ms-table-alignment-integration.md)

- [MS: импорт XLSX](docs/ms-file-import-integration.md)

- [MS: диаграмма Ганта](docs/ms-gantt-integration.md)

- [MS: копирование стиля](docs/ms-copy-style-integration.md)

- [MS: CF batch29, fixture и facade cache-sync integration](docs/ms-cf-batch-integration.md)

- [MS: исследование окна информации о программе](docs/ms-about-native-research.md)
