# Первичный бэклог автоматизации

Статусы:

- `TODO` - не начато.
- `READY` - можно брать в работу после создания каркаса проекта.
- `BLOCKED` - нужен внешний ресурс или решение.
- `DONE` - реализовано и проверено.

## Этап 0. Реверс-инжиниринг и guardrails

| ID | Статус | Задача | Результат |
|---|---|---|---|
| QA-0001 | DONE | Создать первичную документацию QA/SDET | `docs/qa/*`, README проекта |
| QA-0002 | DONE | Добавить source inventory check | `npm run qa:inventory`, `tests/inventory/source-files.spec.ts` |
| QA-0003 | DONE | Добавить product source read-only guard | `npm run qa:guard`, `tests/inventory/product-repos-guard.spec.ts` |
| QA-0004 | DONE | Описать env contract без секретов | `.env.example`, `npm run qa:env` без вывода секретов |

## Этап 1. Contract tests host/editor

| ID | Статус | Задача | Результат |
|---|---|---|---|
| QA-0101 | DONE | Зафиксировать message type inventory из `communication.ts` | `docs/qa/contract-inventory.md`, `tests/inventory/communication-contract.spec.ts` |
| QA-0102 | DONE | Спроектировать mock `window.chrome.webview` | `src/adapters/webview-bridge-mock.ts`, `tests/webview/webview-bridge-mock.spec.ts` |
| QA-0103 | TODO | Проверить RPC request/response correlation | Unit/contract tests |
| QA-0104 | TODO | Проверить malformed/unknown message behavior | Negative tests |
| QA-0105 | TODO | Описать chart payload fixtures | Минимальные fixture payloads без production данных |

## Этап 2. Browser/editor smoke

| ID | Статус | Задача | Результат |
|---|---|---|---|
| QA-0201 | BLOCKED | Подтвердить способ запуска editor target без приватных секретов | Нужна команда запуска `slider-charts-core` без чтения secret files |
| QA-0202 | DONE | Добавить Playwright smoke на загрузку editor | `tests/webview/editor-bootstrap.spec.ts`, controlled `SKIP(reason)` пока target не поднят |
| QA-0203 | TODO | Добавить smoke на render базовой диаграммы | Fixture + screenshot/DOM assertions |
| QA-0204 | TODO | Добавить проверку basic editor commands | Минимальная интеракция UI |

## Этап 3. Windows/Office integration

| ID | Статус | Задача | Результат |
|---|---|---|---|
| QA-0301 | BLOCKED | Зафиксировать доступный Windows/Office runner | Controlled skip: `tests/desktop-office/power-point-launch.spec.ts`; нужен подтвержденный runner |
| QA-0302 | TODO | Оценить COM/FlaUI/WinAppDriver варианты | Decision record |
| QA-0303 | TODO | Добавить PowerPoint launch smoke | Проверка запуска Office и add-in presence |
| QA-0304 | TODO | Добавить insert chart smoke | Минимальный E2E scenario |
| QA-0305 | TODO | Добавить update linked data smoke | Excel/PowerPoint linked data scenario |

## Этап 4. Build/installer smoke

| ID | Статус | Задача | Результат |
|---|---|---|---|
| QA-0401 | BLOCKED | Подтвердить доступ к приватному npm registry/token на runner | Без вывода секретов |
| QA-0402 | TODO | Добавить build-lib smoke для `slider-charts-core` | Windows/Node check |
| QA-0403 | TODO | Добавить ms-office build smoke | PowerShell build command + artifact check |
| QA-0404 | TODO | Добавить installer smoke strategy | Runbook для snapshot/rollback |

## Этап 5. Продуктовое покрытие "Диаграммы"

| ID | Статус | Задача | Результат |
|---|---|---|---|
| QA-0501 | DONE | Создать продуктовый QA-артефакт по Диаграммам на основе видео | `docs/qa/diagrams-product-qa.md` |
| QA-0502 | READY | Добавить минимальные fixtures для P0 типов диаграмм | `chart.waterfall.basic.json`, `chart.stacked.basic.json`, `chart.stacked-100.basic.json` |
| QA-0503 | READY | Описать/покрыть chart payload schema | Contract tests для валидного chart payload |
| QA-0504 | READY | Добавить linked data contract tests | `linkChangeResponse`, missing file, failed charts |
| QA-0505 | BLOCKED | Автоматизировать render smoke диаграммы в editor | Нужен test-safe запуск `SLIDER_EDITOR_BASE_URL` |
| QA-0506 | BLOCKED | Автоматизировать Desktop insert/update chart E2E | Нужен Windows/Office runner |
| QA-0507 | TODO | Оформить manual charters для AI-created charts | Excel/PPTX/voice scenarios без production data |

## Ближайший practical next step

Перейти от foundation к расширению покрытия:

- подтвердить test-safe запуск `slider-charts-core` editor target без чтения secret files;
- расширить WebView smoke до render базовой диаграммы;
- оформить ADR по Desktop/Office driver после появления Windows/Office runner;
- добавить fixtures для chart payload и linked data.
- начать с `QA-0502` и `QA-0503`, потому что они не требуют Office runner.
