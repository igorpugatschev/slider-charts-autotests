# Тест-кейсы и тестовые данные Slider Diagram

## Формат тест-кейса

Каждый TC должен иметь: preconditions, test data, steps, expected result, automation target, evidence artifacts.

## 1. Static/source guard

### TC-SRC-001: Product source repos read-only guard

- Приоритет: P0
- Цель: убедиться, что автотесты не меняют `slider-charts-core` и `slider-charts-ms-office`.
- Preconditions: оба репозитория доступны локально.
- Steps:
  1. Выполнить `git status --short --branch` до тестового запуска.
  2. Запустить test suite.
  3. Выполнить `git status --short --branch` после запуска.
- Expected: нет новых modified/untracked файлов в product repos.
- Automation target: Node/PowerShell guard.
- Test data: пути репозиториев из env/config.

### TC-SRC-002: Source inventory ключевых файлов

- Приоритет: P0
- Проверить наличие:
  - `slider-charts-core/src/ms-office-specific/communication.ts`
  - `officeMediator.ts`
  - `rpcClient.ts`
  - `rpcServer.ts`
  - `chartsUpdateService.ts`
  - `editor.ts`
  - `slider-charts-ms-office/PowerPointAddIn4.sln`
  - `PowerPointAddIn4.ChartEditor/Service/WebCommunicationService.cs`
  - `PowerPointAddIn4.ChartEditor/BrowserMessage.cs`
- Expected: все файлы найдены.
- Automation target: Node fs test.

## 2. Host/editor message contract

### TC-CON-001: OfficeMediatorMessagesMap inventory

- Приоритет: P0
- Test data: `communication.ts`.
- Steps: извлечь keys `OfficeMediatorMessagesMap` и сравнить с baseline.
- Expected: known keys присутствуют: `loaded`, `closingWindow`, `paste`, `error`, `delete`, `requestSheetFile`, `requestSheetSelection`, `requestSheetData`, `linkChangeResponse`, `chartStatusResponse`, `ping`, `focus`, `fail`, `commonStatus.changed`, `charts.updated`, `requestFile`, `openUrl`, `userInfo`, `log`.
- Automation target: static parser или TypeScript AST.

### TC-CON-002: BrowserMessage shape

- Приоритет: P0
- Test data: `{ Type: string, Data: string, Id?: string }`.
- Expected: host/editor сообщения имеют Type/Data/Id; `Data` всегда строка JSON или строковое значение.
- Automation target: contract fixture.

### TC-CON-003: Request/response correlation by Id

- Приоритет: P0
- Steps:
  1. Создать mock `window.chrome.webview`.
  2. Вызвать `sendRequest('requestFile', { extensions: ['xlsx'] })`.
  3. Вернуть message с тем же `Id`.
- Expected: promise resolved конкретным ответом.
- Automation target: jsdom/browser unit.

### TC-CON-004: RPC request/response by command and id

- Приоритет: P0
- Steps: отправить `rpc.request` для `update` с id, вернуть `rpc.response` с тем же id.
- Expected: correct queue callback вызван один раз.
- Automation target: Node/TS unit.

## 3. Geometry

### TC-GEO-001: px2office conversion

- Test data: `0`, `2.6666666667`, `266.66666667`.
- Expected: `px2office(2.6666666667) ~= 1`, `office2px(1) ~= 2.6666666667`.
- Automation target: `tests/contract/office-shape.spec.ts`.

### TC-GEO-002: Paste payload geometry

- Test data: minimal OfficeShape: ShapeName, ParentIndex, Width, Height, Top, Left, Theme.
- Expected: `paste` contains Width/Height in Office units and ImageFormat `svg|png`.
- Automation target: `tests/contract/office-shape.spec.ts`; full `saveChart` characterization будет отдельным browser/editor test.

## 4. Linked data

### TC-LINK-001: requestSheetSelection positive

- Test data: response JSON `{ sheet, range, data }`.
- Expected: Excel adapter parses response and returns selection.
- Automation target: adapter unit.

### TC-LINK-002: requestSheetData type mapping

- Test data: Office numeric cell type indexes `[0..5]`.
- Expected: mapped to `['b','n','e','s','d','z']`, date cells convert to Date.
- Automation target: adapter unit.

### TC-LINK-003: checkLinkedDataChanged response

- Test data: serialized chart data with external link.
- Expected: editor sends `linkChangeResponse` with DataLinkStatus or `error`, preserving message id.
- Automation target: contract/browser unit.

### TC-LINK-004: batch update returns failed charts

- Test data: two charts, one invalid link.
- Expected: response `{ failed: [invalidChart] }`, successful chart is not reported failed.
- Automation target: service characterization.

## 5. Browser/editor smoke

### TC-UI-001: Editor bootstrap in mocked WebView2

- Preconditions: Playwright harness and build/dev target available.
- Steps:
  1. Inject mock `window.chrome.webview` before app loads.
  2. Load editor entry.
  3. Observe outgoing messages.
- Expected: `loaded` sent, no console errors.
- Automation target: Playwright.

### TC-UI-002: Error forwarding

