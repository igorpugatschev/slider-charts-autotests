# Изоляция данных, evidence и GUI на Mac

Изменение20.10.2026. GUI, установка и продуктовые прогоны остаются на паузе.
Это контракт инфраструктуры тестов, не новый Mac release PASS.

## Принадлежность данных

Mac auto-fixture `src/fixtures/macos-gui-fixtures.ts` создаёт через mkdtemp
отдельную папку каждого теста/повтора/повторной попытки. Неизменяемый
`case-identity.json` содержит UUID запуска, test ID, project, retry и repeat.
Он прикладывается к Playwright evidence. `case-status.json` показывает завершение
scope (`completed`/`failed`), **не** продуктовый вердикт; вердикт находится в
Playwright report и assertions сценария.

`currentMacWorkspace()` используется native Р-7 сценариями и candidate adapter.
Не требуется изменять Windows originals. Candidate transformer перенаправляет
named value import `test` (включая alias) на Mac auto-fixture, сохраняя строки.
Generated r7Test наследует ту же fixture. При вызове options без test scope
выдаётся `MAC_SCENARIO_WORKSPACE_REQUIRED`, общего fallback для записи нет.

Candidate run имеет собственные `<run-output>/cases/case-*`, конфигурации,
`group-N.json`, `results-N`, receipts и run-manifest. Профиль передаётся через
копию env, не мутирует process.env родительского runner. Общий глобальный latest
JSON больше не обновляется; старые файлы остаются историческими.
В основном Playwright config активный Mac run получает уникальные results,
HTML и JUnit. `SLIDER_MAC_PLAYWRIGHT_RUN_ROOT` — внутренний inherited run root
для config/workers, `SLIDER_MAC_CASES_ROOT` — внутренний root candidate child.
Не переиспользовать эти переменные между независимыми внешними запусками.

Тестовые документы и XLSX создаются внутри workspace; оригинальные fixtures
и payload manifests остаются read-only входами по прежним путям.
Каждая сессия Р-7 сохраняет immutable историю native receipts в
`<case>/sessions/<session-UUID>/<sequence>-<receipt-name>`. Последний receipt
рядом с документом остаётся совместимым discovery/recovery входом; история
содержит прежний PID и промежуточные Save. Writer сериализует запись и
отклоняет путь за пределами workspace. Произвольный вне-framework FS writer
не становится автоматически защищённым этим helper.

## Общая GUI lane

Р-7, Excel и PowerPoint используют один per-user lock в
`~/Library/Caches/SliderDiagramAutotests/gui-resource`. Путь берётся из ОС,
не из artifactRoot, TMPDIR или checkout. Реализация использует общий async
atomic run-lock с UUID owner token и mutation guard; лицензии/key ledger
от этого lock независимы.

Внутри процесса case/операции идут FIFO. Отдельный процесс при конфликте
получает `MAC_GUI_RESOURCE_CONFLICT` **до native action**; межпроцессной
очереди ожидания/гарантии fairness нет. Test lease охватывает quit/reopen,
assertions и teardown. Session-local очередь упорядочивает native Save и close.
GUI-команды сценария нужно последовательно ожидать, не распараллеливать через
Promise.all. Независимые read-only вычисления/IO допустимы параллельно.

Playwright выполняет один test в worker, но тело test не обязано наследовать
AsyncLocalStorage auto-fixture. Поэтому fixture явно публикует и снимает
worker-local workspace/lease; обычные async callers используют отдельный
AsyncLocalStorage context. Реальный lifecycle проверен unit-тестом с
временным FS coordinator, без приложений/нативного ввода.

Неудачный cleanup Р-7 создаёт `blocked.json` в общей lane. Это quarantine:
следующий native запрос отклоняется даже после завершения Node-owner.
Не удалять marker/оставшийся mutation guard автоматически. После возобновления
работы отдельно проверить состояние принадлежащих тесту процессов и только
после подтверждённого безопасного состояния обслужить lock. Текущая задача
не очищает состояние GUI и не завершает Р-7/Office.

Office technical helper берёт ту же lane перед валидным native action
`validate-owner`; чистые JSON/OOXML guards её не занимают. Timeout/output limit
посылает SIGKILL только собственному helper child и ждёт `close`. Процессы
Office этим transport не завершаются. Opt-in hang recovery candidate runner
также проходит через GUI lane; читает receipts только текущего run/case.
В текущей задаче recovery выполнялся только с fake dependencies в unit.

## Office receipt binding

`evaluateSaveRestart(scenario, receipt, expectedScope)` сравнивает не только
сохранённые значения/PID, но и `evidence_binding` с ожидаемыми run ID, scenario ID,
root и точным путём документа до/после restart. Для PASS теперь нужны реальные
файлы, pinned SHA256 и отдельный expected scope. Вложенный `_scope` из receipts
не считается ожидаемым контекстом. Нет физических доказательств → NOT_TESTED;
подмена/чужая identity/устаревший receipt → FAIL.
[Схема, команды и границы проверки](mac-evidence-integrity.md).
Native Office backend всё ещё требует отдельной квалификации после разрешения
возобновить GUI.

## Проверки без GUI

- `npm run typecheck`.
- `npm run test:unit`.
- `npx playwright test --project=unit tests/unit/framework/mac-scenario-isolation.spec.ts tests/unit/framework/mac-fixture-scope.spec.ts tests/unit/ms-macos-save-restart.spec.ts`.
- `npm run test:r7:mac:candidates -- --list` — только collection.
- `npm run docs:codemap`; scoped ESLint; `git diff --check`.

Unit покрывают одновременные workspaces, retry identity, FIFO/ошибки/quarantine,
restart gap, реальный child process конфликт, lifecycle auto-fixture,
историю receipts, cross-run/cross-host/path mismatch, transport timeout/limit.
Отдельные Windows GUI проверки и продуктовый Mac Save/restart — NOT_RUN.


Результат20.10 после Windows6a3524b/6a95bcd: полный unit824/824 PASS (12.5s), typecheck/scoped ESLint PASS.
Candidate collection336/336 в131spec, COLLECTION_ONLY; runtime assertions
в этой задаче не выполнялись. Карта20узлов/37рёбер, источник собственного генератора.
