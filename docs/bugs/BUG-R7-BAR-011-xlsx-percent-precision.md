# BUG-R7-BAR-011: raw value процента повреждается при импорте XLSX

Ручное воспроизведение:
[MR-BUG-011](MANUAL-REPRODUCTION.md#mr-bug-011--округление-raw-value-процента).

## Краткое описание

При импорте процента Slider Diagram сохраняет отображение `12.35%` и формат
`0.00%`, но меняет исходное числовое значение Excel. Дефект подтверждён:
Excel-подобный лист должен хранить raw value отдельно от number format и
производного display.

## Классификация

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / XLSX import / percentage values |
| Тип | Functional / data precision |
| Severity | Major |
| Priority | High |
| Статус | OPEN / CONFIRMED / AUTOMATED EXPECTED FAILURE |
| Диаграмма | «Гистограмма с накоплением» и «100% гистограмма с накоплением» |

## Окружение и данные

- Windows, редактор презентаций Р-7, Desktop debug mode/CDP.
- Fixture: `data/common/xlsx/bar-number-format-matrix.xlsx`.
- Лист `Percent2`, диапазон `A1:D4`.
- Контрольная ячейка: raw value `0.12345`, format `0.00%`, display `12.35%`.

## Шаги воспроизведения

1. В Excel открыть `Percent2`, выбрать контрольную числовую ячейку и
   зафиксировать raw value `0.12345`, format `0.00%`, display `12.35%`.
2. Создать `bar` и привязать `Percent2!A1:D4`.
3. Сохранить диаграмму, повторно открыть её OLE-редактор и выбрать ту же
   ячейку в редакторе данных.
4. Сравнить raw value, format и display с Excel.
5. Сохранить PPTX, полностью перезапустить Р-7 и повторить проверку.

## Ожидаемый результат

Контракт `preserve-source-raw-value`: raw value остаётся `0.12345`, display —
`12.35%`, format — `0.00%` после import/save/reopen/restart. Машиночитаемый
decision packet:
`docs/qa/decisions/bar-a115-percent-precision.json`.

Независимый oracle:

- подтверждённая пользователем модель компактного Excel-подобного листа;
- [Microsoft Excel number formats](https://support.microsoft.com/en-US/Excel/get-started/available-number-formats-in-excel):
  number format изменяет отображение, но не underlying value;
- [SheetJS Cell Objects](https://docs.sheetjs.com/docs/csf/cell/): `cell.v` —
  raw value, `cell.z` — number format, `cell.w` — производный formatted text.

## Фактический результат

На текущем plugin tree
`F2E9D8127CF9024E8EA5623B984672D824FC7763A0C8384095A73892E814F663`
raw value равен `0.125` после импорта, OLE reopen и полного process restart.
Он не совпадает с исходным `0.12345`. Display и format остаются `12.35%` и
`0.00%`.

## Evidence и автоматический ретест

- Spec: `tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts`.
- Команда: `npm run test:r7:xlsx-number-matrix`.
- Последний ретест: `artifacts/bar-xlsx-format-matrix-1787562046121.json`,
  SHA-256
  `09E21DCD2A896C328887BA3F348488796B3E7DD9312CEAFEA2C24FD138FF408E`.
- Презентация: `artifacts/bar-xlsx-format-matrix-1787562046121.pptx`, SHA-256
  `E13F3D7F3ABC52B9067F5A14D71C1B1D3D0329686256327C7675200EE232AC2F`.

Desktop spec применяет строгий raw-value oracle на всех этапах и оформлен как
expected-failure; исправление продукта будет обнаружено как unexpected pass.

Ретест 27.08.2026 на «100% гистограмме с накоплением» подтвердил `0.125`
после импорта, повторного открытия и полного перезапуска. Evidence:
`artifacts/100percent-xlsx-format-matrix-1787831680146.json`, SHA-256
`55211375BCD22BC0891BBFF4E9CABCD9150401A6B38D7752D4DD6C108DDDB916`.
