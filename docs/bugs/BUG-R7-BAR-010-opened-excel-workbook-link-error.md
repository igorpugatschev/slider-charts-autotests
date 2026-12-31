# BUG-R7-BAR-010: ошибка привязки из открытой книги Excel — исправлено

> Исправление подтверждено автоматическим GUI-регрессом 20.08.2026.

Ручное воспроизведение:
[MR-BUG-010](MANUAL-REPRODUCTION.md#mr-bug-010--ошибка-привязки-из-открытой-книги-excel).

## Краткое описание

Для одного и того же сохранённого XLSX привязка через выбор локального файла
работает, а получение диапазона из уже открытой книги Excel завершается
ошибкой и не создаёт рабочую привязку.

## Классификация

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / Office bridge / opened workbook data link |
| Тип | Functional / integration |
| Severity | Critical |
| Priority | Highest |
| Статус | Fixed / verified by automated regression |
| Диаграмма | «Гистограмма с накоплением» (`bar`) |

## Ожидаемый результат

Slider Diagram получает путь, лист и выделенный диапазон уже открытой
сохранённой книги, показывает данные в редакторе и позволяет создать привязку.
Результат должен быть эквивалентен контрольному импорту того же диапазона из
локального XLSX.

## Исторический фактический результат

Ветка локального файла завершается успешно. Ветка открытой книги показывает
ошибку; рабочая привязка не создаётся. Точный текст ошибки фиксируется при
каждом ретесте и не подменяется предположением.

## Подтверждение из исходного кода

Product source используется только для чтения:

- `slider-charts-core/src/controllers/editor/chartEditor.ts`,
  `openXLSXSpreadsheetPreview`: значение `file_open` вызывает отдельную ветку;
- `slider-charts-core/src/controllers/dataLinks/SpreadsheetLinkController.ts`,
  `getOpenedFileLink`: запрашивает `getSelection(true)`;
- `slider-charts-core/src/utils/xlsxUtils.ts`, `getExternalSelection`: обращается
  к локальному Office bridge `api/rpc?command=getRangeSelection`;
- локальный файловый импорт проходит через другую ветку XLSX parser, поэтому
  его успешность не доказывает работоспособность opened-workbook flow.

## Автоматизация

Сценарий зарегистрирован как
`bar.transition.data-link.opened-excel-workbook` и реализован в
`tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts` с командой
`npm run test:r7:xlsx-opened-workbook`. Автотест:

1. открыть синтетическую сохранённую XLSX-книгу и выбрать заполненный диапазон;
2. в презентации создать `bar` и вызвать ветку `file_open`;
3. сохранить текст ошибки, console/network evidence и состояние links;
4. после исправления завершить merge, проверить редактор данных,
   save/reopen/restart;
5. в `finally` закрыть все тестовые процессы Р‑7.

Актуальный автоматический ретест явно выделяет `General!A1:D4` в открытом
табличном редакторе Р‑7, получает оба ответа Office bridge с HTTP 200, создаёт
file link, сохраняет диаграмму/PPTX и после полного restart подтверждает тот же
link в OLE и точное восстановление runtime-ячеек. Evidence:
`artifacts/bar-opened-excel-workbook-1787210454335.json` и `.pptx`. После
прогона процессы Excel и Р‑7 отсутствуют.
