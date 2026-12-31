# BUG-R7-BAR-007: пустой диапазон XLSX очищает данные диаграммы

После смены валидной привязки на пустой диапазон `Z999:Z1000` datasets
диаграммы очищаются вместо сохранения последнего валидного состояния. Возврат
к `B13:I16` восстанавливает данные.

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / XLSX links / invalid range |
| Severity | Critical |
| Статус | Open, automated expected failure |
| Воспроизводимость | 1/1 |

Автотест: `tests/r7-desktop/bar-xlsx-number-formats.spec.ts`.

Ретест 27.08.2026 на «100% гистограмме с накоплением» повторил очистку данных
на пустом диапазоне; возврат к валидному диапазону восстановил значение.
Evidence: `artifacts/100percent-xlsx-number-formats-1787826283793.json`.
Ручной кейс: [MR-BUG-007](MANUAL-REPRODUCTION.md#mr-bug-007--пустой-диапазон-очищает-данные-диаграммы).

Последний ретест 22.08.2026: дефект воспроизводится, `invalidRangePreserved`
равен `false`; контроль повреждённого XLSX сохраняет данные
(`corruptedPreserved=true`). Evidence:
`artifacts/bar-xlsx-number-formats-1787390717089.json`.

Ретест 24.08.2026 на текущем установленном payload: `EXPECTED_FAILURE`
воспроизведён повторно. Пустой `Z999:Z1000` возвращает ноль source cells,
изменяет модель (`changed=true`) и удаляет последнее валидное значение;
`invalidRangePreserved=false`. Возврат к `B13:I16` восстанавливает linked
dataset. Соседние контроли прошли: повреждённый XLSX сохраняет данные,
отсутствующий источник получает status `error`, save/restart выполняются.
Evidence: `artifacts/bar-xlsx-number-formats-1787557948316.json`.

Source-derived путь на `slider-charts-core@efcc7821`:
`SpreadsheetLinkService.batchGetFilesData → batchProcessLinks →
updateChartDataFromLink → spreadsheetAdapter.updateFromLinkData`. Ветка update
отклоняет только отсутствующий `data`, но пустая матрица диапазона является
truthy, получает новый hash и передаётся адаптеру — это объясняет blast radius,
но не используется как product oracle. Независимый oracle — принятый контракт:
ошибочный/пустой источник не заменяет последнее валидное пользовательское
состояние, а возврат к валидному диапазону восстанавливает связь.

SocratiCode health и product-index — green; symbols/flow/impact подтвердили
9 callers и путь до `SpreadsheetLinkController`. Tests-index остаётся
`INDEX_STALE` после failed incremental update, поэтому точный test/evidence
проверен прямым чтением. OpenCode Router (`MiniMax-M2.7`) вернул
`CODEX_FALLBACK_REQUIRED (exit_1)`; выполнено локальное ревью test design.
