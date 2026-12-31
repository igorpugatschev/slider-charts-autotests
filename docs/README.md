# Документация charts-autotests

[Общие данные, генераторы нагрузки и выдача архивов](../data/README.md).
Проверка из корня проекта: `npm run data:check`.

[Восстановление 26 unit failures на Mac](mac-unit-recovery-2026-10-27.md) — причины, регрессии и независимая проверка OpenCode.

Навигаторы: [баг-репорты](bugs/README.md), [исследования и тест-дизайн](qa/README.md), [краткая презентация MVP](presentations/slider-diagram-mvp-3-minutes.md), [план работ](superpowers/plans/2026-07-27-bar-columns-fill.md).

Активный план: [traceability number-format и честный contract scale-break](superpowers/plans/2026-11-03-number-format-traceability-scale-break-truth.md).

[Текущий статус](../PROJECT_STATUS.md) · [правила](../AGENTS.md) · [интерактивная карта модулей и документов](codemap/codemap.html).

Этот каталог является рабочей QA/SDET базой для автоматизации Slider Diagram. Структура сделана по аналогии с `api-tests/docs`, но адаптирована под desktop Office/VSTO, WebView2 и TypeScript/Svelte editor.

## Основные QA-документы

- [Самостоятельный CLI/GUI, async планы, Git research и project-owned tools](portable-execution.md)
- [Статическое исследование установленного payload, Graphify и матрица input-domain/XSS](reverse-engineering-research.md)

- [Слои, назначение, Windows/macOS: исследование slider-autotests и проект миграции](test-architecture-plan.md)
- [Реестр всех тестов, совместимая миграция и Windows-проверки](test-architecture-migration.md)
- [Завершение переноса 28 mixed-файлов: части, shared state и совместимость](test-architecture-mixed-migration.md)

- [Headless дельта core: цвет оси, стиль verticalLine и RPC readiness](core-headless-release-delta.md)

- [CLI фаз и честная сводка BLOCKED по платформам](qa-task-phases.md)

- [Async guards: typed Promise, blocking IO baseline и второй CLI batch](async-safety-guards.md)

- [Быстрый асинхронный headless-регресс: команды, слои и границы](fast-regression.md)
- [Проверка комплекта данных и профилей условного форматирования](qa/regression-inputs.md)

- [Быстрая проверка MS Office: `qa:ms:quick-check`, все типы диаграмм и границы](ms-office-quick-check.md)

- [MS Office 12.0.1: стиль и привязка диапазона — исследование и инструменты](ms-office-style-links-check.md)

- [Ошибка WebView2 в MS Office: причина 0x8007139F, воспроизведение и границы](ms-office-webview2-conflict.md)

- [Сравнение CF snapshot: независимый oracle и защита от ложного FAIL](ms-cf-snapshot-oracle.md)
- [PPTX file-oracle: private snapshot, strict ZIP bounds и wave-1 traceability](pptx-file-oracle.md)
- [CF TypeScript: async fixtures, artifact verifier, миграция и границы native покрытия](ms-cf-typescript-migration.md)

- [TEXT-HEIGHT-001: вердикт, native и integration проверки](release-28554-developer-comments-checks.md).

- [Владение CDP-портом и запуск Windows runner](r7-port-owner-state-research.md)

- [Замечания разработчиков релиза 28554: проверки, данные и команды](release-28554-developer-comments-checks.md)

- [Функциональный чек-лист](QA_Functional_Checklist.md)
- [Регрессионный чек-лист](QA_Regression_Checklist.md)
- [Тест-кейсы и тестовые данные](QA_Test_Cases_And_Data.md)
- [Модели поведения](Slider_Diagram_Behavior_Models.md)
- [Анализ покрытия диаграмм](diagrams_coverage_analysis.md)
- [План UI/Desktop автоматизации](UI_Automation_Plan.md)
- [Навык UI/Desktop автоматизации](UI_Automation_Skills.md)
- [История изменений](CHANGELOG.md)
- [QA-артефакт продукта "Диаграммы"](qa/diagrams-product-qa.md)
- [Source-derived модель покрытия «Гистограммы с накоплением»](qa/bar-algorithm-coverage-model.md)

## План реализации фреймворка

- [Пошаговый план реализации тестового фреймворка](qa/framework-implementation-plan.md)
- [Первичный бэклог автоматизации](qa/automation-backlog.md)
- [План написания автотестов](qa/implementation-plan.md)
- [QA-артефакт продукта "Диаграммы"](qa/diagrams-product-qa.md)
- [Source inventory](qa/source-inventory.md)
- [Contract inventory](qa/contract-inventory.md)
- [Матрица трассировки](qa/traceability/matrix.md)

## Диаграммы

- [C4-контейнеры](Slider_Diagram_C4_Containers.puml)
- [Диаграммы последовательностей](Slider_Diagram_Sequence_Diagrams.puml)
- [Машины состояний](Slider_Diagram_State_Machines.puml)
- [Диаграммы активностей](Slider_Diagram_Activity_Diagrams.puml)
- [MindMap с тест-кейсами](Slider_Diagram_MindMap_with_TC.puml)

## Руководство разработчика автотестов

- [Штатное завершение четырёх Windows hosts](owned-windows-host.md)
- [Research и границы ownership/cleanup](owned-windows-host-research.md)
- [Общие CF fixtures и команды](../data/conditional-formatting/README.md)
- [Документы для воспроизведения массового обновления связей](../data/regression/29190/README.md)
- [Покрытие функциональных блоков релиза 12.1.0](qa-tasks/task-29182-release-coverage.md)

- [Стек технологий](dev_guide/tech_stack.md)
- [Подключение к надстройке Slider Diagram в Р‑7](dev_guide/r7-addin-connection.md)
- [Как писать тесты](dev_guide/writing_tests.md)
- [Allure и отчётность](dev_guide/allure_reporting.md)
- [Проверка Desktop/Office слоя](dev_guide/desktop_office_verification.md)
- [Проблемы и решения](dev_guide/troubleshooting.md)

## Снимок доказательной базы

- SocratiCode: использован для поиска по `slider-charts-core` и `slider-charts-ms-office`.
- Файлы fallback-проверки: README, package.json, `communication.ts`, `officeMediator.ts`, `rpcClient.ts`, `rpcServer.ts`, `chartsUpdateService.ts`, `editor.ts`, `utils.ts`, `BrowserMessage.cs`, `WebCommunicationService.cs`, `ChartEditorController.cs`.
- Runtime-доказательства: пока `SKIP(reason: нет подтвержденного Office/WebView2 тестового стенда и команды запуска editor target без секретов)`.

- [Автотесты Р-7 на macOS](dev_guide/r7-macos-automation.md)

[Python CF: незавершённый перенос и точка продолжения](ms-cf-python.md).
Исторический Python basis сохранён; актуальное развитие CF — TS/JS.

Переносимые CF проверки из корня репозитория, без запуска Office:

```powershell
npx playwright test --project=unit tests/unit/ms-cf-fixtures.spec.ts tests/unit/ms-cf-artifact-verifier.spec.ts tests/unit/desktop-office/ms-cf-snapshot-oracle.spec.ts
npx tsx src/desktop-office/ms-cf-artifact-verifier.ts prepare --case extra12 --output artifacts/own-new-run/source.xlsx
```

Новые XLSX имеют статус NATIVE_NOT_RUN. Подробные verify команды, ownership
ограничения и правила параллельного запуска приведены в документе миграции.


[Linux: воспроизводимая qualification lifecycle, Git bootstrap и границы](linux-lifecycle-qualification.md).
