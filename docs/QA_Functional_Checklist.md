# Функциональный чек-лист Slider Diagram

## Обозначения

| Метка | Значение |
|---|---|
| `AUTO-0` | можно автоматизировать сразу static/contract тестами |
| `AUTO-1` | можно автоматизировать после TypeScript/Playwright создания каркаса |
| `WIN` | требует Windows runner |
| `OFFICE` | требует установленный Microsoft Office |
| `MANUAL` | пока manual-only до появления стенда/fixtures |

## 1. Сборка и окружение

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-BLD-001 | `slider-charts-core` содержит scripts `build-lib`, `dev-lib`, `test`, `check-ts`, `lint-errors` | P0 | AUTO-0 |
| FD-BLD-002 | `slider-charts-ms-office` содержит `PowerPointAddIn4.sln` и проекты PowerPoint/Excel/Common/Setup | P0 | AUTO-0 |
| FD-BLD-003 | README source repos фиксируют Windows, Office, Visual Studio VSTO, .NET Framework 4.8 | P0 | AUTO-0 |
| FD-BLD-004 | `build_all.ps1` запускает core build до Office artifacts | P1 | WIN |
| FD-BLD-005 | installer scripts доступны и не требуют секретов в логах | P1 | WIN |

## 2. Office host lifecycle

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-HOST-001 | PowerPoint add-in загружается без ошибок | P0 | OFFICE |
| FD-HOST-002 | Excel add-in загружается без ошибок | P1 | OFFICE |
| FD-HOST-003 | Chart editor window открывает WebView2 | P0 | OFFICE |
| FD-HOST-004 | Host ставит сообщения в очередь до `loaded` и отправляет после загрузки editor | P0 | AUTO-1 |
| FD-HOST-005 | `dispose` закрывает broadcast/webview resources без повторной отправки старых callbacks | P1 | AUTO-1 |

## 3. WebView2/editor bridge

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-BRIDGE-001 | Editor отправляет `loaded` после DOMContentLoaded | P0 | AUTO-1 |
| FD-BRIDGE-002 | Editor отправляет `ping` каждые 10 секунд | P1 | AUTO-1 |
| FD-BRIDGE-003 | Ошибки JS уходят host-у как `error` с message/stack/handled | P0 | AUTO-1 |
| FD-BRIDGE-004 | `sendRequest` коррелирует ответ по `Id` | P0 | AUTO-1 |
| FD-BRIDGE-005 | Неизвестный/битый message не ломает editor процесс | P1 | AUTO-1 |

## 4. Chart create/edit/paste

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-CHART-001 | Host отправляет `ppShapeInfo` перед установкой chart data | P0 | AUTO-1 |
| FD-CHART-002 | Editor принимает `setChartData` и строит chart controller | P0 | AUTO-1 |
| FD-CHART-003 | Editor отправляет `paste` с Image, ImageFormat, Data, Width, Height | P0 | AUTO-1 |
| FD-CHART-004 | При `ReassignId` chart получает новый id, кроме legend-зависимостей | P1 | AUTO-1 |
| FD-CHART-005 | Legend/dependency chart сохраняет корректный Align | P1 | AUTO-1 |

## 5. Office geometry and rendering

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-GEO-001 | `px2office(pixel) = pixel / 2.666...` | P0 | AUTO-0 |
| FD-GEO-002 | `office2px(office) = office * 2.666...` | P0 | AUTO-0 |
| FD-GEO-003 | Render target учитывает aspect ratio и scaleFactor=2 | P1 | AUTO-1 |
| FD-GEO-004 | Width/Height не становятся NaN/0 при пустой shape geometry | P0 | AUTO-1 |

## 6. Linked data

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-LINK-001 | `requestSheetFile` возвращает выбранный файл или null | P1 | AUTO-1 |
| FD-LINK-002 | `requestSheetSelection` возвращает selection JSON | P1 | AUTO-1 |
| FD-LINK-003 | `requestSheetData` преобразует Office cell type map | P0 | AUTO-1 |
| FD-LINK-004 | `checkLinkedDataChanged` возвращает `linkChangeResponse` | P0 | AUTO-1 |
| FD-LINK-005 | `charts.updated` содержит shape и links statuses | P0 | AUTO-1 |
| FD-LINK-006 | update by chart/link возвращает `{ failed: RPCChart[] }` | P0 | AUTO-1 |

## 7. Account/license/user info

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-ACC-001 | `userInfo` может быть undefined без падения UI | P1 | AUTO-1 |
| FD-ACC-002 | `openUrl` отправляется host-у, а не открывает произвольный URL внутри теста | P1 | AUTO-1 |
| FD-ACC-003 | Лицензионные/пользовательские данные не логируются как секреты | P0 | AUTO-0 |

## 8. Data links manager UI

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-DLV-001 | View показывает статусы `user`, `file`, `no_changes`, `error` | P1 | AUTO-1 |
| FD-DLV-002 | Focus вызывает Office host команду `focus` с ShapeName/ParentIndex | P1 | AUTO-1 |
| FD-DLV-003 | Batch update не теряет failed charts | P0 | AUTO-1 |

## 9. Desktop/Office E2E

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-E2E-001 | PowerPoint: вставить chart в новый slide | P0 | OFFICE |
| FD-E2E-002 | PowerPoint: открыть существующий chart и сохранить изменения | P0 | OFFICE |
| FD-E2E-003 | Excel: выбрать range и создать linked chart | P1 | OFFICE |
| FD-E2E-004 | Изменить Excel data и обновить chart в PowerPoint | P0 | OFFICE |
| FD-E2E-005 | Закрыть editor без сохранения и проверить отсутствие лишнего paste | P1 | OFFICE |
| FD-E2E-006 | PowerPoint: создать привязку из диапазона уже открытой книги Excel | P0 | PLANNED / BUG-R7-BAR-010 |

## 10. Безопасность и устойчивость

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-SEC-001 | Тесты не читают `.env`, token/key/secret файлы | P0 | AUTO-0 |
| FD-SEC-002 | Logs не содержат значения секретов | P0 | AUTO-1 |
| FD-SEC-003 | Malformed JSON из WebView2 не приводит к silent pass | P0 | AUTO-1 |
| FD-SEC-004 | Unknown command получает контролируемую ошибку/лог | P1 | AUTO-1 |

## 11. Installer/update

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-INS-001 | MSI/exe artifacts создаются в ожидаемой директории | P1 | WIN |
| FD-INS-002 | Install/uninstall не оставляет конфликтующие add-in entries | P1 | WIN |
| FD-INS-003 | Обновление версии не ломает existing Office add-in load | P1 | WIN |

## 12. Observability

| ID | Проверка | Приоритет | Автотест |
|---|---|---|---|
| FD-OBS-001 | JS `console.error` транслируется host-у | P0 | AUTO-1 |
| FD-OBS-002 | Host errors фиксируются в тестовом отчете без секретов | P1 | WIN |
| FD-OBS-003 | Для каждого E2E есть screenshot/video/trace или reason why unavailable | P1 | AUTO-1 |
