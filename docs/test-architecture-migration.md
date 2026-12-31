# Внедрение слоёв и платформ, Windows21.10.2026

## Исходная коллекция и context_gate_v1

База main a50d378; перед началом fetch обоих writable repos не обнаружил
новых удалённых commits. Изучены PROJECT_STATUS, AGENTS и план архитектуры.
SocratiCode health OK; индекс FW GREEN,2575chunks/498files/1193edges,
watcher active. Indexed commit UNKNOWN: актуальные строки дополнительно
проверены чтением файлов. Context retrieval подтвердил требования слоёв;
связи runner/subprocess, Mac candidate/source readers проверены search/graph
и flow. Динамический Playwright loader: DYNAMIC_RUNTIME; его контракт
квалифицируется реальной коллекцией. Документный AST graph: NOT_APPLICABLE.

Полная исходная `--list --reporter=json`:1513узлов/261TSspec,
collection errors0. Не runtime PASS. Неизменяемая исходная идентичность и
классификация записаны в configs/test-architecture-baseline.json.
Правила: configs/test-architecture-{unit,native,other}.json. Классификация
по точному заголовку отделяет смешанные файлы; неизвестный узел, неоднозначное
правило, опечатка оси или неиспользованный override останавливают профиль.

| Назначение | static-contract | unit | component-integration | ui | e2e |
|---|---:|---:|---:|---:|---:|
| framework |32|759|300|0|0|
| product |9|1|181|24|207|

Итого1091framework/422product. Это классификация назначения, а не результат
выполнения. Legacy Python unittest (4метода) и OPC helper учтены отдельно:
они не добавляются к1513Playwright nodes и не становятся основным стеком.

## Контракты миграции

Старые CLI и Playwright projects остаются совместимыми. Физическое тело
сценария переносится отдельно; старый путь содержит только compat import.
Реальный prototype подтвердил сохранение spec.id при таком импорте.
Коллекция после каждого batch обязана сохранить ID/project/titlePath;
дубликат, потеря или отсутствие отчёта не допускаются. Новые selfchecks
учитываются отдельно от исходного baseline.

Общие тела имеют shared применимость; это не третья ОС. Windows/macOS
в registry — применимость, фактический process.platform фиксируется
отдельно. Locks, shared fixtures, порядок dependent шагов и host ownership
этим переносом не изменяются. Mixed files переносятся только после явного
разделения, а не по одному общему имени каталога.

Resolver чтения source перенаправляет legacy path через migration map;
Mac candidate сохраняет legacyOriginal и physical original. Это позволяет
AST-проверкам читать алгоритм сценария, а не тонкий import.

Framework isolation — ограничение Node seams: рабочие env-файлы, внешний
Socket.connect/DNS lookup; loopback и IPC разрешены, временные synthetic
env-fixtures разрешены. Дочерний процесс получает копию очищенной среды.
Synthetic browser fixture offline. Это не OS sandbox: ранее открытые fd,
symlink aliases, альтернативные DNS APIs и произвольные native descendants
не объявлены защищёнными. Guard устанавливается до импорта тестов.

## Границы текущего поручения

Native Windows hosts, установка, новые payload и Mac runtime NOT_RUN.
Framework PASS не доказывает исправления продукта. Legacy explicit CLI
сохраняет прежнюю область проверки; название unit не доказывает framework.
Результаты новых профилей и физические batches записываются ниже после
квалификации, без обещания ускорения по одному прогону.

## Использование

```powershell
npm test
npm run test:framework -- --layer unit --workers 4
npm run test:architecture:inventory
npm run test:product -- --layer static-contract --platform windows
npm run test:product -- --host excel --native
```

Последняя команда — пример явного native opt-in, **здесь не выполнялась**.
Без `--native` installed-payload/native исключены. Native workers=1 защищает
общий focus; существующие leases/locks внутри сценариев также сохраняются.
Selector platform по умолчанию соответствует Windows/macOS исполнителя;
Linux CI выбирает shared применимость и не доказывает Linux desktop support.
`--collect-only` возвращает COLLECT_ONLY, а не PASS.

`npm test` теперь означает строгий framework self-check. Старые именованные
CLI (`test:unit`, `test:r7:*` и другие) сохранены; общий прежний Playwright
вход доступен как `npm run test:legacy -- <старые флаги>`. Старый fast-runner
также сохранён: его project-группы смешивают назначения, поэтому он не
подменяет новый профиль framework и не переименовывается в чистый self-check.
GitLab CI запускает framework с headless Chromium, результаты каждого запуска
в UUID-каталоге artifacts/architecture-regression. Native CI здесь не включён.

В каждом UUID-каталоге: collection/inventory/selection, exact test-list,
execution log/report и summary. Runner проверяет все исходные baseline ID,
project/title/titlePath, затем равенство исполненных и выбранных ID.
Поток вывода виден сразу; отсутствие JSON, unexpected/duplicate ID,
SKIP/expected failure/flaky/nonzero/обрезанный вывод исключают PASS.
Timeout/автоматическое завершение Playwright/native дерева не добавлялись.

## Физические batches

Перенесены78unit-файлов,11прочих быстрых/браузерных файлов и144native-файла:
233из261исходного TSspec. Совместимые entrypoints остаются под tests/;
реальные тела — framework-tests или product-tests, затем primary layer и
shared/windows/macos. Старое поддерево сохранено последним сегментом пути,
поэтому имена не конфликтуют. Тела не дублируются по ОС.

Карта `configs/test-migration-map.json` хранит legacy/physical и SHA исходного
и перенесённого текста **на момент перемещения**. Последующие исправления
source-readers отражает Git; receipt не выдаётся за SHA текущего HEAD.
Мигратор работает только с явно указанными baseline-файлами, проверяет весь
batch до записи, не перезаписывает существующие назначения, использует lock,
проверки конкурентного изменения и безопасный rollback собственных bytes.

