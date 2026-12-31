# Slider Diagram - модели поведения системы

## Методология

Модели описывают поведение, которое должно быть связано с тестами. Каждая модель имеет цель: подсказать test design, приоритет и ручной пробел покрытия.

## Файлы моделей

- `Slider_Diagram_C4_Containers.puml` - контейнерная архитектура.
- `Slider_Diagram_Sequence_Diagrams.puml` - ключевые sequence flows.
- `Slider_Diagram_State_Machines.puml` - состояния editor/host/linked data.
- `Slider_Diagram_Activity_Diagrams.puml` - activity flows для insert/update/build.
- `Slider_Diagram_MindMap_with_TC.puml` - mind map тестового покрытия.

## 1. Контейнеры

- Office host: PowerPoint/Excel VSTO add-ins.
- Chart editor host: WinForms/WebView2 shell.
- Chart editor core: TypeScript/Svelte bundle.
- Communication contract: BrowserMessage + OfficeMediator + RPC over BroadcastChannel.
- Build/installer: npm build targets, PowerShell scripts, MSI/exe.

## 2. State machines

### 2.1 Editor load

`created -> webview initializing -> queued messages -> loaded -> active -> disposing -> disposed`.

Критичный тестовый переход: queued messages должны уйти после `loaded` и не повториться после dispose.

### 2.2 Chart update

`unknown -> discovered -> unchanged | changed -> rendering -> paste sent -> office shape updated | failed`.

Критичный тестовый переход: failures должны возвращаться в `{ failed: RPCChart[] }` или статус `error`.

### 2.3 Linked data

`unlinked -> linked -> checking -> no_changes | user_changed | file_changed | error -> update_requested -> updated | failed`.

## 3. Sequence flows

- Open chart editor from PowerPoint.
- Save chart from editor to Office shape.
- Update linked data from Excel range.
- WebView2 reload/reset and config replay.
- Error propagation from JS to host.

## 4. Activity flows

- Build core library and Office add-in.
- Run source inventory and contract smoke.
- Run desktop Office smoke.
- Produce Allure/trace artifacts.

## 5. Как использовать модели для тестирования

- Каждый переход состояния P0/P1 должен иметь TC или explicit ручной пробел покрытия.
- Каждый sequence message должен быть представлен в contract fixture.
- Каждый desktop-only transition получает `OFFICE` marker до появления runner.
- Coverage analysis обновляется при добавлении новых диаграмм или тестов.

## 6. TODO

- Уточнить полный список chart types и минимальные valid chart data fixtures.
- Подтвердить команду локального запуска ms-office editor target без секретов.
- Выбрать desktop automation driver после тестового запуска на Windows/Office стенде.
