# Регрессионный чек-лист Slider Diagram

## Условные уровни

- `SMOKE` - 10-20 минут, блокирует дальнейшую проверку.
- `SANITY` - 1-2 часа, покрывает основные business flows.
- `FULL` - расширенная регрессия перед релизом или крупным изменением.

## 1. SMOKE

| ID | Сценарий | Слой | Автоматизация |
|---|---|---|---|
| RG-SMOKE-001 | Проверить source inventory и наличие ключевых файлов | static | первая реализация |
| RG-SMOKE-002 | Проверить чистоту read-only repos до запуска | guard | первая реализация |
| RG-SMOKE-003 | Проверить message schema из `communication.ts` | contract | первая реализация |
| RG-SMOKE-004 | Проверить `px2office`/`office2px` на round-trip | contract | первая реализация |
| RG-SMOKE-005 | Проверить mock WebView2 `loaded`/`ping` | browser | после создания Playwright-каркаса |
| RG-SMOKE-006 | Проверить RPC request/response correlation | contract | после создания TypeScript-каркаса |
| RG-SMOKE-007 | Проверить error forwarding из editor в host | browser/contract | после создания TypeScript-каркаса |
| RG-SMOKE-008 | Проверить отсутствие правок в `slider-charts-*` после запуска | guard | первая реализация |

## 2. SANITY

| ID | Сценарий | Слой | Автоматизация |
|---|---|---|---|
| RG-SANITY-001 | Host config messages: `configuration`, `ppShapeInfo`, `setChartData` | contract | planned |
| RG-SANITY-002 | Paste chart payload: Image/Data/geometry/ImageFormat | contract | planned |
| RG-SANITY-003 | Linked data: `requestSheetData` -> status update | contract | planned |
| RG-SANITY-004 | Batch update charts: failed list сохраняется | contract | planned |
| RG-SANITY-005 | Data links view: statuses and focus command | browser | planned |
| RG-SANITY-006 | Account/user info: undefined user не ломает UI | browser | planned |
| RG-SANITY-007 | Build target inventory: scripts не исчезли | static | planned |
| RG-SANITY-008 | Office smoke: PowerPoint add-in visible | desktop | blocked by runner |
| RG-SANITY-009 | Office smoke: открыть chart editor | desktop | blocked by runner |

## 3. FULL

| ID | Сценарий | Слой | Автоматизация |
|---|---|---|---|
| RG-FULL-001 | PowerPoint insert/edit/save chart | desktop | blocked by runner |
| RG-FULL-002 | Excel linked range -> PowerPoint chart update | desktop | blocked by runner |
| RG-FULL-003 | Installer install/update/uninstall | installer | blocked by rollback strategy |
| RG-FULL-004 | Multi-chart update with dependency/legend | desktop/contract | planned |
| RG-FULL-005 | Large data table render/update | browser/desktop | planned |
| RG-FULL-006 | Malformed host messages and recovery | contract | planned |
| RG-FULL-007 | WebView2 reload/reset replay of cached config messages | desktop/contract | planned |
| RG-FULL-008 | [Нагрузка на обычные привязки](qa/link-load.md): LL-01, LL-02, LL-03, LL-04, LL-05, LL-06, LL-07, LL-08, LL-09 | native E2E | вручную, отдельный результат каждой ступени |

В каждом полном регрессе учитывать все девять сценариев. При изменении импорта,
группировки или массового обновления выбирать затронутые ступени адресно.
Приоритет — LL-06 в PowerPoint. Пропуски и остановки указывать в отчёте FULL.

## Критерии блокировки релиза

- P0 contract drift между host и editor.
- Editor не отправляет `loaded` или host не сбрасывает очередь сообщений.
- `paste` payload теряет chart Data, Image или geometry.
- Linked data update silently fails без failed/error статуса.
- Office add-in не загружается на поддерживаемом Windows/Office стенде.
- Installer ломает существующую установку без rollback.
- Тестовый прогон меняет product source repos.

## Реестр ручных пробелов

| Gap | Причина | Что нужно для закрытия |
|---|---|---|
| PowerPoint/Excel UI E2E | нет подтвержденного Windows+Office runner | VM/runner + лицензия Office + build artifacts |
| Installer smoke | нужен snapshot/rollback | VM snapshot или disposable runner |
| Visual baselines | нет deterministic fixtures и команды запуска editor | fixture data + Playwright harness |
