## macOS 23.12.2026: полный регресс остановлен на ограничениях подготовки

[Протокол](docs/qa/full-regression-2026-12-23-macos.md), база `8d3f279`.
Общий scope собран: 863 варианта, 339 pending. Framework: 1945 PASS,
восемь ошибок; шесть CLI-ошибок не повторились в узких прогонах без
конфликта NO_COLOR/FORCE_COLOR (5/5 и 6/6 PASS). Остаются DRIFT манифеста
паритета и проверка переносимости `pilot-ms-update.ts`.
Продуктовые проверки без GUI: 30 PASS, два SKIP, итог FAIL.
Core-headless 19/19 PASS входит в это покрытие. Data 6/6 и typecheck PASS.

Р‑7 2026.3.1.3906: из 43 тестов первый остановился до GUI на payload gate,
42 NOT_RUN. Надстройка не совпала с эталоном пакета задачи 28554:
179/211 совпадений, 30 отличий, два отсутствующих файла; сервер MS 99006
не квалифицирован этим эталоном. Runtime MS совпал с 213/213 файлами PKG.
Итог полного регресса **INCOMPLETE / BLOCKED**, не продуктовый PASS.
Office full E2E, Р‑7 Таблицы и LL-01…09/53 связи в этом прогоне NOT_RUN.
Процессы хостов отсутствуют. Установку и изменение эталонов не выполняли.
Следующий шаг: согласованная поставка Р‑7 и квалификация общего сервера,
затем повторный preflight и нативная очередь. Bitrix не публиковался.

## macOS 23.12.2026: закрытые сводные 28670, пакет 99006

[Протокол](docs/qa/mac-99006.md). На базе framework `637a6b0`,
macOS 27.2.1, Excel → PowerPoint 16.118: установленный runtime совпал
с 213/213 файлами PKG 99006. Активация обоих хостов выполнена.
P-28670-03 PASS: в двух исходных копиях презентации закрытые сводные
дали 37 и 27, обычная связь — 27; после открытия и индивидуального
обновления результат сохранился. Проверены XML-модели и статусы.
`npm run data:check` — 6/6 PASS. Тестовые документы закрыты.

53 связи FB-21196-04 на Mac NOT_RUN, общая приёмка открыта.
Следующий шаг — отдельный Mac-прогон этого сценария по общим данным;
не переносить Windows FAIL/PASS на Mac. Остальные результаты 98998
не выданы за проверки 99006. Архив сохранён в `.reports/archives/`
и продублирован в «Загрузки», SHA обеих копий совпал.
Установку, полный регресс и публикацию в Bitrix агент не выполнял.

## Windows 21.12.2026: итог 28670 и 29052

[Итоговый протокол](docs/qa/28670-29052-windows-final.md) ·
[Проценты](docs/bugs/28670-windows-percent.md).
В Excel и PowerPoint 98872, Р‑7 Таблицах и Презентациях 98874:
29052 PASS, 28670 FAIL (44 вместо 40,04). После исправления повторить
P-28670-08. [На Mac 98876](docs/qa/28670-29052-mac-98876-stage2.md)
обе задачи FAIL. Linux NOT_RUN.

## Windows 21.12.2026: границы 29052 и сводные 28670

[Протокол второго этапа](docs/qa/28670-29052-windows-stage2.md).
На 98872 и 98874 в четырёх хостах проверены столбчатая диаграмма
и график: снаружи оси команда недоступна, после сокращения данных
остались B и 20, разница отступов с контролем 0 пикселей. На 98872
обе раскладки сводной совпали с Raw, обновление 10 → 17 и фильтр East
проверены в Excel и PowerPoint. Создана отдельная книга в Р‑7 Таблицах.
Обе задачи в работе, окончательных вердиктов нет.

## Windows 21.12.2026: установка 28670 и начало ретеста 29052

[Повторяемый сценарий установки и активации](docs/qa/windows-install-activation.md) ·
[протокол четырёх хостов и линий](docs/qa/29052-windows-2026-12-21.md).
Пакеты 98872 и 98874 установлены, 425/425 файлов совпали по содержимому.
В Р‑7 Презентациях после скрытия и удаления E остались B и уровень 20.
Строгое сравнение модели графика выявило отличия `segmentBorder*` при открытии.
Далее проверить меню и отступ, остальные хосты и сводные. Вердикты открыты.

## Windows 21.12.2026: данные 28670 и 29052

Основания приёмки согласованы. К набору `9889bb8` добавлены
[13 контрольных книг Excel](data/pivot-tables/excel/data.md).
Excel 16.0 build 20625, безопасный режим: повторное открытие, 24 сводные,
14 сводных диаграмм, сверка рядов с Raw и вариантов A/B с набором Calc.
Исходные адреса `C4:F25` и `C4:I13` воспроизведены. Рабочие процессы
Excel закрыты. Slider Diagram `NOT_RUN`. Для Р‑7 создать книгу в Таблицах
из тех же чисел. Перед продуктовым этапом подтвердить состав пакетов и активацию.

## macOS 21.12.2026: передача результатов GraphRAG по 29168 и 29182

[Протокол GRAPHRAG-MAC-20261221](docs/qa/29168-graphrag-macos.md):
на одинаковых SHA проверены восемь графов, MCP, выдача и шесть контрактов.
Исправление кириллических путей — control-plane `52074ce`.
Следующий шаг Windows — найти протокол через `task 29168` и проверить
исправление. Продуктовые проверки на Mac по 29168 не запускались.

## Windows x64 18.12.2026: исследование условного форматирования Р‑7

Р‑7 Таблицы и Презентации 2026.3.1.3906, Slider Diagram 12.1.2, MSI 98846,
Core `t_29168` (`c1b92271`). [По 21 проверке локальных правил](docs/qa/29168-cf.md)
в каждом хосте прошли. При импорте закрытой книги Р‑7 воспроизведены
[дубли правил и отличие цвета в середине шкалы](docs/bugs/29168-cf.md).
Доказательства: `artifacts/29168/`. Следующий шаг: передать замечания после
ревью, согласовать поведение удаления при действующей привязке.

## Windows x64 18.12.2026: 29168, Р‑7 Презентации 2026.3.1.3906

[Адресная проверка удаления правила](docs/qa/29168-r7.md): PASS на Slider Diagram
R7 12.1.2, вложение 98846, Core `t_29168` (`c1b92271`, точная привязка MSI
к SHA неизвестна). Проверили фон без заливки, два исходных цвета, пересечение
правил, сохранение и перезапуск. Локальные данные `artifacts/29168/`.
Следующий шаг — ревью отчёта пользователем.

## Windows и Linux x64 17.12.2026: 29182, Р‑7 12.1.2

Пользователь принял релиз и задачу 29182 после [адресного регресса](docs/qa/29182-r7-reg17.md).
Привязки и конвертация с импортом темы прошли на четырёх системах.
[Дефект размера вставки](docs/bugs/29182-r7-size.md) остаётся открытым.
Доработки по замечаниям запланированы отдельной задачей к следующему релизу.

## Mac 17.12.2026: 29182, Р‑7 Презентации 2026.3.1, плагин 12.1.2

Пользователь принял задачу на macOS.

На macOS 27.2.1, M2 8 ГБ, PKG `29f3f614`, core `4a7120179` по признакам
кода, сервер 12.1.0. На оригинале один незавершённый запуск (19 OLE за
120 с), затем два успешных. Без привязок 53/53, контроли 15/15 и 3/3.
Давление WARN. [Протокол приёмки](docs/qa/29182-mac-1212.md).

## Mac 15.12.2026: 29182, Р7 Офис 2026.3.1, Slider Diagram 12.1.0-rc.4

macOS 27.2.1, пакет 98622, активный плагин 211/211. В обоих хостах
проверен импорт трёх XLSX: 61/61 значений, 60/61 точных RGB. Целевые
правила среднего и процентов прошли. При обновлении строка формул показала
новое значение в 6/6 случаях. `43b10db` восстановил маршруты четырёх
сценариев в общем раннере, `74c8c8f` исправил код Cmd+S. Воспроизведено
расхождение с ручной проверкой при сохранении после конвертации.
[Отчёт](docs/qa/29182-r7-macos-2026-12-15.md) и
[диагностика](docs/bugs/MAC-R7-CONVERSION-SAVE-001.md).

## Mac 26.11.2026: приёмка основного функционала MS Office 12.0.3

По результатам пользовательской проверки принята задача исправления установки
и восстановления основного функционала на macOS 27.2.1 (26B131).
Пользователь вручную обновил 10.1 до runtime 12.0.3; прежняя ошибка установки
не воспроизвелась. После перезагрузки сервер запустился автоматически.
В PowerPoint и Excel проверены добавление надстройки, лицензия, создание,
редактирование, сохранение и восстановление диаграмм после перезапуска Office.
Локальная связь Excel и связь PowerPoint с внешней книгой сохраняются;
изменение источника обновляет диаграмму. Это отдельный Mac-вердикт:
**PASS в объёме задачи; полный предрелизный регресс не завершён**.
Windows и Linux ведёт второй писатель на другом ПК; на Mac работает один
писатель, возможны его параллельные сессии.

Сценарии — async TypeScript; Python сохранён техническим слоем AX/Quartz/OOXML.
Добавлены native smoke edit/save, проверка фактических моделей и SHA256,
изолированные evidence UUID, источник XLSX B2 и обработка известного диалога
System Events через Cancel с проверкой серверного PID/пути/SHA256.
Реальное автоматическое закрытие диалога подтверждено отдельным receipt.
Исследование UI не равно автономному GUI PASS: выбор внешнего XLSX выполнял
пользователь, часть окон требовала восстановления размера. Старый native PP
edit/save прошёл; финальная редакция live CLI и Excel-ввод ещё не квалифицированы.
Не запускать экспериментальный CLI как полный приёмочный регресс.

Исходная база framework 7c2f971; product feeds core 86643718 / MS a9e83e8.
Доказательства сохранены локально в ignored
`.reports/macos-12.0.3-20261126/` управляющего проекта; бинарные документы,
скриншоты и пакеты не включаются в Git. Основные файлы: ms-macos-live.ts,
ms-macos-known-dialog.ts, ms-macos-links.ts, mac-powerpoint-tags.ts,
ms-macos-python-helper.ts, scripts/macos/office/{helper,native_office,system_dialog}.py.

Проверки доставки: native-helper unit 40/40 PASS с четырьмя workers.
Причина предыдущих трёх сбоев — GUI lease для отрицательных preflight-запросов;
исправлено до коммита, разрешённые операции по-прежнему сериализуются.
Mutator не интегрирован — NOT_RUN; coverage/CRAP не измерялись.

Связанный набор adapter/save-restart/evidence: **99/99 PASS** (4 workers).
Typecheck, scoped ESLint, Python syntax, crapper/dryer changed — PASS.
[Инструкция и ограничения native smoke](docs/ms-macos-native-smoke.md).

Дальше: квалифицировать финальный автономный ввод Excel и PP; обеспечить
quarantine при неопределённом состоянии редактора после ошибки; автоматизировать
полный цикл restart/reopen и выбор внешнего файла; продолжить полную матрицу
MS Office. Установку агент самостоятельно не выполняет. Существующие исторические
Windows/Mac статусы ниже сохранены; их ожидание старого пакета не является текущим
состоянием установленной 12.0.3.

## Mac20.11.2026: headless дельта core —17/17 PASS

Source core86643718, framework base0b2fa6e; Darwin27.2.0/Node22.22.0.
Добавлены async source-execution сценарии цвета оси (alpha0/40/100, theme,
override/reset), стиля verticalLine (общий/explicit/solid/gradient, смена/reset)
и RPC ready (cold/warm, empty/data, workbook isolation, no duplicate update).
Реальные выбранные source-функции исполняются в изолированных VM-контекстах;
lodash-es4.17.21 закреплён framework lock. RPCClient/RPCServer используют
настоящий Node BroadcastChannel; один случай — настоящий поздний Node Worker.
ChartsUpdateService — fixture, native save запрещён seam-заглушкой.

`npm run test:core:headless`:17PASS4.5s; затем canonical product runner,
component core-release-delta:17PASS, полная collection/baseline identity OK,
общая длительность10.45s; финальный повтор после уточнения порядка ready —
17PASS10.6s. Typecheck/scoped ESLint и crapper/dryer changed PASS
(coverage/CRAP не измерены). В памяти проверены3 отрицательных source-контроля:
старый accent3, пропущенный verticalLine и отсутствие rpc.ready.
При полной collection дополнены пропущенные registry-строки framework:
qa-task-phase, reverse-engineering-research, research-agent-desktop; source
и прежние test IDs этих файлов не менялись.

[Запуск, состав и границы](docs/core-headless-release-delta.md).
Каждый запуск — artifacts/core-headless/<UUID>, source SHA256/dirty/HEAD,
JSON и test attachments. Полный unit и Windows runtime NOT_RUN.
**Не проверены:** renderer/canvas, loader окна Excel, native Office/Р-7,
сохранение/reopen, installed12.0.2 и installer. Receipt UNBOUND; Mac-релиз
по этим результатам не принимается. Установка/GUI не запускались, исходники
продукта не изменены. Блокер Mac-установщика остаётся открытым.

## Mac20.11.2026: BLOCKED в сводке и async CLI фаз

На базе5e20dfb исправлен ложный PASS при наличии BLOCKED: сводка теперь
сохраняет blocked(platform×host), приоритет FAIL → BLOCKED → прежние
PASS/NOT_RUN/SCOPED. CLI task-phase читает JSON через fs/promises/await,
ошибки остаются STATE_UNREADABLE/exit2; status exit0 означает только чтение.
CLI tests используют async subprocess-helper и изолированные tmp; два файла
включены в blocking-IO и typed Promise guards с реальными ESLint controls.
Валидация фаз разделена на helpers без изменения прежних решений (complexity
gate выявил прежнюю gatePhase CC61). [Контракт](docs/qa-task-phases.md).

Mac Darwin27.2.0/Node22.22.0: red4FAIL/12PASS до правки; focused47PASS54.4s
(фазы, subprocess, async guards); после декомпозиции финальные20PASS1.5m.
Typecheck и scoped ESLint PASS; crapper/dryer changed PASS (без coverage,
CRAP не измерен). Полный unit и Windows execution NOT_RUN; переносимые тесты
не заменяют Windows native. Mutator не интегрирован — NOT_RUN.
Установка, GUI и hosts NOT_RUN по запрету пользователя; installer blocker
не закрывается. Логи: ../slider-charts-control-plane/.reports/qa-task-phase-fix-20261120/.
Изменения прежних Mac/Windows секций ниже сохранены.

## Mac 05.11.2026: канонизация tmp-корней payload fixtures

Устранены 9 Mac-сбоев полного unit из предыдущего блока. База:
`8686c5422f4149b158a9da72ae80d5c847f10f8b`. Parity manifest, Windows
PowerShell-тесты, `MacR7Application`, verifier и общие модули не менялись;
GUI/native не запускались.

- Корневая причина: `os.tmpdir()` на macOS возвращает `/var/folders/…`
  (symlink), а strict payload safety (`src/payload/safe-metadata-reader.ts`,
  `qualifyPath`) корректно требует `realpath(root) === root` и отклонял
  fixture-корни с `PAYLOAD_CLI_INPUT_UNSAFE` /
  `PAYLOAD_PRODUCT_ROOT_REALPATH_MISMATCH`. Продуктовый дефект отсутствовал.
- Фикс по образцу первого Mac-блока (qualification spec):
  `mkdtemp`-корни обёрнуты `realpath(...)` в
  `payload-capture-cli.spec.ts` (6 корней) и `payload-source-binding.spec.ts`
  (общий helper `fixture()`). Negative-контроли symlink/hardlink/secret/
  traversal/file-changed не ослаблены.
- Изолированный прогон обеих payload-спек: 13/13 PASS (прежде 9 FAIL).
- Полный `npm run test:unit` Mac: **1827 PASS / 3 FAIL / 3 SKIP (7.0m)** —
  общий unit по-прежнему не PASS. Остаток — известные pre-existing вне
  изменённых файлов: 1× `async-platform-parity-freshness.spec.ts:68` (DRIFT
  stale manifest, 24 CLI_HASH_DRIFT) и 2×
  `async-windows-owned-updater-controls.spec.ts` (`pwsh -RunUnitControls`
  Windows-only controls на macOS, exit 1; вторая — все строки
  `PPT_CLOSE_OTHER_DOCUMENT_OR_FRAME`). Зона общего/Windows-владельца.
- typecheck, scoped ESLint, `qa:quality:changed` PASS; codemap штатно
  перегенерирована: 21 узел / 54 ребра / 47 потоков.

## Mac 05.11.2026: producer реальных наблюдений Qualification V1 для Р-7

Продолжен только Р-7 Mac scope. MS Office, установка, GUI и реальные native
прогоны не запускались. База опубликованного framework до изменений:
`08dba95cf5ab436bfeecc369939a3cf486ce80dd`.

- Существующий `MacR7Application` не изменён. Producer до close независимо
  подтверждает exact PID/executable/start identity и document/CDP identity,
  вызывает прежний `close({save:false})`, проверяет его `.quit.json` от штатного
  `NSRunningApplication.terminate`, затем повторно подтверждает отсутствие PID и
  listener. Уникальный workspace каждого case исключает stale latest evidence.
- Новый `scripts/qualify-r7-macos-host.ts` поддерживает отдельно
  `r7-presentations` и `r7-spreadsheets`, выполняет два случая success/body-error
  через существующий adapter и пишет legacy `R7_MACOS_LIFECYCLE_V1` + общий V1
  emission. Native запуск закрыт обязательными `--allow-native` и точным `--host`.
- V1 claims ограничены `ADAPTER_RUNTIME` / `NORMAL_QUIT`; Save, reopen и forced
  cleanup остаются `NOT_RUN`. Payload binding неизменно `UNBOUND`, поэтому
  production verifier остаётся `NOT_QUALIFIED`. Registry/applicability не повышены.
- TDD RED: owner test не загружался из-за отсутствующего producer module. GREEN:
  28/28 targeted qualification unit PASS, typecheck и scoped lint PASS;
  `qa:quality:changed` PASS: 17 функций, CC>15=0, CRAP>10=0, exact duplicates=0.
  Synthetic fixtures проверяют только contract/emission и не являются native PASS.
