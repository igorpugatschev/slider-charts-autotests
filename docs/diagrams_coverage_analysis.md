# Анализ покрытия диаграмм тест-кейсами

## Сводная статистика

| Модель | Узлы/переходы | Покрыто TC | Пробел |
|---|---:|---:|---|
| C4 Containers | 15 контейнеров/связей | 10 | installer/Office runner |
| Sequence Diagrams | 4 sequence flow | 3 | real Office E2E |
| State Machines | 18 состояний | 12 | WebView reset и desktop failure paths |
| Activity Diagrams | 8 шагов | 6 | Playwright/Office harness not scaffolded |
| MindMap | 7 веток | 5 | build/installer details |

## P0 покрытие

| Зона | TC | Статус |
|---|---|---|
| Read-only guard | TC-SRC-001 | planned first |
| Source inventory | TC-SRC-002 | planned first |
| Message schema | TC-CON-001, TC-CON-002 | planned first |
| Id/RPC correlation | TC-CON-003, TC-CON-004 | planned |
| Geometry conversion | TC-GEO-001 | planned first |
| Linked data status | TC-LINK-003, TC-LINK-004 | planned |

## Главные пробелы

1. Нет подтвержденного Windows+Office runner для E2E.
2. Нет Playwright harness и команды запуска editor target без приватных env.
3. Нет fixtures с минимальным валидным chart data.
4. Нет выбранного desktop automation driver.
5. Нет installer rollback/snapshot стратегии.

## Рекомендуемый порядок действий

1. Скаффолд TypeScript проекта и static/source guard tests.
2. Baseline extraction для `OfficeMediatorMessagesMap` и `IChartsUpdateService`.
3. Mock WebView2 helper + Playwright smoke.
4. Minimal chart fixtures.
5. Windows/Office runner decision record.
6. Desktop smoke automation.
