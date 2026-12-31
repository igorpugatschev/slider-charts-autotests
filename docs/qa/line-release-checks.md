# Проверки линий релиза 28554

## Test basis и критерий

Требования 26926/28074/28434 получены из карточек Битрикс; core dcbd0ebb,
desktop 77c4e687. Связь установленного payload с commit UNKNOWN.
28074: whole → single → Ctrl multiple/toggle; свойства только выделенных
отрезков, неизменные данные/легенда, отмена, сохранение и восстановление.
Классы: одиночный/множественный выбор; домен: сегмент×цвет×толщина×состояние;
границы: 2/3/4 точки, первый/последний сегмент; позитивные: видимые изменения;
негативные: неизменные соседи/данные и ESC. Swatch и пиксели — независимый
цветовой oracle, значения и отношения толщин защищают persistence.

## Результаты

- 28074 PASS: 2/3/4 точки, цвета/canvas, толщина/пунктир, Ctrl, соседи, отмена и restart.
- Файл редактора 11.0.0: данные, конечные координаты и легенда после restart PASS.
  Это один известный файл; прежний визуальный вид и файлы до появления
  segmentOverrides не подтверждены. Функциональный вердикт PASS имеет это ограничение.
- 28434: 4 серии PASS, 5/6 FAIL на пятой линии; 3/4/6 категорий не устраняют
  Runtime TypeError forEach. BUG-R7-LINE-002 в управляющем отчёте.
- 26926 PASS: пять сценариев global checkbox → импорт → маркеры/сегменты;
  2/3 точки, отрицательные/ноль/пустая ячейка, off, canvas и полный restart.
  Независимый oracle — явная заливка XLSX. Значения/размер диапазона защищены.
  Исходное состояние checkbox восстановлено; системный файловый диалог исключён.

## Запуск

Установить SLIDER_R7_RUNNER_ENABLED=true в текущем PowerShell, затем
`npx playwright test --project=r7-desktop tests/r7-desktop/line-segment-release.spec.ts --workers=1`
или line-legend-color-release.spec.ts. Для легенды SLIDER_LINE_CATEGORY_COUNT
задаёт 3…8 категорий (по умолчанию 4). Не запускать desktop сценарии параллельно.

Артефакты: release-28554-line-two-points.json, line-segment-cancel-restore.json,
line-legacy.json, line-legend-runtime.json, line-six-categories.json,
line-three-categories.json в artifacts/. GUI preparation через API отдельно
от native pointer/меню проверяемых действий.

Происхождение [старого PPTX](../../data/common/pptx/README.md).

26926 запускается тем же способом: tests/r7-desktop/line-cell-fill-release.spec.ts.

Последний прогон пунктирного стиля: 4/4 PASS, artifacts/release-28554-line-dashed-complete.json.