- Полный `npm run test:unit` на Mac: 1817 PASS / 13 FAIL / 3 SKIP. Изолированы
  9 прежних payload path-safety failures, 2 Windows PowerShell pure-control failure
  и 2 platform-parity failure; затронутые ими модули в этом блоке не менялись.
  Parity audit также остаётся DRIFT по 24 прежним CLI hashes уже на базовом HEAD;
  широкий чужой manifest вне scope не перезаписывался. Это общий unit FAIL, не PASS.
- Codemap штатно перегенерирована: 21 узел / 54 ребра / 47 потоков.
  Не проверено: установленный payload/source binding, оба реальных Р-7 host,
  GUI/lifecycle runtime, Windows/Linux native. Native verdict остаётся `NOT_RUN`.

Команды и границы: `docs/qualification-receipt-v1.md` и
`docs/dev_guide/r7-macos-automation.md`.

## Mac 05.11.2026: первый контракт Qualification V1 для Р-7

По прямому указанию пользователя Mac-доработки ограничены Р-7; MS Office
отложен из-за ошибки установки надстройки. GUI/установка не запускались.
База исходников framework: `4124e5051f375dcded116c93b90a90f8e85acb2a`.

- Общий verifier принимает `R7_MACOS_LIFECYCLE_V1` только для Р-7 Mac
  presentations/spreadsheets. Полные два случая success/body-error доказывают
  только `ADAPTER_RUNTIME` / `NORMAL_QUIT`, не save/reopen/forced cleanup.
- Это первый контракт проверки evidence, не runtime producer: старые Mac
  startup/quit JSON не переклассифицированы автоматически. Следующий шаг —
  сбор реальных наблюдений adapter и V1 emission; native квалификация после
  отдельного разрешения GUI. Payload provenance пока остаётся отдельным блокером.
- TDD: после исправления канонических путей fixtures тест падал именно на
  `QUALIFICATION_NATIVE_EVIDENCE_INVALID`; затем добавлен verifier и отрицательные
  контроли. Strict metadata reader не ослаблялся.
- Mac, framework/contract (без product host/build): targeted qualification
  **24 PASS**, typecheck/lint/quality-changed PASS. Проверены также прежние
  Windows/Linux контракты на Mac, это не Windows/Linux native PASS.
- Quality bootstrap сначала получил сетевой timeout, повторный штатный setup
  завершился READY. Crapper: функций выше CC15 — 0; dryer: дубликатов — 0.
  Coverage/числовой CRAP не измерялись; mutator не интегрирован — NOT_RUN.
- GUI, реальные lifecycle cases обоих Р-7 host, installed payload/source binding,
  полный unit/regression, Windows/Linux native: NOT_RUN. Applicability registry
  и production qualification не повышались.

Команды/контракт: `docs/qualification-receipt-v1.md`. Реальный unit owner:
`framework-tests/component-integration/shared/unit/qualification/qualification-receipt.spec.ts`.

## Windows 03.11.2026: Decision23 принят verdict-27, checkpoint разрешён к публикации

Прямой verdict контролёра: `ACCEPTED`; STEER message ID
`msg_1a10cd7d4001PZtb9WDuL4uZMs`, receipt
`verdict-27-decision23-accepted-2026-11-03.json` хранится в ignored supervisor
control-plane. Приёмка относится к framework/contract/traceability и D20–D25.
Она не повышает fixture evidence до физического product full-12 PASS, не
закрывает другие платформы и прежний PPTX блок 3.

Независимый контролёр подтвердил default unit 1822 PASS / 5 SKIP / 0 FAIL,
D25 targeted 10/10, D20–D24 controls 8/8, negative 19/19,
typecheck/lint/quality PASS, collection 1831, audit `FRESH` и ожидаемый
`INCOMPLETE` / exit 2. Revision и manifest SHA256:
`platform-parity-v2-a20e6ef0ed50`,
`96327630f3f15394f3d2dbc7b8be6dae69c8471feaa42c713c9055c3a9763c32`.
Exact inventory: 340 scenarios, 518 variants, criteria 340→352; IDs, aliases и
entrypoints сохранены; 12 case obligations, full-12 `NOT_RUN`, line
`ORACLE_REQUIRED`.

Разрешены обычные commit/push только принятого checkpoint. Новые semantic или
executable edits запрещены; GUI/native/install/licenses/SharedKeyLedger/Bitrix
и реальный payload capture не запускать.

## Windows 03.11.2026: verdict-26 D25 исправлен, checkpoint был принят verdict-27

Финальная приёмка Decision23 вернула `CHANGES_REQUIRED_NOT_ACCEPTED`: общий
default unit контролёра воспроизводимо падал в двух D6 tests с `EPERM`, потому
что `withCopy()` копировал весь checkout и захватывал generated junction из
consumer safety test. Production contracts D20–D24 не изменялись.

D25 исправлен на границе test fixtures. Digest copy теперь переносит только
`configs/platform-parity-baseline.json` и
`configs/platform-parity-variant-reference-2026-10-30.json`, создавая их
relative directories. Assertions переносимости digest и обнаружения изменений
обоих файлов сохранены. Новый RED-control с собственным generated junction до
fix падал точным `EPERM` внутри `cp(root)`; после fix digest suite прошёл 5/5.

Consumer safety fixture теперь регистрирует точечный cleanup собственных
junction, hardlink, обычных файлов и private fixture. Cleanup выполняется через
`withResourceLifecycle`: ошибки body и всех release сохраняются, а не
скрываются. Consumer suite прошёл 5/5 с отдельным output root; после него
`linked-input`, `hardlink.json` и `private-fixture` отсутствовали. Чужие
`test-results`, artifacts, caches и широкие temp-каталоги не удалялись.

После последней правки executable tests штатно пересобран manifest; revision и
SHA256 остались прежними: `platform-parity-v2-a20e6ef0ed50` и
`96327630f3f15394f3d2dbc7b8be6dae69c8471feaa42c713c9055c3a9763c32`.
Единственный default `npm run test:unit` без worker override и без параллельного
Playwright: 1822 PASS / 5 SKIP / 0 FAIL за 5,5 мин. Owner+consumer: 90/90;
negative controls: 19/19; collection: `COLLECT_ONLY`, 1831 selected;
typecheck/lint/quality PASS (219 функций, CC>15=0, CRAP>10=0, duplicates=0).
Audit `FRESH`, 340 scenarios / 518 variants; completeness ожидаемо
`INCOMPLETE`/exit 2, включая `COHORT_NOT_RUN=1` и
`VARIANT_CONTRACT_UNRESOLVED=1`. Graphify: 7350 nodes / 18758 edges; codemap:
21 nodes / 54 edges / 47 flows.

Product full-12 остаётся `NOT_RUN`; fixture evidence не является product PASS.
GUI/native/install/licenses/SharedKeyLedger/Bitrix не запускались. Commit/push
запрещены до нового прямого `ACCEPTED`.

## Windows 03.11.2026: verdict-25 D23–D24 исправлены, checkpoint был отклонён verdict-26

После повторной приёмки `CHANGES_REQUIRED_NOT_ACCEPTED` исправлены два точечных
блокера без commit/push и без GUI/native запуска. D23: штатный cohort consumer
теперь читает artifact и binding существующим `readSafeMetadataFile` с лимитом
4 MiB, stable/type/link/hardlink checks и отдельным secret-like path guard.
Junction, hardlink, directory, oversized и changing input отклоняются до
semantic verifier; malformed JSON с sentinel не раскрывает content, SyntaxError
или path. CLI печатает только закрытые коды read/parse/schema/safety либо
`NUMBER_FORMAT_CLI_FAILURE`. Safe absolute/relative positive и legacy
`INCOMPLETE` сохранены.

D24: cohort boundary до вызова общего `inspectBarXlsxCells` требует уникальные
координаты raw cells и конечные числовые значения. Conflicting empty duplicate
B2 и populated duplicate B2 дают
`NUMBER_FORMAT_PHASE_CELL_DUPLICATE:...:2:2`; `NaN`/`Infinity` дают
`NUMBER_FORMAT_PHASE_READBACK_INVALID`. Общий oracle и остальные callers не
изменены. Положительные 9-cell cases и blank-cell 8+1 остаются
`SUPPORTED_CONTRACT`; D20–D22 не регрессировали.

TDD: до fix junction проходил с exit 0, DUMMY42 попадал в stderr, changing file
принимался, duplicate B2 давал `SUPPORTED_CONTRACT`. После GREEN новый
supervisor `verify-cohort-semantic-recheck-2026-11-03.mjs` прошёл 8/8, owner —
14/14. Первый полный default unit на финальном executable tree показал только
ожидаемый manifest DRIFT: 1820 PASS / 5 SKIP / 1 FAIL. После штатной регенерации
manifest повторный default unit: 1821 PASS / 5 SKIP / 0 FAIL. Collection:
`COLLECT_ONLY`, 1830; negative controls 19/19; typecheck/lint/quality PASS (219
функций, CC>15=0, CRAP>10=0, duplicates=0). Manifest `FRESH`, revision
`platform-parity-v2-a20e6ef0ed50`; completeness ожидаемо `INCOMPLETE`:
`COHORT_NOT_RUN=1`, `VARIANT_CONTRACT_UNRESOLVED=1`. Graphify после refresh:
7344 nodes / 18748 edges; codemap 21 nodes / 54 edges / 47 flows.

Product full-12 остаётся `NOT_RUN`; payload↔core SHA binding не доказана.
GUI/native/install/licenses/SharedKeyLedger/Bitrix не запускались. Commit/push
запрещены до нового прямого `ACCEPTED`.

## Windows 03.11.2026: verdict-24 D20–D22 исправлены, checkpoint был отклонён verdict-25

После `CHANGES_REQUIRED_NOT_ACCEPTED` из verdict-24 corrective delta D20–D22
реализован без commit/push и без GUI/native запуска. Semantic verifier теперь
требует обязательные `caseId`/`expectedFormat`, raw cells всех трёх phases и
проверяет их существующим `inspectBarXlsxCells` contract. Самозаявленный
`supported=true`, отсутствующий expected и противоречащие value/display/format/
type дают `INCOMPLETE`; `importedModelFormat`/`ooxmlModelFormat` остаются только
diagnostics.

Binding расширен `runId` и окном `startedAt..completedAt`. Каждый case и phase
обязан совпадать по run/document/payload и иметь `observedAt` внутри окна.
Physical producer аддитивно сохраняет raw cells и фактические run/document/time;
profile/manifest/payload и прочая target identity попадают в outer binding
только при явной передаче. Legacy JSON читается совместимо, но не повышается
выше `INCOMPLETE`.

Добавлен штатный async consumer `npm run qa:number-format-cohort -- --artifact
FILE --binding FILE --output FILE`: binding не выводится из checkout/текущего
времени, output не перезаписывается. D22 subprocess-control проверяет semantic
`SUPPORTED_CONTRACT`, legacy `INCOMPLETE` и malformed input. Graphify после
refresh: 7341 nodes / 18736 edges; подтверждён production caller
`verifyNumberFormatCohortArtifactFiles()` → verifier → общий cell oracle.

Windows / Node v22.22.0: targeted 9/9; default unit 1816 PASS / 5 SKIP;
collection `COLLECT_ONLY`, 1825 selected; typecheck/lint/quality PASS (217
функций, CC>15=0, CRAP>10=0, duplicates=0); negative controls 19/19; manifest
`FRESH`, revision `platform-parity-v2-47e873a5f751`; completeness ожидаемо
`INCOMPLETE`, включая `COHORT_NOT_RUN=1` и
`VARIANT_CONTRACT_UNRESOLVED=1`. Supervisor fixture: все три обхода теперь
`INCOMPLETE`; его прежний structural positive также намеренно `INCOMPLETE`,
поэтому неизменённое старое ожидание завершает script nonzero. Новый raw
semantic positive проходит через production CLI.

Product full-12 остаётся `NOT_RUN`; payload↔core SHA binding не доказана.
GUI/native/install/licenses/SharedKeyLedger/Bitrix не запускались. Commit/push
запрещены до нового прямого `ACCEPTED`.

## Windows 03.11.2026: decision-23 реализован, checkpoint был отклонён verdict-24

Decision-23 (`USER_APPROVED_FOR_IMPLEMENTATION`, STEER
`msg_1a0523243001fpJHIMlFQKrFo7`) реализован без commit/push. Общий
`number-format-traceability.ts` задаёт 12 именованных physical contracts и pure
fail-closed verifier. Он требует каждый case ровно один раз, три phases
`editorAfterImport` / `editorAfterOleReopen` /
`reopenedAfterProcessRestart`, совпадение expected format и точную привязку
scenario/variant/profile/manifest/payload/document/chart type. Filtered,
missing, unknown, duplicate, relabelled, stale и wrong-bound evidence не может
закрыть cohort; fixture всегда сообщает
`runtimeCompleteness=NOT_ESTABLISHED_BY_FIXTURE`. Поля
`importedModelFormat`/`ooxmlModelFormat` сохранены только как diagnostics.

Manifest revision `platform-parity-v2-32fe31abef72`: scenarios 340→340,
variants 518→518, lost/added IDs 0/0, criteria 340→352. Number-format получил
12 `criterionTraceability` и один `number-format:full-12-one-document` со
статусом `NOT_RUN`; subset variants не создавались. Scale-break сохранил
`bar`, `default`, `groupedBar`, `line`: первые три `SOURCE_SUPPORTED`, `line`
остаётся видимым `ORACLE_REQUIRED` с `SOURCE_DERIVED` attestation и blocker
`VARIANT_CONTRACT_UNRESOLVED`. `audit --check` — FRESH; completeness ожидаемо
`INCOMPLETE`, включая по одному `COHORT_NOT_RUN` и
`VARIANT_CONTRACT_UNRESOLVED`.

TDD: обязательный RED включал отсутствующие modules, затем behavioral controls
для verifier/schema/chart-type binding/cohort blocker; owner suite после GREEN
81/81 PASS. Финальные проверки Windows, Node `v22.22.0`: default
`npm run test:unit` — 1812 PASS / 5 SKIP; architecture collection — PASS;
typecheck — PASS; lint — PASS; `qa:quality:changed` — PASS (201 функций,
CC>15=0, CRAP>10=0, duplicates=0); focused inventory/freshness — 26/26 PASS;
codemap — 21 nodes / 54 edges / 47 flows; `git diff --check` — без ошибок,
только предупреждения CRLF. GUI/native/install/licenses/SharedKeyLedger/Bitrix
не запускались. Product full-12 — `NOT_RUN`; payload↔core SHA binding не
доказана. Commit/push запрещены до отдельного `ACCEPTED`.

## Windows 03.11.2026: corrective delta D17–D19 принят к публикации

Контролёр выдал прямой verdict-21 `ACCEPTED`; STEER подтверждён transport ID
`msg_1a01ff2e5001Um2XWP6HBC3qRA`. Приёмка относится только к corrective delta
D17–D19 относительно `d7f7aeb` и исправлению недоказанных status-формулировок.
Она не является ретроспективной приёмкой PPTX блока 3, доказательством полного
denominator или runtime/product/platform parity. D17 сохраняет исправление
chart-type projection. D18 теперь повторяет source grammar `selectCases()`:
`split(',') → trim → drop empty → reject unknown`; списки, пробелы, повторы,
empty tokens и falsy value не получают `SOURCE_REJECTED`, unknown token
по-прежнему отклоняется. Принятое, но отсутствующее измерение остаётся `MISSING`.

D19 сверяет union reference/manifest scenarios. Reference-only scenario и все
его IDs попадают в boundary, totals и поштучный reconciliation report. Reference
обязателен: отсутствующий файл даёт `VARIANT_REFERENCE_MISSING`, invalid JSON —
`VARIANT_REFERENCE_INVALID:JSON`; silent manifest fallback удалён. Изолированный
audit CLI control подтверждает `REFERENCE_MISMATCH`, missing=2 и оба removed ID.

Финальный Windows / Node v22.22.0 checkpoint: owner parity 74/74; default unit
1805 PASS / 5 SKIP / 0 FAIL без worker override; architecture inventory
`COLLECT_ONLY`, 1814 selected; typecheck, lint, `qa:quality:changed` PASS
(173 функции, CC>15=0, CRAP>10=0, duplicates=0); negative controls 19/19.
Audit `--check`: FRESH/exit 0, revision `platform-parity-v2-2efd49b93bf6`.
Exact reference остаётся 1065→518: 115 `IDENTITY_REDUNDANT`,
431 `IDENTITY_CONFLICT`, 1 `SOURCE_REJECTED`, missing=0, extra=0. Все 115
destination/aliases сохранены в ignored
`.reports/d18-d19-identity-redundant-destinations.json`. Codemap: 21 nodes /
54 edges / 47 flows, build и `--check` PASS.

Независимый полный unit контролёра: 1805 PASS / 5 SKIP / 0 FAIL за 6,6 мин без
worker override; независимые controls 7/7 PASS. Product restore остаётся 0:
исправлены дефекты контроля, а не product coverage.
Completeness: `INCOMPLETE`/exit 2; `ORACLE_NOT_CONFIRMED=340`,
`MIGRATION_INCOMPLETE=340`, `APPLICABILITY_UNRESOLVED=340`,
`VARIANT_ORACLE_PENDING=308`, `OPEN_AXES_DECLARED=2`. GUI/native/install/
licenses/SharedKeyLedger/Bitrix не запускались. Verdict-21 разрешает штатные
commit/push только этого принятого delta после обязательных gates.

## Windows 03.11.2026: историческая запись публикации блока 3 и exact reconciliation

Эта запись фиксирует выполненную публикацию, но не является доказательством
авторизации. Проверяемый direct-message ID отдельного `ACCEPTED` для этой
публикации не установлен; документы и HTTP admission не выдают разрешение.

По подтверждённому пользователем scope выполнена value-aware сверка reference
`1065` с manifest `518`. Диагностика доказала, что прежний контроль сравнивал
только имена осей `caseIdentity`, но не значения: из 547 удалённых строк 115
повторяли identity, 431 противоречили identity и образовывали невозможный
декартов продукт, одна строка была operational argv-sentinel из unit-контракта,
который product `selectCases()` отклоняет. Доказанных потерянных продуктовых
вариантов в текущем reference нет.

