# Oracle локального изменения приоритета CF в MS Office

`src/desktop-office/ms-cf-priority-transition-oracle.ts` — pure TypeScript,
без IO, GUI, product getter/setter или facade. Вход — raw schema
MS_CF_DIRECT_READ из ms-cf-capture, явно заданная provenance и snapshots
baseline/cancel/confirm/restarted. Отсутствующий этап TEST_PRECONDITION.
Сохранённая disk model проверяется отдельно, без притворного canvas PASS.

## Объявленный scope

Цель — локальное изменение порядка правил в менеджере. Это не проверка
правильности первоначального Excel CF import. Индексы12/13/14 имеют
literal значения2/5/6. Stored colors baseline/cancel blue-red-red,
confirm/restarted blue-blue-red. Для index13 проверяются три разные
opaque interior pixel-пробы, все exact; координаты масштабируются canvas/
chart dimensions. Непрозрачность, geometry и identity — предусловия;
неверный квалифицированный цвет — FAIL.

Индексы12/14: MODEL_ONLY; controlsRaster:NOT_ATTESTED всегда явно указан
в результате. Scope сужен при ревью исходных receipts до независимого
инварианта пользовательской правки O2. В actual after-cancel/after-confirm target14
третья проба[255,66,66,255], две другие красные. Возможное пересечение с
меткой не позволяет заявлять raster PASS для14. Общий capture/verifier
и исходные диагностические receipts не меняются.

Полные datasets.values, flags fromTable каждого color slot, chart ID,
source SHA и link identity(type/path/sheet/range) должны совпадать с явным
expected provenance на каждом этапе. Stored colors всех остальных ячеек
сравниваются с baseline как metamorphic invariant; правильность этих цветов
относительно Excel не утверждается. Pixel других ячеек oracle не использует:
перестройка панели/меток может изменить probes, не меняя приоритет правил.

## Использование

```typescript
const verdicts = verifyPriorityTransitions(expectedProvenance, {
  baseline, cancel, confirm, restarted
});
```

Expected provenance не следует получать из проверяемого этапа. Для анализа
настоящих receipts его независимо фиксирует владелец сценария по собственному
chart/source/range/данным. Unit fixtures синтетические переносимые; никакие
локальные ignored artifacts в unit не читаются. Unit restart копия confirm
не означает выполненного native restart.

Root Windows artifacts: artifacts/retest-ms-manager-20261020/excel-baseline.json,
excel-after-cancel.json, excel-after-confirm.json, excel-full-restarted.json.
Chart35e5539d-28fb-4f0c-8c03-60f3b2bde841; full restart возвращает stored target13
в red при ожидаемом confirmed blue. Это должен дать FAIL, даже если общий
capture CLI exit0 совпадает с original baseline. Raw raster и saved disk scope
должны интерпретироваться раздельно.

## Research и проверки

Перед реализацией прочитаны собственные codemap json/lock и raw schema.
SocratiCode framework status GREEN2509chunks, watcher active, graph475files/
1120edges; search(includeLinked:true) нашёл существующие verifier/capture tests.
Exact source MS_CF_DIRECT_READ подтверждает model/origin/stored/canvas/samples,
три interior probes, directUnchanged. Новый pure module включён в
карту собственным npm run docs:codemap; подтверждён import/call unit → oracle, сохраняются20primary groups. Source
продукта не менялся. Нативные события — DYNAMIC_RUNTIME; этот oracle их
не доказывает и не переписывает generic capture guards.

```powershell
npx playwright test tests/unit/ms-cf-priority-transition-oracle.spec.ts --project=unit --workers=3
npx eslint src/desktop-office/ms-cf-priority-transition-oracle.ts tests/unit/ms-cf-priority-transition-oracle.spec.ts
npx tsc --noEmit
```

Unit проверяют literal переход, отсутствие restart, wrong source/file/ID,
изменённые данные/control row/fromTable, nonopaque/outside/missing probes,
unrelated model changes и потерю приоритета после restart. Product GUI и
save/restart этими unit не выполняются. В Bitrix ничего не отправляется.
