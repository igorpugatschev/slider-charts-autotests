# Правила UI/Desktop автоматизации Slider Diagram

## 1. Когда применять

Применять для тестов, которые проверяют editor UI, WebView2 bridge, Office desktop integration или визуальные артефакты chart rendering.

## 2. Структура UI-теста

1. Зафиксировать source status.
2. Подготовить deterministic fixture.
3. Запустить target/harness.
4. Подключить observers: console, pageerror, network, outgoing webview messages.
5. Выполнить действие.
6. Проверить состояние и artifacts.
7. Проверить source status after run.

## 3. Обязательно

- Использовать mock `window.chrome.webview` для browser tests.
- Проверять `loaded` перед отправкой host messages.
- Проверять console/page errors после каждого критичного действия.
- Сохранять trace/screenshot для UI failures.
- Помечать Office-dependent тесты marker-ом `office`.
- Помечать Windows-only тесты marker-ом `windows`.

## 4. Запрещено

- Не запускать Office E2E на машине без rollback/cleanup стратегии.
- Не подключаться к production endpoints.
- Не читать активные secret/env файлы.
- Не обновлять snapshots без evidence.
- Не маскировать console errors как warning без issue/бэклога entry.

## 5. Шаблоны сценариев

### 5.1 Mock WebView2 bootstrap

- Inject: `window.chrome.webview.addEventListener/postMessage` mock.
- Action: load editor target.
- Assert: outgoing `loaded`, periodic `ping`, no unexpected errors.

### 5.2 Host message dispatch

- Arrange: editor loaded.
- Action: dispatch `{ Type: 'configuration', Data: '{...}', Id: '1' }`.
- Assert: listener processed, no malformed JSON error.

### 5.3 Paste payload capture

- Arrange: minimal chart fixture.
- Action: save/update chart.
- Assert: outgoing `paste` contains Image, Data, Width, Height, ImageFormat.

### 5.4 Linked data check

- Arrange: linked chart fixture.
- Action: dispatch `checkChanged` request or call adapter.
- Assert: `linkChangeResponse` keeps message id and valid status.

## 6. Отчет

Каждый UI/Desktop отчет должен содержать:

- scenario id;
- environment;
- source revisions;
- fixture names;
- artifacts;
- PASS/FAIL/SKIP;
- причина ручного пробела покрытия, если автоматизация невозможна.
