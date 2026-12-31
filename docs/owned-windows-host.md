# Штатное завершение собственного Windows host

Структурированный scope для `QualificationReceiptV1` задаёт
`ownedWindowsQualificationObservations()`: наблюдаются только
`ADAPTER_RUNTIME` и `NORMAL_QUIT`. Save barrier и reopen новым PID этим runner-ом
не проверяются. Legacy receipt сохраняется; его boolean `PASS` сам по себе не
создаёт `QUALIFIED` (см. [QualificationReceiptV1](qualification-receipt-v1.md)).

Общий caller запускает `runOwnedWindowsHost`, выполняет сценарий и в `finally`
запрашивает штатное закрытие через проектный Win32 adapter. Завершение PID
ожидается до результата. Ошибки сценария и очистки сохраняются вместе.

```powershell
npx tsx scripts/run-owned-windows-host.ts config.local.json scenario.ts
```

Конфигурация содержит `host` (`powerpoint`, `excel`, `r7-presentation`,
`r7-sheet`), абсолютные `executable`, `runRoot`, `document`, дополнительные
`args`, процессные `env` и необязательный `closeTimeoutMs` (по умолчанию 30000).
Документ должен находиться внутри собственного каталога запуска. Отдельные
WebView UDF и порты задаются через `env`, общие переменные машины не меняются.

По умолчанию `createWindowsNativeHostUi` из проекта вызывает
`scripts/windows/owned-host-ui.ps1` через PowerShell7 (`pwsh`), literal argv
и общий async subprocess. `assertDocument(identity)` подтверждает собственные
PID/executable/start/HWND/title. `requestClose(identity)` повторно проверяет
identity и отправляет WM_CLOSE только этому HWND. Глобальный focus, kill и
безусловный discard не используются. Save prompt или неподтверждённый выход
дают cleanup FAIL и quarantine. Это интерфейс assert/close, а не универсальное
управление всем GUI.

Scenario экспортирует асинхронный `run(identity)` с фактическими проверками.
В обычном сценарии используются проектные adapters; Codex/OpenCode, MCP,
NodeRepl и персональный skill не нужны. При `CHARTS_JOB_REPORT` CLI пишет
одноразовый receipt с отдельным результатом body и cleanup; старый отчёт
не перезаписывается. Ошибка body сохраняется даже при успешной очистке.

Трёхаргументная форма `config bridge scenario` поддерживается как optional
legacy compatibility. Bridge экспортирует `ui` с теми же async методами.
Injected Sky bridge не является обязательной зависимостью обычного запуска;
сценарий, содержащий Sky-specific действия, требует самостоятельной миграции.

Перед запуском наличие любого процесса с тем же executable запрещает запуск:
чужое приложение не заимствуется и не закрывается. Перед GUI close повторно
сверяются PID, executable и время создания. При timeout принудительного
завершения нет; запуск завершается ошибкой очистки.

Переносимые unit проверяют success/error, сохранение обеих ошибок, отказ для
borrowed процесса, подмену identity, чужой документ и ожидание завершения.
Реальные success/error для четырёх hosts требуют отдельной Windows проверки;
наличие caller и unit не означает native PASS. Mac/Linux этим adapter не
покрыты. [Переносимый запуск и границы](portable-execution.md).

## Проектная qualification —29.10.2026

```powershell
npm run qa:hosts:prepare -- artifacts/own-host-new-run
npm run qa:hosts:qualify -- artifacts/own-host-new-run/manifest.json
```

Prepare только создаёт независимые документы. Перед qualify проверьте пути
установленных приложений и launcher в manifest. Qualify реально запускает
native hosts на свободном Windows стенде; можно ограничить
`--hosts=powerpoint,excel`. Excel, PowerPoint и общая family Р-7 выполняются
параллельно, две Р-7 специализации — последовательно; чужие процессы
не закрываются. Итог — `native-adapter-qualification.json` рядом с manifest.
Объём OWNED_HOST_SHUTDOWN_ONLY, без продуктовой проверки диаграмм.
Текущий результат новой qualification и ограничения — в
[PROJECT_STATUS](../PROJECT_STATUS.md); исторический8/8 ниже не переносится
на новый adapter.

## Optional legacy Sky adapter


