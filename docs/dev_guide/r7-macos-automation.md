# Автотесты Slider Diagram на macOS

Цель — перенести пользовательские проверки Windows на установленный Р-7 этого Mac.
Общий SliderDiagramDriver и OOXML inspector переиспользуются. Windows suites не меняются.

## Первый сценарий

`tests/r7-macos/bar-persistence.spec.ts`: исходные A=10/12, B=20/18;
изменение A=10/15, B=24/18; сохранение диаграммы и нативное меню Mac «Файл → Сохранить»;
проверка единственного bar OLE с literal expected; полный restart Р-7;
повторное открытие редактора и чтение тех же данных, совпадение модели на диске.
Изображение после restart прикладывается к Playwright report.

Это Mac integration: ввод таблицы использует исследованный Luckysheet API `setData`; Save презентации выполняется через нативное меню Mac, с подтверждением enabled и AXPress. Сценарий не аттестует native ввод ячеек и Cmd+S. Windows-вердикт и Windows expected не наследуются.
PASS unit или typecheck не означает PASS установленного продукта.

## Запуск

```zsh
npm ci --ignore-scripts
npm run qa:r7:mac:payload -- "$HOME/Downloads/SliderDiagram_R7.pkg" --ms-package "$HOME/Downloads/SliderDiagram_signed.pkg" --output artifacts/r7-macos/mac-payload-reference.json
python3 -B scripts/macos/test_inspect_r7_package.py
npm run typecheck
npx playwright test --project=unit tests/unit/r7/macos-application.spec.ts
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac
```

Отдельный lifecycle producer qualification защищён обязательным явным флагом и
выбором одного host:

```zsh
npm run qa:r7:mac:lifecycle -- --allow-native --host=r7-presentations
npm run qa:r7:mac:lifecycle -- --allow-native --host=r7-spreadsheets
```

Каждая команда создаёт два реальных случая (`success`, `body-error`) через
`MacR7Application`, затем записывает legacy `R7_MACOS_LIFECYCLE_V1` и sibling
`QualificationReceiptV1`. Команда без `--allow-native` ничего не запускает.
Receipt сохраняет payload binding `UNBOUND` до появления trusted provenance;
unit fixtures не заменяют этот native прогон и не повышают applicability.

Нужны Р-7 в `/Applications/R7-Office.app`, Xcode Command Line Tools (swiftc),
свободный loopback порт 8080 и закрытые прежние сессии Р-7.
Артефакты создаются в ignored `artifacts/r7-macos`.
`SLIDER_R7_DEBUG_PORT` задаёт другой порт. Запуск без явного включения пропускает GUI.

При запуске появляется ожидаемое окно регистрации. Пользователь 15.10.2026
указал нажимать «Продолжить». Helper `scripts/macos/r7-registration.swift`
проверяет PID, текст известного окна и точное название кнопки перед AXPress.
Если macOS не разрешает управление, запуск завершается `AX_PERMISSION_REQUIRED`;
разрешения безопасности автоматически не меняются. Нужное разрешение выдаёт пользователь.

Файл открывается штатным LaunchServices event после запуска процесса; raw argv на этом Mac оставлял стартовый экран. Завершение выполняется через NSRunningApplication.terminate().

MacR7Application отклоняет существующую сессию, чужой executable, документ вне
artifactRoot и внешний/неоднозначный CDP listener. Наблюдавшийся унаследованный socket x2t принимается только как временное состояние: точный executable конвертера и PPID своего Р-7; соединение ожидает его завершения. Завершает только собственный PID
при совпадении executable и времени старта; принудительный kill отсутствует.
Не меняет профили пользователя, установку продукта или product source.

## Research gate 15.10.2026

- Framework basis: `0df8e8247b8cf5f793abdb9847a832d4240cb5e8` + текущий diff.
- Установленный Р-7: CFBundleShortVersionString `2026.1.2`, arm64.
- Payload Slider Diagram → source SHA: UNKNOWN; product исходники не менялись.
- MCP health: Docker/Qdrant/Ollama доступны; framework status green, watcher active,
  3326 chunks. Indexed SHA инструмент не сообщает: UNKNOWN. Graph 340/854 имеет
  возраст около 6.7 суток, поэтому полнота после pull не заявляется.
