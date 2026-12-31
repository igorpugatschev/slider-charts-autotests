# Обзор Slider Diagram для QA/SDET

## Назначение продукта

Slider Diagram - desktop-oriented продукт для создания и редактирования диаграмм/чартов внутри офисных документов. По найденным исходникам основная поставка для Windows строится вокруг Microsoft Office add-in: PowerPoint и Excel интеграции, общий .NET слой и chart editor на TypeScript/Svelte.

Для автотестирования важно рассматривать продукт не как один web UI, а как связку:

1. Office host: PowerPoint/Excel add-in, VSTO, .NET Framework 4.8.
2. Embedded editor: WebView2/браузерный chart editor из `slider-charts-core`.
3. Коммуникационный контракт: JSON/RPC сообщения между host и editor.
4. Документная модель Office: shapes, slides, workbooks, linked data, вставка/обновление чартов.
5. Сборка и поставка: scripts в `slider-charts-ms-office`, npm scripts в `slider-charts-core`, installer через Inno Setup.

## Источники фактов

Первичный реверс-инжиниринг выполнен только чтением файлов:

- `C:\work\slider\slider-charts-ms-office\README.md`
- `C:\work\slider\slider-charts-ms-office\PowerPointAddIn4.sln`
- `C:\work\slider\slider-charts-core\README.md`
- `C:\work\slider\slider-charts-core\package.json`
- точечные файлы коммуникации Office/editor в `slider-charts-core\src\ms-office-specific\`
- точечные файлы WebView2/host controller в `slider-charts-ms-office\PowerPointAddIn4.ChartEditor\`

Продуктовые репозитории считаются read-only: найденные дефекты оформляются в документации, отчетах и автотестах этого репозитория, но не исправляются в исходниках Slider Diagram.

## Технологический профиль

### Desktop/Office слой

- Windows desktop.
- Microsoft Office PowerPoint/Excel.
- Visual Studio 2019+ с VSTO tooling.
- .NET Framework 4.8.
- WebView2 для встроенного editor UI.
- Inno Setup 6 для installer-сценариев.

### Core/editor слой

- Node.js 20+.
- TypeScript.
- Svelte.
- Sass.
- Rollup/Rsbuild.
- Chart.js-related packages.
- Внутренний npm registry/token для установки зависимостей.

## Главные QA-риски

- Разрыв контракта между Office host и editor: изменился формат сообщения, команда или payload.
- Ошибки в конвертации размеров/координат Office <-> browser/editor.
- Поломка linked data flow: Excel/PowerPoint данные не обновляют chart или обновляют не тот shape.
- Регрессии в paste/import/export сценариях.
- Несовместимость сборок editor bundle и desktop add-in.
- Сценарии, завязанные на локальное окружение: Office, WebView2 runtime, registry, installer, приватный npm registry.
- Различия между desktop, web, onlyoffice, R7 и embed build targets.

## QA/SDET цель первого этапа

Первый этап не должен сразу пытаться автоматизировать весь Office UI. Нужна устойчивая основа:

- зафиксировать тестовую модель продукта;
- описать источники правды и границы read-only;
- выделить smoke-контракты host/editor;
- определить минимальные проверки, которые можно запускать без полного Office стенда;
- подготовить бэклога для дальнейшего создания каркаса фреймворка.
