# Восстановление unit-прогона на Mac — 27.10.2026

## Область и исходные доказательства

Исправления касаются framework/tooling, не установленной надстройки.
macOS27.2 build26B118 arm64, Node26.12.0, tsx4.22.4.
База charts-autotests/main:9bef7de; fetch обоих writable repos не принёс
новых commits. Product source, установку и GUI не меняли и не запускали.

context_gate_v1: Graphify READY до discovery, source SHA9bef7de,
fingerprint196fada0d6414bef6681002396a73d3ade6f7a81c651a97bdb2ac53cb7f61671,
Git-visible1125files, dirty=false; graph5793nodes/14633edges,96%EXTRACTED,
4%INFERRED. Выполнены реальные graph_stats и query_graph по
readCodemapSource/architecture-runner, уточняющий query по async-windows-cli.
Последний дал только общие узлы, поэтому для точных loader-строк использованы
указанный runtime stack и scoped source reading (result-missing для этой связи).
Граф не доказывает полноту, динамический loader проверен отдельным child.

Карта docs/codemap была устаревшей; до правок перегенерирована её собственным
scripts/generate-codemap.ts. Проверены связи: generateCodeMap и migration
selfchecks → readCodemapSource → resolveScenarioSources; run-test-suite →
runArchitectureSuite → classification/selection/subprocess. Config tests,
CLI wrappers и source reader влияют на обе платформы. Границы модулей прежние.

Исходный полный прогон:1194cases,1166PASS/26FAIL/2SKIP. Повтор только трёх
затронутых файлов воспроизвёл те же26FAIL при119PASS за29.2с, exit1.

## Подтверждённые причины и исправления

| Failures | Причина | Исправление и контроль |
| --- | --- | --- |
| 5 codemap | resolver возвращает physical root `/private/var/...`, а генератор оставлял логический `/var/...`; сравнение и относительные imports считались от разных корней | async realpath(root) до resolver и пересчёта imports; обычный и перенесённый сценарии проверяются через реальный root и alias/junction; wrong target, missing part и compat wrapper по-прежнему отвергаются |
| 1 architecture | синтетический native fixture объявлен только для Windows, selection по умолчанию macOS; корректно получается пустая selection/RUN_ERROR | stub явно проверяет windows и macos с соответствующей осью; product env и workers=1 проверяются для обеих; production platform guards не ослаблялись, Office не запускается |
| 20 CLI | fault-injection loader ждал буквальный `../src/config/async-subprocess.js`, но реальный trace Node/tsx показал `.ts`; подмена не срабатывала и stub успешно выполнялся | сравнение resolved URL нужного helper; импорт настоящего helper из fault wrapper исключён из повторной подмены; обязательны nonzero, ENOENT и точный missing-executable path, пустой stdout, отсутствие journal и очищенный license lock |

Loader не имитирует ошибку: настоящий runSubprocess вызывает spawn отсутствующего
executable. Положительные exit0/exit7, argv/env, последовательность ролей и
параллельная изоляция прежние. Требование async/await сохранено; Node loader
остаётся асинхронным. Свойства loader сопоставлены с
[официальным контрактом Node](https://nodejs.org/api/module.html#customization-hooks).

Обновлён только migratedSha256 изменённого физического CLI-test body.
originalSha256 и исходный test-architecture-baseline не менялись; существующие
ID/title не переименованы. Новый alias/junction selfcheck — дополнительный ID.

## Проверки

Целевой прогон после правок:146PASS/0FAIL за21.8с, exit0.
Typecheck и lint: exit0. Это не benchmark ускорения: нагрузка между прогонами
не фиксировалась. Полный unit через разрешённую существующую сессию OpenCode
ses_e9e5a366dffe71IwTrfFTW3jzI:1195tests,1193PASS/0FAIL/2SKIP,2.2мин,exit0.
Команда: `node scripts/run-charts-checks.mjs --unit` из control-plane.
Полный лог и exit receipt сохранены; JUnit независимо разобран контроллером:
1195testcase,0failure,0error,2skipped; копии OpenCode и контроллера совпадают
по SHA256. Два SKIP не считаются PASS.

OpenCode выполнил реальный Graphify query/get_node по readCodemapSource и
прочитал точный diff. При первом inventory search инструменты ещё не были
выданы; после scoped freshness ensure повторный поиск дал Graphify.
Модель/provider/credentials, другая сессия и глобальный config не менялись.
Отчёт модели сам по себе не использован как oracle результата тестов.

Node22.23.3 на том же Mac:22/22 адресных контроля ENOENT/alias/native-stub PASS,
exit0. Это дополнительная квалификация loader совместимости, не Windows PASS.

Полная architecture collection:1629узлов,все1513исходных baseline ID сохранены,
missing0/duplicate0,116добавленных selfcheck ID относительно старого baseline.
Выбрано1201framework для Mac (COLLECT_ONLY, не execution PASS).
Baseline не перегенерирован.

Ignored evidence: `artifacts/mac-unit-recovery-2026-10-27/` — логи до/после,
полный unit log/exit/JUnit, Node22 controls, collection summary, адресные
OpenCode receipts, source patch и SHA256 manifest. Это не экспорт старой сессии.

## Ограничения

Windows runtime NOT_RUN; проверка Windows оси на синтетическом stub не является
запуском Windows или Office. Installation/native GUI/Diagram product acceptance
NOT_RUN. Изменений серверов, разрешений macOS, ключей и payload нет.
