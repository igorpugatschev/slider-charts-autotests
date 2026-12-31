# Завершение переноса 28 смешанных сценариев

База Windows: FW `2131661`, control-plane `72b73ad`, main. Fetch обоих
репозиториев перед работой не обнаружил новых commits Mac-писателя.
Предыдущие Windows/Mac результаты сохранены отдельно.

## Структура и совместимость

Все 28 отложенных legacy entrypoints сохранены. Их реальные тела разделены
на 56 spec-модулей и 19 support-модулей. Вместе с предыдущими 233 переносами
охвачены все 261 исходных TSspec; `test-migration-deferred.json` теперь пуст.
Новые проверки инфраструктуры не добавляются задним числом в baseline.

Legacy entry импортирует синхронные функции регистрации и вызывает их в
исходном порядке. Каждая функция регистрирует прежний test/параметризованный
блок в соответствующем suite/layer/platform файле. Общий helper или изменяемое
состояние существует в одном support-модуле. Дублирования bodies по ОС нет.
Synthetic проверки Windows/Mac adapters остаются shared; это применимость
проверки, а не доказательство выполнения на обеих ОС.

- 21 unit entry: 42 spec и 12 support. Product source-static проверки
  отделены от framework; HTTP/subprocess/file integration — от чистых unit.
- 7 native entry: 14 spec и 7 support, Windows/macOS разделены.
- `r7-application` сохраняет serial configure для всего прежнего file suite.
- CF сохраняет единый `cleanupBroken` и порядок host/case.
- Rounding сохраняет единый `defaultGeometryReference`.
- Expiry arm → verify и rounding legacy → current сохраняют внешние durable
  fixtures, env-фазы и зависимую последовательность.
- License source import остаётся абсолютным через workspace/cwd/env; перенос
  файла не меняет разрешение динамического `UserInfo` import.
- CLI, имена проектов, workers/leases, ownership/cleanup алгоритмы не менялись.

## Реестр, source evidence и Mac candidate preparation

В rule `physicalFile` задаёт основную часть; точный title override может
указывать другую часть. Неизвестный путь или несовпадение конкретного title
с физическим файлом останавливает классификацию. Исходные ID, project и
titlePath по-прежнему проверяются immutable baseline.

В migration map `additionalFiles` перечисляет остальные spec/support;
`parts` хранит SHA bytes при завершении переноса. Это исторический receipt,
не требование неизменности тестов в будущем. Single-source API отвергает
составной сценарий. `resolveScenarioSources` возвращает полный список;
`readScenarioSource` объединяет текст для статических проверок, не исполняя его.
Отсутствующая часть, unsafe path, повторный mapping, symlink за пределами root
или compat wrapper вместо физического тела дают ошибку. Codemap нормализует
каждый import относительно настоящего исходного файла; inventory читает все
части, сохраняя прежние markers/criteria/verdict.

Mac candidate preparation трансформирует legacy composition и весь объявленный
набор частей в отдельный каталог, перепривязывает import/export/literal dynamic
import. Parts не являются самостоятельными collection entrypoints.
Однофайловые source hashes и line offset сохранены; изменение любой части
составного сценария меняет его hash и не позволяет продолжить старый resume
с устаревшей базой. Проверены порядок и точный file:line + title selector
на настоящем Playwright `--list` с синтетическими fixtures. Native Mac запуск
этим не квалифицирован. Вложенные reporters не наследуют путь JSON родителя.

## Тест-дизайн и границы

Независимый oracle переноса — предыдущая коллекция 1604 узлов и исходный
baseline 1513 узлов, literal titles/axes/annotations, сохранённые callbacks,
порядок регистраций и исходные import targets. Реализация resolver не служит
единственным expected result для собственных тестов.

Домены: single/multiple/отсутствующие части; primary/additional/support;
framework/product; unit/integration/static/UI/E2E; Windows/macOS/shared.
Границы: одна и несколько частей, пустой/повторный/небезопасный mapping,
отсутствие любой части. Негативные controls проверяют wrong target, wrapper
подмену, потерю ID, unexpected report, SKIP и сохранение старого JSON родителя.
Реальный subprocess/collection проверяется без native host; mutable fixtures
и native E2E не распараллеливались.

Все новые тела и support этого batch защищены typed async ESLint, включая
no-floating-promises с ignoreVoid:false. Сценарные FS операции асинхронны.
Исходный pure zipSync и literal child script для проверки subprocess не
являются новым блокирующим IO родителя. Existing blocking baseline не расширен:
84 идентичности / 84 вызова. Старый buildMarkdownGraph helper остаётся под
прежним исключением; его миграция не входит в этот batch.

## Проверки Windows

Windows 10.0.26220, Node v22.22.0, Playwright 1.61.0; product build/payload
не менялись. Полная collection: 1627 тестов / 297 файлов, exit 0. Identity
audit: original1513, previous1604, current1627, moves28; существующие
ID/project/title/axes и порядок регистрации не изменились.

- final unit: 1189 PASS, 5 SKIP, 0 FAIL/flaky, 121.8 s, exit 0.
- focused repeat: 172 PASS, 43.0 s, exit 0.
- framework: 1197 PASS, 511.9 s, exit 0.
- полный typecheck и lint: exit 0 (повтор 22.10).
- native audit: 38 узлов / 7 файлов / 15 callbacks byte-identical, PASS;
  native runtime NOT_RUN.

SKIP не считается PASS. Локальные logs/JSON:
`artifacts/mixed-migration-20261021/`. Native GUI, установка, Mac runtime,
remote CI и неизменённый product payload — NOT_RUN.

## Опробованные подходы и исправления

- Чтение только primary теряло markers и дало 6 inventory FAIL; исправлено
  чтением всех частей, ожидания не ослаблены.
- После упрощения пути markdown fixture пропал import path: исправлен и
  подтверждён повтором. Оба markdown spec затем переведены на async FS.
- Review обнаружил, что physical part можно подменить compat wrapper:
  добавлен fail-closed guard и три negative controls.
- Вложенный synthetic Playwright наследовал JSON path родителя: collection
  записывала файл вместо stdout. Устранено раздельным reporter env; это ошибка
  тестовой инфраструктуры, не дефект Slider Diagram.
- Windows path separators мешали Mac candidate preparation находить adapter:
  введено явное разрешение Windows/POSIX путей и portable literal controls.

Следующий шаг: независимая Mac-квалификация после fetch. Два ordered percent
CLI остаются отдельным async backlog. Product/native ретест требует своего
задания и актуальной установленной сборки.