- Steps: trigger synthetic JS Error in editor context.
- Expected: host receives `error` message with message and stack.
- Automation target: Playwright.

## 6. Desktop Office smoke

### TC-OFFICE-001: PowerPoint add-in launch

- Preconditions: Windows runner, Office, built add-in installed.
- Steps: open PowerPoint, verify add-in/ribbon availability.
- Expected: add-in visible, no startup error dialogs.
- Automation target: future FlaUI/WinAppDriver/COM harness.

### TC-OFFICE-002: Insert chart into PowerPoint

- Preconditions: PowerPoint add-in launched.
- Steps: create slide, open chart editor, save chart.
- Expected: slide contains chart shape and persisted data.
- Automation target: future desktop E2E.

### TC-OFFICE-003: Excel linked data update

- Preconditions: Excel workbook with test range, PowerPoint chart linked to range.
- Steps: update range, trigger update chart.
- Expected: chart image/data updated; no failed status.
- Automation target: future desktop E2E.

## 7. Каталог тестовых данных

| Fixture | Назначение | Секреты |
|---|---|---|
| `data/contracts/office-shape.basic.json` | Shape geometry and theme contract | нет |
| `minimal-chart-data.json` | Data controller serialization smoke | нет |
| `linked-data-range.json` | Excel range cell data and hidden rows/cols | нет |
| `webview-messages.json` | Known BrowserMessage/RPC examples | нет |
| `malformed-messages.json` | Negative payloads | нет |

Fixtures должны создаваться в `test-data/` или специализированных подпапках рядом с тестовым слоем. Для еще не реализованных данных этот документ является canonical source имен, назначения и ограничений.

## 8. Продуктовые сценарии "Диаграммы" из видео

Источник: `docs/qa/diagrams-product-qa.md`, основанный на каталоге и разборе роликов Slider AI/Slider Diagram.

### TC-DIAG-001: Создание каскадной диаграммы из минимальных данных

- Приоритет: P0
- Источник поведения: видео N73, N75, N86.
- Preconditions: доступен chart-editor или contract fixture слой.
- Test data: `chart.waterfall.basic.json` со start, positive delta, negative delta и end.
- Steps:
  1. Создать диаграмму типа waterfall.
  2. Передать минимальный набор данных.
  3. Сохранить диаграмму.
  4. Проверить итоговое значение и payload сохранения.
- Expected: итог равен start + deltas, отрицательные значения отображаются отдельно, payload валиден для Office host.
- Automation target: сначала contract fixture, затем Playwright render smoke и Desktop/Office E2E.

### TC-DIAG-002: Настройка оси категорий и формата дат

- Приоритет: P0
- Источник поведения: видео N16.
- Preconditions: доступен editor target или mocked editor harness.
- Test data: временной ряд с датами, длинными категориями и минимум 8 точками.
- Steps:
  1. Открыть диаграмму с временной осью.
  2. Применить сортировку.
  3. Задать шаг отображения меток.
  4. Изменить формат даты.
- Expected: порядок категорий соответствует настройке, лишние метки скрыты без потери данных, формат даты соответствует выбранному режиму.
- Automation target: Playwright editor smoke после подтверждения запуска target без секретов.

### TC-DIAG-003: Обновление диаграммы из связанного Excel-файла

- Приоритет: P0
- Источник поведения: видео N35.
- Preconditions: есть Excel fixture и Desktop/Office runner или contract mock linked data.
- Test data: `chart.linked-excel.basic.json`.
- Steps:
  1. Создать диаграмму со связью на Excel range.
  2. Изменить значения в источнике.
  3. Запросить проверку изменений.
  4. Выполнить обновление.
- Expected: `linkChangeResponse` возвращает понятный статус, обновленные значения применяются, failed list содержит только реально проблемные диаграммы.
- Automation target: contract tests для linked data, затем Desktop/Office E2E.

### TC-DIAG-004: Сохранение оформления диаграммы

- Приоритет: P1
- Источник поведения: видео N20, N21, N24.
- Preconditions: доступен editor target или serialization contract.
- Test data: `chart.style.basic.json` с фоном, прозрачностью, градиентом и цветами рядов.
- Steps:
  1. Применить глобальные настройки диаграммы.
  2. Настроить фон, прозрачность и градиент.
  3. Сохранить диаграмму.
  4. Повторно открыть диаграмму.
- Expected: настройки не сбрасываются, локальные override не теряются, диаграмма остается читаемой.
- Automation target: serialization fixture, Playwright visual smoke, Desktop evidence.

### TC-DIAG-005: ИИ-создание диаграммы из Excel/PPTX/голоса

- Приоритет: P2
- Источник поведения: видео N1, N3.
- Preconditions: определена deterministic strategy для AI или сценарий выполняется вручную.
- Test data: test-safe Excel/PPTX без персональных данных.
- Steps:
  1. Передать файл или голосовой/текстовый запрос.
  2. Получить диаграмму.
  3. Сверить тип диаграммы и данные с исходным запросом.
- Expected: диаграмма валидна, данные не потеряны, пользователь может продолжить ручное редактирование.
- Automation target: manual charter до появления mock/stub AI response.
