# План написания автотестов Slider Diagram

## Цель

Построить фреймворк автоматизации, который начинается с дешевых и надежных проверок контрактов, затем расширяется до Playwright smoke и только после этого до Windows/Office E2E.

## Фаза 1. Foundation

- Создать npm/TypeScript проект.
- Добавить `qa:inventory` для проверки ключевых source files.
- Добавить `qa:guard` для read-only product repos.
- Добавить первые tests для `communication.ts` inventory.
- Добавить CI job для foundation tests.

Статус: выполнено в ветке `main-charts`.

### Текущий CI baseline

В `.gitlab-ci.yml` включены автоматические foundation jobs:

- `lint`: `npm run lint` и `npm run typecheck`;
- `contract`: runtime contract tests;
- `smoke`: проверка Playwright runner.

Job `inventory` оставлен ручным (`manual`), потому что требует соседние product repositories на runner. Его можно включать автоматически только после утвержденного GitLab workflow, который обновляет `slider-charts-core` и `slider-charts-ms-office` без секретов в логах.

## Фаза 2. Contract characterization

- BrowserMessage fixtures.
- RPC fixtures.
- OfficeShape geometry fixtures.
- Linked data fixtures.
- Baseline drift report.

Статус: базовые BrowserMessage, RPC, OfficeShape и `communication.ts` drift checks реализованы. Linked data fixtures остаются следующим расширением.

## Фаза 3. Playwright editor smoke

- Mock `window.chrome.webview`.
- Editor bootstrap smoke.
- Error forwarding smoke.
- Paste payload capture smoke.

Статус: WebView2 mock, error forwarding и editor bootstrap smoke реализованы. Editor bootstrap работает как controlled `SKIP(reason)`, если `SLIDER_EDITOR_BASE_URL` недоступен.

## Фаза 4. Desktop Office

- Decision record по driver: COM/FlaUI/WinAppDriver/PowerShell.
- PowerPoint launch smoke.
- Open editor smoke.
- Insert chart smoke.
- Excel linked data smoke.

Статус: слой создан как controlled skip. Выбор driver и Windows/Office runner оформляются отдельным ADR.

## Фаза 5. Build/installer

- `build-lib` smoke.
- VSTO solution build smoke.
- MSI/exe artifact smoke.
- Install/uninstall on disposable runner.

## Критерии готовности теста к реализации

- Есть TC в `QA_Test_Cases_And_Data.md`.
- Есть expected result и test data.
- Известен automation target.
- Если нужен Office/Windows, указан ручной пробел покрытия или runner.

## Критерии завершения теста

- Тест реализован.
- Тест запускается локально или имеет `SKIP(reason)`.
- Report artifact настроен.
- Product repos остаются clean.
- Документы coverage/бэклога обновлены.
