# Выравнивание таблицы — релиз 28554

Задача 28662. Oracle: описание карточки и сообщение 1033142, default слева/сверху.
Исследование алгоритмов и модель пяти техник: control-plane/docs/slider-diagram-autotests/task-28662-release-research.md.
Сценарии E2E: 1/2 выделенные соседние ячейки; left/center/right × top/center/bottom;
невыбранная ячейка, пустой текст, отмена submenu, save/restart. Fixture явно
задаёт 2×3 ячейки с текстом и запасом высоты; первое падение из-за обращения к
отсутствующей третьей ячейке default-таблицы исключено из продуктового evidence.
Текущий результат нужно читать из manifest, полного PASS пока нет.

```powershell
$env:SLIDER_R7_RUNNER_ENABLED='true'
npx playwright test --project=r7-desktop tests/r7-desktop/table-alignment-release.spec.ts --workers=1
```

Матрица расширена до 1/2/3 выбранных ячеек; третья пустая. Ширины fixture
80 px обеспечивают видимый hit target. Geometric oracle использует DOM Range
для текста: расстояния до границ/равенство отступов в центре, с допуском
на font metrics. CSS и модель остаются supporting evidence.

Ретест geometric oracle: 3/3 PASS, artifacts/release-28554-table-alignment-visible.json.
Все девять пар для 1/2/3 ячеек, отмена и restart; task 28662 PASS в принятом объёме.
