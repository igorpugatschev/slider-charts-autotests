# BUG-R7-BAR-003: дата и время импортировались как строки General

> Исправление подтверждено автоматическим GUI-регрессом 20.08.2026.

Ручное воспроизведение:
[MR-BUG-003](MANUAL-REPRODUCTION.md#mr-bug-003--дата-неверно-отображается-на-диаграмме).

## Краткое описание

Ранее после привязки XLSX числовые serial-значения даты и времени
преобразовывались в строки, а number format становился `General`. На текущей
сборке этот симптом не воспроизводится. Необычное отображение корректно
импортированных форматов на самой диаграмме остаётся ожидаемой текущей логикой.

## Классификация

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / XLSX import / date-time formats |
| Тип | Functional / data conversion |
| Severity | Major |
| Priority | High |
| Статус | Fixed / verified by automated regression |
| Воспроизводимость | Не воспроизводится на текущей установленной сборке |
| Диаграмма | «Гистограмма с накоплением» (`bar`) |

## Окружение и тестовые данные

- Windows, редактор презентаций Р‑7, Desktop debug mode/CDP.
- Установлена тестовая сборка Slider Diagram; номер версии не используется как
  release oracle.
- Fixture: `data/common/xlsx/bar-number-format-matrix.xlsx`.
- `Date`: Excel serial `46247`, format `yyyy-mm-dd`, дата `2026-08-13`.
- `Time`: Excel serial `0.5242592593`, format `hh:mm:ss`, время `12:34:56`.

## Шаги воспроизведения

1. Создать отдельные `bar` и привязать `Date!A1:D4` и `Time!A1:D4`.
2. В редакторе данных проверить value, type, display и number format.
3. Сохранить диаграммы и PPTX, полностью перезапустить Р‑7.
4. Повторно открыть OLE и проверить те же свойства.

## Ожидаемый результат

- дата и время остаются числовыми Excel serial values;
- форматы `yyyy-mm-dd` и `hh:mm:ss` сохраняются;
- save/reopen/restart не меняют результат.

## Результат ретеста

Дата сохраняется как Excel serial `46247`, display `2026-08-13`, тип `d` и
эквивалентный date format `yyyy-MM-d`. Время сохраняется как serial
`0.5242592593`, display `12:34:56`, тип `d` и format `hh:mm:ss`. Оба состояния
проходят первый OLE reopen и полный restart Р‑7.

## Evidence и автоматический ретест

- Spec: `tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts`.
- Команда: `npm run test:r7:xlsx-number-matrix`.
- Последний ретест: `artifacts/bar-xlsx-format-matrix-1787210600057.json`.
- Презентация: `artifacts/bar-xlsx-format-matrix-1787210600057.pptx`.
- Слайды: 7 и 8.

Fixture независимо проверен: `Date` и `Time` содержат numeric cells. Verdict
строится по редактору данных, а не по тексту подписи диаграммы.