Добавлен чистый `reconcileReferenceScenarioVariants()`: он отдельно фиксирует
`IDENTITY_REDUNDANT`, `IDENTITY_CONFLICT`, `OPERATIONAL_PROJECTED` и реальный
`MISSING`. Audit теперь публикует exact totals и даёт `REFERENCE_MISMATCH`, если
после нормализации отсутствует ожидаемый вариант. Текущий результат:
`normalizedExpected=518`, `normalizedMissing=0`, `normalizedExtra=0`; причины
547 строк: 115 redundant, 431 conflict, 1 operational selector. Hard-coded
контроль 47 identity cases заменён независимым exact-set invariant; фактически
identity имеют 50 кейсов.

TDD: новый owner-boundary control сначала RED — модуль не экспортировал
`reconcileReferenceScenarioVariants`; после минимальной реализации GREEN.
Полный `tests/unit/async-platform-parity.spec.ts` — 70/70 PASS. Свежий общий
Windows/Node v22.22.0 checkpoint: `npm run test:unit` — 1800 PASS / 5 SKIP /
0 FAIL за 6,2 мин; architecture inventory — COLLECT_ONLY, 1809 selected, exit 0;
`npm run lint`, `npm run typecheck`, `npm run qa:quality:changed` PASS
(276 функций, CC>15 0, CRAP>10 0, duplicates 0); parity audit `--check` —
FRESH/exit 0, revision `platform-parity-v2-da04b73d0b59`; codemap — 21 nodes /
54 edges / 47 flows. Независимый exact-set control — 6/6 PASS.

Scenario completeness намеренно не повышалась: `ORACLE_NOT_CONFIRMED=340`,
`MIGRATION_INCOMPLETE=340`, `APPLICABILITY_UNRESOLVED=340`; GUI/native/runtime
не запускались. Прежнее утверждение об `ACCEPTED` не подтверждено direct-message
ID и не должно использоваться как разрешение для новых commit/push.

Опубликованный implementation зафиксирован commit `79e07d3`; историческое
указание ниже не разрешает новый push. Ранее было записано, что требуется
повторный fetch, публикация этого commit и отдельного status commit обычным
fast-forward push без force.

## Windows 02.11.2026: блок 3 PPTX file-oracle готов к пользовательскому checkpoint

По разрешению `decision-18-file-oracle-plan-2026-11-02.json` реализован
неграфический блок 3 на базе `a782d3e`: один private immutable PPTX snapshot,
additive strict inspectors и file-level observation/oracle для семи scenario ID
первой волны. Старые `inspectSliderShapes(path)` и
`inspectSlideImageFingerprints(path)` сохранили сигнатуры и permissive-поведение;
strict ZIP/OOXML bounds применяются только новым snapshot API. Lifecycle adapters,
test migration/architecture registries, qualification и production trust не менялись.

Snapshot открывает regular file read-only, сверяет path/handle identity, size,
mtime/ctime и фактически прочитанный размер, хранит archive в private `WeakMap` и
возвращает callers только immutable names и копии entry buffers. Byte/model/dataset/
image hashes разделены; object keys нормализуются, а типы, null/absence, порядок
массивов/shapes, duplicates и storage сохраняются. Отдельно считаются Slider shapes,
Slider OLE, все OOXML OLE relationships и package embedding entries. Lock paths только
явные и read-only; `ABSENT` и `lifecycle: NOT_PROVEN` не доказывают normal close.

Strict preflight до `fflate` проверяет EOCD, central/local headers, declared bounds,
CRC, duplicate/aliased/unsafe names, ranges, methods и features; ZIP64, encryption и
multi-disk отклоняются. После extraction повторно проверяются entry set, actual sizes,
total bounds и CRC. Неполный OOXML, malformed relationships и отсутствующие OLE/image
targets дают ошибку, а корректный package без Slider shapes — нулевое observation.
Limits конфигурируемы и описаны в `docs/pptx-file-oracle.md`.

TDD RED→GREEN зафиксировал четыре реальные группы ложного успеха: CRC corruption и
malformed relationships; потерю `categories`, ошибочный обязательный slide `.rels` и
malformed attributes; malformed trailing ZIP extra fields. Expected model/dataset
строки и SHA256 заданы независимо в owner test, не production canonicalizer. Targeted
owner-boundary после исправлений: 17/17 PASS; исходные четыре legacy-reader cases входят
в этот набор. Fixtures создаются только в Playwright output и очищаются runner-ом.

Финальный Windows/Node v22.22.0 checkpoint без workers override: `npm run test:unit` —
1799 PASS / 5 SKIP / 0 FAIL за 5,7 мин. Первый полный прогон ожидаемо дал один freshness
DRIFT после новых shared inputs; после штатной пересборки manifest повторный full unit
прошёл. Architecture inventory: COLLECT_ONLY, 1808 selected, exit 0. `npm run lint`,
`npm run typecheck`, `npm run qa:quality:changed` PASS: 102 функции, CC>15 0,
CRAP>10 0, duplicates 0. Codemap: 21 nodes / 54 edges / 47 flows, `--check` PASS;
`git diff --check` PASS.

Parity manifest штатно пересобран после финализации статуса; изменены только
revision/framework SHA/content digest и shared group. Audit `--check` — FRESH/exit 0,
changedGroups `[]`; `--completeness` ожидаемо INCOMPLETE/exit 2. Два UI-only scenario
остаются `ORACLE_REQUIRED`, пять получают только `SUPPORTING_FILE_ORACLE`; всем семи
по-прежнему требуется native evidence. `context_gate_v1`: Graphify 7165 nodes / 18314
edges, EXTRACTED 96%, project path `.reports/graphify/workspace/charts-autotests`.

GUI/native/host/install/activation/licenses/SharedKeyLedger/Bitrix не запускались.
Commit/push блока 3 не выполнялись и запрещены до пользовательского вердикта; текущий
checkpoint остаётся незакоммиченным в `charts-autotests/main`.

## Windows 02.11.2026: блок 2 QualificationReceiptV1 принят, публикация разрешена

Контролёр принял блок 2 с вердиктом `ACCEPTED`; receipt находится в control-plane:
`.reports/platform-parity-20261029/supervisor/verdict-16-qualification-block2-accepted-2026-11-02.json`.
Приёмка относится к неграфическому contract/verifier/sibling-emitter scope и не является
runtime qualification. Положительные fixture verdicts не переносятся на реальный payload;
production trust registry и runtime capability registry не повышались.

Независимо подтверждены default unit 1786 PASS / 5 SKIP без worker override, targeted 22/22,
supervisor controls 12/12, negative controls 19/19, typecheck/lint/quality, collection 1795,
FRESH revision `platform-parity-v2-3cefffaa22be` и ожидаемый INCOMPLETE/exit 2. Разрешены
commit/push принятого блока 2 и последующее read-only планирование блока 3. GUI/native/install/
activation/licenses/SharedKeyLedger/Bitrix и реализация блока 3 не разрешены.

## Windows 02.11.2026: D14 claim-specific scope исправлен, блок 2 снова готов к приёмке

После `CHANGES_REQUIRED_NOT_ACCEPTED` из verdict-15 исправлен единственный оставшийся
пробел D14. Semantic native verification теперь сохраняет
`evidenceId → доказанные QualificationClaim`, а required scope проверяет каждое
утверждение против actual native contract. Самозаявленный верхний `OBSERVED` больше
не расширяет scope. Windows default и Linux lifecycle доказывают только
`ADAPTER_RUNTIME`/`FORCED_CLEANUP`; owned Windows shutdown — только
`ADAPTER_RUNTIME`/`NORMAL_QUIT`. `SAVE_BARRIER` и `REOPEN_NEW_PID` не подтверждаются
ни одним текущим контрактом и дают точный
`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:<claim>`.

TDD RED: три независимые mutations Windows default для `NORMAL_QUIT`,
`SAVE_BARRIER`, `REOPEN_NEW_PID` дали ложный `QUALIFIED` (17 PASS / 3 FAIL).
GREEN targeted: 22/22 PASS, включая положительные Linux/owned scopes и взаимные
scope-подмены. Независимый supervisor recheck: 12/12 PASS; исходный положительный
fixture сохранил `QUALIFIED`, D13/D15/D16 и старые D14 controls остались закрыты.

Полный Windows/Node v22.22.0 checkpoint без workers override: `npm run test:unit` —
1786 PASS / 5 SKIP / 0 FAIL за 5,6 мин. Architecture inventory: COLLECT_ONLY,
1795 selected, exit 0. Typecheck, lint, `qa:quality:changed` PASS (142 функции,
CC>15 0, CRAP>10 0, duplicates 0); parity negative controls 19/19 PASS.
Semantic manifest пересобран до `platform-parity-v2-3cefffaa22be`; APPLICABLE
остаётся 0, SHA256 `4339343b535f2b30db2543076c6a4e957601356fc700f3d357ae435a588e8b8c`.
Audit `--check`: FRESH/exit 0, changedGroups `[]`; `--completeness`: ожидаемо
INCOMPLETE/exit 2. Codemap: 21 nodes / 54 edges / 47 flows. Native/GUI/install/
activation/licenses/SharedKeyLedger/Bitrix и блок 3 не запускались. Commit/push не
выполнялись; нужен новый пользовательский вердикт.

## Windows 02.11.2026: D13–D16/N13/N14 исправлены, блок 2 повторно готов к приёмке

После `CHANGES_REQUIRED_NOT_ACCEPTED` устранены все шесть замечаний без блока 3 и без
native/GUI/install. D13: `PAYLOAD_BINDING` теперь содержит declaration, observed identity и
исходные provenance bytes; trusted registry приходит только из verification context. Verifier
повторно вызывает принятый `verifyPayloadSourceBinding()` блока 1 и сверяет target,
`sourceRef` и `buildId`. Самозаявленный `CONFIRMED` и hash произвольного файла дают
`QUALIFICATION_PAYLOAD_BINDING_UNVERIFIED`.

D14/N14: runtime claim принимает только семантически проверенный `NATIVE_RUNTIME` legacy JSON
поддержанного Windows default, Linux lifecycle или owned Windows contract. Проверяются
target/capability, platform/host, cases/readiness либо postconditions, counts/status/cleanup.
Synthetic, произвольные bytes и `PAYLOAD_BINDING` не подтверждают runtime. Runner observations
строятся из фактического полного `PASS`; `FAIL`, `NOT_RUN` и generic summary остаются `NOT_RUN`.

D15: `framework.sha` информационный. Полный обязательный `requiredFrameworkFiles` задаёт
доверенный caller; verifier проверяет точное равенство набора и hashes. SHA-only сдвиг не меняет
verdict, неполный набор и source drift блокируют. D16: Linux принимает только `12`/`12.x`,
`11`/`11.x`, `8`/`8.x`; `120`, `110`, `80` отклоняются. N13: git metadata и весь owned-host V1
emission помещены в `runOptionalQualificationV1()`; ошибка даёт стабильный
`QUALIFICATION_V1_NOT_WRITTEN` и не меняет legacy result/exit.

TDD RED→GREEN зафиксирован отдельно для ложного binding, failed native JSON, binding-only runtime
claims, SHA-only staleness, Linux major prefixes, observations и metadata/emission compatibility.
Targeted owner-boundary: 17 PASS. Независимый supervisor script: D13/D14/D16 controls PASS,
старый самозаявленный positive fixture ожидаемо `NOT_QUALIFIED`; SHA-only mutation сохраняет тот
же набор blockers. Parity negative controls: 19/19 PASS.

Финальный default `npm run test:unit` без workers override: 1781 PASS / 5 SKIP / 0 FAIL за
5,4 мин. Первый прогон после logical fixes дал 1780 PASS / 5 SKIP / 1 freshness DRIFT; после
штатной пересборки manifest повторные полные прогоны PASS. Typecheck, lint и
`qa:quality:changed` PASS (142 функции, CC>15 0, CRAP>10 0, duplicates 0). Architecture inventory:
COLLECT_ONLY, 1786 selected, exit 0. Codemap: 21 nodes / 54 edges / 47 flows.

Semantic manifest: `platform-parity-v2-df34cae2bf76`, SHA256
`eabf14a78aeada92c2a3a8511ffbca4bd9376a7ce6009d2b2d62d3638561d760`.
Audit `--check`: FRESH/exit 0, changedGroups `[]`; `--completeness` ожидаемо
INCOMPLETE/exit 2. APPLICABLE остаётся 0; production registry и trusted provenance не добавлялись.

`context_gate_v1`: repository `charts-autotests`, HEAD/origin `39f05b3`, dirty=true, Graphify
project_path `.reports/graphify/workspace/charts-autotests`, 7161 nodes / 18310 edges. Точные
исходники подтвердили block-1 trust boundary и три legacy runner output contract. Commit/push блока
2 не выполнялись: нужен новый вердикт пользователя. Native/GUI/install/activation/licenses/
SharedKeyLedger/Bitrix не запускались; runtime qualification, product PASS и полный паритет не
заявляются. Блок 3 не реализован.

## Windows 02.11.2026: D11/D12 исправлены, блок 1 повторно готов к приёмке

После вердикта `CHANGES_REQUIRED_NOT_ACCEPTED` исправлены два блокера без расширения на блоки 2/3.
D11: metadata CLI теперь читает request/provenance/trust через отдельный bounded reader с проверкой
всей цепочки пути, symlink/junction, типа, `nlink=1`, совпадения path/fd до чтения и после него,
лимита и фактически прочитанных bytes. Ошибки CLI закрыты стабильными кодами без текста входа.
Существующий `readMacEvidenceFile()` и его callers не изменены. RED-регрессии на valid JSON через
linked parent, hardlink и invalid JSON `DUMMY42` сначала воспроизвели exit 2/утечку `SyntaxError`,
после исправления все три GREEN; полный payload/Mac набор: 44 PASS / 3 platform SKIP.

D12: точные записи без allow/skip добавлены для выявленных full-collection omissions
`async-platform-parity-digest`, `async-platform-parity-freshness` и `async-platform-parity`:
framework/component-integration, shared Windows+macOS, hosts none, synthetic evidence.
`npm run test:architecture:inventory`: COLLECT_ONLY, 1773 selected, exit 0.

Проверки Windows/Node v22.22.0: default `npm run test:unit` без `--workers=1` — 1764 PASS,
5 SKIP, 0 FAIL за 5,6 мин; typecheck, lint, `qa:quality:changed` и `git diff --check` PASS;
negative controls 19/19 PASS. Semantic manifest пересобран: revision
`platform-parity-v2-728ea3a7e27d`; `audit --check` FRESH/exit 0, APPLICABLE 0 во всех 14 профилях;
`audit --completeness` ожидаемо INCOMPLETE/exit 2. Codemap: 21 nodes, 54 edges, 46 flows.
Graphify после refresh: 7048 nodes / 17971 edges; вызов
`capturePayloadIdentityCli → boundedJson → readSafeMetadataFile` подтверждён исходниками.

HEAD/origin остаются `62a9409`; commit/push не выполнялись. Production trust registry пуст, поэтому
реальный binding ожидаемо остаётся UNBOUND. Native/GUI/install/licenses/SharedKeyLedger/Bitrix не
выполнялись и продуктовый PASS не заявляется. Следующий шаг — независимый вердикт контролёра блока 1.

## Windows 02.11.2026: D9/D10/N10/N11 приняты с документационным условием N12

Контролёр выдал `ACCEPTED_WITH_DOC_CONDITIONS`; receipt находится в control-plane:
`.reports/platform-parity-20261029/supervisor/verdict-9-applicability-2026-11-02.json`.
Независимые проверки: default unit 1750 PASS / 5 SKIP без `--workers=1`, typecheck/lint/
`qa:quality:changed` exit 0, negative controls 19/19, `audit --check` FRESH без перезаписи
манифеста, `audit --completeness` ожидаемо INCOMPLETE/exit 2. Revision
`platform-parity-v2-3795eef9748c`, SHA256
`24B084AB38267D2C1F96BF1C45C39CA38DB4D7688C32FC10E862F15708697232`.

N12 исправлен в control-plane checkpoint: APPLICABLE требует assertion portability,
runtime-qualified capability и подтверждённую payload/source binding; декларация не даёт PASS,
текущее значение — APPLICABLE 0. Принята честность применимости, не функциональный паритет.
Native/GUI, установки, активации, SharedKeyLedger и Bitrix не выполнялись.

## Windows 02.11.2026: повторная проверка D9/D10/N10/N11, готово к вердикту контролёра

Fetch 02.11.2026 подтвердил: `HEAD 49dbb53`, `origin/main 10ab481`, ветка `main` ahead 3;
новых remote-коммитов нет. После research gate и Graphify (`6972 nodes`, `17776 edges`) повторная
проверка обнаружила два ошибочных повышения evidence в прежней локальной реализации: наличие
capability-файла/экспорта считалось operational PASS, а декларация payload→host — фактической
payload→source binding. Кроме того, macOS host-mismatch оставался финальным N/A Windows-писателя.

Исправлено без GUI/native и без изменения `product-tests/**` или `tests/r7-desktop/**`:

- source contract capability отделён от `runtimeEvidence`; APPLICABLE требует `QUALIFIED` со ссылкой;
- payload identity mechanism отделён от `sourceBinding`; APPLICABLE требует `CONFIRMED`, точный
  `sourceRef` и ссылку на evidence;
- любой финальный macOS-статус до `mac-confirmed` остаётся `DISCOVERY_REQUIRED`; Windows публикует
  только `windows-proposed` с host-mapping;
- UNKNOWN не повышается до N/A; N/A требует evidence;
- negative controls расширены до 19, включая declaration-only capability и unbound payload/source.

Актуальный manifest: `platform-parity-v2-3795eef9748c`, SHA256
`24B084AB38267D2C1F96BF1C45C39CA38DB4D7688C32FC10E862F15708697232`.
Решения: APPLICABLE 0, NOT_APPLICABLE 2014, DISCOVERY_REQUIRED 2746, UNKNOWN 0. Все 1360 финальных
macOS-решений — DISCOVERY_REQUIRED; proposals: APPLICABLE 0, N/A 1012, DISCOVERY_REQUIRED 348.
`audit --check` — FRESH и не изменяет manifest; `audit --completeness` — ожидаемый INCOMPLETE/exit 2:
APPLICABILITY_PENDING 340, ORACLE_PENDING 340, VARIANT_ORACLE_PENDING 308,
MIGRATION_PENDING 340, OPEN_AXES_DECLARED 2. Это не продуктовый PASS.

