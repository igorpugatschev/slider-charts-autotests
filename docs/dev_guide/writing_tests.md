# Как писать тесты

## Именование

- Contract/static tests: `tests/contract/*.spec.ts`.
- Source inventory and guards: `tests/inventory/*.spec.ts`.
- Browser/editor tests: `tests/webview/*.spec.ts`.
- Desktop tests: `tests/desktop-office/*.spec.ts`.
- Runner smoke: `tests/smoke/*.spec.ts`.
- Fixtures: `test-data/<domain>/<name>.json`.

## Структура теста

1. Arrange: source paths, fixture, mock services.
2. Act: command/message/user action.
3. Assert: state, outgoing messages, errors, artifacts.
4. Cleanup: close browser/Office process if created.
5. Guard: product repos remain clean.

## Маркеры

- `contract` - не требует browser/Office.
- `ui` - требует Playwright browser.
- `windows` - требует Windows runner.
- `office` - требует Microsoft Office.
- `installer` - требует disposable/snapshot runner.

## Controlled skip

Если внешний стенд недоступен, тест должен пропускаться с явной причиной, а не падать инфраструктурной ошибкой. Формат причины:

```text
SKIP(reason: краткое описание недоступного ресурса и команды/условия включения)
```

Пример: `editor-bootstrap.spec.ts` пропускается, если `SLIDER_EDITOR_BASE_URL` не отвечает.

## Fixtures

Fixtures не должны содержать реальные пользовательские данные, пути из production или секреты. Для linked data использовать synthetic workbook/range names.

### Cleanup desktop-окон

Каждый desktop-тест обязан в `finally` закрыть все окна и дочерние процессы
Р‑7, созданные этим тестом, независимо от результата сценария. Cleanup
отслеживает launcher и фактический процесс `editors.exe`, после чего проверяет
освобождение debug-порта. Процессы и окна, существовавшие до запуска теста,
не завершаются; занятый ими порт считается явным blocker.

## Contract baseline

Baseline должен обновляться только вместе с evidence:

- какая source revision изменилась;
- какой contract key изменился;
- какой TC затронут;
- есть ли ручной пробел покрытия.

## Traceability и identity

Ссылка теста на задачу или требование (номер карточки, TC-ID) - это метка
происхождения: она помогает отследить, где появился функционал и когда
менялись требования. Она не задаёт критерий проверки.

- Ожидаемый результат вычисляется из артефакта под проверкой (версия, build,
  SHA-256, содержимое PKG/MSI) или передаётся явным параметром
  (`--source-task`, `--expected-identity`), а не берётся из карточки,
  захардкоженной в коде теста.
- PASS при сравнении со старым эталоном другой задачи ничего не доказывает;
  FAIL при этом не означает дефект продукта.
- Функциональные кейсы (создание диаграммы, метки, привязки, условное
  форматирование) проверяют поведение и остаются основой регресса; identity
  пакета - отдельный слой проверки.

## Перед коммитом

```powershell
git status --short --branch
npm run lint
npm run typecheck
npm test
npm run qa:guard
git diff --check
```

Если npm создания каркаса еще не создан, использовать доступные проверки документации и git status.
