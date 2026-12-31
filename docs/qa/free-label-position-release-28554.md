# 28066: свободное позиционирование — исследование и тест-дизайн

Точная задача: «Диаграммы. Реализация свободного (абсолютного) позиционирования
меток данных». Источник — task 28066 и чат релиза 28554, прочитаны 06.10.2026.
Контракт отмены принят в сообщениях 1038532–1038544, click без перемещения
не должен менять позицию (1038408), одна категория должна поддерживать
свободное смещение вдоль оси категорий (1039380).

Core dcbd0ebb4d8089a4690acdc93b2fd6cf243c8189, graph READY 1143 файла / 4201
import edges / 5555 symbols / 25149 call edges, unresolved 58%. Семантический
индекс завершён: 3437 chunks, health OK, watchers активны. Linked search
MoveLabelPositionOption/mousedown/selection подтвердил контекст и модуль.
Symbols/createSample flow depth2 и impact manualLabelPosition повторно
подтверждены после catch-up. Первоначальный fallback INDEX_STALE снят;
исторические выводы отделены от новой проверки.
Текущий plugin восстановлен пользователем после отсутствия вкладки; версия
config 11.0.1 не является доказательством соответствия payload commit.

## Путь и зависимости

BarChartControllerBase constructor регистрирует mousedown для DatalabelsContextMenu
с MoveLabelPositionOption / MoveLabelPositionContextResolver. Graph query
bar controller подтвердил resolver import; query move option подтвердил
PlainDraggable, SnapController/SnapView и manualLabelPosition. Символ getContext
resolver найден; запрос resolve дал NO_SYMBOL. Arrow fields onMove/finish
также NO_SYMBOL: вызовы подтверждены точным чтением, DYNAMIC_RUNTIME.

Путь: selection и native mousedown -> delayed sample/slots -> pointer coordinates
через containerScale -> finish. Mouseup с изменённой позицией выбирает snap align
или applyManualPosition; Escape вызывает cancel. Resolver пишет manualPosition
через chartController.setDataLabelProperty, сбрасывает adjust. Позиция выражена
в значениях шкал, поэтому createManualLabelPlacement использует chart scales,
anchor center и target center. Layout / canvasUtils восстанавливают координаты
через resolveManualLabelCenter. Persisted chart model восстанавливается при
повторном открытии OLE. Непосредственный runtime readback не заменяет restart.

SocratiCode flow createManualLabelPlacement показал resolveCanvasScales,
getScaleValueForPixel, discrete index interpolation и finite checks; depth3
обрезает дальнейшие helpers. Impact manualLabelPosition depth2 — 8 файлов,
включая label/layout, legend, scale events и selection. Impact move option
вернул 0, но import graph показывает потребителей: 0 не означает отсутствие
runtime-влияния. Однокатегорийная discrete index ветвь использует длину оси;
при нескольких категориях — центры видимых элементов. Дискретная шкала,
continuous scale, reverse и resize требуют отдельных точек домена.

## Независимый oracle и пять техник

| Техника | Случаи и expected |
| --- | --- |
| Эквивалентность | обычная/итоговая, auto/manual, один/группа, bar/grouped/line и остальные типы; отменённое/применённое действие. Первый блок покрывает обычные метки bar/grouped/line. |
| Домен | число категорий × тип × направление осей × положение anchor/target × selection; positive drag в обеих координатах при 1 и 2 категориях, сохранение тех же данных |
| Границы | 1/2 категории — граница single-category алгоритма; нулевое смещение long-click; край chart и исчезновение категории ещё NOT_RUN |
| Позитивные | обычный native drag меняет обе координаты, задаёт manual position, сохраняет исходные значения и восстанавливает placement после полного restart |
| Негативные | Escape после drag не меняет исходную позицию/placement/данные; long-click без движения не изменяет позицию; invalid axes/неподдерживаемые комбинации ещё NOT_RUN |

Ожидания заданы пользовательскими контрактами и инвариантом «перемещение
оформления не меняет данные». Тест не вычисляет expected через тот же
алгоритм интерполяции. Проверяется направление видимого движения, отсутствие
смещения при отмене и точное сохранение placement после restart. Допуск 1 px
для неизменной позиции — техническая погрешность измерения, не product limit.
Данные задаются существующим integration seam setData; drag/ESC — нативные
события CDP. Это GUI/integration проверка переноса, не E2E ввода таблицы.

## Покрытие и оставшиеся обязательства

Первый постоянный блок: шесть случаев (bar/groupedBar/line × 1/2 категории).
Не закрывает всю задачу: итоговые и групповые метки, reset, выноска,
out-of-bounds, resize/reverse, исчезновение категории, совместимость стиля
и остальные диаграммы остаются NOT_RUN. На этот блок не переносится status
старого source-characterization BAR-A063.

Запуск из charts-autotests:

~~~powershell
$env:SLIDER_R7_RUNNER_ENABLED = 'true'
npx playwright test --project=r7-desktop tests/r7-desktop/free-label-position-regression.spec.ts --workers=1
~~~

## Результат 06.10.2026

Пять применимых случаев первого блока PASS: bar/groupedBar × 1/2 и line × 2.
line × 1 — воспроизводимый FAIL: корректное значение 10, marker radius 6,
label.isHidden=false, но element.x=NaN, skip=true и runtime labels=[].
Screenshot free-label-line-1-1791271644152.png подтверждает пустую диаграмму
при наличии легенды. Подробный дефект хранится в управляющем слое.

Подготовка линии использует штатное toggleLabelsVisibility. Логические
координаты преобразуются через chart.width/height, а не bitmap canvas.
Контекстное меню закрывается нативным click вне данных перед следующим drag;
ранние ошибки подготовки не являются продуктовыми дефектами. Для line
reopen допускает нормализацию сериализации; независимые values/manualPosition
сравниваются точно. Все остальные обязательства полного объёма остаются открыты.
