# Недоступная привязка при открытии — 28802

Независимый контракт 28554/1038388: понятный диалог с источником, remove/cancel.
Cancel не меняет диаграмму, remove открывает без недоступной связи.
Core dcbd0ebb / desktop 77c4e687; payload→source UNKNOWN.
Классы: valid/missing sheet/missing file; домен: причина×действие×restart;
границы: 0/1 недоступная связь; позитивные: восстановление/удаление;
негативные: cancel сохраняет SHA файла и host model. Несколько связей и
локальный лист Р‑7 требуют отдельной проверки.

Source: getUnavailableDataLinks → batchProcessLinks → batchGetData;
index.handleChartData → confirmRemoveUnavailableDataLinks → cancel closeWindow
или remove → linksController.remove → openEditor. Сбой resolve AST не является
вызовом чужих ChartData.resolve: это Promise callback. Runtime — primary.

Запуск: включить SLIDER_R7_RUNNER_ENABLED=true и выполнить
`npx playwright test --project=r7-desktop tests/r7-desktop/unavailable-link-release.spec.ts --workers=1`.
Файлы генерируются в artifacts/. Меняются только свои XLSX/PPTX;
исходники продукта не меняются. Статус запуска сохраняется в JSON.

Промежуточно: cancel sheet/file PASS; remove сохраняет host, но API save
сохранил старую связь (два повтора). Реальное Ctrl+S с фокусом host: sheet/remove
PASS, включая PPTX и restart. Это расхождение интеграционного save, не
подтверждённый дефект пользовательского сценария. По умолчанию используется
Ctrl+S; SLIDER_LINK_SAVE=api включает только диагностическое сравнение.

## Вердикт Р‑7

PASS: external sheet/file × cancel/remove, две связи (доступный сосед),
локальный лист Spreadsheet × cancel/remove; восемь ветвей из целевых запусков.
Первые сбои CDP discovery и подготовки XLSX отмечены отдельно; общий прогон
с техническим падением не объявлен полностью зелёным.

SLIDER_LINK_COUNT=2 включает две независимые связи категорий/данных.
Локальные случаи: tests/r7-desktop/local-sheet-unavailable-release.spec.ts;
probe: r7-spreadsheet-local-probe.spec.ts. Запуск аналогичен команде выше.
SpreadsheetDiscovery наследует WindowsTargetDiscovery только в тесте;
process ownership/port/lock/cleanup сохраняются. Локальный fixture исключает
лист из workbook declaration и сохраняет OLE, остальные entries не удаляются.
