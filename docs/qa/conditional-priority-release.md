# Условное форматирование: оригинальное вложение релиза

Задача 28132; root message 1037190. Fixture release-28554-conditional-original.xlsx
имеет SHA256 7C646172686B1EE0A6942C24C3E1CE9A2CA0AE61DFABE9152C31FFB9F9E9ABF9.
Независимый oracle: исходный OOXML priority/sqref/dxf и правила приоритета Excel.
Файл импортируется через штатный XlsxPreviewDriver; цвет читается из canvas
Luckysheet, не из одного bg модели. Native диапазон выбран перед pixel sample;
координаты учитывают отношение CSS/bitmap и исключают скрытый preview canvas.

Первый случай PASS: C4=3/red, E4=5/blue несмотря на более слабое красное правило.
Это позитивный случай пересечения классов правил и offset/hidden-column домена.
Полные EP/BVA/negative/restart строки ещё NOT_RUN; один случай не закрывает task.
Заливка диаграммы из таблицы требует отдельного штатного GUI-пути.

## Запуск

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
npx playwright test --project=r7-desktop tests/r7-desktop/conditional-priority-release.spec.ts --workers=1
```
