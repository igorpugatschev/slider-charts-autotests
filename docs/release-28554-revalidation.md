# Проверки переаудита релиза 28554 в Р‑7

08.10.2026. Только установленный Р‑7. Каждый GUI прогон выполнять последовательно,
с одним worker; unit запускать после завершения GUI. Отказы assertions при
подтверждённых дефектах не являются зелёным product regression.

Из корня framework в PowerShell:

```powershell
$env:SLIDER_R7_RUNNER_ENABLED="true"
npx playwright test --project=r7-desktop tests/r7-desktop/multiple-charts-native-identity-release.spec.ts --workers=1
npx playwright test --project=r7-desktop tests/r7-desktop/line-legend-color-release.spec.ts --grep "4 линий|5 линий" --workers=1
npx playwright test --project=r7-desktop tests/r7-desktop/formula-entry-native-revalidation.spec.ts --workers=1
npx playwright test --project=r7-desktop tests/r7-desktop/conditional-rule-transitions-release.spec.ts --workers=1
```

OLE: native создание/Save, Ctrl+M/Ctrl+S, exact disk модели, restart/editor3models.
Легенда: trusted palette и exact selectedorigin; native Escape содержит code.
Формулы: обычный native ввод, literal arithmetic/raster, full SDK/disk/restart;
nullpadding пустых label arrays нормализуется отдельно, dataexpression строго.
CF: собственный validatedXML, positive lessThan и negative notEqual/notBetween;
exact unique rules, raw rules/pixels сохранены, chart RGB±3/alpha>0, tableopaque.
OS picker только controlledfixture; import/range/apply/input бизнес путь native.
Пять техник и ограничения покрытия фиксируются в отчётах control-plane.

Числовая граница100%= проверяется отдельно, формулы в ней не поддерживаются:

```powershell
$env:SLIDER_FORMULA_TYPES="100percent"
$env:SLIDER_FORMULA_TOTAL_ROW="on"
npx playwright test --project=r7-desktop tests/r7-desktop/formulas-preview-release.spec.ts --workers=1
Remove-Item Env:SLIDER_FORMULA_TYPES
Remove-Item Env:SLIDER_FORMULA_TOTAL_ROW
```

Этот legacy import spec содержит preparation/API seams и не аттестует весь
пользовательский путь как native. Общие проверки framework:

```powershell
npm run typecheck
npx eslint . --ignore-pattern artifacts/
npm run test:unit
npm run docs:codemap
```

Последние продуктовые результаты: native OLE PASS;4linesPASS/5linesFAIL;
обычные поддерживаемые формулыdisplay FAIL; unknownexpression restore ORACLE_REQUIRED; numeric100%=PASS;
CFnegative importFAIL и false-resetFAIL. Source fixes не закрывают runtimeбаги.
Игнорируемые artifacts содержат receipts/trace/PPTX/XLSX; их не коммитить.

Повторный анализ08.10: ошибочная формула и #NAME? — штатный негативный класс.
BAR-015 исключён из подтверждённых дефектов: исходный fallback намеренно удаляет
неизвестное выражение; принятого требования сохранять его нет. Native case
BAR-015-unknown пропускается с ORACLE_REQUIRED, а не объявляется PASS.
Поддерживаемые arithmetic/СУММ проверки сохранены; СУММ вручную подтверждена.
Линейный график проверяется с минимум двумя точками; linecount1 исключён.
Эти изменения не являются новым GUI-прогоном или исправлением продукта.

## Пересмотр сценариев09.10 по ответам разработчиков

13открытых проблем:11неисправностей и2пробела обязательной функциональности.
Embedded-font acceptance проверяет наличие семейства в редакторе; это пока
не реализованная требуемая Р‑7 возможность, не доказанный сломанныйimport.
После реализации разделить применение/raster редактора, hostrender иpersistence.
FontFace.load валидацииfixture не доказывает загрузку шрифта продуктом.
Mac original conversion — обязательный legacy-format путь; hatch покаNOT_RUN.
Table migration проверяет durability; owner причиныUNKNOWN, размеры/fitPASS.
Исходный syntheticfixture заранееOOXML; native SDK вызов выполняет продукт.
CFpriority сверять поXML/sourcefill, не месту правила в визуальном диспетчере.
Numeric notEqual/notBetween cases не подменять quotedstring илиforward-sheetref.
Copy/paste dependency selection не подменяет supported arithmetic/SUMdisplay.
Тестовые пороги и поведение не менялись, неподдержанные случаи не скрыты через skip.
Это пересмотр test design/evidence, не новыйGUI/unitпрогон и не исправление продукта.
