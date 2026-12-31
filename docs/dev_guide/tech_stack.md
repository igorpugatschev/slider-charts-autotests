# Стек технологий charts-autotests

## Основной стек

### Node.js 20+

Выбран из-за `slider-charts-core`, где уже используется Node.js 20+, TypeScript, Svelte, Rollup/Rsbuild и npm scripts.

Локальный baseline для разработки фреймворка: Node.js 22.x и npm 11.x, при сохранении совместимости с Node.js 20+.

### TypeScript

Основной язык тестового фреймворка. Причины:

- contract types находятся в TypeScript;
- удобно строить AST/source inventory;
- один стек с Playwright;
- проще моделировать BrowserMessage/RPC fixtures.

### Playwright

Используется для editor/browser smoke и WebView2-compatible сценариев. Полный Office UI Playwright не покрывает.

Базовый runner: `@playwright/test`. На первом этапе он используется также для static/contract проверок, чтобы не распылять отчеты и lifecycle hooks между несколькими test runner-ами.

### ESLint и TypeScript compiler

`eslint` и `tsc --noEmit` являются обязательными quality gates для кода фреймворка.

### Zod

`zod` используется для runtime-схем BrowserMessage, RPC и payload fixtures. Это помогает ловить contract drift до дорогих UI/Desktop запусков.

### Allure или Playwright HTML report

Первый этап может стартовать с Playwright HTML/JUnit. Allure добавлять при появлении multi-layer test suite и CI artifacts.

## Кандидаты для desktop-автоматизации

| Инструмент | Плюсы | Минусы | Статус |
|---|---|---|---|
| COM-автоматизация | Хорош для PowerPoint/Excel object model smoke | плохо покрывает UI/ribbon/WebView2 | кандидат |
| FlaUI | .NET-friendly UI automation | требует стабильных selectors/window handles | кандидат |
| WinAppDriver | стандартный Windows UI automation подход | setup/maintenance может быть тяжелым | кандидат |
| PowerShell/.NET harness | простой launch/build smoke | ограниченное UI покрытие | кандидат |

## Сводка продуктового стека

- `slider-charts-ms-office`: Windows, PowerPoint/Excel, VSTO, .NET Framework 4.8, WebView2, Inno Setup.
- `slider-charts-core`: TypeScript/Svelte/Sass, Node.js, npm, Rollup/Rsbuild, rstest.

## Запрещено

- Хранить секреты в репозитории.
- Читать активные `.env` файлы продуктовых проектов.
- Писать в product source repos.
