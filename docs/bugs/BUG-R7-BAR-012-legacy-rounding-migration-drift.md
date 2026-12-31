# BUG-R7-BAR-012 — миграция legacy-скругления не сохраняется в OLE

## Итог

`EXPECTED_FAILURE`. На текущей сборке диаграмма v15 корректно и без видимого
дрейфа мигрирует в runtime, но после штатного сохранения в PPTX остаётся старая
OLE-модель v15. При каждом повторном открытии миграция выполняется заново.

Исторический visual-drift из первого пакета текущим ретестом не воспроизведён:
пользовательская геометрия и устойчивый shape fingerprint совпали.

## Условия

- Редактор презентаций Р‑7;
- текущий установленный plugin tree: `199` файлов, config version `11.0.0`,
  SHA-256 дерева
  `F2E9D8127CF9024E8EA5623B984672D824FC7763A0C8384095A73892E814F663`;
- предыдущий pre-individual-rounding payload:
  `65878F7156E7C01930E2E9E9DF26480A3A44F3CB774568724AF34A58579181BC`;
- исходная «Гистограмма с накоплением»: модель версии `15`, legacy
  `roundedBar = 20`, индивидуальные `datasets[].options.roundedBar` отсутствуют;
- schema v3 PPTX/PNG/geometry сняты одним прогоном на предыдущем payload.

## Шаги

1. В предыдущей версии открыть legacy-диаграмму и сохранить canvas fingerprint,
   размеры элементов и фактические радиусы.
2. Установить проверяемый пакет.
3. Открыть тот же PPTX и тот же OLE-объект.
4. Сравнить изображение и геометрию до любых пользовательских изменений.
5. Убедиться, что runtime содержит `roundedBarShared=false` и разные
   per-column проценты.
6. Сохранить диаграмму и PPTX, полностью закрыть и снова запустить Р-7.
7. Повторно открыть диаграмму и прочитать модель OLE.

## Ожидаемый результат

- в меню показан геометрически эквивалентный процент `0..100`;
- изображение и радиусы до и после миграции совпадают с legacy-baseline;
- после сохранения OLE обновлена до версии не ниже `16`, содержит
  `roundedBarShared=false` и индивидуальные проценты столбцов;
- после restart повторно открывается уже сохранённая новая модель без повторной
  transient migration.

## Фактический результат

- runtime migration проходит: UI показывает `56,6%`,
  `roundedBarShared=false`, per-column значения различаются;
- пользовательские радиусы сохраняются с субпиксельным layout-допуском:
  `20 → 20,00035 px`; устойчивые shape fingerprints совпадают;
- после save OLE остаётся версией `15`, сохраняет `roundedBar=20`, не содержит
  `roundedBarShared` и per-column значений;
- после restart редактор снова гидратирует v15 и повторяет runtime migration.
- причина не связана с режимом «Только для чтения»: evidence показывает
  `isViewMode=false`, `canSave=true`, `canEdit=true`, `isLocalFile=true` и
  отсутствие read-only markers.

Точные fingerprints, runtime state, OLE read-back и массивы геометрии
сохраняются в локальных файлах:

```text
artifacts/rounding-legacy-baseline.json
artifacts/rounding-legacy-current.json
```

## Source evidence

Первый source-коммит `3f0112c5` после изменения сигнатуры
`resolveChartMaxBorderRadius(chart, target, skipLastDataset)` миграция продолжает
вызывать функцию в старой форме:

```ts
resolveChartMaxBorderRadius(this.currentChart, true)
```

Значение `true` теперь передаётся как `target`, а `skipLastDataset` остаётся
`false`. Следующий коммит `1a74977f` исправляет вызов, передавая `target` и
`skipLastDataset` раздельно. Проверенный plugin-пакет всё равно воспроизводит
дрейф и несохранённую миграцию. Поэтому история исходников является impact
evidence, но точная root cause бинарной сборки не считается доказанной без её
однозначной привязки к source commit.

## Автоматизация

```powershell
npm run test:r7:rounding:legacy
# установить проверяемое обновление
npm run test:r7:rounding
```

Тест: `tests/r7-desktop/bar-rounded-percent-regression.spec.ts`.

## Ретест 22.08.2026

Прежний `BLOCKED` снят: найден ближайший pre-rounding payload, на нём атомарно
пересоздан согласованный fixture. Три последовательных current-прогона
воспроизвели одну и ту же границу дефекта: runtime/geometry проходят, durable
OLE migration не происходит.

Добавлен schema v3 fail-closed контракт:

- legacy capture требует идентификатор предыдущего payload;
- PPTX, PNG, geometry и manifest создаются одним прогоном;
- manifest связывает PPTX и PNG через SHA-256 и фиксирует OLE count;
- manifest явно хранит legacy pixel value, а не ошибочно интерпретирует его
  как процент старого range control;
- PNG изначально имеет `reviewStatus: pending` и не становится утверждённым
  pixel baseline без отдельного review;
- preflight `npm run qa:r7:rounding-fixture:technical` проверяет техническую
  целостность всего набора без запуска
  Р-7;
- technical migration regression допускает `pending` PNG, но использует только
  integrity, legacy model, пользовательскую геометрию, runtime state и OLE
  read-back; visual approval остаётся отдельным gate;
- baseline PPTX никогда не перезаписывается: current test работает с копией
  `rounding-legacy-current.pptx`.

Процедура: `docs/qa/rounding-migration-fixture.md`.

## Ретест 24.08.2026

Focused-прогон на текущем установленном payload повторно подтвердил границу:

- legacy fixture технически валиден (`schemaVersion=3`, `OLE count=1`);
- файл доступен для редактирования (`canSave=true`, `canEdit=true`);
- при открытии runtime выполняет migration и показывает `56.6/100`, геометрия
  сохраняет legacy radius около `20 px`;
- после save OLE остаётся версией `15`, `roundedBarShared` и индивидуальные
  проценты отсутствуют, `roundedBar` остаётся legacy-значением `20`;
- после restart OLE остаётся legacy v15, а editor повторно строит runtime
  migration `56.6/100` из несохранённой legacy-модели.

Manifest теперь записывает reopen-state до assertions, поэтому evidence не
теряется при expected failure. Сценарий помечен Playwright `test.fail`:
наличие дефекта даёт `EXPECTED_FAILURE`, а исправление продукта станет
`unexpected pass` и потребует обновления verdict. Evidence:
`artifacts/rounding-legacy-current.json` и
`artifacts/rounding-legacy-current.pptx`.

Research baseline: `slider-charts-core@efcc7821`,
`slider-charts-ms-office@228b928b`, `charts-autotests@be589973` и установленный
plugin tree SHA-256 `F2E9D812…14F663`. SocratiCode health и оба product-index
— green; индекс tests сообщил failed incremental `fetch failed`, а linked
semantic query не завершился. `fallback_reason=INDEX_STALE/SEARCH_TIMEOUT`:
точные assertions, fixture и manifest проверены прямым чтением. Read-only
OpenCode review через `DeepSeek-V4-Pro` вернул `CODEX_FALLBACK_REQUIRED
(exit_1)`; выполнено локальное ревью ведущим агентом.