- Receipts: context_search — result-missing (context artifacts не настроены);
  linked search указал `src/r7/windows/r7-application.ts`; symbol R7Application,
  flow launchNewPresentation, impact 119 direct consumers, graph_query imports/dependents.
- Channel: SocratiCode navigation + exact Git/content verification найденных мест;
  свежесть изменённых после pull участков проверяется напрямую (`index-stale`).
- Runtime связи с CEF/AX — DYNAMIC_RUNTIME; обход product algorithms — NOT_APPLICABLE
  для платформенного launcher. Логика диаграммы не переносится заново.
- Context7 `/microsoft/playwright/v1.61.0`: проекты, один worker, expect.poll.
- Windows hook pre-task: FAIL по отсутствующему package path и WARN Windows paths
  на Mac. Это инфраструктурный gate, не результат GUI-теста. Он не ослаблялся.

## Границы первого этапа

Первый сценарий должен пройти на реальном Mac прежде, чем использовать его как
основание переноса остальных suites. Полное покрытие Windows не заявляется.
Последовательность переноса: lifecycle, данные/формулы, XLSX/links/refresh,
геометрия/подписи, роли, визуальные проверки и релизный regression.
Excel COM, Windows dialogs и Windows visual baselines требуют отдельных Mac решений.

## Подтверждённый первый прогон 15.10.2026

Реальный Mac integration: **1 PASS, 25.3s**, включая оба автоматических запуска,
«Продолжить», изменение данных, exact OLE values и reopen. Это результат первого
сценария, не всего Windows regression. После него cleanup усилен: ошибка CDP close
не мешает попытке штатного завершения собственного процесса.

Обнаруженные и устранённые ошибки портирования: глобальный fetch timeout
(заменён bounded прямым HTTP), argv не открывал документ (LaunchServices),
наследование socket конвертером x2t (ожидание подтверждённого потомка),
Windows path.basename на Mac (явный path.win32.basename).

Полный первый unit baseline: 448 PASS / 10 FAIL / 20 NOT_RUN; две причины —
Windows basename и отсутствующие source feeds. После исправления basename весь
runtime-набор Р-7: **226/226 PASS**, включая Mac transport/cleanup.
Подготовлены read-only source feeds: core `8270b9b2ae181bb92824be79118b83e2f4cc76ed`
(`build/v12`), desktop `2855c8374574c6d5cff44056a25d521ee457d851` (`dev-charts`).
Установленному payload эти SHA не приписываются. Новые проекты в SocratiCode
не индексировались: initial indexing требует отдельного решения.

[Проверка связей macOS модулей](../codemap/verification.md).

Финальная проверка после подготовки source feeds: **480/480 unit PASS (8.3s)**; typecheck, scoped lint и git diff --check PASS. Второй реальный Mac integration **1 PASS (24.6s)**. PNG, PPTX, startup JSON и manifest сохраняются в ignored artifacts/r7-macos независимо от очистки Playwright report.

Финальная серия после исправления startup-race: **3/3 Mac integration PASS**, 22.5s / 21.6s / 21.7s. Каждый прогон выполнял два запуска с автоматическим «Продолжить», проверял disk/reopen и завершался успешным cleanup. Это три повтора одного сценария, а не три разных области покрытия.

## Независимый Mac basis и payload gate

Последние Mac-вложения задачи28554 от5октября: Р-7 pkg11.0.1 и MS pkg10.1.0.
Это другие версии, чем Windows12.0.0-rc.1. Файлы получены через авторизованный
встроенный браузер; installer не запускался, повторная установка не нужна:
203/203 файлов плагина совпали, общий сервер совпал с MS-вариантом.
Подпись пакетов и совместимость всех функций этим не аттестуются.

