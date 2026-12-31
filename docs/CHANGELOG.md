# История изменений

## 2026-07-02 - Продуктовый QA-артефакт по Диаграммам

### Документация

- Добавлен `docs/qa/diagrams-product-qa.md` на основе каталога и разбора видео Slider AI/Slider Diagram.
- Зафиксированы продуктовая поверхность Диаграмм, карта возможностей, приоритеты типов диаграмм, пользовательские сценарии, риски, fixtures и exploratory charters.
- Обновлены `README.md`, `docs/README.md`, backlog, test cases, risk traceability и traceability matrix.

### Scope decisions

- Видеоразбор используется как behavior-source для сценариев Диаграмм.
- Первые automation-кандидаты: P0 chart fixtures, chart payload schema и linked data contract tests.
- AI-created charts остаются manual charter до отдельной deterministic automation strategy.

## 2026-06-23 - Foundation фреймворка автотестов

### Добавлено

- TypeScript/Node/Playwright каркас.
- Guard read-only product repositories.
- Source inventory check.
- Runtime contract schemas для `BrowserMessage`, RPC и `OfficeShape`.
- Drift check для `communication.ts`.
- WebView2 mock bridge и smoke-проверки editor/webview слоя.
- Controlled skip для Desktop/Office слоя.
- GitLab CI baseline для quality, contract и smoke jobs.
- Безопасный environment summary для отчетов.

### Проверка

- `npm ci`
- `npm run lint`
- `npm run typecheck`
- `npm run test:inventory`
- `npm run test:contract`
- `npm run test:webview`
- `npm run test:desktop`
- `npm run qa:inventory`
- `npm run qa:guard`
- `npm run qa:env`

## 2026-06-23 - Пошаговый план реализации фреймворка

### Документация

- Добавлен подробный implementation plan для TypeScript/Node/Playwright фреймворка автотестов.
- Зафиксированы целевая структура файлов, команды, этапы реализации, критерии готовности и риски.
- План привязан к ветке `main-charts`, read-only режиму product repositories и текущему QA/SDET backlog.

## 2026-06-23 - Первичный QA/SDET реверс-инжиниринга

### Документация

- Создана структура `docs/`, аналогичная рабочему подходу `api-tests/docs`.
- Добавлены функциональный и регрессионный чек-листы для Slider Diagram.
- Добавлены тест-кейсы и тестовые данные для первого этапа автоматизации.
- Добавлены модели поведения и PlantUML диаграммы: C4, sequence, state, activity, mind map.
- Добавлены документы руководства разработчика автотестов для будущего TypeScript/Playwright фреймворка.

### Evidence

- SocratiCode подтвердил индексацию `slider-charts-core` и `slider-charts-ms-office`.
- Product repos проверены как read-only: изменения в них не вносились.
- Основной контракт найден в `src/ms-office-specific/communication.ts`.
- WebView2 bridge найден в `officeMediator.ts` и `WebCommunicationService.cs`.
- Linked data/update flow найден в `chartsUpdateService.ts`, `dataLinksView.ts`, `editor.ts`.

### Scope decisions

- Первый стек автотестов: TypeScript/Node + Playwright.
- Office UI E2E выделен в отдельный Windows-only слой после подтверждения стенда.
- Installer smoke выделен в отдельный слой после появления rollback/snapshot стратегии.
