# BUG-R7-BAR-005: потеря текстовой секции custom format

> Исправление подтверждено строгим oracle редактора данных 20.08.2026.
> Актуальная проверка:
> [MR-BUG-005](MANUAL-REPRODUCTION.md#mr-bug-005--custom-format-с-текстовой-секцией).

Четырёхсекционный формат `0.00;[Red](0.00);"-";"TXT:"@` корректно
применяется при импорте: `abc` отображается как `TXT:abc`, `xyz` — как
`TXT:xyz`. После save, полного restart Р‑7 и reopen числовые секции остаются,
но текст отображается без префикса: `abc` и `xyz`.

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / XLSX number formats / persistence |
| Severity | Major |
| Статус | Fixed / verified by automated regression |
| Воспроизводимость | Не воспроизводится на текущей установленной сборке |

Fixture: `data/common/xlsx/bar-number-format-boundaries.xlsx`, лист
`TextSection`, диапазон `A1:D4`. Автоматический ретест:
`tests/r7-desktop/bar-xlsx-number-format-boundaries.spec.ts`, команда
`npm run test:r7:xlsx-number-boundaries`, слайд 5. Evidence:
`artifacts/bar-xlsx-format-boundaries-1787210744085.json` и `.pptx`. Все шесть
boundary-классов прошли import, OLE reopen, полный restart и OOXML-проверку.
