# Legacy fixture для миграции скругления

## Назначение

Fixture доказывает, что диаграмма, созданная предыдущей версией SliderDiagram,
не меняет внешний вид после открытия, сохранения и повторного запуска на текущей
версии. Product verdict допустим только для атомарно снятого и отдельно
утверждённого набора:

```text
rounding-legacy-baseline.pptx
rounding-legacy-baseline.png
rounding-legacy-baseline.json
```

Существующие до schema v3 файлы нельзя «починить» подстановкой hash: это не
доказывает, что geometry, PNG и PPTX получены из одного legacy-прогона.

## Захват на предыдущей версии

1. Установить именно предыдущий payload и зафиксировать его обезличенный build
   id или SHA-256.
2. Закрыть все процессы Р-7.
3. Выполнить:

   ```powershell
   $env:SLIDER_R7_BUILD_ID = '<previous-payload-id>'
   npm run test:r7:rounding:legacy
   Remove-Item Env:SLIDER_R7_BUILD_ID
   ```

4. Убедиться, что manifest имеет `schemaVersion: 3`, содержит SHA-256 PPTX и
   PNG, `oleCount: 1`, legacy pixel value, geometry и
   `reviewStatus: pending`.
5. Открыть PNG и PPTX, визуально подтвердить, что это одна «Гистограмма с
   накоплением» с ожидаемым legacy-скруглением. После review изменить только
   `visual.reviewStatus` с `pending` на `approved`.
6. Выполнить `npm run qa:r7:rounding-fixture:technical`. Ожидается
   `status: PASS`: этот gate подтверждает целостность PPTX/PNG/manifest,
   build identity, OLE count и техническую geometry-модель без присвоения
   независимого visual verdict.

Значение build id и hashes являются идентификаторами test basis, не секретами.
Fixture хранится локально в `artifacts/` и не коммитится.

### Отдельный fixture для «100% гистограммы с накоплением»

Обычный `rounding-legacy-baseline.*` нельзя переиспользовать: он содержит
другой пользовательский тип диаграммы. На предыдущем payload нужно отдельно
выполнить:

```powershell
$env:SLIDER_R7_BUILD_ID = '<previous-payload-id>'
npm run test:r7:percent:rounding:legacy
Remove-Item Env:SLIDER_R7_BUILD_ID
npm run qa:r7:percent-rounding-fixture:technical
```

Команда создаёт атомарную тройку `100percent-rounding-legacy-baseline.pptx`,
`.png` и `.json`. После просмотра изображения и подтверждения ожидаемого вида
на текущем payload выполняются:

```powershell
npm run qa:r7:percent-rounding-fixture
npm run test:r7:percent:rounding:current
```

При отсутствии отдельной тройки gate обязан завершаться `BLOCKED`; копирование
или изменение обычного bar-fixture запрещено.

## Проверка на текущей версии

1. Не изменять утверждённые PPTX, PNG и JSON.
2. Установить текущий payload.
3. Для полного visual verdict выполнить `npm run qa:r7:rounding-fixture`.
   Пока `visual.reviewStatus=pending`, команда обязана завершаться fail-closed
   с `LEGACY_FIXTURE_VISUAL_ORACLE_REQUIRED`; техническая команда при этом
   может проходить.
   Технический migration regression может выполняться при `pending`: он
   проверяет integrity, legacy v15 model, пользовательскую геометрию и durable
   state, но не объявляет PNG утверждённым baseline.
4. Выполнить `npm run test:r7:rounding`.
5. Проверить migration до сохранения, per-column state, OLE model после
   сохранения и повторное
   открытие после полного restart.

## Fail-closed статусы

- `LEGACY_BUILD_ID_REQUIRED` — при capture не задан предыдущий payload;
- `LEGACY_FIXTURE_INTEGRITY_UNVERIFIED` — schema/metadata неполны;
- `LEGACY_FIXTURE_VISUAL_ORACLE_REQUIRED` — PNG ещё не утверждён человеком;
- `LEGACY_FIXTURE_MISMATCH` — PPTX, PNG или OLE count не совпадают с manifest.

Ни один из этих статусов не является продуктовым дефектом или результатом
migration regression.
