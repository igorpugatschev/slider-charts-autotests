# BUG-R7-BAR-002: потеря decimal format после перезапуска Р-7

> Повторно открыт по строгому oracle редактора данных текущей тестовой сборки.
> Актуальная ручная проверка:
> [MR-BUG-002](MANUAL-REPRODUCTION.md#mr-bug-002--persistence-integerdecimalcurrency).

## Краткое описание

При импорте XLSX в «Гистограмму с накоплением» формат `#,##0.00`
первоначально распознаётся корректно. После сохранения
диаграммы, сохранения PPTX, полного перезапуска Р‑7 и повторного открытия OLE
ячейки имеют формат `General` и исходное отображение числа. В OLE/OOXML-модели
исходные форматы также отсутствуют.

## Классификация

| Поле | Значение |
| --- | --- |
| Компонент | Slider Diagram / XLSX-привязки / persistence |
| Тип | Functional / data formatting |
| Severity | Major |
| Priority | High |
| Статус | Open / regression на текущей тестовой сборке |
| Воспроизводимость | Воспроизведено строгим GUI-регрессом |
| Диаграмма | «Гистограмма с накоплением» (`bar`) |

## Окружение и предусловия

- Windows, редактор презентаций Р‑7, Desktop debug mode/CDP.
- Установлена тестовая сборка Slider Diagram; номер версии не используется как
  release oracle.
- Fixture: `data/common/xlsx/bar-number-format-matrix.xlsx`.
- Основной лист: `Decimal2`, диапазон `A1:D4`. `Integer` и `Currency` —
  контрольные PASS-классы.
- Первый лист `General` является контрольным и для этого сценария не
  используется. Формат проверять в числовых ячейках `B2:D4` целевого листа.

## Шаги воспроизведения

1. Создать `bar` и привязать соответствующий лист fixture, диапазон `A1:D4`.
2. Убедиться, что сразу после импорта видно `1,234.57`, а runtime format равен
   `#,##0.00`.
3. Сохранить диаграмму и PPTX.
4. Закрыть Р‑7, повторно открыть PPTX и OLE-редактор диаграммы.
5. Проверить значения, отображение и number format.

## Ожидаемый результат

Значение и формат Excel сохраняются без изменений после save/restart/reopen;
формат остаётся доступен в редакторе данных.

## Фактический результат

| Лист | До сохранения | После restart/reopen |
| --- | --- | --- |
| `Integer` | `1,235`, `#,##0` | PASS: `1,235`, `#,##0` |
| `Decimal2` | `1,234.57`, `#,##0.00` | FAIL: format `#,##0`, теряется `.00` |
| `Currency` | `$1,234.50`, `"$"#,##0.00` | PASS |

Для `0.00%`, scientific, custom unit, negative custom format и hidden zero в
том же прогоне persistence проходит. Значит, дефект не является общей потерей
всех `contexts.numberFormats`.

## Evidence и автоматический ретест

- Spec: `tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts`.
- Команда: `npm run test:r7:xlsx-number-matrix`.
- Последний focused-ретест 24.08.2026:
  `artifacts/bar-xlsx-format-matrix-1787552428810.json`.
- Презентация: `artifacts/bar-xlsx-format-matrix-1787552428810.pptx`.
- Слайды: integer 1 — PASS; decimal-2 2 — FAIL после process restart.

На текущем payload дефект повторно подтверждён только для `Decimal2` после
полного restart. `Integer` закрыт как PASS. `Percent2` отдельно не проходит OLE reopen и restart;
он относится к самостоятельному oracle точности процента и не расширяет
границы `BUG-R7-BAR-002`.

Expected-failure автоматически станет неожиданным PASS, когда decimal format
и значение сохранятся в редакторе данных после полного restart/reopen.