Проверки: typecheck PASS; lint PASS; `qa:quality:changed` PASS (142 функции, CC>15 0, CRAP>10 0,
exact duplicates 0); negative controls 19/19 PASS. Дефолтный `npm run test:unit` без `--workers=1`:
1750 PASS, 5 SKIP, 0 FAIL за 6,0 мин. Первый полный прогон выявил timeout freshness-контроля
(1749 PASS/1 FAIL); отдельный тест прошёл за 4,6 мин, поэтому локальный budget трёх полных аудитов
увеличен с 300 до 600 секунд; повторный полный default-прогон PASS. Codemap: 20 nodes, 52 edges,
45 flows. Новых commit/push до вердикта контролёра нет. GUI/native, установки, лицензии,
SharedKeyLedger и Bitrix не выполнялись. Полный функциональный паритет не достигнут; этапы 3–7
и runtime evidence требуют отдельного разрешения.

## Windows 30.10 (исторический self-report, заменён checkpoint 02.11): D9/D10/N10/N11

Вердикт предыдущей приёмки: CHANGES_REQUIRED_NOT_ACCEPTED (receipt
.reports/platform-parity-20261029/supervisor/verdict-8-applicability-2026-10-30.json). D9 и D10 закрыты,
N10/N11 исправлены.

Применимость по 14 профилям выводится единым критерием из трёх независимых классов доказательств:
assertion-portability (применяется объявленная привязка исходников; Windows-only API и модули чужих
платформ называются), adapter-capability (объявление проверяемо по исходникам), payload-source-binding
(payload → platform → hosts). APPLICABLE — только при трёх PASS; иначе DISCOVERY_REQUIRED с названной
зависимостью; N/A — только с evidence; без оценки переносимости решение не выдаётся.

Числа: APPLICABLE 348 (было 1666), NOT_APPLICABLE 3026 (все с evidence), DISCOVERY_REQUIRED 1386,
UNKNOWN 0. По macOS публикуется предложение Windows-писателя (author windows-proposed) с host-mapping;
окончательный статус — DISCOVERY_REQUIRED до подтверждения Mac-писателя (mac-confirmed + ссылка);
предложение по macos-r7-presentations: 269 APPLICABLE / 60 DISCOVERY_REQUIRED. Mac вердикты не
присваиваются.

Новое: configs/platform-parity-capabilities.json (реестр capability и payload, tracked, входит в
дайджест манифеста), src/config/platform-portability.ts (оценка переносимости), артефакт
.reports/platform-parity-portability.json. Negative controls 17/17.

Манифест: revision platform-parity-v2-bb2e32b42fb1, SHA256 60205A62…, 518 вариантов, 256 осей, 0 gaps.
Completeness остаётся INCOMPLETE до фактических прогонов. GUI-прогоны не выполнялись. Bitrix не
публикуется.

## Windows30.10: этап 2 «contracts» принят; применимость по 14 профилям решена

Этап 2 «contracts» принят контролёром: ACCEPTED_WITH_DOC_CLEANUP, 30.10.2026, receipt
.reports/platform-parity-20261029/supervisor/verdict-7-stage2-accepted-2026-10-30.json (FW 8e77fcb,
CP 556bfe3, оба = origin/main, behind 0).

Следующий шаг без GUI-прогонов: применимость выведена из источников (decideApplicability) —
APPLICABLE 1666, NOT_APPLICABLE 3026 (все с source/contract evidence), DISCOVERY_REQUIRED 68, UNKNOWN 0;
назначены миграционные волны §7 (migrationWaveOf) и публикуется карта миграции
.reports/platform-parity-migration-map.json. План product/variant oracle — в control-plane.

Манифест: revision platform-parity-v2-f678f1a0014b, SHA256 3723C92D…, 518 вариантов, 256 осей,
0 gaps. Completeness остаётся INCOMPLETE до фактических прогонов. GUI-прогоны не выполнялись.

## Windows30.10 (D6, D7, D8): дайджест переносим, устаревание по ревизии, unit зелёный по умолчанию

D6: digestGroup пишет в дайджест путь относительно корня checkout и читает абсолютные пути как есть;
точки вызова передают относительные пути — дайджест больше не зависит от места checkout, правка
baseline и эталона меняет свежесть.
D7: устаревание receipt определяется только manifestRevision; frameworkSha — информационное поле.
D8: проверка свежести выполняется на изолированной копии входов, реальное дерево не мутируется.

Регрессии в tests/unit/async-platform-parity-digest.spec.ts и
tests/unit/async-platform-parity-freshness.spec.ts. Гейты: typecheck чисто, lint чисто,
qa:quality:changed пройден, negative controls 11/11, npm run test:unit без --workers=1 — 1741 passed /
5 skipped exit 0. Манифест: revision platform-parity-v2-68583212b82f, 518 вариантов, 256 осей,
0 gaps, --check FRESH exit 0.

## Windows30.10 (этап 2 contracts): исполняемые negative controls полноты

Добавлен контроллер scripts/audit-platform-parity-negative.ts: восемь negative controls на реальном
манифесте (мутация копии манифеста, фиктивный receipt, фиктивный payload identity, подмена статуса
cleanup) — каждый обязан дать INCOMPLETE/FAIL с указанием сценария; при ослаблении скрипт даёт FAIL и
exit 1. Факт: 9/9 passed, exit 0. Контроллер включён в unit-проект и в группу builder дайджеста.
Эталон вариантов включён в contentInputs (группа reference) — правка эталона меняет свежесть.

Гейты: typecheck чисто, lint чисто, qa:quality:changed пройден, negative controls 11/11, полный
test:unit 1738 passed / 5 skipped. Манифест: revision platform-parity-v2-db7a33122b99, 518 вариантов,
0 gaps, --check FRESH exit 0.

## Windows30.10 (D5): свежесть манифеста без привязки к коммиту

Проверка свежести манифеста сравнивает содержимое (manifestContentKey), а не весь JSON: frameworkSha —
базовый коммит исходников на момент сборки и признаком устаревания не является; устаревание receipt
определяется ревизией манифеста. Имена изменившихся групп входов возвращает changedContentGroups.
Эталон configs/platform-parity-variant-reference-2026-10-30.json включён в contentInputs.
Восьмой negative control (D5) и регрессионные контроли обоих направлений свежести — в
tests/unit/async-platform-parity-freshness.spec.ts.

Гейты: typecheck чисто, lint чисто, qa:quality:changed пройден, unit паритета 60/60, freshness 5/5,
полный test:unit 1737 passed / 5 skipped. Манифест: revision platform-parity-v2-8cf59c26417a, 518
вариантов, 0 gaps, --check FRESH exit 0.

## Windows30.10 (этап 2 contracts): per-scenario полнота и negative controls

В контракт паритета добавлен per-scenario слой оценки полноты: evaluateScenarios(manifest,
receipts) возвращает по каждому сценарию ожидаемые/выполненные/прошедшие ячейки и конкретные
причины (scenarioId, variantId, profileId); reconcileBaselineIds сверяет идентификаторы baseline.
Сообщения разбора называют сценарий; аудит принимает receipts прогонов через --receipts и пишет
поштучные вердикты в .reports/platform-parity-scenarios.json; полнота стала структурной (код,
количество, перечень сценариев). Семь negative controls и положительный контроль — в
tests/unit/async-platform-parity.spec.ts.

Гейты: typecheck чисто, lint чисто, qa:quality:changed пройден, unit паритета 60/60, полный
test:unit 1732 passed / 5 skipped. Манифест: revision platform-parity-v2-c8996679ef0b, 518
вариантов, 0 gaps, --check FRESH exit 0, --completeness INCOMPLETE exit 2.

## Windows30.10 (повтор): контракт паритета — корректирующий checkpoint

Инвентарь вариантов пересобран по решению приёмки: кейс baseline — единица сценария, параметры
генерации кейсов — идентичность кейса. Идентичность выводится разбором цепочек for(... of X) в
спецификации и точным совпадением отрендеренного названия кейса с названием baseline; публикуется
в манифесте (scenario.caseIdentity). Сопоставление oracle переведено на полное совпадение измерений
и проверку порядка; контракты получили provenance (requirement / implementation-coupled).
Знаменатель 1065 → 518, gaps 0, ревизия platform-parity-v2-a0569fdd1029, сверка с эталоном
configs/platform-parity-variant-reference-2026-10-30.json невакуумная.

Гейты: typecheck чисто, lint чисто, qa:quality:changed пройден, unit паритета 51/51, oracle 265/265.
Этап независимой приёмки не пройден, commit/push не выполняются.

## Windows30.10: контракт паритета платформ — checkpoint инвентаря вариантов

В framework добавлен контракт паритета и его builder: `src/config/platform-parity.ts`,
`src/config/parity-digest.ts`, `scripts/audit-platform-parity.ts`, unit-контроли
`tests/unit/async-platform-parity.spec.ts`, независимый oracle `tests/unit/async-portable-cli.spec.ts`
(49 → 90 контрактов + 3 декларативных) и baseline/manifest в `configs/`.

Состояние манифеста v2: 340/340 baseline ID, 81 CLI (0 hash drift), 1065 вариантов, 257 осей,
14910 потенциальных ячеек, 107 invocation profiles, **0 gaps**; oracle 90 контрактов,
96 подтверждённых вариантов, 0 uncovered/absent/mismatch. `--check` FRESH exit 0,
`--completeness` INCOMPLETE exit 2 (следующие этапы: применимость профилей, product oracle,
миграция, открытые оси, граница «случай ↔ вариант»).

Гейты: typecheck чисто, lint чисто, qa:quality:changed пройден, unit паритета 48/48,
oracle 265/265, оба 313/313, полный unit-проект 1720 passed / 5 skipped.
Этап независимой приёмки не пройден, commit/push не выполняются.

## Windows29.10: async framework и lifecycle — завершённый checkpoint

Цель: исследование, тестирование и регресс средствами самого charts-autotests
через CLI и проектный GUI; основной стек TypeScript/JavaScript, Python только
OS helpers. Дополнительно выполнен ретест запуска/закрытия четырёх Windows
приложений и трёх Linux-сред. Это lifecycle scope, не полная приёмка релиза28554.

Базы main: FW b7bf178, CP b194b7f. Fetch повторён перед завершением, новых
commits origin/main не было; статусы второго писателя изучены. Product feeds
core77b9dd9a/MS57fed5f не менялись. В Bitrix ничего не опубликовано.

Завершённые изменения charts-autotests:

- 49CLI (43simple+6ordered) переведены на общий runSubprocess; selectors,
  argv/env/roles/locks и порядок зависимых steps сохранены.61blocking calls
  удалён, baseline84→23identities/calls в8legacyфайлах. Вместо Atomics.wait
  проверяется освобождение PID/CDP/application locks до deadline; только
  свежий activation report текущего flow разрешает следующий шаг.
- DAG/resources scheduler, UUID logs/reports, awaited siblings/observer,
  live NDJSON и quarantine. Missing/skip/flaky/cleanup/progress errors не PASS.
  Native дерево не отменяется timeout непосредственно созданного childPID.
- Собственный loopback HTTP GUI вызывает тот же план; Host/Origin/nonce,
  фиксированный план, без команд/путей из HTTP, close ждёт cleanup.
  Research packet: pinned Git SHA/blobs/hash/AST syntax, не semantic/runtime
  verdict. Agent-specific tools не обязательны для нового штатного маршрута.
- Pinned проектный quality bootstrap в ignored tools/quality; UB_TOOLS_DIR
  только override. Typed async/AST guards расширены. Python build backend
  не полностью hermetic; legacy Sky injection остаётся optional compatibility.
- Windows own Win32/PS adapter и точный registration OK Windows/Linux.
  Notice-only hook оставляет остальные диалоги сценарию; assert/close строгие.
  Отдельный updater opt-in проверяет offered2026.3.1.3617 и нажимает только
  «Пропустить эту версию». Console.Out capture исправлен, ownership не ослаблен.
- PowerPoint8s close-controller проверяет PID/path/start, own PPTFrameClass,
  точное имя и известный LastSaved suffix перед каждым WM_CLOSE. Не закрывает
  чужой документ, Save prompt или Slider background. Exit доказывает backend.
- Linux ownership/leases/private DBus/AT-SPI и отдельный CDP diagnostic.
  TERM/KILL не переименован в обычный Quit. GAP→exit2, cleanup failure→exit1.

