# Быстрая проверка MS Office: `qa:ms:quick-check`

Универсальный инструмент native-проверки надстройки Slider Diagram для MS Office
после обновления версии. Не зависит от агентского клиента: работает одинаково из
Codex и из OpenCode, не использует Sky/CUA и другие клиент-специфичные средства.

## Повторный выбор книги после отмены

Запускать по одному хосту при закрытых PowerPoint и Excel. В `$document`
укажите путь к PPTX или XLSX с одной диаграммой без привязок первым объектом
на первом слайде или листе. В `$workbook` — путь к XLSX, где на активном
листе `$sheet` подготовлен диапазон `A1:B3` с заголовками и данными.

```powershell
pwsh -NoProfile -File scripts/ms-office/Invoke-NativeWorkbookPickerRegression.ps1 `
  -OfficeHost PowerPoint -Presentation $document -ExpectNoLink `
  -RetryWorkbook $workbook -RetrySheet $sheet -OutputDirectory artifacts/picker
```

Для Excel задайте `-OfficeHost Excel` и передайте XLSX в `-Presentation`.
Первый диалог отменяется. Во втором выбирается книга. Скрипт проверяет путь,
лист и диапазон в редакторе (`imported.json`) и в сохранённой копии документа
(`readback.json`). Без обоих параметров `-Retry*` второй диалог тоже отменяется.

## Что проверяется

На каждом хосте (PowerPoint и Excel):

1. **identity** — установленные продукты Slider, версии файлов надстройки,
   `LoadBehavior` реестра, сверка установленных файлов с MSI (`-Msi`).
2. **Запуск** собственного экземпляра хоста с включённым WebView2 CDP
   (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<порт>`;
   переменная задаётся только дочернему процессу, глобальные настройки не меняются).
3. **Подключение надстройки** (`Application.COMAddIns`, `Connect=true`) и строка
   версии в нативном журнале `Slider_AI` («Запуск PowerPoint/Excel, Slider Charts v…»).
4. **Все типы диаграмм** из галереи редактора: по одной на отдельный слайд
   (PowerPoint) или лист (Excel). Подпись выбранного типа сверяется по шапке
   диалога, поэтому «всегда гистограмма» стала невозможной.
5. **Сохранение документа → полный перезапуск хоста → сохранность** всех
   диаграмм (`SLIDERAI*`-объекты на разных слайдах/листах, GUID совпадает).
6. **Чтение модели**: повторное открытие редактора на сохранённой диаграмме.

Каждый шаг даёт PASS/FAIL/NOTE с причиной; итоговый вердикт — `PASS`,
`PASS_WITH_NOTES`, `FAIL` или `NOT_RUN`.

## Запуск

```powershell
# оба хоста, все типы диаграмм, сверка с MSI
npm run qa:ms:quick-check -- -Msi "C:\ProgramData\Package Cache\{...}v12.0.1\SliderDiagram_corp_x64.msi"

# только PowerPoint, первые 3 типа галереи
pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -TargetApp powerpoint -MaxChartTypes 3

# без сверки с MSI (быстрее)
pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -SkipIdentity

# шаг выбора файла: одно действие «Из другого файла» должно дать ровно один
# запрос native.file.select* на JS-мосту (диалог не открывается: ответ
# формируется как у хоста). Регрессия двойного окна выбора файла.
pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -TargetApp powerpoint -MaxChartTypes 1 -SkipIdentity -PickerProbe

# выгрузка логов: кнопка «Выгрузить логи» на ленте, выбор категории в exportLogs,
# сохранение через нативный Save-диалог (UIA). ZIP остаётся в runRoot хоста.
pwsh -NoProfile -File scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1 -TargetApp powerpoint -MaxChartTypes 1 -SkipIdentity -ExportProbe
```

Параметры: `-TargetApp powerpoint|excel|both`, `-RunRoot`, `-Msi`,
`-ChartTypes` (явные подписи), `-MaxChartTypes`, `-SkipIdentity`,
`-Parallel`, `-StopTimeoutSeconds`, `-HostTimeoutSeconds`.

Результат: `receipt.json` + PNG-evidence в `-RunRoot`
(по умолчанию `artifacts/ms-office-quick-check/<время>/`).
Каталог `artifacts/` в git не попадает.

## Устройство

| Слой | Файл | Назначение |
| --- | --- | --- |
| оркестратор | `scripts/ms-office/Invoke-MsOfficeQuickCheck.ps1` | identity, порядок хостов, вердикт, cleanup |
| хост | `scripts/ms-office/lib/run-host.ps1` | две фазы + ожидание выхода процесса |
| фаза | `scripts/ms-office/lib/run-phase.ps1` | COM/UIA/CDP внутри отдельного процесса |
| веб-редактор | `scripts/ms-office/webview-editor.mjs` | CDP/Playwright: список типов, создание, сохранение, снимки |
| Windows-примитивы | `scripts/ms-office/lib/os-win.ps1` | Win32, UI Automation, EventLog, реестр, сверка payload |
| диагностика окон | `scripts/ms-office/lib/dump-windows.ps1` | тексты и снимки окон/модальных сообщений хоста для evidence |

Почему фазы в отдельных процессах: Office завершает процесс только после
освобождения всех COM-ссылок, а они живут до конца PowerShell-процесса.
Ожидание выхода хоста выполняет оркестратор, а не фаза.

Почему не параллельно по умолчанию: надстройки PowerPoint и Excel используют
**один профиль WebView2** (`%APPDATA%\SA`), поэтому в системе один browser
process и **один** CDP-порт; кроме того, открытие редактора требует активного
окна своего хоста. Параллельный режим (`-Parallel`) работает, если оба хоста
запускаются с ОДИНАКОВЫМИ аргументами окружения (общий порт) — иначе второй
экземпляр получает `HRESULT 0x8007139F` и показывает заглушку «требуется
WebView2» (см. [разбор](ms-office-webview2-conflict.md)). Чтение фигур
повторяется при `RPC_E_CALL_REJECTED`. Проверено 28.10.2026: `-Parallel` даёт
20/20 типов в обоих хостах за 225 с (последовательно — 265–285 с).

## Ограничения и границы доказательства

- Проверяется создание, сохранение и повторное открытие диаграмм, а не
  соответствие содержимого независимому оракулу (значения/геометрия/цвета).
- Лицензия в проверке — та, что установлена на ПК (в прогонах 28.10.2026 — DEMO).
  ENTERPRISE/FREE не переключаются.
- Копирование стиля (изменение 12.0.1) проверяется только как доступный путь
  ленты: диалог «Копировать стиль» открывается, но перенос стиля между двумя
  разными диаграммами требует отдельного оракула — NOT_RUN.
- Провайдер журнала `Slider_AI` общий для двух надстроек: при параллельном
  запуске записи перемешиваются, поэтому стартовые ошибки фиксируются как NOTE.
- Быстрая проверка не заменяет полный регресс и не доказывает отсутствие
  дефектов; вердикт привязан к host/build.

## Замеры 28.10.2026 (Windows 10.0.26220, Office 16.0.20527.20088, payload 12.0.1)

| Хост | Диаграмм | Время |
| --- | --- | --- |
| PowerPoint | 20/20 | ≈ 117 с |
| Excel | 20/20 | ≈ 146 с |
| Итого (последовательно, с identity и сверкой MSI) | 40/40 | ≈ 265–285 с |
