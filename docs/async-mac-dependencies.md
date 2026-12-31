# Асинхронные зависимости Mac-сценариев — 20.10.2026

## Границы и результат

На Mac проверены first-party TypeScript зависимости всех сценариев
`tests/r7-macos`, общих кандидатов `tests/r7-desktop`, Mac CLI и Office-сценариев
`src/scenarios/ms-macos*`. Исходный обход: 144 entrypoints, 194 файла.
Дополнительно проверены Git/source inventory/environment preflight и общий
MS CF fixture. Установка, GUI и продуктовые предрелизные прогоны не выполнялись.

В исходной основной цепочке уже отсутствовали синхронные файловые операции
и `spawnSync`/`execSync`/`execFileSync`. Найдены синхронные ZIP операции в 21 файле:
OOXML inspector, migration/MS CF fixtures, общие XLSX/PPTX сценарии.
Они заменены на `await unzipArchive`/`await zipArchive` через callback API fflate.
PNG preview синтетической migration fixture использует `await deflateAsync`.

Preflight дополнительно переведён с `execFileSync` на promisified `execFile`,
с `existsSync` на `fs/promises.access`. Все callers ожидают Promise, включая
`expectProductReposClean`. ENOENT означает отсутствующий обязательный файл;
прочие ошибки доступа распространяются вызывающему коду, не маскируются.

Python технический helper выполняется отдельным процессом через асинхронный
Node transport; его внутренние системные вызовы не блокируют Node event loop.
Синхронные генераторы карт/отдельные Windows CLI вне цепочки Mac-сценариев,
чистые вычисления и внутренности сторонних библиотек не входят в этот аудит.
Это не утверждение об отсутствии всех синхронных операций во всём проекте.

## Context gate и влияние

`context_gate_v1`: target `charts-autotests/main`, исходный SHA 465de72.
SocratiCode status: актуальный incremental index, 4123 chunks, watcher active;
индексированный Git SHA инструментом не предоставлен (`UNKNOWN`).
Концептуальный search с includeLinked и impact выполнены до правок.
MCP health: Docker/Qdrant/Ollama/embedding OK; CLI hook Docker WARN относится
к изолированному профилю, не к фактическому MCP.

Impact `pptx-inspector.ts`: 114 прямых dependents; migration fixture —
`migration-size-release.spec.ts` и unit; developer CF fixture — release spec.
Impact guards/inventory/reporter указывает на CLI и inventory tests.
После навигации проверены точные импорты и вызовы AST/rg, типы fflate — по
локальному `index.d.ts`. Runtime связи GUI в рамках задачи NOT_APPLICABLE.
Новые authored файлы подтверждены exact diff и unit, не старым индексом.

Windows и Mac используют общий inspector и fixtures. Их публичные async
контракты и содержимое моделей сохранены; новым async контрактам preflight
соответствуют обновлённые callers. Windows native run NOT_RUN.

## Проверки и повторение

- `npm run typecheck` — PASS.
- `npm run test:unit` — 796/796 PASS на Mac (10.0s).
- Scoped ESLint изменённых TS файлов — PASS.
- `npm run qa:guard`, `npm run qa:inventory`, `npm run qa:env` — PASS
  (core8270b9b2, Office2855c83, Node26.12.0).
- Inventory Git/source subset — исходно 3/4: старый тест ожидал Windows path
  на Mac. Тест исправлен на native platform path без изменения Git guard;
  повторный запуск — 4/4 PASS.
- `npx playwright test --project=unit tests/unit/framework/async-dependencies.spec.ts`
  — 4/4 PASS: параллельный ZIP round-trip, binary/Unicode/пустые файлы,
  отклонение повреждённого ZIP, реальный временный Git repository clean/dirty/error,
  статический рекурсивный обход зависимостей без импорта GUI entrypoints.

Статическая защита проверяет относительные import/export, именованные sync API
и вызовы `*Sync`. Это проверка явного кода, не доказательство поведения
динамически вычисляемых импортов или сторонних пакетов.
Следующий шаг: сохранять паузу GUI до распоряжения пользователя;
при возобновлении отдельно подтвердить продуктовые результаты на Mac.
