# Issue #2: сопоставление сценариев macOS, 24.12.2026

## CHART-PERSISTENCE/bar: подготовка запуска на Mac

Первый шаг [согласования №4258](https://gitlab.example.internal/autotests/charts-autotests/-/work_items/2#note_4258)
на базе `2be5471`. `withMacPersistence(runRoot, run)` допускает вызов только
на macOS при `SLIDER_R7_MAC_ENABLED=true`. Внутри `run` общий раннер должен
создать адаптер и дождаться завершения сценария, включая закрытие Р-7.
Обе сессии используют один каталог и одну блокировку GUI. Затем обёртка
проверяет зарегистрированные файлы, записывает `evidence-verification.json`
и сохраняет ошибки сценария и проверки. Пустой набор записей отклоняется.
Полноту этапов сохранения и повторного открытия проверяют сценарий и адаптер.

`node --import tsx --test scripts/chart-persistence-macos.test.ts` на macOS,
Node 22: 2/2. Использованы две имитации сессий с четырьмя записями запуска
и выхода. Проверены запрет вложенного запуска, отключённый профиль, отсутствие
материалов и сочетание двух ошибок. Сбор `--scope all --collect-only` и
`check-shared-scope.ts` с `--ci` прошли для 865 пар и 14 профилей.
На первом шаге фабрика оставалась отключённой.
Р-7 Презентации: `NOT_RUN`, сборка продукта не проверялась.

### Подключение общего сценария

На базе [передачи №4268](https://gitlab.example.internal/autotests/charts-autotests/-/work_items/2#note_4268)
(`f73f314`) зарегистрировали фабрику только для `macos-r7-presentations`.
Общий сценарий меняет B2 с 1 на 8. Адаптер сверяет поставку, ждёт вставки
диаграммы и сохранения файла. Проверяет один OLE на первом слайде, после
перезапуска — смену PID, матрицу значений и полную модель редактора и файла.
Старый `chart-save-reopen/bar` остаётся отдельным вариантом.

На Mac с Node 22 команда проверки выше прошла 6/6 за 16,83 с. Отказ закрытия
первой сессии останавливает перезапуск, отказ второй передаётся вызывающему
коду. Повторного закрытия нет. Сессии имитировали. Параллельно прошли
типизация, ESLint изменённых файлов, `qa:guard`, `data:check`, `qa:quality:changed`
и сбор плана. Время ожидания ресурсов отдельно не измеряли.

```sh
node --import tsx scripts/run-test-suite.ts --scope all --collect-only > .reports/p2s3-after.log
node --import tsx scripts/check-shared-scope.ts .reports/p2s3-after.log --ci
node --import tsx scripts/run-test-suite.ts --scope macos-r7-presentations --collect-only CHART-PERSISTENCE bar
```

Точечный результат `PLANNED`. Для Презентаций Р-7 на Mac выбрано 341 из 865
пар, в том числе 21 из 21 обязательных. У 844 пар применимость ещё не определена.
По 14 профилям доступны 85 из 294 обязательных маршрутов (было 84), остаётся
209 пробелов. Нативная проверка обеих сессий и сохранения в Р-7 — `NOT_RUN`.

### Р-7 Таблицы: общий сценарий и независимый oracle

На базе [ACK4277](https://gitlab.example.internal/autotests/charts-autotests/-/work_items/2#note_4277)
к [PROPOSAL4274](https://gitlab.example.internal/autotests/charts-autotests/-/work_items/2#note_4274)
расширили `withMacPersistence` необязательными параметрами `project`, `host`,
`placement`, `evidenceHost`. `resolveMacPersistence` сверяет их с `PARITY_PROFILES`
и разрешает только `macos-r7-presentations` и `macos-r7-spreadsheets`. Гейт
`SLIDER_R7_MAC_ENABLED` и проверки материалов PPTX не ослаблены; для прочих
хостов — `MAC_PERSISTENCE_PROFILE_MISMATCH`/`TESTABILITY_GAP`, владелец macOS.

Зарегистрирована фабрика `r7-spreadsheets` с пустой книгой XLSX
(`createBlankWorkbook`), общим сценарием B2 1→8, перезапуском процесса и
независимым oracle `inspectXlsxSliderShapes`/`savedSheetObservation`: одна
OLE на первом листе, числовое значение B2 и совпадение полной модели файла
и редактора после повторного открытия.

Проверки на Mac с Node 22 прошли параллельно: два тест-файла 6/6 за 16,11 с и
5/5 за 1,50 с (без GUI, сессии имитированы), typecheck, ESLint,
`qa:quality:changed`, `qa:guard`, `data:check`, сбор `--scope all --collect-only`
и `check-shared-scope.ts --ci`. Точечный `PLANNED` для
`macos-r7-spreadsheets CHART-PERSISTENCE bar`.

```sh
node --import tsx --test scripts/chart-persistence-macos.test.ts
node --import tsx --test scripts/chart-persistence-macos-sheets.test.ts
node --import tsx scripts/run-test-suite.ts --scope macos-r7-spreadsheets --collect-only CHART-PERSISTENCE bar
```

По 14 профилям доступны 86 из 294 обязательных маршрутов (было 85), пробелов
208. У `macos-r7-spreadsheets` снят один пробел `CHART-PERSISTENCE/bar`
(из 21 обязательных доступен 1, остаётся 20). У `macos-r7-presentations`
по-прежнему 21/21. `macos-excel` и `macos-powerpoint` остаются
`TESTABILITY_GAP` с владельцем macOS. Нативная квалификация Р-7 Таблиц
и Презентаций — `NOT_RUN`, сборка продукта не проверялась.

## Исходная опись

Исходная ревизия `8da988a`, повтор на `3758bba`. В [снимке](parity-macos.json)
каждая строка `rows` содержит `caseId`, вариант, прежний ID, путь к телу,
маршрут и заголовок. По пути в `bodies` находятся прямые входы и признаки
зависимостей кандидата. Снимок фиксирует исходную выборку до миграции.

На Mac совпали с [выгрузкой Windows/Linux](parity-windows-linux.json)
все 864 пары с их прежними ID и 12 096 статусов выбора. Из 445 вариантов
Р-7 Презентаций Windows пересекаются 303: 297 кандидатов и шесть вариантов
`chart-save-reopen` (100percent, gantt, line, pie, radar, scatter).
Из 352 запусков, перечисленных адаптером, каждый из 297 выбранных найден
ровно один раз по файлу и точному заголовку. 123 имени файлов ведут к 126
телам. Остальные 55 запусков списка не добавлены в план автоматически.

Из прежних 91 продуктовых проверок Mac все 43 ID Р-7 Презентаций сохранены
в плане из 340 строк. Остальные 48 относятся к core-headless (19), unit (8),
inventory (2), contract (15) и webview (4). Р-7 Таблицы: 0 выбранных.
Excel и PowerPoint: по одному `office-live-edit/B2` в уже открытом редакторе.
Создание и повторное открытие документа этим маршрутом не подтверждены.

## Что сохранить при переносе 43 проверок

- 20 типов: тип и модель после перезапуска, снимок и отдельная проверка Gantt.
  Для `01607503c6bc3d805608-043108ad3b6063faa8f2/default` строки A и B
  меняются с (10,12), (20,18) на (10,15), (24,18). Проверить один объект
  в файле, изменённую таблицу и модель после перезапуска. Одна B2 не заменяет эти проверки.
- Четыре клавиатурных ввода B2: −1, 0, 1 и 1500,25. Ещё четыре замены
  содержимого ячейки и пять проверок отображения формул: арифметика, СУММ,
  ноль, отрицательное и дробное число. Сохранить проверку ввода, изображения,
  формулы, значения и нового процесса там, где они есть.
- Две проверки оформления и импорта, две проверки выделения bar/groupedBar,
  закрытие без сохранения и `29182/B8-2` с переносом и очисткой привязок,
  формулами и перезапуском. Применение изменений проверить отдельно:
  [предыдущий протокол](29182-r7-macos-2026-12-15.md).
- Три проверки конвертации: локальный манифест поднабора из 15 диаграмм
  не заменяет оригинал для двух вариантов CORPUS53.

Локальный `artifacts/r7-macos/windows-candidates-results.json` за 15.10
содержит четыре результата: bar-axes-smoke, bar-close-without-save-diagnostic,
bar-creation-smoke пересекаются с выборкой, launch-smoke вне неё.
Исторические результаты не перенесены на текущую сборку.

## Входы и зависимости 297 кандидатов

Классификация на уровне тела консервативна. У 48 строк пути найдены в
[каталоге](../../data/catalog.json); у 222 нет прямого литерала файла
(`NO_DIRECT_FILE`): встроенные данные или вызовы помощников. Доступность
транзитивных входов остаётся UNKNOWN. У пяти требуется `SLIDER_PIVOT_BOOKS`
из `scripts/windows/new-pivot-books.ps1`; переменная не задана.

У 22 строк тела ссылаются на отсутствующие файлы (`MISSING`). По вариантам:

- Из 20 проверок условного форматирования одна `original` требует
  `rule_cell_ref.xlsx`, три `original-rules` — `test_ruls.xlsx`. Остальные
  16 создают данные. Упоминание `python.exe` относится к восьми `DEV06:`
  в `developer-cf-comments-release`, а не ко всем 20 проверкам.
- Для 28580 требуются `ОП_ЛЯ.pptx` (mac-tags) и
  `Диаграммы в презентацияхсо связями.pptx` (windows-title).
- Пятый оригинал из [перечня](../../data/README.md), восстановленная
  презентация на 53 диаграммы, относится к собственным тестам Mac.
  Все пять отсутствуют, локальные замены не заданы.

В адаптированном коде 17 строк плана связаны с `/windows/` (12 с общей
поддержкой, пять со скриптом PowerShell), семь с `win32` при обработке
путей. Признаки могут пересекаться. Отсутствие маркера не гарантирует
переносимость. До проверки входов, зависимостей и запуска владельцем
профиля статус исполнения — NOT_RUN. GUI и лицензии не использовались.

## Воспроизведение из корня проекта на Mac

```sh
node --import tsx scripts/run-test-suite.ts --scope all --collect-only
node --import tsx scripts/check-shared-scope.ts <scope-dir>
env -u SLIDER_R7_MAC_ENABLED node --import tsx scripts/run-r7-macos-windows-candidates.ts --list
node --import tsx --test scripts/check-macos-parity.test.ts
node --import tsx scripts/check-macos-parity.ts <scope-dir> <bundle-dir>
```

Первые две операции зависимы: передать каталог `summaries[0].file`
для создания `scenarios.json`. Независимый список кандидатов даёт
`bundle-dir` в строке `Mac default group`. Использовать один checkout
и одну ревизию. Последняя команда проверяет снимок; `--write` обновляет
его только после разбора изменений. См. [предложение для регресса](regular-regression.md).
