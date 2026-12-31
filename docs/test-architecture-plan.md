# Слои, назначение и платформы тестов Slider Diagram

Статус: план принят к поэтапному внедрению,21.10.2026. Исходное исследование
ниже сохранено; фактическая классификация, миграция и проверки описаны
в [протоколе внедрения](test-architecture-migration.md). Старые селекторы,
Playwright projects и результаты сохраняют прежний смысл.

## context_gate_v1 и источник сравнения

Прочитаны статусы/AGENTS, выполнен fetch CP8afc10a/FWfab4e01: новых commits
origin/main нет, деревья чистые. Product feeds не менялись. SocratiCode1.12.0
health OK, FW GREEN2572chunks/498files/1193edges, watcher active, indexedSHA
UNKNOWN. Linked search нашёл Mac adapters/shared drivers; context search
подтвердил требование fast/headless/native из agent prompt, часть результатов
была нерелевантной и не использовалась. Exact source уточняет классификацию.

Эталон: GitLab pugachevigor/slider-autotests, project32,
main a81c53ca96476b6d09ec37fb5cde09823ee49b10.
Проверены README, docs/dev_guide/test_suites.md, docs/test-suite-migration.md,
config/test_layers.yaml, config/test_pyramid.yaml, config/functional_components.yaml,
utils/pytest_test_layers.py, utils/framework_isolation.py, pyproject.toml.
Ключевые test_suites/pyproject повторно прочитаны по SHA, совпадают с main.
[Контракт разделения эталона](https://gitlab.example.internal/pugachevigor/slider-autotests/-/blob/a81c53ca96476b6d09ec37fb5cde09823ee49b10/docs/dev_guide/test_suites.md),
[pyramid registry](https://gitlab.example.internal/pugachevigor/slider-autotests/-/blob/a81c53ca96476b6d09ec37fb5cde09823ee49b10/config/test_pyramid.yaml).
PROJECT_STATUS.md в корне эталона отсутствует (GitLab404).
fallback_reason: REMOTE_ONLY_REFERENCE_NOT_INDEXED — локального checkout с
именем slider-autotests нет, чтение через GitLab API; новый индекс не создавался.

В эталоне разделены framework_tests и product tests; pytest по умолчанию
выполняет только framework_tests. Lifecycle и pyramid — разные registries.
Правила используют наиболее специфичный selector и отвергают неоднозначность.
Known issues требуют metadata/strict expected failure; quarantine — flaky
evidence/owner/fix_by. Изоляция блокирует рабочую .env/внешнюю Python-сеть,
но прямо не обещает системную песочницу для произвольных subprocess.
Это принципы, а не готовый QA-flow для копирования; Python не переносится.

SocratiCode graph fast-runner: async-subprocess, CLI и unit callers. Flow
runFastRegression после уточнения file найден, динамический injected spawn
не раскрыт (DYNAMIC_RUNTIME). Impact playwright.config.ts=0 не учитывает
внешний Playwright/CLI loader: RESULT_INCOMPLETE. Graph Windows R7 launcher
показал137importers, в том числе Mac type imports; это не137runtime запусков.

## Почему текущих каталогов недостаточно

| Проверяемое поведение | Подтверждённый пример | Граница доказательства |
|---|---|---|
| Сам фреймворк | tests/unit/async-subprocess.spec.ts, fast-regression-runner.spec.ts | Реальные Node children и временные данные; не Office/Р7 |
| Продуктовый unit | tests/unit/scenarios/license-expiry-contract.spec.ts:19 | Импорт настоящего UserInfo из core, без установленного host |
| Source characterization | tests/unit/scenarios/percent-import-source-characterization.spec.ts | Проверка исходного текста не runtime поведения |
| Самопроверка схемы | tests/contract/rpc.spec.ts | Локальная схема/fixture, не RPC установленного продукта |
| Mock bridge | tests/webview/webview-bridge-mock.spec.ts | data URL, synthetic message, не editor integration |
| Editor bootstrap | tests/webview/editor-bootstrap.spec.ts | Реальный target, но общая fixture ставит mock bridge; ограниченный smoke |
| Установленный renderer | tests/desktop-office/ms-chart-algorithms-integration.spec.ts | Реальные controllers/rendering с программным seam; не native E2E |
| Native сценарии | tests/r7-desktop/bar-formulas-regression.spec.ts, tests/r7-macos/chart-types.spec.ts | Платформа/host/build и сохранение подтверждаются отдельно |

Следствие: текущие1075unit PASS нельзя переименовать в1075чистых самопроверок.
Один browser или отсутствие GUI не определяют назначение/слой теста.
Группы fast-runner unit/contracts/webview — группы запуска, не архитектура.

## Предлагаемая модель: независимые измерения

| Измерение | Содержание | Что нельзя выводить автоматически |
|---|---|---|
| Назначение | framework / product | unit-каталог не означает framework |
| Основной слой | static-contract, unit, component-integration, ui, e2e | component на установленном renderer не native E2E |
| Платформенная применимость | windows / macos / обе | Применимость не означает выполненный PASS |
| Host | editor, Р7 Презентации/Таблицы, PowerPoint, Excel; none для неприменимых self-checks | Office не единый host, Р7 Презентации и Таблицы тоже разные |
| Функционал | Стабильный feature/component ID из существующего реестра | Framework-тесту не выдумывать product feature |
| Lifecycle | accepted_regression / release_delta / known_issues / quarantine | Прошедший локальный тест не означает принятие в accepted_regression |
| Доказательство | synthetic, source-static, source-execution, editor-bundle, installed-payload, native | Mock/source PASS не повышать до native PASS |

Статический contract вынесен явно: в отличие от API-проекта здесь важны
white-box source/file проверки. API-слой не создаётся ради симметрии: появится
при наличии самостоятельной публичной границы и собственного oracle.
Для чистого source unit платформа может быть общей, хотя функционал относится
к Р7. Framework-проверка Windows adapter на mock не квалифицирует Windows host.
Составные platform/host сценарии перечисляют реальные требования вместо
фиктивного none; если разные части имеют разные слои, их следует разделить.

Общая реализация — shared, а не третья ОС. Операционная система исполнителя
записывается отдельно (win32/darwin/linux): существующий Linux CI самопроверок
не становится поддержкой Linux desktop. Platform applicability и runtime
qualification — отдельные поля. Windows PASS не доказывает Mac PASS.

Lifecycle принятого desktop-релиза называется accepted_regression вместо
prod_regression; release_delta соответствует изменениям проверяемой сборки,
а не серверному stage. Непроверенную миграционную строку держать UNCLASSIFIED
в inventory, запрещая включать её в новый строгий профиль. Не назначать всему
старому дереву accepted_regression/default product coverage.

Пример предлагаемой записи для одного узла (ещё не действующая конфигурация):

```yaml
selector: tests/unit/async-subprocess.spec.ts::stdout/stderr полностью доступны после close, nonzero сохраняется
suite: framework
layer: component-integration
platforms: [windows, macos]
host: none
lifecycle: accepted_regression
evidenceBoundary: synthetic
```

Этот тест создаёт настоящий локальный Node subprocess; component относится
к границе фреймворк→ОС, а не к интеграции продукта. Два platform значения
означают применимость, не два выполненных runtime вердикта. Синтаксис selector
потребует собственного collector/resolver Playwright, не pytest-парсера.

## Целевое физическое размещение

Пример целевой структуры; существующие пути ещё не перенесены:

```text
framework-tests/
  static-contract/
  unit/
  component/
product-tests/
  static-contract/shared/
  unit/shared/
  component/shared/
  ui/shared/
  e2e/windows/
    r7/presentations/
    r7/spreadsheets/
    ms-office/powerpoint/
    ms-office/excel/
  e2e/macos/
    r7/presentations/
    r7/spreadsheets/
    ms-office/powerpoint/
    ms-office/excel/
src/
  shared/{contracts,scenarios,oracles,fixtures,transport}/
  platforms/windows/{r7,ms-office}/
  platforms/macos/{r7,ms-office}/
```

Платформенный product component/UI тест также размещается под своей ОС, когда
потребуется platform-specific seam. Общие сценарии и oracles хранятся один раз;
адаптер предоставляет действия host через общий порт. Каталоги macOS Office
не означают, что все adapters уже готовы: незаполненная матрица — NOT_RUN или
TESTABILITY_GAP, а не фиктивный тест ради симметричного дерева.

Общие R7Session/ProcessBackend/RunningProcess/CdpConnection стоит выделять из
Windows модуля в shared contracts. Сейчас Mac импортирует их type-only:
src/r7/macos/r7-application.ts:15, candidate-process-backend.ts:5,
windows-candidate-application.ts:4/12. Это coupling размещения, не доказательство
выполнения Windows backend на Mac. CDP уже используется и Office, и Р7;
его transport нужно сохранить общим, не копировать в четыре host каталога.

## Порядок внедрения

1. Снять collect-only inventory всех узлов с прежними ID, selectors и counts.
   Классифицировать по узлам, не только по файлам: смешанный файл потребуется
   разделить. Каждая строка получает единственное назначение/слой/lifecycle,
   platform applicability, host, evidence boundary и product component при
   необходимости. Неизвестные строки остаются явно UNCLASSIFIED.
2. Реализовать TypeScript registry/resolver и collection validator: отсутствующий
   selector, неоднозначность, неизвестный platform/host, duplicate, пустая выборка
   или неправильный issue/quarantine metadata не дают успешный запуск. Отдельные
   positive/negative controls, отсутствие blanket default на все tests/.
3. Добавить отдельные async CLI выбора suite/layer/platform/host/lifecycle и
   отдельную отчётность. По умолчанию только проверенная framework-выборка;
   никакой подмены её нынешним --project=unit. Product запускается явно.
   Смешанное исполнение framework+product запрещено, inventory сбор разрешён.
4. Выделить общие contracts; перемещать тесты небольшими блоками с таблицей
   old ID→new ID. Сверять count/parameterization и AST тела/ожидания, затем
   обновлять callers, testMatch, package scripts, candidate remapping, typed
   ESLint globs и собственную codemap. Не оставлять два collected дубля.
5. Отделить mock webview self-checks от реального editor fixture. Реальный
   headless editor обязан указывать bundle identity и границы bridge; bootstrap
   с mock не закрывает этот слой. Unit/component/native границы документируются.
6. Включить framework CI и строгие platform/host профили после квалификации.
   Общий GUI focus, installation/restart, изменяемый документ и лицензии имеют
   явные leases; разные family leases не защищают общий desktop focus.

Предлагаемый selector API — новый интерфейс, пока **не доступная команда**:
suite=product, layer=e2e, platform=windows, host=excel, lifecycle=release_delta.
Профили fast/editor/native остаются удобными наборами selections, а не новой
классификацией слоя. Их summary показывает framework/product и каждую
платформу/host отдельно; empty/missing/SKIP/cleanup failure не PASS.

## Защита самопроверок и критерии приёмки миграции

Синтетическое env, отсутствие чтения рабочих .env/auth/ключей, запрет внешней
сети с loopback исключением; real product fixtures не импортируются ради
helper. Node/browser/subprocess требуют собственных guard tests. JS monkeypatch
не является OS sandbox; пока защиты не квалифицированы, не заявлять изоляцию.
Проверки общего key ledger используют test-local remote/fixtures; настоящая
выдача ключей остаётся только product runtime со штатным ledger.

Миграция принята, когда все collected nodes классифицированы, old→new mapping
полон, нет unexplained loss/duplicates, старые CLI корректно перенаправлены,
default не запускает product, проверены positive/negative selectors и isolation,
typed async guards сохранены, framework/product отчёты независимы, обе платформы
имеют отдельные runtime/evidence verdicts. Измеряется время одинакового покрытия;
меньшее число тестов/SKIP не является ускорением.

В этом исследовании тесты, CI, пути и selectors не изменены, runtime не запускался.
Проверка документов/ссылок/карт не является выполнением предложенной миграции.
Контроль коллекции: npx playwright test --project=unit --list --reporter=line
успешен,1080узлов/99файлов, artifact architecture-study-20261021/unit-collect.log.
Это не исполнение тестов и не полный inventory остальных projects. Полный
unit повторно не запускался: исполняемый код не менялся.