`qa:r7:mac:payload` распаковывает pkg только во временный каталог, не выполняет
installer scripts и создаёт ignored reference. `verifyMacPayload` перед GUI
проверяет каждый asset и допустимое происхождение shared service. Отсутствующий,
изменённый либо неизвестный payload останавливает прогон. Проверяются также
пустой reference, duplicates, traversal, secret paths и symlink escape.
`SLIDER_R7_MAC_PAYLOAD_MANIFEST` позволяет указать путь reference явно.
`sourceTask` в reference - необязательная метка происхождения: она не задаёт
identity и не сравнивается с номером задачи.

SHA256 Р-7 pkg: `98090c53aa4719de703cd8ab9aa3de81d67c8aa0377b237a8b6c2c7f8fd40edf`.
SHA256 MS pkg: `6aa239983f670c153a218c6408d57a8ac7c76abcfbd4fbb0517c61e679992811`.

Нативный Save и независимый disk/reopen прошли на Mac: **1 PASS26.4s**, затем
**1 PASS22.8s** с runtime evidence. Это повторы одного сценария, не два разных кейса.
Сохраняются `.payload.json`, `.runtime.json`, `.native-save.json` и итоговый manifest.
Метаданные меню: Save enabled, shortcutCharacter S, modifiers0, keyboardExecuted=false.
Фактическая ОС27.2/arm64; renderer сообщает MacIntel/Intel Mac OS X10_15_7,
Chrome109/AscDesktopEditor7.4.0 в User-Agent, locale en-US, DPR2, viewport1710×945.
User-Agent не доказывает ни актуальную ОС/CPU, ни фактическую версию engine.
Это characterization, не баг. UI меню русский, renderer locale en-US: даты/десятичные
форматы требуют собственного Mac исследования, а не Windows oracle.

Независимый oracle текущего кейса — заданные literal данные, OLE на диске и
чтение новой сессией. Функциональные границы чисел/дат, native ввод, Cancel,
XLSX, шрифты, роли и PowerPoint остаются NOT_TESTED/ORACLE_REQUIRED для Mac.


## Предрелизные серии Mac

Перед запуском сформируйте package reference указанной выше командой.
Все GUI suites выполняются последовательно; нельзя одновременно запускать unit
с тем же outputDir — Playwright очищает test-results и удалит текущий trace.

```sh
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:types
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:inputs
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:candidates
```

`types`:20пользовательских типов, native menuSave/OLE/newPID/reopen;
не аттестует default geometry. `inputs`: trusted keyboard -1/0/1/1500.25,
custom fill/alpha, literal XLSX. XLSX preview API — integration seam;
нативный системный picker этим сценарием не покрыт.

`candidates`: из131Windows spec создаются ignored Mac-копии в artifacts,
исходные Windows файлы не меняются. Перенаправляются launcher/options/fixtures
и Save в native меню Mac. Assertions и Ctrl-модификаторы не переписываются;
результаты — кандидаты для собственного Mac review, не автоматический verdict.
Полный baseline inventory336cases. `--list` только collection, не выполнение.
Например: `npm run test:r7:mac:candidates -- --list`.
COM/discovery/лицензии/original fixtures/Windows PNG требуют отдельного Mac basis.
JSON результата: `<run-output>/group-N.json` и `run-manifest.json`; для default режима
копия `<run-output>/windows-candidates-results.json`. Общий latest больше не перезаписывается.
Никакие ключи/манифесты с секретами в git не добавляются.


Дополнительные подготовленные варианты (18configuration packages):

```sh
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:candidates -- --configuration grouped-bar:axes --list
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:candidates -- --configuration grouped-bar:axes
```

Идентификаторы и literal env находятся в
`src/r7/macos/windows-candidate-configurations.ts` с sourceEvidence на Windows
wrapper. Перед профилем удаляются только chart override keys этого каталога,
затем задаются значения профиля. Отдельные specGroups исполняются по порядку;
каждая получает свой results directory/report. Сбой группы не превращается в
успех и не исключает следующие независимые группы. `--list` создаёт только
collection evidence, runtime не запускает. У каждого запуска собственный
ignored windows-candidate-specs-* каталог с source/generated hashes,
collection-parity.json, run-manifest.json и group-N.json (для runtime).

