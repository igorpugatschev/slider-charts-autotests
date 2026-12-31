# Стратегия автотестирования Slider Diagram

## Принципы

1. Строить тестовую пирамиду вокруг рисков, а не вокруг удобства запуска.
2. Сначала стабилизировать contract и smoke проверки, затем расширять Office E2E.
3. Не менять продуктовые исходники `slider-charts-*` из автотестового проекта.
4. Все найденные дефекты описывать с evidence: источник, шаги, ожидаемый результат, фактический результат, affected layer.
5. Любая проверка, зависящая от Office/Windows UI, должна явно помечать требования к стенду.

## Рекомендуемый стек первого этапа

### Основной язык: TypeScript

Причина: `slider-charts-core` написан на TypeScript/Svelte, а критичный embedded editor и коммуникационные контракты доступны для проверки в Node/browser окружении. TypeScript позволит переиспользовать типовые модели, писать contract tests рядом с JSON payload expectations и запускать Playwright без языкового разрыва.

### Browser/UI слой: Playwright

Использование:

- smoke запуска editor/web target-ов, когда build/test harness будет доступен;
- визуальные и DOM проверки editor UI;
- проверка console errors/network behavior;
- будущая имитация `window.chrome.webview` для WebView2-compatible сценариев.

### Contract слой: Node.js tests

Использование:

- проверка схем/типов сообщений host/editor;
- RPC request/response behavior;
- сериализация/десериализация payload;
- negative cases: unknown command, malformed payload, timeout, error response.

### Desktop E2E слой: отдельный этап

Кандидаты к оценке после первичной документации:

- PowerShell/.NET harness для запуска сборок и простых smoke операций.
- COM automation для PowerPoint/Excel smoke, если объектная модель покрывает нужный сценарий.
- FlaUI или WinAppDriver для UI-level проверки Office/add-in, если доступна стабильная Windows/Office среда.
- Playwright как проверка WebView/editor части, но не как полный драйвер Office UI.

## Уровни тестирования

| Уровень | Цель | Где запускать | Примеры |
|---|---|---|---|
| Static/source inventory | Быстро ловить drift в найденных контрактах | CI/локально | наличие ключевых файлов, известных message types, build scripts |
| Contract tests | Проверить host/editor протокол без Office | Node.js CI/локально | RPC correlation, payload schemas, error handling |
| Browser/editor smoke | Проверить editor UI/bundle | Playwright CI/локально | editor loads, no console errors, basic chart render |
| Integration build smoke | Проверить совместимость build outputs | Windows runner | `build-lib`, ожидаемые bundle artifacts |
| Desktop Office smoke | Проверить реальный add-in path | Windows+Office runner | открыть PowerPoint, вызвать add-in, вставить/обновить chart |
| Installer smoke | Проверить установку/обновление | Windows runner/snapshot VM | install/uninstall, registry/files, first launch |

## Минимальный smoke-scope для первой реализации

1. Repository/source guard:
   - product source repos clean before/after tests;
   - автотесты не пишут в `slider-charts-*`.
2. Source inventory check:
   - ключевые C# и TS файлы существуют;
   - ключевые npm/build scripts доступны;
   - README requirements не противоречат runner assumptions.
3. Contract discovery check:
   - зафиксировать известные message types из `communication.ts`;
   - зафиксировать WebView2 bridge usage из `officeMediator.ts` и host-side files.
4. Documentation drift check:
   - если меняются docs/бэклога/strategy, обновлять source inventory и risk traceability.

## Product behavior source для Диаграмм

Для сценариев продукта "Диаграммы" дополнительным источником требований является `docs/qa/diagrams-product-qa.md`, собранный по видеоразбору Slider AI/Slider Diagram. Он используется для:

- выбора P0/P1 типов диаграмм;
- приоритизации fixtures и chart payload contract tests;
- описания manual charters для AI-created charts;
- связывания пользовательских сценариев с backlog `QA-050*`.

## Что пока не автоматизировать первым шагом

- Полный Office UI E2E без подтвержденной тестовой VM/runner.
- Installer E2E без snapshot/rollback стратегии.
- Сценарии с реальными секретами, приватными токенами или production endpoints.
- Стабильные визуальные baselines до понимания deterministic data/fixtures.

## Требования к будущему CI

- Linux/Node runner может покрывать static/contract часть, если тесты не требуют Office.
- Windows runner нужен для build-lib/Office/Desktop/installer слоев.
- Secrets/token values не должны попадать в logs. Документация может ссылаться только на имена переменных.
- Для source repos в CI лучше использовать явные read-only checkout paths или fresh clone, чтобы исключить случайные правки.
