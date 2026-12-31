# Массовое выделение дат задач Ганта

28486: PASS в Р-7, финальный прогон 4/4, manifest artifacts/release-28554-gantt-review-verified.json.
Требования и исследование: control-plane/docs/slider-diagram-autotests/task-28486-release-research.md.
Пять техник: single/subset/all/legacy, выбор×меню×restart, 0/1/2/3 даты,
позитивные текст и геометрия, негативные Escape и неизменность соседей/интервалов.
Позиции/режимы/смешанный формат/font/color, subset bold, OLE и полный restart.
Старый файл: шесть видимых полос, скрытые даты и интервалы; попиксельный эталон UNKNOWN.
Независимое read-only ревью Opus проверено Codex; устранены пробелы assertions.
Гонки готовности host/model исправлены ожиданием; ранний дополнительный OLE
не воспроизведён после контроля пустого файла/host, причина UNKNOWN.

Запуск из корня framework: включить SLIDER_R7_RUNNER_ENABLED=true и выполнить
`npx playwright test --project=r7-desktop tests/r7-desktop/gantt-task-date-selection-release.spec.ts --workers=1`.
Происхождение [fixture](../../data/common/pptx/README.md).