Результат группы вычисляется по actual JSON, а не только по exitCode:
`PASS` требует точного числа выполненных cases, все actual `passed`, без
runner errors и ненулевого exitCode. `skipped`, `timedOut`, `interrupted`,
пустой/отсутствующий/некорректный отчёт дают `INCOMPLETE`; actual failure —
`FAILED`. Выключенный Mac runner даёт `BLOCKED_DISABLED` без GUI запуска.
Любое неполное execution завершается ненулевым кодом. `--list` отмечается
`COLLECTION_ONLY` и никогда не считается runtime PASS. Эти статусы не заменяют
независимый review assertions и product oracle.

CLI допускает только filename selectors, `--grep`/`-g` с аргументом и `--list`.
`file:line`, workers/retries, baseline updates, reporter/output overrides и
неизвестные flags отклоняются, чтобы сохранить report и единственную GUI lane.
Ограничения остаются явными: profile очищает только chart override keys каталога;
другие inherited role/fixture env требуют собственного basis. Порядок specGroups
сохранён, но после сбоя runner продолжает следующие группы как независимую
диагностику, в отличие от fail-fast исходных ordered Windows wrappers.

Для предотвращения каскадов доступен `--isolate-specs`: каждый exact filename
запускается отдельной группой/Playwright process с `maxFailures=1`, собственными
`group-N.json`, `group-N.receipt.json` и results directory. Например:

```sh
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:candidates -- --isolate-specs bar-axes-smoke.spec.ts bar-formulas-regression.spec.ts
```

Без filenames выбираются все Windows spec-файлы по одному. В этом режиме
разрешены только точные basename без пути/строки; `--grep`/`-g` и `--list`
общие для всех групп. Filename selectors остальных групп не передаются текущей
группе, поскольку Playwright объединяет их через OR. Совмещение
`--configuration` и `--isolate-specs` пока отклоняется. Непройденные после первого
failure cases файла остаются skipped/INCOMPLETE, а не объявляются проверенными.

Перед и после execution-группы проверяется `ps` с точным executable Р-7. При
найденном процессе, недоступном process guard или actual R7/CDP owner error
записывается `BLOCKED_PROCESS`, дальнейшие группы останавливаются с явным
`notRunGroups`. Никакого kill нет. Collection не проверяет GUI process guard.
В isolated режиме глобальный `windows-candidates-results.json` не заменяется
отчётом только первой группы: источники результатов — run-manifest и все
перечисленные individual JSON/receipts.

93npm entries не равны93новым product cases: aliases/composite/baseline modes
перечислены отдельно от18дополнительныхтиповыхконфигураций. Лицензионныефазы,
COM/Windows recovery и old-versionfixtures требуют отдельного Mac workflow.

## Общий тестовый пул лицензий

[Общий GitLab API, атомарное резервирование и ограничения](../../fixtures/licenses/README.md).
На Mac использовать `SharedKeyLedger` либо `EnterpriseKeyPool` в default shared
режиме. Резервирование в GitLab подтверждается до активации; при недоступном
remote локального fallback нет. Локальная XLSX-книга не является источником
выдачи для реальных прогонов, а `SLIDER_R7_KEYS_WORKBOOK` не включает локальный
обход. `local-test` допустим только для искусственных unit fixtures.

Перед запуском получать свежий main и учитывать чужие commits/ledger. После
неопределённого результата reservation не освобождать и ключ не использовать
повторно. Значения ключей не выводить в screenshots, trace, логи и отчёты.


## Повторная проверка формул на Mac, 15.10.2026

```sh
SLIDER_R7_MAC_ENABLED=true PLAYWRIGHT_JSON_OUTPUT_FILE=artifacts/r7-macos/formula-revalidation-final.json npx playwright test --project=r7-macos tests/r7-macos/formula-display.spec.ts --workers=1 --output=artifacts/r7-macos/formula-revalidation-final-results --reporter=line,json
npx playwright test --project=unit tests/unit/r7/macos-persistence-model.spec.ts --output=/private/tmp/qa-mac-persistence-unit --reporter=line
```