`createSkyHostUi(sky, apps)` из `src/desktop-office/sky-owned-host-ui.ts`
принимает штатный Sky client в NodeRepl. `apps` задаёт точные значения app из
`list_windows` для четырёх hosts. Factory использует только `list_windows`,
`get_window`, `get_window_state`, `press_key`. Единственный close input —
`Alt_L+F4`; неожиданное окно сохранения требует вмешательства оператора.
Factory не импортирует Sky из CLI; только этот legacy bridge исполняется
в предоставившем Sky runtime. Он не является требованием проекта.

Перед preexisting check берётся атомарная family lease в системном временном
каталоге `slider-windows-owned-host-leases`. Обе Р-7 специализации используют
одну family. Неуспешная очистка оставляет quarantine, которую нельзя автоматически
снимать. Исторические Р-7 callers с прежним application lock ещё не используют
новую lease: смешанный запуск требует отдельной координации до миграции caller.
Для Р-7 допускается `launcherExecutable`: абсолютный `DesktopEditors.exe`
строго из каталога main `editors.exe`. CIM подтверждает только единственный
новый main process с непосредственным parent PID собственного launcher и
временем создания не раньше launch snapshot. Старый процесс, чужой parent и
неоднозначность не принимаются; при неподтверждённом ownership остаётся quarantine.
Excel запускается с `/x`. PowerPoint запускается с путём файла без `/n`:
проверка на Windows показала, что `/n` создаёт «Презентация1» вместо own файла.

При использовании legacy NodeRepl всю async цепочку запуска/сценария/закрытия необходимо await в текущей
ячейке. Detached вызов Sky после завершения exec context — ошибка harness,
которая сохраняется вместе с cleanup errors и не считается багом продукта.
`options.env`, если передан, является полным окружением дочернего процесса;
без него spawn наследует нативное окружение без обращения к global process.


Sky window ID до input связывается с `Get-Process.MainWindowHandle` собственного
PID, executable и start time. Допустим только numeric decimal/hex HWND; opaque
Sky ID — TESTABILITY_GAP. `validateWindow` можно inject для квалифицированного
adapter, unit используют явный stub. Имя документа проверяется по границам
токена: `own.xlsx.bak` и `notown.xlsx` не подходят.
Прямой spawn также проверяет creation time относительно launch snapshot;
допуск 100 мс ограничивает расхождение точности timestamp, не допускает старый host.
После закрытия main process собственный launcher также должен завершиться.
Ошибка `window is not a usable app window` при подтверждении AltF4 или чтении
означает неизвестный результат ввода: команда не повторяется, caller обязательно
ожидает фактический выход PID. Другие ошибки ввода сохраняются. Живой процесс,
оставшиеся дочерние процессы или launcher означают cleanup FAIL.

Get-Process StartTime и CIM CreationDate сравниваются с UTC точностью 1us:
CIM обрезает последний 100ns tick (`.5234860` против `.5234866`). Отличие
на 1us уже запрещает window ownership; 100ms startup tolerance здесь не
используется. PID, путь и HWND проверяются независимо.

## Историческая Sky qualification —20.10.2026

```powershell
npx tsx scripts/prepare-owned-host-qualification.ts artifacts/own-shutdown-new-run
npx tsc --ignoreConfig src/scenarios/windows-owned-host-qualification.ts src/desktop-office/sky-owned-host-ui.ts --outDir artifacts/own-shutdown-build --module NodeNext --moduleResolution NodeNext --target ES2022 --skipLibCheck --esModuleInterop --strict --types node
```

В штатном NodeRepl импортировать скомпилированные модули через абсолютный file URL,
прочитать manifest, получить реальные app IDs через Sky inventory и вызвать
`await qualifyWindowsShutdownMatrix(manifest.cases, createSkyHostUi(sky, apps), outputFile)`.
Весь await остаётся в активном exec context. Excel, PowerPoint и общая Р7 family
выполняются асинхронно; Р7 slide/cell последовательно, GUI ввод сериализован.
Любой FAIL останавливает следующие cases той же family.

Evidence `artifacts/owned-host-shutdown-v5-20261020/summary.json`:8/8 PASS —
каждый host после успеха и намеренной ошибки тела; own PID и вся exact executable
family отсутствуют, ошибка тела сохранена, launcher exit проверен. После этого
ожидание whole family добавлено прямо в caller: две focused unit ожидания/
таймаута PASS, всего22owned/Skyunit PASS. Scope OWNED_HOST_SHUTDOWN_ONLY,
собственные неизменённые документы без Save prompt. Неожиданный prompt остаётся
безопасным FAIL, не автоматическим discard. Это не функциональная приёмка
диаграмм и не массовая миграция старых R7 scripts с forced cleanup.
