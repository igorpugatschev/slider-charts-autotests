# Общие данные условного форматирования

Версионированные точные копии трёх Windows fixtures, ранее находившихся только
в ignored artifacts. Содержат тестовые числа/заголовки/CF, без лицензий и auth.
Источники не редактировать во время сценариев: каждый case делает собственную
копию в уникальном runRoot, проверяет SHA256 до и после. Они доступны обоим
писателям через Git; Windows native PASS не является Mac PASS.

| Файл | SHA256 | Диапазон | Назначение |
| --- | --- | --- | --- |
| cf-extra-boundaries.xlsx | 8db4dc0ebe32dda329dea907ee2624bae67cafc5ded7d400e0048874ea318215 | Данные!A1:M4 | Включающая среднее граница: значения2/5/8; ниже5 — базовый, на5 и выше — красный |
| cf-edge-boundaries.xlsx | 80f3680c2ce8982e3acae547298b3b71812955eade8800aef75b1d53aff5a3af | Данные!A1:U4 | Процентные границы top/bottom, нули, повторы |
| cf-remaining-batch.xlsx | c71b576dda9bd2be4ab869b00b67443c51ec8257898885509a17b349abe9d108 | Данные!A1:AD4 |29условий, конфликтующие приоритеты/Cancel/Confirm; публичный route требует квалификации |

Заливка pattern solid задана и fgColor, и bgColor; это устраняет неоднозначность
ExcelJS/export при чтении разными host. Literal oracle закреплён native Excel
reference15.10.2026 и проверками значений/цветов; не вычисляется product formatter.
Сам файл не доказывает продуктовый PASS. В CF four-host suite по умолчанию
используются эти файлы; `CF_RELEASE_EXTRA_SOURCE`, `CF_RELEASE_EDGES_SOURCE`,
`CF_RELEASE_REMAINING_SOURCE` позволяют передать другую копию с тем же SHA.

Подготовка каждого native case: копия источника → собственный blank PPTX/XLSX →
bar chart → import указанного листа/диапазона → заливка из файла и gradient OFF.
Два дополнительных ряда состоят из нулей. Данные приведены literal в
`tests/r7-desktop/cf-four-host-release.spec.ts`. Import через XlsxPreviewDriver
относится к integration; native picker NOT_RUN. Для manager копия получает
короткие заголовки, только row1; XML CF/числа/styles проверяются неизменными,
новый SHA фиксируется отдельно. Нет доступной toolbar — TESTABILITY_GAP,
скрытый trigger не заменяет пользовательский маршрут.

Запуск из корня framework, при свободном согласованном GUI:

```powershell
$env:CF_RELEASE_ENABLED='1'
$env:SLIDER_R7_RUNNER_ENABLED='true'
$env:CF_RELEASE_HOST='slide'
$env:CF_RELEASE_CASE='average'
npx playwright test tests/r7-desktop/cf-four-host-release.spec.ts --project=r7-desktop --workers=1
```

Выбрать свой уникальный `SLIDER_R7_ARTIFACT_ROOT` перед запуском. Cell reopening
и manager public route сейчас имеют отдельные gaps; failing native cases
известных продуктовых ошибок не включать в быстрый unit PASS.