Пять независимых literal expected:8/20/0/−2/1.5. Проверяются trusted native
formula entry, f/v, f(x), display и canvas относительно literal на том же Mac,
затем native Save, OLE, новый PID и reopen. Разделитель числа не переносится
из Windows: видимый expected берётся из literal control Mac. Default MacCase
сравнивает модель строго. Только явный formula opt-in допускает исходный
contexts.formulas.categoryLabels=[] → список ровно dataLabels.length из null;
datasetLabels/выражения/значения/текст/прочие поля не нормализуются. Оба исходных
model сохраняются в receipt.13 unit guards проверяют также отрицательные случаи.

Late registration: в startup deadline helper выполняет короткий probe только
известного окна своего PID и точной кнопки «Продолжить». После фактического
нажатия документ повторно передаётся LaunchServices; receipt сохраняет событие.
Нет force kill, неизвестные dialogs не подтверждаются. Первое interrupted
выполнение после выявления race не входит в финальные product counts.

Actual финальная серия:5FAIL,0skipped,255.5s.8/20/−2/1.5 сохраняются точно, но
таблица показывает прежнее1/2 и после нового процесса. Для0 неверный display
подтверждён после ввода; последующий save/OLE gate не завершён, причина UNKNOWN.
Подробный Mac verdict и дефект находятся в control-plane, а не в Windows report.


## Аудит прерванного Windows набора на Mac

`node --import ./node_modules/tsx/dist/loader.mjs scripts/audit-r7-macos-run.ts artifacts/r7-macos/windows-candidate-specs-cKaBXX`

Аудитор читает только опубликованные группы одного run folder. Различает
RAW_PASSED, RAW_FAILED, SKIPPED и NOT_RUN; ошибки runner учитывает отдельно.
Проверяет denominator, идентификаторы, повторные попытки, пути и symlink.
Это учёт фактического исполнения, а не продуктовый вердикт. В серии15.10:
336=17+8+3+308,27групп; последняя незавершённая группа не выдаётся за проверенную.

Formula regression теперь задаёт исходное число trusted keyboard вводом.
MacCase перед native Save ожидает точную OLE-модель в host SDK (только чтение),
затем проверяет файл и новый процесс. Повтор arithmetic/zero подтвердил stale
cell display после reopen; прежний UNKNOWN save для zero устранён.


## Возобновление только невыполненных сценариев

`SLIDER_R7_MAC_ENABLED=true node --import ./node_modules/tsx/dist/loader.mjs scripts/run-r7-macos-windows-candidates.ts --resume-from artifacts/r7-macos/windows-candidate-specs-cKaBXX`

Один case на группу, точный generated file:line; collection каждой группы обязана
совпасть с единственным caseID. Сверяются полный collection и sourceSHA всех
исходных spec. Изменённый набор, повторная попытка и пустой остаток запрещены.
Предыдущие файлы не изменяются. Аудитор нового run folder объединяет цепочку
resumeFrom с предыдущими attempts; циклы и цепочки длиннее16 отклоняются.
SKIPPED не считается NOT_RUN и требует отдельной квалификации/повтора.

Mac XLSX launcher выбирает только точный title и doctype=spreadsheet, затем ждёт
реальный asc_getWorksheetsCount>0; PID/loopback/artifact guards остаются обязательны.
WindowsProcessBackend import в generated tests перенаправлен на Mac-only lease
backend: только test-owned XLSX, LaunchServices, immutable PID/starttime и обычный
quit. Дополнительный неизвестный процесс не завершается автоматически.
Точный Windows Ctrl+S loop преобразуется в native menu Save один раз; assertions
и остальные клавиши не меняются, offset generated lines по-прежнему1.


Квалификация15.10: параметризованные tests одной строки требуют не только
file:line, но и escaped exacttitle grep. Collection по-прежнему обязана вернуть
ровно1case. Native arrows используют scoped Mac left-select→RMB + radialreadiness;
исходный exactselectionassert сохранён. 100percentlevel квалификация PASS3.2min
(Cancel/create/literalcaption/Save/restart). Это не аттестует first-RMBwithoutselection.
566unitPASS; полная308серия продолжается, продуктовыйNOT_READY сохраняется.


