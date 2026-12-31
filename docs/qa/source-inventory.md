# Карта исходников Slider Diagram

## Репозитории и роли

| Путь | Роль | Доступ для агента |
|---|---|---|
| `C:\work\slider\charts-autotests` | Проект автотестов Slider Diagram | полный доступ |
| `C:\work\slider\slider-charts-ms-office` | Windows Office/VSTO оболочка, installer, .NET host | read-only, update-only из remote |
| `C:\work\slider\slider-charts-core` | TypeScript/Svelte chart editor и core/browser bundles | read-only, update-only из remote |
| `C:\work\slider\CodexCLI` | Control-plane: правила, prompts, docs, scripts для агентов | полный доступ в рамках agent layer |

## `slider-charts-ms-office`

### Назначение

Desktop слой Slider Diagram для Microsoft Office. Решение содержит PowerPoint add-in, Excel add-in, общий код, setup-проект и chart editor host.

### Найденные проекты в `PowerPointAddIn4.sln`

- `PowerPointAddIn4`
- `PowerPointAddIn4.ChartEditor`
- `SliderEventLog`
- `SSO_getEmail`
- `ExcelAddIn1`
- `Slider.Common`
- `Slider.Setup`

### Важные зоны для QA

- `PowerPointAddIn4.ChartEditor\MainForm.cs` - WebView2 form/host lifecycle.
- `PowerPointAddIn4.ChartEditor\ChartEditorController.cs` - управление editor flow.
- `PowerPointAddIn4.ChartEditor\BrowserMessage.cs` - модель сообщений browser/host.
- `PowerPointAddIn4.ChartEditor\Service\WebCommunicationService.cs` - коммуникационный сервис.
- `PowerPointAddIn4.ChartEditor\Controllers\` - host-side controllers для действий editor.
- `scripts\build_all.ps1`, `scripts\build_exe.ps1`, `scripts\set_version.ps1` - сборочные и release-adjacent сценарии.

### Требования из README

- Windows.
- Microsoft Office PowerPoint/Excel.
- Visual Studio 2019+ с VSTO tooling.
- .NET Framework 4.8.
- Опционально Node.js для сборки библиотек диаграмм.
- Inno Setup 6 для `.exe` installer.

## `slider-charts-core`

### Назначение

Chart editor/core слой, который собирается под несколько target-ов: Р7, onlyoffice, ms office, web/embed, desktop. Для Windows Office сценария особенно важны `build-lib`/`dev-lib` и `src/ms-office-specific`.

### Команды из README/package.json

- `npm run dev` - Р7 dev.
- `npm run build` - Р7 build.
- `npm run dev-oo` - onlyoffice dev.
- `npm run dev-lib` - ms office library dev.
- `npm run build-lib` - ms office library build.
- `npm run build-lib-web` - ms office js plugin for mac/web-adjacent target.
- `npm run dev-embed` / `npm run build-embed` - web/embed target.
- `npm run build-desktop` - desktop target.
- `npm run check-ts` - TypeScript/Svelte check.
- `npm run test` - `rstest run ./src/tests`.
- `npm run lint-errors` - lint с ошибками как failure.

### Важные зоны для QA

- `src/ms-office-specific/officeMediator.ts` - мост к `window.chrome.webview`, обработка сообщений и отправка команд host-у.
- `src/ms-office-specific/communication.ts` - типы сообщений (`rpc.request`, `rpc.response`, `internal`, `error`, `log`) и транспортные интерфейсы.
- `src/ms-office-specific/rpcClient.ts` / `rpcServer.ts` - RPC слой.
- `src/ms-office-specific/editor.ts` - Office-specific editor flows: paste, linked data, shape/chart state, конвертация размеров.
- `src/ms-office-specific/chartsUpdateService.ts` - обновление чартов.
- `src/ms-office-specific/dataLinksView.ts` - linked data UI/flow.
- `src/ms-office-specific/account.ts` - account/auth-adjacent behavior; секреты не читать и не логировать.

## Первичные точки наблюдения для автотестов

- Формат входящих/исходящих сообщений WebView2.
- RPC request/response correlation.
- Ошибки и timeout behavior в коммуникации.
- Payload для вставки/обновления chart.
- Linked data: обнаружение изменений, подтверждение обновления, failure handling.
- Конвертация размеров Office/browser.
- Согласованность build target-ов: `build-lib` должен соответствовать ожиданиям `slider-charts-ms-office`.

## Автоматизированный source inventory

Команда `npm run qa:inventory` проверяет наличие ключевых файлов, от которых зависят contract/static проверки первого слоя.

Текущий baseline:

| Репозиторий | Файл | Назначение |
|---|---|---|
| `slider-charts-core` | `src/ms-office-specific/communication.ts` | Host/editor message and RPC contracts |
| `slider-charts-core` | `src/ms-office-specific/officeMediator.ts` | WebView2 bridge implementation |
| `slider-charts-core` | `src/ms-office-specific/rpcClient.ts` | RPC client over BroadcastChannel |
| `slider-charts-core` | `src/ms-office-specific/rpcServer.ts` | RPC server over BroadcastChannel |
| `slider-charts-core` | `src/ms-office-specific/chartsUpdateService.ts` | Chart update service for linked data flows |
| `slider-charts-core` | `src/ms-office-specific/editor.ts` | Office-specific editor orchestration |
| `slider-charts-ms-office` | `PowerPointAddIn4.ChartEditor/BrowserMessage.cs` | C# WebView2 message envelope |
| `slider-charts-ms-office` | `PowerPointAddIn4.ChartEditor/Service/WebCommunicationService.cs` | C# WebView2 postMessage/callback service |
| `slider-charts-ms-office` | `PowerPointAddIn4.ChartEditor/ChartEditorController.cs` | PowerPoint chart editor orchestration |

Если product repo меняет структуру файлов, baseline обновляется только вместе с объяснением, какой contract/test layer затронут.

## Правило работы с source repos

В рамках `charts-autotests` продуктовые source repos используются как oracle для реверс-инжиниринга и как потенциальные fixtures/build inputs. Любая правка в них запрещена без отдельного явного разрешения пользователя. Если в source найден дефект, он фиксируется как QA evidence в этом репозитории.