Основные файлы FW: src/config/{regression-plan,project-ui,research-context,
executor-independence}.ts, src/ui/index.html, scripts/run-regression-plan.ts,
scripts/open-test-ui.ts, scripts/setup-quality-tools.ts, scripts/lib/*,
49run-r7-*CLI, src/desktop-office/windows-{native-host-ui,owned-updater}.ts,
scripts/windows/*, src/r7/windows/registration-notice.ts,
src/r7/linux/*, scripts/linux/*, scripts/qualify-*.ts, eslint.config.js,
configs/async-blocking-baseline.json и test-architecture-unit.json.
Точный список49CLI — FW docs/async-cli-migration-2026-10-29.md;
команды/зависимости — FW docs/portable-execution.md.

Windows10.0.26220x64 / Node22.22.0 / Playwright1.61:

- Headless framework1561/1561PASS=824unit+32static+705component,
  198.016s, concurrency2/jobs workers1,0SKIP/flaky. Receipt FW:
  artifacts/regression-plan/003bc4fb-f7be-40e2-be6e-692ef9fa1e7d/summary.json.
- Focused Windows42/42PASS4.238s; updater22pure PS controls и PowerPoint10
  sequence controls. SimpleCLI145PASS31.568s; ordered58×2=116PASS33.7s.
  Это повторения/разные scopes, их числа не складываются как уникальное покрытие.
- Реальный headless Chromium149.0.7827.55 project GUI2/2PASS6.0s.
  Полные lint/typecheck/qa:portable PASS(256files/0violations);
  changed quality362functions/0CC>15/0exactduplicates. CRAP coverage n/a,
  mutation NOT_RUN. Все1513исходных ID сохранены.
- Карты генерируются собственными generators; FW20nodes/51edges/45flows.
  Graphify ensure READY, MCP недоступен: tool-unavailable отмечен до scoped
  source fallback; context_gate_v1 и ограничения сохранены в отчёте CP.

Установлены Office16.0.20527.20088/MS Diagram12.0.1.0 и Р7 host2025.4.1.1604.
PowerPoint, Excel, Р7 Презентации и Р7 Таблицы:8/8PASS после success и
намеренной body-error; ошибка сохранена, PID/family/launcher отсутствуют.
PowerPoint повторён на новых документах2/2PASS. LastSaved в новых повторах
NOT_OBSERVED: его последовательность закрытия проверена синтетически,
происхождение исходного состояния Office не установлено. Product bug не объявлен.

Default R7Application отдельно2/2PASS: first SKIPPED_VERSION, next NOT_OBSERVED;
CDP+OS UI-ready true, cleanup PASS. Этот legacy путь использует forced cleanup;
штатный close обеих Р7 специализаций доказан отдельно общим8/8.
Native receipts FW: artifacts/windows-lifecycle-final-20261029,
windows-lifecycle-repeat-20261029 и
windows-default-factory-b173eed6-a881-465b-9872-c7d02edefddc.

Ошибки harness/отклонённые подходы: Playwright UI1.61 игнорирует --test-list
(прототип удалён); порядок независимых jobs был неверным oracle; PS DateTime
терял UTC/microseconds при повторном Parse; Console.Out обходил PS pipeline;
одного WM_CLOSE было недостаточно для последовательности own PowerPoint окон.
Windows UIA Pane/native Button различаются; PostMessage BM_CLICK не сработал,
адресный SendMessageTimeout подтверждён. Это не доказанные баги продукта.

## Linux29.10: три независимых вердикта

WSL2 / Node22.14.0 / Diagram12.0.0; общий netns4026531840 и CDP8080.
Подготовка async, native сессии с общим портом последовательные.

- Debian12, Р7 2026.3.1-3617~stretch: штатный private-DBus lifecycle2/2PASS,
  38.803s; intentional error и cleanup R7/CDP/Xvfb/private services/runtime PASS.
  Четыре чтения own AT-SPI tree —NOT_OBSERVED; ACK/SKIP не выполнялись.
- ALT11/p11, Р7 2026.3.1-3617.p8: limited CDP/lifecycle2/2PASS,
  expected error сохранена, own cleanup PASS. Full public/private-DBus/OS UI
  профиль NOT_RUN: нет /run/dbus/users и части prerequisites. Это НЕ Альт10.4.
- РЕД ОС8.0.3, Р7 2026.3.1-3617.el8: TEST_ENV_GAP,0/2body cases,
  NOT_RUN. Own PID стартовал, CDP не готов за20s; runtime-причина не установлена.
  Own R7/Xvfb/8080 cleanup PASS. Missing tool dependencies и имеющиеся
  product requires liberation-narrow-fonts/libgstlibav.so зафиксированы.

Все Linux PASS выше имеют scope TERM cleanup, не обычный Quit/full GUI/product
регресс. Linux пока standalone CLI, не отдельная ось architecture registry.
Clean Linux npm ci NOT_RUN: source mount проверен с отдельным guest loader.
Windows PASS не переносится на Mac; Mac native и clean quality setup этого
этапа NOT_RUN, прежние результаты Mac-писателя сохранены ниже.

Linux receipts: FW artifacts/linux-three-lifecycle-20261029; подробности
FW docs/linux-three-lifecycle-2026-10-29.md. Новых установок в этом ретесте нет.
Dry-run: ALT12new/0upgrade/remove; REDOS native-only5new, полныйGit-набор22new
с RPM/SELinux/OpenSSH — не применять как узкую настройку. Exact RPM scriptlets/
signatures ещё не проверены. Ранее разрешённый Git-only bootstrap Debian
описан отдельно; часть первых /tmp snapshots утрачена и не воссоздавалась.

Далее: подготовить prerequisites/private DBus ALT/РЕД ОС после проверки exact
транзакций и scriptlets, отдельно согласовать состояние установки Р7 РЕД ОС;
повторить full public success/body-error и OS UI/notice/updater checks.
Для Альт10.4 нужен отдельный стенд. Переносить оставшиеся выбранные Sky seams
и23Syncисключения малыми batches; общий focus сериализовать. Измерения не
доказывают ускорение всей release-матрицы.

## Windows28.10e: дефекты тестового кода устранены (по итогам ревью)

Ревью приняло результаты, продуктовых дефектов не найдено; все замечания были к
тестовому коду. Устранено:

- **Копии диаграммы при переоткрытии.** Причина — цикл по типам с вызовом
  `openExistingChart()` без закрытия редактора (19 наложенных «Радар», диалог
  «Не удалось отрисовать диаграмму»). Теперь раннер до открытия проверяет, что
  редактор закрыт, после открытия сверяет тип с последним сохранённым и число
  OLE до/после (`CHART_COPY_INSERTED`). Общий драйвер оставлен без изменений:
  поведение принадлежит сценарию, а не продукту.
- **Каскадный сбой при незакрытом редакторе**: после сохранения каждого типа
  редактор проверяется и при необходимости закрывается явно, ограничение
  фиксируется в evidence.
- **Логика дисплея и захвата кадра вынесена в `src/r7/linux/display.ts`**
  (проверка дисплея с fallback без `xdpyinfo`, запуск Xvfb через `setsid`,
  снятие кадра через X11) — 8 unit-тестов; файл зарегистрирован в реестре
  архитектуры.
- **`main` раннера разбит на функции**: было CC=34, стало ≤ 10; гейт
  `npm run qa:quality:changed` проходит (crapper 21 функция, 0 выше предела,
  dryer 0 дубликатов).
- **Одноразовый диагностический скрипт** `scripts/diag-r7-linux-buttons.ts`
  удалён из репозитория.

Регресс после переработки: 19/19 типов на Debian, документ сохранён, скриншот
редактора получен, копий нет; unit-тесты r7 — 475 PASS, включая новые.

## Windows28.10d: Linux-раннер: исправления по итогам прогонов, проверены .deb и .rpm

Раннер поймал и исправил собственные дефекты (все — тестовый код, не продукт):

- **Ложный PASS**: вердикт выставлялся по созданию диаграмм без проверки
  сохранения. Теперь PASS требует: создание + сохранение каждой диаграммы +
  сохранение документа + все OLE-модели после полного перезапуска.
- **Копии диаграммы**: `openExistingChart()` вызывался в цикле по всем типам без
  закрытия редактора и вставлял копию последней диаграммы (на слайде оказались
  19 наложенных «Радар», всплыло «Не удалось отрисовать диаграмму»). Проверка
  переоткрытия заменена на однократное открытие + закрытие + снимок.
- **Xvfb**: запуск без `setsid` умирал вместе с shell-сессией; добавлены `setsid`,
  сброс stale-lock и проверка готовности без `xdpyinfo` (через процесс и lock),
  что нужно минимальным rpm-дистрибутивам.
- **Завершение процесса**: CEF игнорирует SIGTERM и держит single-instance lock,
  из-за чего следующий запуск молча завершался. Добавлена эскалация до SIGKILL.
- **Захват кадра**: `Page.captureScreenshot` в этом CEF не отвечает — снимок
  делается через X11 (`import -window root`) и является evidence, а не вердиктом.
- Добавлен unit-тест на эскалацию SIGKILL; всего по адаптеру 11 тестов (PASS).

Проверено на трёх средах (детали и вердикты — в control-plane):
Debian 12 `.deb` — установка и обновление PASS, **функционально 19/19 типов PASS
на обеих версиях**; РЕД ОС 8 `.rpm` с настоящим systemd — установка 7/7 PASS,
обновление 6/6 PASS; ALT 11 `.rpm` — установка и обновление PASS. GUI на rpm-средах
NOT_RUN: движок CEF не инициализируется в WSL-подобной среде без GPU.

## Windows28.10: Linux-раннер и проверка .deb на Debian 12

Добавлен Linux-раннер Р‑7: транспорт `LinuxHost` (`src/r7/linux/host-contract.ts`)
с двумя реализациями — `LocalLinuxHost` (раннер внутри дистрибутива) и
`SshLinuxHost` (VM по SSH с туннелем), backend процессов через `ps`/`/proc`,
discovery владельца порта через `ss -ltnp`, церемония запуска под Xvfb.
Сценарий `scripts/run-r7-linux-chart-types.ts` использует общий
`SliderDiagramDriver`: создаёт по диаграмме каждого типа в одной презентации,
сохраняет каждую в документ, сохраняет документ через CDP host save, полностью
перезапускает Р‑7 и проверяет число OLE-моделей после переоткрытия.
10 unit-тестов на чистые функции (разбор `ss`/`ps`, аргументы ssh/scp, команда
запуска, переписывание CDP-адреса, конфигурация) — PASS; классификация в
`configs/test-architecture-unit.json`.

Прогон на Debian 12 (WSL), Р‑7 Офис 2026.3.1-3617, надстройка 11.0.1 →
12.0.0: установка оракул 10/10 PASS, обновление оракул 10/10 PASS (203 файла
плагина, 9 файлов 11.0.1 отсутствуют), базовый сценарий **19/19 типов PASS на
обеих версиях** (документ 8.4 МБ, после полного перезапуска 19 OLE-моделей).

Раннер поймал собственный ложный PASS (вердикт без проверки сохранения) —
исправлено: PASS требует создание + сохранение + сохранение документа + OLE
после перезапуска. Ганта исключена из объёма: в 2026.3.1 редактор диаграммы не
закрывается, сохранение документа недоступно. Отчёт и вердикт — в
control-plane (`docs/slider-diagram-autotests/release-28554-linux-deb-install-update-verdict-2026-10-28.md`).
NOT_RUN: `.rpm` (Альт, РЕД ОС), установка в VirtualBox, растровые baseline.

## Windows27.10c: источник покрытия для CRAP (c8 + NODE_V8_COVERAGE)

Источник покрытия закрыт без новых зависимостей в framework: V8-покрытие
штатного unit-прогона (`NODE_V8_COVERAGE=coverage/raw`) → `c8` 10.1.3 (во
внешнем каталоге `../ub-tools/c8`, зафиксирован `package-lock.json`) →
`coverage/lcov.info` → `crapper --use-existing-coverage`. Команда
`npm run qa:coverage` (прогон unit с покрытием → c8 → CRAP). `coverage/` уже в
`.gitignore`; зависимости framework не менялись.

Привязка покрытия к строкам проверена эталоном: функции нового
`src/quality/gates.ts` показали ровно ожидаемое покрытие (100/100/50 % — по
числу вызывающих тестов). Ограничение зафиксировано: CRAP считается по
unit-тестам; native-пути (Р‑7, MS Office) в unit-набор не входят, поэтому у
них покрытие нулевое — свойство набора тестов, а не дефект измерения.

Дефект, пойманный гейтом на себе: парсер отчёта crapper делил таблицу по двум
пробелам, а crapper выравнивает колонки одиночным пробелом — длинные имена
склеивались с соседней колонкой, счёт функций занижался (534 против 855).
Исправлено делением по одиночному пробелу, добавлен тест на длинное имя.

Проверки Windows10.0.26220/Node22.22.0: unit-тест гейтов 15/15 PASS;
`npm run test:unit` 1200 passed/5 skipped; `npm run test:framework` 1208 passed;
`tsc --noEmit` и `eslint` по изменённым файлам exit0; `qa:coverage` — unit с
покрытием 1204 passed/5 skipped, lcov собран, CRAP посчитан. NOT_RUN: гейт CRAP
по всему репозиторию (только изменённые файлы), `mutator`.

## Windows27.10b: гейты качества crapper и dryer

По решению пользователя измеримая часть скилла `ub-mode` внедрена. Инструменты
`crapper` (`6fd92c4c9bcc`) и `dryer` (`66ff6d21a42c`), оба Python/0BSD, стоят
вне репозиториев в каталоге `../ub-tools` (переопределяется `UB_TOOLS_DIR`) с
собственными venv на Python 3.12; грамматики tree-sitter распакованы в
`%LOCALAPPDATA%\tree-sitter-language-pack\v1.22.1\libs` (встроенный клиент рвал
загрузку 22МБ по таймауту на медленном канале). Для Windows обязательны
`PYTHONIOENCODING=utf-8` и `PYTHONUTF8=1`: в cp1252 падает даже `--help`.

Добавлено: `src/quality/gates.ts` (чистые функции: конфигурация, аргументы,
разбор отчётов), `framework-tests/unit/shared/unit/quality-gates.spec.ts` (10
кейсов) с совместимой обёрткой `tests/unit/quality-gates.spec.ts`,
`scripts/qa-quality-gates.ts`, npm-команды `qa:quality` (базовая линия) и
`qa:quality:changed` (гейт по изменённым файлам), классификация нового теста в
`configs/test-architecture-unit.json`, `.metrics/` в `.gitignore`.

TDD-цикл: тест написан первым и поймал два дефекта реализации — разделители
пути брались от хоста вместо целевой платформы и blocking IO (`fs.existsSync`),
заблокированный линтером проекта → async `access`.

Проверки Windows10.0.26220/Node22.22.0: новый тест 10/10 PASS; полный unit
`npm run test:unit` 1200 passed/5 skipped/0 failed (1.6мин); framework-suite
`npm run test:framework` 1208 passed/0 failed (2.2мин); `tsc --noEmit` exit0;
`eslint .` exit0; `npm run test:architecture:inventory` exit0 — классификация
принята.

Базовая линия (сложность без покрытия, 843 функции): медиана 3, p90 13, максимум
179, CC>10 — 103. Верх: `scripts.generate-codemap.generateCodeMap` (179),
`desktop-office.ms-cf-snapshot-oracle.compareSnapshot` (85),
`r7.macos.windows-candidate-source.transformWindowsCandidate` (82),
`r7.macos.r7-application.MacR7Application.openPresentation` (70),
`config.test-architecture.classifyInventory` (51). Дублирование (порог 0.8):
1046 пар, из них 702 точных; 2066 участий сосредоточены в
`src/r7/slider/slider-diagram-driver.ts`.

Политика: базовый режим — измерение (код 0), режим изменённых файлов — гейт
(CC>15 или хотя бы одна пара с точным дублированием → ненулевой код); предел 15
взят по линии (p90=13). Отсутствие инструмента → ненулевой код с подсказкой,
молчаливого PASS нет. CRAP не считается: у Playwright 1.61 нет `--coverage`,
источник покрытия — открытое решение. `mutator` не внедрён (пилот на Linux-адаптере),
`uml-viewer` не берём.

Карта framework не перегенерирована: генератор считает хэш по байтам рабочего
файла, CRLF≠LF — известная платформенная проблема, отдельная задача (как и при
правке 27.10). NOT_RUN: источник покрытия, `mutator`, Linux-окружение.

## Windows27.10: повтор неграфического unit после Mac-исправлений

Fetch и fast-forward9bef7de→b301ceb без локальных коммитов. Windows10.0.26220/
Node22.22.0 через control-plane `run-charts-checks.mjs`: `--check` READY,
`--typecheck` exit0, `--lint` exit0, `--unit` exit0 —1190passed/5skipped/
0failed,1.4мин (Mac:1193/2/0). Расхождение SKIP — платформенные skip-кейсы;
SKIP не PASS. Windows native/GUI/установка/remote CI NOT_RUN. Product payload
identity для core v12.0.0 и desktop v12.0.0-1-g2aa7cc8 не проверялась.

## Mac27.10: устранены26FAIL полного unit-прогона

База main9bef7de; fetch обоих repos без новых commits. macOS27.2/26B118 arm64,
Node26.12.0/tsx4.22.4. Три причины:5codemap failures из-за /var→/private/var,
1native-stub без явной platform (Windows fixture выбирался как Mac),20ENOENT
fault-injection failures: tsx передавал loader .ts вместо ожидаемого .js.
Исправлен async realpath root в readCodemapSource; stub проверяет обе platform;
loader сопоставляет resolved URL и подтверждает точный missing executable.

До:полный1194cases=1166PASS/26FAIL/2SKIP; воспроизведение3файлов119PASS/26FAIL.
После:целевой146/146PASS (добавлен alias/junction selfcheck),lint/typecheck exit0.
Независимый полный прогон через OpenCode в разрешённой существующей сессии:
1195cases=1193PASS/0FAIL/2SKIP,2.2мин,exit0; JUnit отдельно проверен контроллером.
Node22.23.3 на Mac:22/22адресных контроля PASS. Полная collection1629узлов:
все1513baseline ID сохранены,потери/дубликаты0; baseline не менялся.
Обновлён migratedSha256 изменённого тела CLI-test; original hash сохранён.

[Причины, доказательства и ограничения](docs/mac-unit-recovery-2026-10-27.md).
Windows runtime NOT_RUN. Diagram installation/native GUI/product verdict
NOT_RUN; model/provider/credentials не менялись. Следующий шаг — повторить
неграфический unit на Windows после sync; исправления framework не означают
исправление установщика или готовность надстройки к релизу.

## Windows22.10: регрессия релиза28554 — payload подтверждён, native слой BLOCKED

Fetch origin/main обоих writers не выявил новых commits Mac. Пакеты из карточки
28554 (`1045488` windows ms, `1045490` windows r7) сверены по SHA256: локальные
`SliderDiagram_R7 (1) (1).msi` (`6dd4f92d…`) и `Setup_SliderMS_x64 (3).exe`
(`caf0df6e…`) байт-в-байт совпадают с вложениями карточки.

Идентичность payload Р‑7: установленный плагин
`%LOCALAPPDATA%\R7-Office\Editors\data\sdkjs-plugins\{CBDE4269-…}` версии
`12.0.0-rc.3`, 203 файла, digest `4baa4400…`; распаковка официального MSI
(`msiexec /a`) и сравнение с установленным payload: **203/203 совпадение,
missing 0, different 0, extra 0**. Команда повторяема:
`npm run qa:release:payload -- --package <plugin из MSI> --out <receipt.json>`
(новый `scripts/release-payload-identity.ts`).

Windows10.0.26220/Node22.22.0/Playwright1.61.0: unit1189PASS/5SKIP/0FAIL,
1.5m; lint/typecheck exit0. Native слой Р‑7 (--suite product --platform windows
--native --host r7-presentations --layer ui, 19 тестов): **16 PASS / 3 SKIP / 1
известный дефект**, 5.5 мин. Сценарий ar-formula-language-matrix (заранее
помечен 	est.fail) подтвердил воспроизведение известного дефекта формул;
3 SKIP: ENTERPRISE-лицензия, визуальный baseline старой версии, конфигурация
четырёх хостов. Runner возвращает FAIL: SKIP и помеченный дефект не равны
PASS; продуктовых дефектов блокеры harness не доказывали.

По ходу устранён блокер harness: `launchNewPresentation()` открывает пустую
презентацию-файл с уникальным именем, потому что Р‑7 восстанавливает прежние
несохранённые документы и выбор окна презентации становился неоднозначным.
Unit-тест контракта запуска обновлён без смены ID/title; hash миграции обновлён. Смена владельца отладочного порта принимается только для процесса Р‑7, порождённого нами (цепочка ParentProcessId до owner или launcher); чужой процесс отклоняется.

MS Office слой NOT_RUN: установленная MS payload (217 файлов, `server.exe`
20.19.4) не сверена с пакетом `Setup_SliderMS_x64 (3).exe` — EXE-установщик не
распаковывается без 7-Zip, установка меняет машину и требует решения.

[Протокол и ограничения](docs/release-28554-windows-regression-2026-10-22.md).

## Windows22.10: исправлен ложный FILE_STALE_OR_FUTURE в Mac evidence verifier

База main 1a6ff1e; fetch origin/main обоих writers не выявил новых commits Mac,
дерево чистое. Корневая причина: Windows записывает mtime по системному таймеру
с шагом ~15.6 мс, поэтому метка файла, созданного в том же тике, отстаёт от
`Date.now()` на десятки миллисекунд (измерено: 400 замеров, 212 отрицательных,
минимум −9.787 мс). Допуск свежести 1 мс в `src/macos/evidence-verifier.ts`
давал ложный `MAC_EVIDENCE_FILE_STALE_OR_FUTURE` в 3 тестах macOS evidence.

Правка: константа `FRESHNESS_MARGIN_MS = 1000` в `fresh()`; значение одинаково
для Windows и macOS, чтобы вердикт по общему evidence совпадал на обеих
платформах. Окно запуска 24 ч и отклонение часов и больше по-прежнему
отклоняются. Callers (`src/scenarios/ms-macos-save-restart.ts`,
`src/fixtures/macos-gui-fixtures.ts`, `scripts/audit-mac-evidence.ts`,
`src/macos/evidence-writer.ts`) не менялись; product payload не трогался.

Windows10.0.26220/Node22.22.0/Playwright1.61.0: полный unit1189PASS/5SKIP/
0FAIL, 1.5m (до правки падали PowerPoint/Excel phase snapshots и R7 artifact
index); целевой файл 5 повторов подряд — 31PASS/3SKIP каждый; детерминированная
проверка допуска: лаг 500 мс ACCEPTED, лаг 5 с и 1 ч REJECTED; lint/typecheck
exit0; codemap перегенерирована собственным генератором. Native Windows hosts,
GUI, установка, Mac runtime, remote CI и product payload NOT_RUN; SKIP не PASS.

## Mac22.10: приёмка 12.0.0-rc.3 — установщики FAIL, конверсия Р-7 без Save

macOS27.2 (26B5112a) arm64, RAM8ГБ, Excel/PowerPoint16.114.1011.0, Р-7. Пакеты
95922 `SliderDiagram.pkg` 25234664 B sha `de0c94fe…` и 95924
`SliderDiagram_R7 (1).pkg` 24280800 B sha `43102448…`, обе без подписи.

Установка MS: FAIL `PKInstallErrorDomain 112` на `./preinstall` (helper не
подписан, EPERM в `wef` контейнера PowerPoint), откат штатный. Установка Р-7:
FAIL `SecTrustSettingsSetTrustSettings` без user interaction; postinstall
нетранзакционен, отката нет. Функциональность проверена после ручной
регистрации manifest в обоих контейнерах (`TEST_INSTALL_DEVIATION`); надстройку
в ленте добавляют заново вручную. Сервер rc.3 PASS (свой pid, listener49252,
HTTPS200, adhoc-подпись), отдаваемый manifest объявляет 10.1.0.0.

Регресс: `MAC-R7-FORMULA-DISPLAY-001` PASS; decimal-кейс FAIL теста (локаль
`1,5`, нужен locale-aware oracle); `MAC-R7-CONVERSION-SAVE-001` FAIL 3/3 на
производном подкорпусе из 15 слайдов (конвертация 15/15 успешна, Save
заблокирован: Have_Changes=true при modified=false, кнопки disabled, Cmd+S не
пишет, 0 OLE на диске) — дефект 15.10 не исправлен; корпус 53 BLOCKED_ENV
(OOM, swap 11,4/12ГБ). Excel/PowerPoint save-restart NOT_RUN.

FW: сборщик подкорпуса `scripts/macos/build-corpus-subset.ts` (удаление слайдов
через SDK Р-7 + штатный Save, манифест с SHA256), сценарий
`legacy-corpus-subset-conversion` (контроль save-state до/после конвертации,
оба пути сохранения, различение «кнопка отключена» и «сохранить нельзя»),
env-override payload-манифеста в каноническом спеке. Gates: typecheck PASS,
unit 1166 PASS/2 SKIP 39,7с.

Следующее: Excel save-restart (нужен клик «Создать диаграмму» и правка B2),
PowerPoint save-restart, повтор корпуса 53 при свободной памяти.

## Windows22.10: исправлен ложный FILE_STALE_OR_FUTURE в Mac evidence verifier

База main 1a6ff1e; fetch origin/main обоих writers не выявил новых commits Mac,
дерево чистое. Корневая причина: Windows записывает mtime по системному таймеру
с шагом ~15.6 мс, поэтому метка файла, созданного в том же тике, отстаёт от
`Date.now()` на десятки миллисекунд (измерено: 400 замеров, 212 отрицательных,
минимум −9.787 мс). Допуск свежести 1 мс в `src/macos/evidence-verifier.ts`
давал ложный `MAC_EVIDENCE_FILE_STALE_OR_FUTURE` в 3 тестах macOS evidence.

Правка: константа `FRESHNESS_MARGIN_MS = 1000` в `fresh()`; значение одинаково
для Windows и macOS, чтобы вердикт по общему evidence совпадал на обеих
платформах. Окно запуска 24 ч и отклонение часов и больше по-прежнему
отклоняются. Callers (`src/scenarios/ms-macos-save-restart.ts`,
`src/fixtures/macos-gui-fixtures.ts`, `scripts/audit-mac-evidence.ts`,
`src/macos/evidence-writer.ts`) не менялись; product payload не трогался.

Windows10.0.26220/Node22.22.0/Playwright1.61.0: полный unit1189PASS/5SKIP/
0FAIL, 1.5m (до правки падали PowerPoint/Excel phase snapshots и R7 artifact
index); целевой файл 5 повторов подряд — 31PASS/3SKIP каждый; детерминированная
проверка допуска: лаг 500 мс ACCEPTED, лаг 5 с и 1 ч REJECTED; lint/typecheck
exit0; codemap перегенерирована собственным генератором. Native Windows hosts,
GUI, установка, Mac runtime, remote CI и product payload NOT_RUN; SKIP не PASS.

Следующее: release regression 28554 на Windows с физическим payload и
сравнением с опубликованным baseline.

## Windows21.10: внедрены классификация и первый физический этап

База main a50d378; учтён актуальный origin/main обоих writers. Классифицированы
все1513исходных узла/261TSspec:1091framework/422product. Immutable baseline
сохраняет ID/project/titlePath. Реестр строгий, с отдельными layer/platform/
host/component/lifecycle/evidence, explicit physical aliases и native opt-in.
Перенесены233файла в layer/shared/windows/macos; старые CLI/spec entries
совместимы. 28mixed/dynamic остаются классифицированы и исполняются по старым
путям: точный список `configs/test-migration-deferred.json`.

Default npm test и CI — framework; test:legacy сохраняет прежний общий вход,
именованные CLI/locks/ownership/dependent order сохранены. Ранний Node guard,
очищенная env, offline synthetic browser, UUID evidence, точные selected IDs;
SKIP/expected failure/missing report не PASS. Resolver/Mac candidate/own map
читают physical body; typed scope защищает тела, а не только wrappers.
Удалены7legacy Sync identities/11calls генератора; baseline84/84 без новых
исключений. [Реализация, команды, context_gate_v1 и ограничения](docs/test-architecture-migration.md).

Windows10.0.26220/Node22.22.0/Playwright1.61.0: финальный framework1174/1174PASS,
196.761s с collection; legacy unit1166PASS/5SKIP,152.756s. Эти два прогона
выполнены параллельно по4workers с отдельными данными/отчётами; ускорение
не выводится из разных profiles/load. Полная collection1604узла сохраняет
все1513исходных ID, дополнительно91framework control. Focused86×2=172PASS
25.6s, lock18PASS4.0s и actual temp race100PASS41.6s; lint/typecheck PASS.
15source-readerFAIL исправлены без изменения ожиданий/coverageJSON; затем
отдельная Windows release EPERM race исправлена узко, owner/token/stale
сохранены. Evidence `artifacts/architecture-migration-20261021/`, финальный
framework receipt `artifacts/architecture-regression/8bdabab4-3911-4a97-8e7b-7c327140e32c`.
Реализация опубликована в main: `3ce4631`; control-plane `8ed13bf`.
Обе собственные карты сгенерированы и проверены. Pre-commit/post-task hooks
PASS: после штатной индексации все5индексов и поиск готовы (232мс), watchers
активны. Initial INDEX_NOT_READY устранён ожиданием, без отключения проверок.
Ожидаемые WARN: pinned HEAD неизменённых product source feeds.

Native Windows hosts, установка, Mac runtime и удалённый CI NOT_RUN.
Продуктовый вердикт этими selfchecks не менялся. Следующий физический batch:
разделять28mixed/dynamic bodies с сохранением IDs и полным collection audit;
новые selfchecks пока legacy, baseline не расширять задним числом.

## Windows21.10: исследовано разделение слоёв и Windows/macOS

По запросу пользователя изучен GitLab slider-autotests32/main a81c53ca:
framework_tests/product tests, отдельные pyramid/lifecycle/component registries,
default self-check и fail-closed collection/isolation. [Сравнение, evidence,
целевая структура и план](docs/test-architecture-plan.md).
Цель: независимые suite/primary layer/platform/host/component/lifecycle и
evidence boundary; общие сценарии/oracles не дублировать по ОС. Обнаружены
смешения: unit выполняет настоящий core UserInfo; webview объединяет mock и
bootstrap с mock bridge; установленный renderer integration не native E2E.
Mac type-only imports общих типов из Windows требуют shared contracts,
но не доказывают выполнение Windows backend на Mac.

Это проект миграции, не реализованный registry/перенос файлов. Селекторы,
runtime/CI и tests не менялись; прежний unit PASS не переименован в framework
self-check PASS. Новые runtime проверки NOT_RUN. Следующее: collect inventory
по узлам и audit классификации, registry/resolver с negative controls,
потом поэтапный old→new ID mapping и перенос с сохранением async guards/locks.
Две составные percent sessions остаются прежним незавершённым async блоком.
Проверка неизменённой unit collection:1080узлов/99файлов (--list), не runtime
PASS и не полный inventory остальных Playwright projects.

## Windows21.10: простые percent CLI завершены

База FW e72a901/CP9ef76bb, fetch не обнаружил новых commits Mac. Перенесены
оставшиеся9простых percent CLI: formulas/invalid-key/opened-workbook/visual/
xlsx-color-hash/xlsx-format-matrix/xlsx-formulas/xlsx-local-link/xlsx-path-change.
Только enterprise-session и license-expiry-session сохраняют Sync-вызовы среди
percent CLI; это составные сценарии, не простые wrappers. Shared helper/locks
и ordered regression неизменны. Args/workers/cwd/env/exit и --missing сохранены.
Typed scope30CLI (29percent+regression)+fastCLI+src/config+async unit;
baseline91identities/95calls — удалены ровно9ключей, без новых исключений.

Windows10.0.26220/Node22.22.0/Playwright1.61.0: CLI114PASS39.3s;
focused154×2:304PASS/4POSIXSKIP1.5m; полный unit1080:1075PASS/5SKIP1.5m;
полный lint/typecheck PASS. SKIP не PASS. [context_gate_v1/матрица/границы](docs/async-cli-batch5.md).
Evidence artifacts/async-percent-final-20261021/{focused,repeat,unit,lint,typecheck}.log.
Реальными Node stubs проверены6env collisions, inherited роли, literal argv,
cwd realpath, visual duplicate/ignored flags, ENOENT и MODULE_NOT_FOUND отдельно.
xlsx-formulas сохраняет прежние локальные process.env присваивания; launch
error теперь диагностируется helper. Native Windows/Mac/GUI/установка/Bitrix
NOT_RUN, product speedup не измерялся. Следующее: исследовать две составные
sessions/ordered multi-spec с сохранением locks; Atomics требует predicate/
deadline, process-tree cancellation остаётся неквалифицированным.

## Windows21.10: следующий lifecycle batch5

База FW3f4f015/CP3e8337c; fetch обоих main до работы и перед фиксацией не
обнаружил новых commits Mac. Перенесены percent-close-without-save/data-undo-
redo/crash-recovery/free-watermark/xlsx-break-restore на общий runSubprocess.
Сохранены selectors, порядок args, workers1 у первых4, special close env,
роль/env/cwd, exit0/7/null1. Shared locks/ordered regression/helper не менялись.
Typed scope21CLI (20percent+regression), fastCLI, src/config, async unit;
baseline100identities/104calls — удалены ровно5записей, новых исключений нет.

Windows10.0.26220/Node22.22.0/Playwright1.61.0: CLI55PASS18.0s;
focused95×2:186PASS/4POSIXSKIP1.1m; полный unit1021:1016PASS/5SKIP1.5m;
полный lint/typecheck PASS. SKIP не PASS. Логи в
artifacts/async-lifecycle-batch-20261021/{focused,repeat,unit,lint,typecheck}.log.
[context_gate_v1, матрица и ограничения](docs/async-cli-batch4.md).
При spawn rejection первые4CLI теперь печатают ошибку helper (раньше только
exit1); обычные streams сохранены. Native Windows/Mac/GUI/установка/Bitrix
NOT_RUN. Process-tree cancellation и Atomics wrappers не квалифицированы.
Следующий batch: оставшиеся простые percent wrappers, затем ordered multi-spec
только с сохранением locks/ресурсных predicates. Mac-секции ниже сохранены.

## Windows21.10: async batch6 и квалификация guards

База main03fb189; source feeds и native builds не менялись. Windows10.0.26220,
Node22.22.0, Playwright1.61.0. Перенесены percent-core/label-format/label-layout/
scale-range/xlsx-lifecycle и ordered run-r7-regression на общий runSubprocess.
FREE→ENTERPRISE, spec/env/exit/fail-stop и enterprise lock сохранены; timeout
native trees не добавлен. Typed scope: src/config, async unit, fastCLI,
15percentCLI+regression. Legacy baseline105identities/109calls (минус6).
CRLF hash нормализован в LF с negative controls без обновления baseline.
Локальные Python runtime/сохранённая копия исключены из lint точными путями.

24новых CLI controls PASS18.6s; финальный focused64×2:124PASS/4POSIXSKIP1.3m;
полный unit990:985PASS/5SKIP1.7m; полный lint/typecheck PASS. SKIP не PASS.
Команды и границы: [async guards](docs/async-safety-guards.md).
Логи artifacts/async-windows-batch-20261021/{unit,repeat,lint,typecheck}.log.
Улучшены pre-abort marker positive control и fast-runner ENOENT/siblings/progress.
GUI/установка/реальные native spec routes/Mac нового batch NOT_RUN.
Process-tree cleanup не квалифицирован; Atomics wrappers отложены до observable
resource-release predicate/deadline. Ускорение продуктового регресса не измерено.
Следующее: новые простые wrappers, затем ordered multi-spec; сохранять общий
фокус/лицензии/документы последовательно. Mac-секции ниже сохранены.

## Mac21.10: async guards и следующие5CLI

Второй batch: percent-external-legend/annotation-lines/annotation-edit/
annotation-delete/gap-connector переведены на runSubprocess. Всего10wrappers;
без изменения specs/env, stdout/stderr и exit0/7 проверены безопасным Node stub.
Typed ESLint guards в src/config,10CLI,fastCLI и async unit: потерянный Promise,
void Promise, async forEach/void callback, ложный await. AST no-blocking-io
во всех src/scripts TS; exact call hash+count legacy baseline111identities/
115calls, новые/изменённые/дублированные вызовы не разрешены автоматически.
[Scope/границы/команды](docs/async-safety-guards.md).
Mac:37focused×2=74PASS12.9s; полный unit963/963PASS22.0s; полный lint и
 typecheck PASS. Логи artifacts/async-guards-review/{unit,repeat,lint}.log.
14новых guard tests используют реальный ESLint API, snippets не исполняются.
GUI/установка не возобновлялись; native Windows и реальные wrappers NOT_RUN.
Следующее: расширять typed scope проверенными батчами, снимать baseline после
миграции, отдельно квалифицировать process-tree cancellation/headless editor.

## Mac21.10: async subprocess,5CLI и live progress

Общий runSubprocess: shell:false, literal args, копия env, ограниченный UTF8
stdout/stderr, output observer, close barrier; optional abort/timeout с ожиданием
прямого child. Process-tree cleanup НЕ обещается; native wrappers timeout не
включают. Перенесены percent-grid/axis-visibility/legend/legend-item/data-table.
Fast-runner переиспользует helper; печатает group/output events до allSettled,
пишет progress.ndjson, ошибка progress даёт общий exit1. [Контракт](docs/fast-regression.md).
Mac unit949/949PASS11.5s; пилотные23tests×3=69PASS6.1s; typecheck/scoped lint PASS.
Evidence artifacts/async-pilot-review/unit.log и repeat.log. Первоначальные
ошибки новых test oracle (Mac realpath) и negative-test race исправлены;
production GUI не запускался. Пять wrappers проверены literal Node stub CLI,
не установленным Р7. Native Windows NOT_RUN, GUI/установка на паузе.
Следующее: typed async guards, перенос следующих wrappers, квалификация отмены
дерева отдельно от прямого PID; реальный headless editor остаётся отдельным блоком.

## Windows: общий lifecycle и продолжение ретеста —20.10.2026

Новый runOwnedWindowsHost/CLI + createSkyHostUi: finally, family lease/quarantine,
own document, PID/exe/start/HWND, один штатный AltF4 и ожидание завершения.
Borrowed процессы не закрываются, forced kill отсутствует; body/cleanup errors
сохраняются. [Команды и ограничения](docs/owned-windows-host.md).
Native `artifacts/owned-host-shutdown-v5-20261020/summary.json`:8/8PASS — Excel,
PowerPoint, Р7 Презентации/Таблицы после success и намеренной body error.
Own PID и вся exact executable family отсутствуют, launcher exit подтверждён.
Scope OWNED_HOST_SHUTDOWN_ONLY на неизменённых own документах, не release PASS.
После native proof усилен family wait в caller:2targetedunit PASS,22owned/Skyunit
PASS всего. Legacy R7Application.close остаётся taskkill; старые callers не
мигрированы массово, смешанные запуски требуют координации разных locks.
Prompt автоматически не подтверждается. Sky await обязателен в active NodeRepl.

Исправленные harness ошибки: PP /n создавал blank; CIM обрезает100ns tick,
HWND identity сравнивает start с точностью1us; уходящий HWND после AltF4 не
отменяет OS exit proof. Quarantine после подтверждённого OS/Sky zero сохранены
в artifacts, не удалялись вслепую.
Fast UUIDead80d74-39c0-4a0c-9eeb-af6874ef1fc4:46.025s,
927unitPASS/3SKIP;15contractsPASS;2webviewPASS/1SKIP, PARTIAL_SKIP.
3Mac filesystem boundaries и real editor bootstrap NOT_RUN. Verifier-only
fixtures отделены от producer, времена явные. Producer/verifier не менялись;
Windows NTFS mtime до14ms впереди Date.now остаётся freshness TESTABILITY_GAP,
хотя explicit producer tests этот прогон PASS. Typecheck/scoped lint PASS;
новые22unit отдельно от полного927.

Ретест продолжен: Р7 Презентации rc.3 CF-AVERAGE-INCLUSIVE-001 FAIL:
index7/среднее5 остаётся #123456 вместо #FF0000 доSave и послеfullrestart.
Below/above controls PASS; sourceSHA/direct model/table/render/independent paint
control квалифицированы, source unchanged/settings restored/cleanup без ошибки.
Evidence `artifacts/four-host-cf-slide-v6-20261020`,29564→20764.
Import integration XlsxPreviewDriver; native picker NOT_RUN.
Р7 Презентации rc.3 CF-TOP-PERCENT-001 также FAIL послеSave/fullrestart:
index2/index9 остаются #123456 вместо красного в model/table/render;
paint/source/values/link guards PASS, settings restored/cleanup без ошибки.
Evidence artifacts/four-host-cf-slide-percent-v7-20261020,25648→7212.
Р7 cell reopening GAP: native doubleclick не открыл editor, guarded ribbon
открыл palette, Save запрещён. Не новый подтверждённый product bug.
Дальше: slide percent/manager, cell reopen и оставшийся4host ретест в новой
обвязке. Source c9cee597/21ec720, payload rc.3, mappingUNKNOWN.
Mac секции сохранены; Mac GUI на паузе. Отчёт сначала пользователю, Bitrix не трогали.

Manager slide pilotv8: INCONCLUSIVE/NO_PUBLIC_ROUTE, toolbar условного
форматирования отключён source showtoolbar:false; прежний selector отсутствует.
Это не новый product FAIL. Исправлены own-ID-before-manager и shortcut cleanup
при уже исходном stored flag. После отказа независимый read-only recovery PASS
26.8s: profile fromTable=true, как исходный trace, без setters/Save.
FW artifacts/cf-profile-recovery-20261020; отдельный recovery использует legacy
R7 close и не является новым graceful-close proof. Старый MS manager persistence
FAIL требует provenance review: сохранённые переходы есть, публичный UI route
UNKNOWN; не выдавать его за подтверждённый native E2E без старого журнала.

## Mac: физическая целостность evidence —20.10.2026

Общий async verifier читает фактические bytes/SHA256, проверяет case identity,
current-run time window, canonical private files и отсутствие links/FIFO.
Р-7 пишет pinned proofs native receipts, immutable document snapshots и
artifact index (включая PNG/custom JSON); teardown отклоняет подмену.
Office требует3phase proofs, exact before/after restart SHA и current file SHA;
вложенный _scope не oracle, CLI ожидает отдельный --scope.
[Контракт, лимиты и команды](docs/dev_guide/mac-evidence-integrity.md).
Новых32unit; полный Mac874/874 PASS (11.2s), typecheck/scoped lint PASS.
Windows warning unit исправлен только в test paths. Native Windows NOT_RUN;
GUI/установка/предрелизные прогоны Mac на паузе, release verdict не менялся.

## Mac: изоляция данных/evidence и GUI lane —20.10.2026

Native Р-7 и candidates получили auto-fixture с уникальным workspace каждого
case/retry/repeat. Общая per-user GUI lease охватывает restart/teardown;
FIFO внутри процесса, явный конфликт между процессами. Save/close упорядочены;
ошибка cleanup оставляет quarantine. История native receipts не перезаписывается.
Office helper ждёт child close; receipt audit требует ожидаемый scope/binding.
[Контракт, команды и ограничения](docs/dev_guide/mac-scenario-isolation.md).
Unit824/824 PASS (12.5s), typecheck/scoped lint PASS; collection336/336 в131файле
(COLLECTION_ONLY). GUI/установка/предрелизные прогоны НЕ запускались.
Office native qualification остаётся TESTABILITY_GAP; Windows native NOT_RUN.
Объединены Windows6a3524b/6a95bcd: CF capture/readiness и POSIX transformer fix
сохранены. Карта после объединения:20узлов/37рёбер/40flows.
## Windows: ретест rc.3 —20.10.2026

Объединён Mac1e34ead (физические evidence proofs), обе платформенные секции и
генератор сохранены. Windows merged regression877PASS/3SKIP1min; skips —
Mac symlink/FIFO boundaries, не GUI. Typecheck/scoped lint PASS. Лог:
artifacts/retest-r7-text-20261020-v10/full-unit-merged-mac-evidence.log.
Последний post-hook после изменения docs снова INDEX_NOT_READY во время
штатного incremental; предыдущий270msPASS остаётся отдельным checkpoint.

TEXT report-proxy v10 Р-7 rc.3 PASS1.2min: Arial20/18/20/20→все20,
четыре строки296/eg/wegi/gi, no clipping, reopening/Save/fullrestart exact.
Высота116.6875px; размеры оригинального примера UNKNOWN. MS native NOT_RUN.
Evidence artifacts/retest-r7-text-20261020-v10. Дополнительная matrix и
native Enter v3 подтверждают TEXT-NEWLINE-001 FAIL Р-7 rc.3: hidden-value
custom text получает два переноса в rich parts после commit/reopen, plain
after неизменен. Height63.34375→76.671875px, clipped[]. MS/Save/restart
этого дефекта NOT_RUN; исходный report-proxy PASS не отменён.
Evidence artifacts/retest-r7-text-enter-20261020-v3. Matrix hold1046ms и
Enter v2 hold940ms — TEST_PRECONDITION; Enter v1 без CR — ошибка input helper.
Post-hook повторно PASS:5индексов/watchers и поиск270ms. Старый indexing gap
ниже устранён. Stateful selection/async mouse input:9focused unit PASS2.2s,
typecheck/scoped lint PASS. Полный848/848 unit PASS1min после stateful input,
дополнительный Enter helper10focused unit PASS; полный предшествует Enter helper.

MS editor12.0.0-rc.3/DLL12.0.0.0, Р-7 plugin12.0.0-rc.3 установлены.
PowerPoint/Excel CF-SCALE-ANCHORS-001 FAIL: после native Refresh/Save цвета
корректны с оговоркой1LSB; full restart/Edit теряет anchors в расчёте, хотя
они сохранены в link. Own document/process/FileInfo подтверждены.
Evidence artifacts/retest-ms-20261020, source/runtime разбор в control-plane.
REFRESH-SAVE-001 Р-7 PASS integration/nativeRefresh/nativeSave/fullrestart;
OS picker NOT_ATTESTED. Формулы Р-7 v7 PASS1.3min: calc/raster/persistence,
trusted =SUM suggestions10 и Escape без изменения ячейки; RU hint/argument help
NOT_RUN. TEXT-height native opening пока gap.
Эти gap не подтверждают продуктовые дефекты.
Excel warning integration-v3 INCONCLUSIVE_NATIVE_ERROR: assertions прошли14.4s,
но Event14985 getContext undefined возник во время теста13:17:58; receipt13:18:03.
Общий PASS снят до clean repeat/native health guard. Проверены4cases, ACK/tab/Cancel;
SHA/full model неизменны, placement/save/restart NOT_RUN. Native lookup
42→43→42 отдельно квалифицирован. Новые scoped unit133/133 PASS12.4s.
Результаты807fullunit относятся к предыдущему опубликованному блоку.
Подробные команды: docs/ms-cf-typescript-migration.md.
Чистый warning integration-v5 Excel PASS28.9s с completion/native health guard;
старый getContext остаётся INCONCLUSIVE_NATIVE_ERROR lifecycle.
Evidence artifacts/retest-r7-hint-keyboard-20261020-v7 и
artifacts/retest-warning-20261020/integration-v5.
Сократ продолжает indexing context artifacts; post-hook INDEX_NOT_READY,
watchers включены. Следующие шаги: квалифицировать TEXT runtime,
дождаться индексов/gate. Mac origin/main e962b60 объединён, обе секции/карты
сохранены. После объединения842/842 unit PASS58.1s, typecheck/scoped lint PASS.
Команда: npx playwright test --project=unit --workers=4 --reporter=dot;
лог artifacts/retest-ms-20261020/full-unit-merged-warning-hint.log.

## Mac: асинхронные зависимости сценариев — 20.10.2026

Общие ZIP/PNG helpers, XLSX/PPTX сценарии и Git/source preflight переведены
на async/await. Callers обновлены; добавлена статическая защита цепочки Mac
и unit ZIP/Git. Полный unit:796/796 PASS (10.0s), typecheck/scoped lint PASS.
[Границы, context gate и команды](docs/async-mac-dependencies.md).
Windows native NOT_RUN; Mac GUI/установка/предрелизные прогоны на паузе.

## Mac: асинхронный общий run lock — 20.10.2026

Общий license/application lock переведён на fs/promises; Windows/Mac adapters
и11 runners ожидают acquire/release. Вместо exit-hook — try/finally, exitCode.
UUID token и mutation guard защищают конкуренцию/stale recovery. Повреждённый
lock/неизвестный guard остаётся fail-closed. Это локальный lock, не key ledger.
[Контракт, команды и ограничения](docs/async-run-lock.md).
Целевые89 unit PASS; расширенный lock/caller15 PASS; typecheck PASS.
Полный unit regression:792/792 PASS (11.4s), typecheck/scoped lint PASS.
Нативный Windows run NOT_RUN.
Mac GUI/установка/предрелизные прогоны остаются на паузе.

## Mac: асинхронный TypeScript — 20.10.2026

Два Mac Office Save/restart сценария перенесены в
`src/scenarios/ms-macos-save-restart.ts`; CLI —
`scripts/audit-ms-macos-save-restart.ts`. Python сохранён в
`scripts/macos/office/` как технический ctypes/OOXML helper, вызываемый через
асинхронный spawn. Прежние Mac Python scenario/test entrypoints удалены.
Windows CF слой другого писателя сохранён без изменений.
Установка, Office GUI и Р-7 прогоны не запускались: пауза сохраняется.
Аудит receipts не является E2E; native qualification — TESTABILITY_GAP.
[Команды и границы](tests/ms-office-macos-python/README.md).


---

# MS Office Mac: Python-сценарии Save/restart —15.10.2026

По новому поручению проверен локальный PoC10.1.0.1 (не vendor release).
PowerPoint subset PASS123/377 после новогоPID86653, затем124/378Save.
Excel subset FAIL:135/389 в editor, после Save/restart79183→89118 старые87/341,
растянутое изображение, Edit не открыл модель; причинаUNKNOWN. XLSX сохранена.
Два12-шаговых Python-сценария и8unitguards добавлены в
[tests/ms-office-macos-python](tests/ms-office-macos-python/README.md).
Receipt audit: PowerPoint NOT_TESTED расширенных disk/geometry gates,
Excel FAIL. GUI был CUA; Python GUI adapter TESTABILITY_GAP, не готовый E2E.
Все дальнейшие Mac проверки оформлять Python по прямому указанию пользователя;
прежние TS tests не удалять. Р-7 остаётся остановлен, прежние IN_PROGRESS ниже
исторические и не являются разрешением запуска. Общий Mac MS релиз не принят.

---

# Mac: корпус53 и продолжение предрелизного прогона —15.10.2026

Самостоятельный Mac plugin11.0.1: NOT_READY. Новый подтверждённый дефект
MAC-R7-CONVERSION-SAVE-001: converter создал53hostOLE, данные совпали53/53,
но toolbarSave и host File→Save disabled, файл остаётся безOLE.
Все53 конвертированных диаграммы открылись в редакторе;49strictmatch,
4Gantt отличаются layout-полями. AspectRatio квалифицируется прежним допуском;
измеренный labelWidth delta0.00448 превышает5e-5 и остаётся отдельным исследованием.
Повторная конвертация:53OLE, полные hosthashes не меняются, дубликатов нет.
OriginalSHA неизменен, cleanupPASS. Disk/restart corpus BLOCKED_BY_PRODUCT_BUG.

Добавлены2 Mac corpus E2E,14pureguards, native Save focus/host fallback,
общий optionalnativeDocumentSave для внутренних driver вызовов и явный
--recover-owned-hangs с24ownershipguards.630/630unitPASS45.3s,
TypeScript/scopedlintPASS. Windows SDK Save сохраняет прежний путь.
Default336 publishedaudit:28RAW_PASSED/27RAW_FAILED/4SKIPPED/277NOT_RUN.
Rawfailure не равен продуктовому дефекту; серия продолжится после квалификации
MacSave. MS Office на этом Mac по указанию пользователя ждёт исправленный пакет.
Подробности — [Mac guide](docs/dev_guide/r7-macos-automation.md) и отдельный
отчёт control-plane. Ранее подтверждённый formula-display дефект остаётся открыт.

---

# Mac: оставшиеся308 — IN_PROGRESS, 15.10.2026

Resume проверяет sourceSHA/collection336, выбирает точный caseID и выполняет
один случай на группу. Прежние результаты сохраняются через цепочку audit.
Native left-select→RMB + readiness квалифицирован:100percent level arrow PASS,
3.2min, включая Cancel/create/caption/Save/restart. First RMB без preselection
не аттестован этим PASS. Mac XLSX host/backend и native Save исправлены;
их широкий runtime ещё идёт.566/566 unit PASS, typecheck/lint PASS.
Серия remaining-308-20261015-v3-console.log — выполняется; промежуточный результат
не равен полному regression. Отдельный Mac verdict остаётся NOT_READY.

---

# Mac checkpoint — 15.10.2026

Р-7 plugin11.0.1: NOT_READY, MAC-R7-FORMULA-DISPLAY-001. Собственные5formula
FAIL; усиленный keyboard-seed повтор arithmetic/zero:2FAIL/51.7s, оба после
native Save/OLE/newPID/reopen показывают прежнее1 вместо8/0.
Серия336:17RAW_PASSED/8RAW_FAILED/3SKIPPED/308NOT_RUN,27групп; не полная приёмка.
Два ключа реально использованы через общий ledger;300/31/269. Последний
независимый role probe FREE, без activation/deactivation. Cleanup assertion
пока требует квалификации выбора iframe, не объявлен продуктовым дефектом.
MS Office ожидает исправленный пакет. Полный отчёт — в control-plane.

---

# Mac Р-7: независимые формулы и startup — 15.10.2026

Новые Mac cases: zero/negative/decimal, итого5formula tests. Actual5FAIL/0skipped,
255.5s: верные8/20/−2/1.5 сохраняются в OLE и после нового процесса, но display
остаётся прежним1/2. Для0 displayFAILпослеEnter; save/OLEgate не завершён,
причина UNKNOWN. Native Save, f(x), raster literal controls и оба model в receipts;
cleanup5/5 штатный. CP хранит MAC-R7-FORMULA-DISPLAY-001 и verdict NOT_READY.

MacCase по умолчанию strict. Только явный formula opt-in квалифицирует пустые
category formula slots в точный null-list;13unitguards не скрывают потерю
данных/формул/подписей/datasetLabels. Late registration обрабатывается в startup
deadline своим Swift helper, без forcekill. Общий unit521/521PASS29s,
typecheck/scopedlintPASS. Windows sources/specs не менялись.

Полный default336 снова запущен через --isolate-specs;131группа, отдельные
JSON/guards. Пока IN_PROGRESS, частичные cases не дают релизного PASS.
Лицензионные ключи в этих сценариях не используются. MS Office ждёт новый пакет.

---

## Общая выдача тестовых лицензий — 15.10.2026

EnterpriseKeyPool по умолчанию резервирует ключ в общем Git ledger до активации.
SharedKeyLedger: commit-tree/nonforce push CAS main, UUID retry, permanent reservation,
fail-closed remote/schema, ownership/idempotent markUsed. Начальный ledger29used.
[Запуск Windows/Mac и ограничения](fixtures/licenses/README.md).
Код Mac лицензирования должен использовать этот API; старые XLSX-only клиенты остановить.
Реальные ключи в unit не расходовались; GUI активация Mac в этом этапе NOT_RUN.
Проверки pool6PASS, map2PASS, typecheck/lint PASS; GitLab status300/29/271.
Финальный post-task FAIL: SocratiCode search timeout, инфраструктурный gate не закрыт.

# Mac: восстановление MS Office и предрелизный checkpoint — 15.10.2026

MS pkg10.1.0 из28554 повторно установлен успешно в12:20:58 после временного
FDA только системному Installer; разрешение отозвано macOS после завершения.
Первый Code112 зависел от доступа к контейнеру Office. Исходный сервер остаётся
SIGTRAP/V8; диагностическая копия с согласованными entitlements работает.
Оригинальный binary не изменён; runtime помечен DIAGNOSTIC_SERVICE, не release PASS.

Microsoft validator3.0.1 подтвердил empty AppDomains исходного manifest.
Из12 объявленных ресурсов11 доступны с TLS0, controls.html отсутствует/404.
PowerPoint/Excel16.114 показывают disabled надстройку: Office E2E
BLOCKED_ADDIN_STARTUP. Отдельный вердикт хранится в control-plane:
`docs/slider-diagram-autotests/ms-office-macos-recovery-verdict-2026-10-15.md`.
Новый scripts/macos/probe-ms-service.py не управляет процессами/защитой.
Mac Python suite17/17 PASS; после интеграции ledger TS unit508/508 PASS10.4s,
typecheck и scoped lint PASS.

Общие правила6b84bff/71c90f1 прочитаны; default SharedKeyLedger проверен на Mac:
remote status300/29/271, acquire не выполнялся. Шесть pool/ledger unit PASS11.5s
на искусственных fixtures. Старые XLSX-only клиенты для реальных прогонов не
запускаются. Windows и Mac runtime вердикты остаются раздельными.

Ранее Mac:20 типов roundtrip с квалификацией Gantt,6 input/fill/XLSX PASS;
131Windows spec/336cases требуют дальнейшего Mac review. Две большие candidate
серии прерваны из-за process conflicts, каскад не является product FAIL.
Добавлены isolate-specs, process guards и отдельные JSON/receipts для безопасного
продолжения. Два собственных formula-display cases воспроизвели stale1/2 при
вычисленном8/20; restart oracle отдельно остановлен на empty→null-list metadata.
Полный функциональный предрелизный scope НЕ закрыт. Следующий шаг — исправленный
vendor MS package и ретест без диагностической копии; R7 regression/лицензии
продолжать отдельной контролируемой сессией через общий ledger.

---

# Независимая Mac-проверка — актуализация 15.10.2026

Mac исследуется как самостоятельная платформа: собственные basis, модели,
oracles и verdict. Windows cases используются как кандидаты для применимости,
результаты и expected автоматически не наследуются.

Добавлен автоматический payload gate из Mac-вложений28554: Р-7 pkg11.0.1,
MS pkg10.1.0; 203/203 assets совпадают, shared service — MS-вариант. Installer
не запускался. Save переведён с host seam на настоящее меню Mac «Файл → Сохранить».
Независимый disk/restart/reopen прошёл:26.4s и22.8s, два повтора одного сценария.
Native data-entry и Cmd+S не аттестованы. Даты/числовые форматы, XLSX, шрифты,
роли и PowerPoint требуют отдельного Mac исследования и пока NOT_TESTED.
Подробности и воспроизводимые команды — [Mac guide](docs/dev_guide/r7-macos-automation.md).

---

# macOS автоматизация — 15.10.2026

Текущая цель этого Mac — писать исполняемые автотесты тех же пользовательских
проверок Slider Diagram, которые выполняются на Windows. Ручные действия —
исследование/диагностика, не итог задачи. Исторические Windows результаты ниже
не объявляются результатами Mac.

Добавлены MacR7Application, native helper кнопки «Продолжить» и штатного quit,
проект Playwright r7-macos и bar-persistence integration. Первый реальный прогон
1 PASS за25.3s: изменение данных → Save → exact OLE → полный restart → reopen.
Runtime unit 226/226 PASS. Полный unit baseline после подготовки source feeds: 480/480 PASS; общий Windows regression ещё не перенесён.

[Запуск, research, ограничения и результаты](docs/dev_guide/r7-macos-automation.md).
Следующий этап: native data-entry/Save, затем перенос data/formula/XLSX/refresh
сценариев; сохранять явное различие integration и native E2E. Windows код не
переписывался, кроме платформонезависимого разбора Windows executable paths.

---

# Передача Slider Diagram QA — 14.10.2026

## Текущий ретест

Основная28554, Windows Р‑7. Пакет12.0.0-rc.1 установлен, host2025.4.1.1604.
Core36c00b5c / desktop2855c837; точная привязка payload→commit UNKNOWN.
[Подробные результаты](../slider-charts-control-plane/docs/slider-diagram-autotests/release-28554-retest-2026-10-14.md).
Девять прежних багов CF-001/002/003, BAR-024/031, DATE-001/002, LINE-002,
GANTT-001 — PASS. DEV-01/04/05/06/07 PASS в согласованном объёме;
DEV-02 cell и DEV-03 первичное исправление толщины PASS. CF серия20/20 PASS;
Excel1900/1904 даты/время PASS; native cancel кнопка/Esc и interaction PASS.

Новый REFRESH-SAVE-001 подтверждён вручную: native ribbon в презентации
обновляет SDK11/21/31, но modified=false, CtrlS оставляет на диске10/20/30.
Обычное добавление слайда включает dirty; следующий Save записывает11/21/31.
[Локальный баг-репорт](../slider-charts-control-plane/docs/slider-diagram-autotests/BUG-R7-REFRESH-SAVE-001-ribbon-update-not-dirty.md).
Никаких сообщений в Bitrix. Предупреждение регистрации Р‑7 пользователь разрешил
закрыть ОК и продолжить; причинность по Save не приписывается ему.

TEXT-HEIGHT-001: Никита1043494/14.10 16:02, screenshot296/eg/wegi/gi с подложкой.
[Исследование](../slider-charts-control-plane/docs/slider-diagram-autotests/multiline-label-editor-height-research-2026-10-14.md).
TEXT-HEIGHT-001 подтверждён отдельно вручную: три native Enter, literal296/eg/wegi/gi,
mixed20/18 и унификация20 дают дополнительные пустые строки; plain6/rich8,
затем rich6 вместо4. HTML leading1, rich canvas1.2; exact SDK=disk после Save.
[Баг-репорт](../slider-charts-control-plane/docs/slider-diagram-autotests/BUG-TEXT-HEIGHT-001-multiline-label-editor-height.md).
Пять native сценариев подготовлены; полная GUI-квалификация не пройдена.
Новый integration spec квалифицирован: plain4 PASS, richuniform4/richmixed4
FAIL по real raster gap32.0194 vs DOM26.6719CSSpx, tolerance1. Source1/1.2
подтверждён независимо от пустых строк. Primary layer INTEGRATION, opening API
не считается E2E. Generated JS обоих spec2PASS, typecheck/scoped lint PASS.
Прежние остановки before text editor — неверное hostOLE expectation и отсутствие
native hover; их нельзя выдавать за дефект высоты. Видимость/история оформления
и равенство WYSIWYG межстрочной геометрии — разные части покрытия.
Uniform1791974152649: fresh visibility/size PASS, затем reopening precondition
FAIL; hitbox меняется между trusted mouse down/up, причинность UNKNOWN.
Existing partial control1791973563360 открыл редактор и оформил одну букву,
но перестал отвечать CDP при drag выделения; это не результат height проверки.

Текущие технические проверки: typecheck/scoped lint PASS, syntax2 и map2 PASS,
pre-commit exit0. Post-task FAIL: повторился SocratiCode search timeout.
Продуктовый TEXT verdict получен, полное закрытие технических gates не заявлено;
повторный Ollama restart не выполнялся. Watchers остаются активны.

Предыдущий этап: framework unit463 PASS, typecheck/scoped lint PASS; после обновления карт
map checks2 и generated evaluate parse1 PASS. Прежний search timeout снят
штатным перезапуском Ollama с разрешения пользователя14.10 в17:55+07:
ручной Quit, отсутствие старых процессов, запуск той же программы агентом.
Direct search PASS700мс; финальные pre-commit/post-task exit0, поиск186мс,
все пять индексов готовы. Прежний WARN incremental снят финальным gate.
Watchers/MCP/Docker/конфиги не менялись. WARN detached HEAD относятся к чистым
product feeds; dirty WARN — к подготовленным изменениям этого QA commit.

Основные изменения: CF interior/canvas reference и public panel lifecycle;
native cell geometry; actual native Save diagnostics + actual-import durability;
Excel1900 spec; уникальный title blank fixtures; multiline-label spec и JS parse gate.
Тесты продукта не менялись; source feeds только для чтения. Свежие ignored evidence:
artifacts/release-28554-retest-20261014. Логи/скриншоты/MSI не коммитить.

Далее: ретест TEXT после исправления и завершение native-квалификации.
Новый integration контроль геометрии отделяется от публичного открытия.
Typecheck/lint/unit и карта проверяются для текущего diff; работа ведётся в main.
Конвертер закрыт пользовательской ручной приёмкой; дополнительный Save smoke
пока INCONCLUSIVE. Полный релиз не объявлять принятым при REFRESH-SAVE-001.

## Исторический срез 09.10.2026
Навигация: [правила](AGENTS.md), [документация](docs/README.md),
[карта](docs/codemap/codemap.html),
[полный статус управляющего проекта](../slider-charts-control-plane/PROJECT_STATUS.md).

## Цель и текущий результат

Релиз 28554 «Диаграммы. Релиз 12.0.0», Р‑7 Windows. Все семь первичных
замечаний разработчиков проверены: **5 FAIL / 2 PASS**. Дополнительный
DEV-02 editor-control также завершён PASS с save/restart; подробности и команды в
[описании новых проверок](docs/release-28554-developer-comments-checks.md).
[Фактическое выполнение](../slider-charts-control-plane/docs/slider-diagram-autotests/developer-comments-execution-2026-10-09.md).

Девять прежних неисправностей повторно подтверждены: CF-001/002/003,
BAR-024/031, DATE-001/002, LINE-002, GANTT-001. CF-003 native модель достигла5,
таблица/диаграмма красные вместо зелёных; глобальная настройка восстановлена.
Конвертер закрыт ручной проверкой пользователя. Шрифты не обязательный FAIL
по принятому ответу разработчика. Установка только Mac, пользователь занимается
самостоятельно. В Bitrix не писать.
[34 карточки](../slider-charts-control-plane/docs/slider-diagram-autotests/release-28554-task-verdicts.md):
19 PASS / 7 FAIL / 6 N/A / 1 BLOCKED / 1 INCONCLUSIVE в принятом объёме.

DEV-01 и DEV-06 PASS; DEV-02/03/04/05/07 FAIL.
DEV-02: native лента и строка менеджера Таблиц сохраняют прежние 10/20/30
после обновления, точной записи на диск и restart. Editor-control PASS:
afterRefresh/noChange/restart 11/21/31, receipt 1791540858324 phase complete.
DEV-03: canonical default3, очистка A1:D2, ribbon restore — линия тонкая;
editor Save восстанавливает прежнюю толщину. Подтверждение raster при тех же
данных/границах. Дополнительный усиленный disk/restart gate INCONCLUSIVE,
новый баг сохранения не объявлен.
DEV-04: лишние dependency overlays после относительной/абсолютной формулы,
scalar PASS; числа и выражения корректно сохраняются/restart.
DEV-05: numeric/string CF operand смешиваются, D9 оригинала серый вместо
оранжевого Excel. DEV-07: x14 правило C4 теряется; synthetic forward/missing
прерывают загрузку последующих листов, backward/self/literal — контроли PASS.
DEV-06: четыре numeric/original-rules × первый/второй слайд прошли native open,
save/restart, 0 ошибок открытия/UI. Этот результат не исправляет цвет DEV-05.

## Basis и правила

Core 9d4c1204016dbae3cdc1c1fbd6e2cf1ee772d017, desktop
b3ad513d45a6eca8676d56affa06e5a3b46ea56a; SocratiCode source индексы/графы GREEN,
watchers активны. Р‑7 2025.4.1.1604 / plugin11.0.1; payload→source UNKNOWN.
Продуктовые исходники read-only/update-only. Writable проект ведётся в main,
без новых worktree/branch. Fixture API допустим только до baseline; проверяемые
refresh/save/keyboard действия native. Disk/restart требует exact полной OLE-модели.
GUI lane одна, GUI и unit последовательно. Только inherited Codex subagents;
внешние model API запрещены, OpenCode без прямого запроса не запускать.

## Основные изменённые файлы

- Два conditional CF specs: исправлены native geometry и idempotent setting.
- `tests/r7-desktop/developer-focus-formula-comments-release.spec.ts` — фокус/Alt,
  copy-paste relative/absolute/scalar, сохранение/restart.
- `tests/r7-desktop/developer-refresh-comments-release.spec.ts` — cell/slide,
  ribbon/manager/editor; точная очистка встроенной таблицы и толщина линии.
- `tests/r7-desktop/developer-cf-comments-release.spec.ts`,
  `developer-cf-fixtures.ts`, `developer-cf-two-slides.py` — typed operands,
  листы, x14, расположение первой/второй диаграммы, binary OLE preserved.
- `tests/unit/developer-cf-two-slides.test.py`,
  `developer-cf-evaluate-syntax.spec.ts` — сборщик и actual evaluate template.
- Документация новых проверок и собственная карта.

## Проверки, ограничения и неудачные подходы

Typecheck PASS; scoped lint `npm run lint -- --ignore-pattern 'artifacts/**'`
PASS. Raw lint упал только на двух generated TS ignored artifacts; рабочие
source/tests прошли указанную scoped проверку. Полный unit 461/461 PASS;
Python -B producer 4/4 PASS с ожидаемым duplicate-fixture warning; generated
syntax 4/4 PASS. PowerShell helper parse PASS, семь readonly Excel COM oracles
получены без изменения SHA исходников. CP codemap --check PASS; FW generated
14 nodes / 19 edges / 34 flows, две map unit проверки PASS. Hook PASS с ожидаемыми
WARN detached source HEAD и dirty рабочего дерева. Source SocratiCode GREEN;
FW embedding catch-up ещё active, полная индексация FW не заявляется.
Штатные watchers не останавливать. Git-фиксацию завершает основной агент.

Не повторять: fgColor-only DXF, выбор TD/getRange в placement canvas,
чтение plugin document до readiness, ожидание старой OLE-count вместо точной
записанной модели, selector презентационного OLE в Р‑7 Таблицах, клик пустого
центра thumbnails. Ошибки подготовки фиксируются отдельно. Console exception
без пользовательского расхождения не crash. Boolean/computed поддержка UNKNOWN.

Артефакты, fixtures, screenshots и traces остаются ignored. Не читать active
product .env и не включать секреты в изменения. Python unit запускать с -B.

## Следующие шаги

1. После исправленного установленного пакета уточнить version/hash/source mapping,
   выполнить delta/impact, focused bugs, соседние классы, границы/обратные
   переходы и save/restart.
2. Дополнительный DEV-03 полный disk/restart оставить INCONCLUSIVE до отдельной
   проверки; основной raster дефект подтверждён, новый баг сохранения не объявлен.
3. Получить клиентский test basis 28484 и отдельно проверить GUI heartbeat 28536;
   их BLOCKED/INCONCLUSIVE не закрыты текущим ретестом.

## Незакрытый инфраструктурный gate

После Git-фиксации два `post-task` получили `FAIL socraticode-ready`:
поисковый probe `codebase_search` не ответил за 60 секунд. Health/source status
доступны; catch-up FW/control-plane активен. Git/secret gates PASS.
Продуктовые сценарии выполнены, но весь этап по gates не объявлен успешным.
После catch-up проверить поиск и повторить hook, сохранив штатные watchers.
Подробности — в управляющем PROJECT_STATUS и отчёте выполнения.

Финальная проверка после подготовки source feeds: **480/480 unit PASS (8.3s)**; typecheck, scoped lint и git diff --check PASS. Второй реальный Mac integration **1 PASS (24.6s)**. PNG, PPTX, startup JSON и manifest сохраняются в ignored artifacts/r7-macos независимо от очистки Playwright report.

Финальная серия после исправления startup-race: **3/3 Mac integration PASS**, 22.5s / 21.6s / 21.7s. Каждый прогон выполнял два запуска с автоматическим «Продолжить», проверял disk/reopen и завершался успешным cleanup. Это три повтора одного сценария, а не три разных области покрытия.
## Windows 02.11.2026: блок 1 payload identity/source binding готов к приёмке, без commit

Реализован только разрешённый блок 1: общий `InstalledPayloadIdentity`, fail-closed
`PayloadBuildProvenance` binding, async CLI `npm run qa:payload:capture` и изолированные
framework/component-integration tests. Блоки qualification receipts/runners и file-oracles не
реализовывались. Реальный payload, GUI/native, приложения, installer, сеть, лицензии,
SharedKeyLedger и Bitrix не запускались; stage 3 runtime PASS не заявляется.

Trust model разделяет `OBSERVED_BYTES`, `DECLARED_METADATA` и `VERIFIED_BINDING`.
`CONFIRMED` требует отдельно закреплённый SHA-256 raw provenance bytes, ссылку anchor на origin
build evidence, точный target и полный набор установленных `plugin/core/service` с совпадающими
hashes. Production registry `configs/payload-build-trust.json` пуст, поэтому реальный запуск
остаётся `UNBOUND`. Положительный fixture доказывает только fixture anchor. Vendor host и hash
installer не подменяют identity/hash установленных product-компонентов. Подробности:
[payload-source-binding](docs/payload-source-binding.md).

TDD: первый targeted RED — отсутствовал `src/payload/payload-source-binding.js`; отдельные RED
подтвердили запрет secret-like CLI inputs и обязательный полный набор component kinds. Итоговый
targeted прогон: 10 PASS. Windows controls: traversal, missing/partial, junction, unknown fields,
неверные target/digest/sourceRef, untrusted/absent provenance и изменение файла во время чтения —
PASS. Фактические file-symlink controls macOS/Linux в Windows-сессии — `NOT_RUN`, не PASS.

Проверки: typecheck PASS; lint PASS; `qa:quality:changed` PASS (74 функции, CC>15 0, CRAP>10 0,
exact duplicates 0); default `npm run test:unit` без `--workers=1` — 1761 PASS, 5 SKIP за 5,5 мин;
platform-parity negative controls 19/19 PASS. После штатной пересборки semantic inputs revision
`platform-parity-v2-2ccb86fa0bd6`, manifest SHA256
`0357E0F964E4A79B8B867D3938FCA584CA81E3F484252C51B8B019FF3589DA10`;
`audit --check` FRESH/exit 0 и SHA до/после не изменился. `audit --completeness` ожидаемо
INCOMPLETE/exit 2: APPLICABILITY_PENDING 340, ORACLE_PENDING 340,
VARIANT_ORACLE_PENDING 308, MIGRATION_PENDING 340, OPEN_AXES_DECLARED 2; `APPLICABLE=0`.

Codemap штатно пересобран: 21 primary node, 54 edges, 46 flows; отдельный payload boundary,
CLI caller и переиспользуемый safe reader подтверждены тестом. Новые tests классифицированы в
строгом registry. Полный `test:architecture:inventory` остаётся
`NOT_PASS` из-за ранее committed (commit `220ac04`) неклассифицированного
`tests/unit/async-platform-parity-digest.spec.ts`; payload tests не были причиной ошибки, а
исправление прежней миграции не включалось в блок 1. Новых commit/push нет; checkpoint ожидает
вердикта пользователя.
# Mac — 04.12.2026: автоматизация запуска MS Office после обновления

- По требованию пользователя ручной запуск Slider Diagram после обновления
  заменён общим async-шагом `ensureMacOfficeAddin` для Excel/PowerPoint и CLI
  `scripts/prepare-ms-macos-addin.ts`; инструкция —
  [запуск после обновления](docs/ms-macos-addin-startup.md).
- Исправлена причина остановки адаптера: Office возвращает
  `AX_PRESS:-25200` для элемента Slider Diagram. Только при этой определённой
  ошибке применяется свежая геометрия элемента с прежними PID/document/focus
  guards и явным opt-in; неопределённая доставка не повторяется.
- macOS 27.2.1 / 26B131 arm64, Office 16.115.3: вход через список надстроек
  выполнен адаптером в Excel и PowerPoint; CLI дал `UI_READY` в обоих хостах.
  После штатного завершения своих процессов и повторного открытия собственных
  документов CLI прошёл `addin-entry` без ручного выбора в обоих хостах.
  Это подготовка UI, не loaded identity и не PASS карточки 29150.
- Проверки: 53 unit PASS, typecheck и scoped ESLint PASS,
  `qa:quality:changed` PASS (crapper/dryer; CRAP без coverage — n/a).
  Mutator не интегрирован, `NOT_RUN`. Windows/Р-7 этим блоком не проверялись.
- Полный `test:unit`: 1903 PASS, 5 SKIP, 2 FAIL в проверке
  `async-platform-parity-freshness` (reference mismatch и 10 missing вместо 2).
  На `git archive 87750fff` без правок этого блока тот же audit воспроизвёл
  `REFERENCE_MISMATCH`, `normalizedMissing: 8`; с двумя синтетическими
  вариантами тест ожидает 2, но получает 10. Полный набор не объявляется PASS.
  Параллельный целевой запуск также вызвал
  конфликт каталога trace; отдельные наборы повторяются последовательно.
- Кандидат 29150: Mac PKG #97960, SHA-256
  `8a49c12698d63d4d3e1128b930cece9373014edfad9ce932e3a642a887f8d820`;
  пользователь подтвердил успешную штатную установку. Совпали 221 публичный
  файл payload, без чтения cert/key. Receipt 12.0.0, server-version 12.0.3.
  Source↔PKG остаётся `UNKNOWN`; сценарии выгрузки диагностики продолжаются.
- Уточнение пользователя о Р-7: `.plugin` подключается в списке надстроек
  вручную после удаления старой версии из списка; не применять этот workflow
  к MS Office PKG и не подставлять его в карточки без Mac-кандидата.