Native cleanup отменяет только AXMenu с exposed AXCancel action в указанном
ownedPID перед Quit/Save. Не закрывает произвольные dialogs и не forcekill.
Runtime qualification100percentArealevel: functionalMAC_CONTEXT_MENU_NOT_READY,
но quit-completed-menus-cancelled-1, afterprocessclear; blockercleanup устранён.
Продолжение от00ceao сохраняет первые2arrowPASS и одинfunctionalattemptFAIL,
выбираетоставшиеся305. Состав336 иsourceSHA неизменны.

## Корпус ручной конвертации53 слайдов

```zsh
SLIDER_R7_MAC_ENABLED=true npx playwright test --project=r7-macos tests/r7-macos/legacy-corpus-conversion.spec.ts --reporter=line --output=artifacts/r7-macos/corpus53-results
```

По умолчанию используется `data/regression/conversion/slider-converter-53-r7-windows.pptx [Repaired].pptx`.
Путь можно задать через `SLIDER_R7_MAC_CONVERSION_CORPUS`; принимается только
точный SHA `dab05c62f560ce36ddd580c3198c664bd326a440127d42948b3314ec2f47868f`.
Автотест изменяет собственную копию, проверяет53 исходных объекта/21тип,
штатную конвертацию, native Save, новый PID и per-slide открытие моделей.
Gantt и table проверяются собственной полной JSON-моделью, без datasets-only oracle.
Сериализационные top-level version/editorVersion не сравниваются; остальные поля
строгие. Новые defaults/geometry differences требуют отдельного разбора, не
становятся автоматически дефектами. Это не доказательство pixel parity.
Сводка `.conversion.json` содержит counts/types/hashes/diff paths без значений.
Оригинал защищён повторной проверкой SHA. Не запускать одновременно с другими
Р-7 GUI suites. `--list` не проверяет установленный продукт.

## Явное восстановление собственного зависшего candidate процесса

```zsh
SLIDER_R7_MAC_ENABLED=true npm run test:r7:mac:candidates -- --recover-owned-hangs --resume-from artifacts/r7-macos/windows-candidate-specs-PREVIOUS
```

Это отдельный opt-in; обычный close по-прежнему штатный. Только после фактического
failed/timedOut JSON, единственного оставшегося Р-7 и отсутствия isolation errors
runner проверяет свежий startup receipt, полный argv, executable/PID/starttime и
owned документ в artifactRoot. Затем снимает sample3s и пробует TERM, после5s —
KILL с повторным полным доказательством владения. Неизвестный/чужой процесс,
повторное использование PID, второй Р-7, stale/symlink receipt запрещают сигналы.
Продолжение допустимо лишь после повторного clear process guard. Исходный FAIL
остаётся FAIL, sample/recovery receipt сохраняются отдельно. Это позволяет
продолжать regression после зависания без объявления дефектного сценария PASS.

Корпус имеет два отдельных сценария: `CORPUS53-roundtrip` требует принятой записи
файла и нового PID; `CORPUS53-in-memory` проверяет53 native OLE opens текущей
сессии и idempotence. Переходы между слайдами используют `api.goToPage` как
integration seam с проверкой неизменности данных. Переход на уже текущий слайд
пропускается. Полная native навигация этим набором не аттестуется.

Только явная `qualifyCorpusLayoutRounding` разрешает для Gantt отклонение
`/aspectRatio` до5e-7 и `/milestones/<n>/labelWidth` до5e-5. Эти пределы взяты
из ранее квалифицированного MacCase. Остальные поля/даты/IDs/порядок/style
строгие. Audit фиксирует qualified paths и абсолютные delta, без исходных значений.
`compareCorpusModels` по умолчанию остаётся строгим.

Save дополнительно подтверждает exact CDP document и Page.bringToFront, затем
AXDocument/unique-title. Только точный отказ AX focus guard позволяет native
Save внутри этого CDP host: видимая enabled кнопка, hit-test и ownership перед
каждым кликом. Disabled toolbar допускает проверку host File→Save; disabled
File Save остаётся отказом, flags/история не меняются. `.native-save.json`
записывает реальный маршрут и безопасные признаки целей, включая отказ.
Необязательный `CdpConnection.nativeDocumentSave` перенаправляет также внутренние
shared-driver вызовы на этот owned callback. Windows сохраняет прежний SDK путь;
ошибка Mac callback не вызывает скрытый Windows fallback.

