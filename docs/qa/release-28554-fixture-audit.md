# Аудит предпосылок Excel-регресса 12.0.0

Источники core dcbd0ebb и desktop 77c4e687, установленный payload 202 файла.
Начальный набор: 3 фактических PASS, 13 падений; 5 ожидаемых исторических
падений учитываются отдельно от успешных продуктовых проверок.

## Пользовательский формат даты

ExcelJS превращает mm-dd-yy во встроенный numFmtId=14. В таком файле нет
custom numFmt; прежнее падение не доказывает потерю пользовательского формата.
Fixture теперь явно содержит numFmtId=164, formatCode=mm-dd-yy; guards
проверяют структуру перед импортом. Expected string и числовые serial dates
не ослаблены. Повторная GUI-проверка импорта/save/restart PASS (31,1 с).
Первый корректный запуск прошёл импорт, затем оборвался CDP; он не PASS.

## Видимость оси

Date-axis сценарий не должен зависеть от default style. Перед открытием
меню явно включается категориальная ось через controller.editScale и проверяется
display=true. SocratiCode symbol/flow: ChartJSScalesService.editScale,
src/charts/chartjs/chartJSScalesService.ts:342–381; controller и scaleMenu
являются callers, настройки сохраняются через saveOptionsToChartData.
Это подготовка fixture, проверяемые форматы и перезапуск не изменены.

## Команды

PowerShell, из корня charts-autotests:

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
npx playwright test --project=r7-desktop tests/r7-desktop/bar-xlsx-custom-date-format.spec.ts tests/r7-desktop/bar-xlsx-date-axis.spec.ts --workers=1
```

Другие падения таблиц/формул/обновления требуют отдельного runtime/oracle
анализа. Старую пометку test.fail нельзя считать свежим подтверждением бага.

## Таблица: ручной resize и reopen

Исходный task-28556-table-resize.md разделяет minimum20 ручной ячейки и
видимость всего масштабированного объекта. После reopen GUI проверяет
ненулевые столбцы и прежние отношения ширин, а не абсолютный экранный порог20.
Порог при двух ручных перетаскиваниях сохранён. Источник supporting:
TableChart.svelte.getSize делит DOM bounds на scaleFactor/transform.
Font submenu закрывается при изменении; тест повторно открывает меню перед
следующим значением 16/18/48, expected размеров и роста текста не меняется.
Ретест обязателен до оценки продукта.

## Меню даты и 28302 — 06.10.2026

Locator «Формат даты» устарел: имя пункта показывает текущий формат.
Обновление locator оставило прежние expected. dd.MM.yyyy и yyyy save/restart
PASS; сброс третьей даты дал 13.10.2026 вместо прежнего 2026.10.13, test basis
начального отображения ещё проверяется, дефект сброса не подтверждён.

Три формата задачи 28302 на 1/2/31 мая: май.2026, 05.2026, май.26 — 3/3 PASS,
artifacts/release-28554-month-formats.json. XLSX fixture на runtime создаётся
из bar-date-axis.xlsx заменой независимых serial дат 46143/46144/46173.
Полное покрытие всех мест применения и негативных состояний пока открыто.

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
npx playwright test --project=r7-desktop tests/r7-desktop/bar-xlsx-date-axis.spec.ts --grep 'MMMyyyy|MM.yyyy|MMMyy' --workers=1
```
