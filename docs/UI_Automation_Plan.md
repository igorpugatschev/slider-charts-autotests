# План автоматизации UI/Desktop тестирования Slider Diagram

## 1. Текущее состояние

- Есть read-only исходники Office/VSTO и chart editor/core.
- Есть первичная QA/SDET документация и бэклога.
- Нет подтвержденного Playwright harness для editor target.
- Нет подтвержденного Windows+Office runner для desktop E2E.

## 2. Цели автоматизации

1. Быстро ловить contract drift между host и editor.
2. Проверять editor bootstrap и error forwarding без полного Office UI.
3. Покрыть linked data flows на уровне contract/adapter до дорогих E2E.
4. Добавить Office smoke только после стабилизации runner.
5. Хранить artifacts: traces, screenshots, logs, source status before/after.

## 3. Архитектура тестов

### 3.1 Слой static/contract

- Node.js/TypeScript tests.
- Проверки AST/source inventory.
- Fixtures JSON для BrowserMessage, RPCCommand, OfficeShape, linked data.

### 3.2 Слой browser/editor

- Playwright.
- Mock `window.chrome.webview` через `page.addInitScript`.
- Console/network/error assertions.
- Screenshots only after deterministic UI fixture.

### 3.3 Слой desktop Office

- Windows runner.
- Driver candidates: COM automation, FlaUI, WinAppDriver, PowerShell/.NET harness.
- Scope first: launch add-in, open editor, save minimal chart.

## 4. Обязательные правила

- Перед каждым запуском фиксировать git status product repos.
- После каждого запуска проверять, что product repos clean.
- Не читать `.env`/token/key files.
- Не полагаться на manual visual observation без artifact.
- Не считать UI-тест пройденным при console error, если ошибка не внесена в expected allowlist.
- Для desktop тестов всегда фиксировать Office version, WebView2 runtime version и build artifact version.

## 5. Фазы реализации

### Фаза 1: Foundation

- Создание npm/TypeScript-каркаса.
- `qa:inventory`.
- `qa:guard`.
- Contract baseline for messages.
- CI job для static tests.

### Фаза 2: WebView2-compatible editor smoke

- Playwright setup: `playwright.config.ts`.
- Mock webview helper: `src/adapters/webview-bridge-mock.ts`.
- Bootstrap smoke.
- Error forwarding smoke.
- RPC helper tests.

### Фаза 3: Linked data characterization

- Minimal Excel range fixtures.
- Type mapping tests.
- Data link status tests.
- Failed charts behavior.

### Фаза 4: Desktop E2E

- Runner decision record.
- PowerPoint launch smoke.
- Open editor smoke.
- Insert chart smoke.
- Excel linked update smoke.

### Фаза 5: Build/installer smoke

- `build-lib` smoke.
- VSTO solution build smoke.
- MSI/exe artifact checks.
- Install/uninstall on disposable Windows VM.

## 6. Критерии прохождения и падения

- PASS: expected state + no unexpected errors + artifact saved + product repos clean.
- FAIL: contract drift without baseline update, unhandled console error, failed Office operation, product repo changed, missing artifact.
- SKIP: только с явной причиной и связью с ручным пробелом покрытия.

## 7. Быстрые команды будущего проекта

```powershell
npm test
npm run qa:inventory
npm run qa:guard
npm run test:contract
npm run test:ui
npm run test:desktop
```

Команды появятся после создания каркаса проекта и должны быть отражены в `package.json` и dev guide.