## Mac modifier для выбора столбцов

Generated Mac candidates перенаправляют только named value import
`SliderDiagramDriver` из точного shared driver модуля в Mac subclass
`src/r7/macos/slider-diagram-driver.ts`. Остальные exports/types переиспользуются.
Windows driver и его алгоритм не меняются. Override только
`selectBarColumnsForRounding`: actual plugin `navigator.platform` проверяется
через `readAppleSelectionPlatform`, затем shared метод выполняется внутри
`withMacSelectionModifiers`. Только на время операции Ctrl переводится в Meta,
Alt/Shift сохраняются; `finally` восстанавливает точный descriptor CDP метода.
Это qualification input seam, функциональный Mac PASS требует GUI результата.

Проверка без GUI:

```sh
npx playwright test --project=unit tests/unit/r7/macos-selection-modifiers.spec.ts tests/unit/r7/macos-slider-diagram-driver.spec.ts tests/unit/r7/macos-candidate-source.spec.ts --output=/private/tmp/mac-selection-driver-unit --reporter=line
```

Квалификация настоящих Meta-click событий (единственная свободная GUI lane):

```sh
SLIDER_R7_MAC_ENABLED=true npx playwright test --project=r7-macos tests/r7-macos/selection-modifiers.spec.ts --workers=1 --reporter=line
```

Ожидается точное single/subset/all выделение и неизменность исходной модели.
Подтверждённый input не отменяет отдельный FAIL модели: observed groupedBar
добавляет datasetOptions.barsIsSecondCompositeScale=false; guard остаётся строгим.


### Mac native input и наблюдение записи Save

`MacR7Application` добавляет только своей CDP connection адаптацию точной пары
Ctrl+A в фактически активном native поле Luckysheet. Read-only reader проверяет
документ, цепочку активных frame, backendNodeId поля и текущую ячейку; выделение
должно находиться внутри того же поля. Он не меняет focus, value или DOM range.
Другие Runtime/CDP запросы остаются параллельными. Метаданные без текста ячеек
сохраняются при закрытии в `.native-text-select-all.json` рядом с тестовой копией.

Save выполняется один раз. Только фактический `isDocumentModified() === true`
включает ожидание изменения mtimeNs/size принадлежащего тесту файла до 60 секунд,
с повторной проверкой ownership. `.native-save-write.json` содержит отдельный
WRITE_OBSERVED/NOT_APPLICABLE/UNKNOWN/TIMED_OUT receipt; это не семантический PASS.
Timeout сохраняет receipt и завершает Save ошибкой. False/unknown не включает
polling, не исправляет dirty flags и не скрывает disabled Save. Assertions
содержимого файла, OLE и повторного открытия сохраняют собственный verdict.

Проверка интеграционных guards без GUI:

```sh
npx playwright test --project=unit tests/unit/r7/macos-application-capabilities.spec.ts tests/unit/r7/native-text-select-all.spec.ts tests/unit/r7/macos-native-save-write-barrier.spec.ts --output=/private/tmp/mac-native-capabilities-unit --reporter=line
```

Runtime квалификация ввода/записи на установленном Р-7 обязательна отдельно:
переносимые unit проверки не подтверждают исправление GUI seam.

Квалификация native replacement и Save на Mac (четыре owned GUI случая):

```sh
SLIDER_R7_MAC_ENABLED=true node node_modules/@playwright/test/cli.js test --project=r7-macos tests/r7-macos/native-cell-replacement.spec.ts --workers=1
```

Проверяются insertText, отдельные Digit3/Digit5, отрицательное число и формула,
полная замена, commit, disk OLE и reopen в новом процессе. Display результата
формулы квалифицируется отдельно. Save write barrier наблюдает запись до close;
семантику файла подтверждает E2E, а не mtime.


Изоляция20.10: каждый test/retry/repeat получает собственную `case-*` папку;
общая GUI lease удерживается до завершения teardown, в том числе между restart.
[Контракт ресурсов и evidence](mac-scenario-isolation.md).