28исходных файлов остаются по старым путям: смешанные suite/layer/platform
или nonliteral dynamic import. Они полностью классифицированы и включаются
в соответствующий новый профиль; это отложенный физический перенос, **не
исключение покрытия**. Точный список и причины:
`configs/test-migration-deferred.json`. Новые selfchecks пока не перемещаются
автоматически: их нет в immutable исходном baseline. Следующий batch должен
разделить mixed bodies с проверкой ID, либо явно квалифицировать dynamic
import semantics; ослаблять preflight ради полного числа переносов нельзя.

Первая реальная попытка выявила15ошибок миграции source-readers (wrapper вместо
тела), не дефектов Slider Diagram. Исправлены4policy spec и evaluateClaim;
ожидания, claims, criteria и committed inventory JSON не менялись. Поиск
по src/scripts не нашёл остальных неадаптированных читателей spec bodies.
Другой опробованный вариант `--import tsx` вместе с Playwright loader на
Node22.22 дал loadWithHooks error. Рабочий preload компилирует единственный
TS source guards в памяти и загружает ESM без дополнительного loader.

Для нового теста в целевом каталоге registry допускает явный `physicalFile`
вместе с `file` совместимого entrypoint. Это поддерживает новую идентичность
без изменения исходного baseline. Не следует обходить collector произвольным
импортом незарегистрированного spec. Для известных дефектов обязательны issue
и strictExpectedFailure; quarantine требует issue/owner/flakyEvidence/fixBy.
Ни один исходный тест не был массово помечен known issue/quarantine.

Typed async scope распространяется на реальные перенесённые async specs и
fast-regression-runner, а не только на wrappers. Удалены ровно7baseline
идентичностей/11readFileSync вызовов собственного генератора, заменённых
async чтением; остаются84идентичности/84вызова legacy. Остальные исключения
не расширялись и baseline не регенерировался ради зелёного lint.

## Дополнительная Windows race фреймворка

Финальная попытка1169узлов дала1168PASS/1FAIL: release mutation guard получил
EPERM на mkdir одновременно с rmdir этого же guard. Это исходный helper
фреймворка, не продуктовый баг и не потеря сценария. До переноса его алгоритм
не менялся. Повтор100раз до исправления не воспроизвёл редкий EPERM; исходный
FAIL сохранён в receipt2329afd9-b9ba-45e8-99db-3c0f38d5a985.

Добавлен только Windows retry для EPERM при release. Success возможен лишь
после atomic mkdir; захват EPERM/EACCES и release EACCES сразу возвращают
ошибку. Persistent EPERM возвращает исходный Error после прежнего budget:
100ожиданий×10мс/101mkdir. Это номинально~1с, **не строгий wall-clock deadline**
при загрузке event loop. Owner/token/stale семантика не изменена.

Test сразу подписывается на rejection освобождения, затем выполняет прежний
конкурентный rmdir и явно возвращает ошибку; unhandled rejection не маскируется.
Новые controls подменяют только mkdir конкретного temp guard, восстанавливая
builtin exports в finally. Проверены transient/persistent EPERM, acquire
permission errors и EACCES.18/18PASS4.0s; postpatch реальная temp-гонка
100/100PASS41.6s. Windows-only controls имеют явные platform overrides.
Mac runtime NOT_RUN; эта правка не квалифицирует native host.

## Заключительная квалификация Windows

Windows10.0.26220, Node22.22.0, Playwright1.61.0, база main a50d378 и изменения
этого этапа. Collection1604nodes: все1513исходных ID/project/titlePath
сохранены; добавлены91framework control. Физически233TSspec/28deferred.

| Проверка | Результат | Время/граница |
|---|---|---|
| Новый default framework,4workers |1174/1174PASS,0SKIP|196.761s, включая collection|
| Полный legacy unit,4workers |1166PASS/5SKIP,0unexpected/0flaky|152.756s|
| Focused новые86controls×2 |172PASS|25.6s|
| Lock suite после Windows fix |18PASS|4.0s|
| Реальная temp guard race после fix×100 |100PASS|41.6s|
| Полный lint/typecheck |PASS|без GUI|
| Собственная карта FW |PASS|20nodes/45edges/44flows; HTML=JSON, paths/edges/revision/scope|
| Собственная карта CP |PASS|генератор + --check|

Framework и legacy unit выполнялись одновременно с отдельными output/temp
данными. Это не сопоставимый benchmark ускорения: profiles/coverage/load
различаются. SKIP отражают прежние платформенные ограничения, не PASS.
FW receipt: artifacts/architecture-regression/8bdabab4-3911-4a97-8e7b-7c327140e32c.
Подробные logs/JSON: artifacts/architecture-migration-20261021/
(framework-release,unit-release,qualified-repeat,lint-release,typecheck-release).
Артефакты локальные и исключены из Git; повторяемые команды/controls в Git.

Pre-task/pre-edit/pre-commit/post-task hooks прошли. Первоначальный post-task
INDEX_NOT_READY устранён завершением штатной индексации: все5индексов/поиск
готовы, поиск232мс, watchers активны. Проверки не отключались. Ожидаемые WARN
pinned HEAD относятся к неизменённым product feeds. Реализация main3ce4631,
control-plane8ed13bf. Последующая фиксация handoff меняет документацию/карты.

Дополнительный read-only audit зависимостей: новый selection не разрезает
cross-test setup. Связанные rounding matrix тесты имеют одинаковые оси и
остаются вместе; arm→verify и legacy→current используют прежние внешние
fixtures/сборки и явные фазы. cleanupBroken сохраняет запрет следующего
конфликтующего сценария после неподтверждённой очистки.
