# BUG-R7-BAR-004: accounting persistence после перезапуска Р-7

> Исправление подтверждено строгим oracle редактора данных 20.08.2026.
> Актуальная проверка:
> [MR-BUG-004](MANUAL-REPRODUCTION.md#mr-bug-004--accounting-на-отдельных-слайдах).

При импорте Excel accounting format
`_("$"* #,##0.00_);_("$"* (#,##0.00);_("$"* "-"??_);_(@_)` корректно
отображается и сериализуется. После save, полного restart Р‑7 и reopen OLE на
слайде 2 вместо accounting-данных открываются данные слайда 1 с форматом
`#,##0.000`. В сохранённой OOXML-модели слайда 2 также находится
`#,##0.000`.

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / XLSX links / OLE persistence |
| Severity | Major |
| Статус | Fixed / verified by automated regression |
| Воспроизводимость | Не воспроизводится на текущей установленной сборке |

Шаги: импортировать `Accounting!A1:D4` из
`data/common/xlsx/bar-number-format-boundaries.xlsx` на второй слайд,
сохранить диаграмму и PPTX, перезапустить Р‑7 и повторно открыть OLE второго
слайда.

Ожидается сохранение значения `1234.5`, accounting display и исходного format.
Фактически возвращается значение `1234.5678`, display `1 234,568` и
`#,##0.000` с первого слайда.

Автоматический ретест:
`tests/r7-desktop/bar-xlsx-number-format-boundaries.spec.ts`, команда
`npm run test:r7:xlsx-number-boundaries`, слайд 2. Evidence:
`artifacts/bar-xlsx-format-boundaries-1787210744085.json` и `.pptx`. Все шесть
boundary-классов прошли import, OLE reopen, полный restart и OOXML-проверку.
