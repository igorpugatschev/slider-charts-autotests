# MS Office: интеграционная проверка межстрочного интервала

`tests/desktop-office/multiline-label-layout-integration.spec.ts` содержит
три самостоятельных случая TEXT-HEIGHT-001: plain4, richuniform4,
richmixed4(20/18/20/20pt). Это actual установленный MS editor/view/renderer
через программное getContext/action. Это **не native E2E** и не проверка Save,
переносов native Enter или восстановления документа с диска.

## Безопасная подготовка и запуск

1. Вручную открыть MS PowerPoint с установленной Slider Diagram и собственную
   одноразовую тестовую презентацию. Создать bar с одним рядом, двумя точками,
   например13/27. Открыть её actual редактор. Книга/презентация не должна
   содержать пользовательских данных. Не использовать Р‑7.
2. Оставить ровно один `editor.html` target в локальном CDP endpoint. Тест сам
   находит единственный actual SliderChartEditor через Runtime.queryObjects и
   привязывает временный `window.__msLayoutEditor`. Заранее выполненный helper
   не требуется; facade не создаётся, приложение не открывается.
3. Закрыть text editor, preview и modal. У bar не должно быть links/dependencies.
   Записать exact installed path к `Source/ChartEditorWeb/editor.html`.
4. Получить actual facade.getSerializedData() через read-only CDP,
   вычислить SHA256 UTF-8 **точной строки**, без перевода строки и reformat JSON.
   Это явная привязка к собственному fixture; не брать hash другой модели.
5. Только после этой подготовки задать переменные в текущем PowerShell процессе:

```powershell
$env:MS_OFFICE_LAYOUT_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_OWNED_MODEL_SHA256='<SHA256 точной serialized строки собственного bar>'
npx playwright test tests/desktop-office/multiline-label-layout-integration.spec.ts --project=desktop-office --workers=1
```

Без обоих opt-in тесты пропускаются. При opt-in отсутствие параметров,
несовпадение hash/path, лишний target, не-bar, links/dependencies или активный
editor/modal — TEST_PRECONDITION до мутации. Discovery без GUI:

```powershell
npx playwright test tests/desktop-office/multiline-label-layout-integration.spec.ts --project=desktop-office --list
```

## Oracle, восстановление, evidence

Собственный label0 временно получает literal `HHHH`×4, ровно3переноса,
Arial20pt(base), magenta alpha100, rotation0, без background. В richmixed
вторая строка18pt, остальные20pt. Пересчёт pt→CSSpx равен96/72.

Независимый oracle — расстояние соседних **одинаковых glyph строк одинакового
размера**: DOM Range против actual canvas magenta raster, fixed tolerance1CSSpx.
В mixed сравниваются только строки3/4. Outer editor height/source layout height
не используются как oracle. Preconditions:4rasterполосы,4literalDOMстроки,
отсутствие wrapping. Проверка расхождения — продуктовая assertion;
отсутствующий menu/view/fixture — отдельная ошибка исполнения.

До изменения сохраняется whole actual serialized model. В finally даже после
assertionFAIL actual Escape keyup handler закрывает view, затем вызывается
`__msLayoutEditor.chartEditor.getChartController().currentChartData.restore(JSON.parse(snapshot),true)`
и controller.update. Проверяется полное структурное равенство getSerializedData
с исходной моделью. CleanupFAIL прерывает дальнейшие cases этой сессии.
Маркер cleanup failure в Playwright output сохраняет запрет после restart
worker; оператор проверяет сессию перед следующим отдельным запуском.
Не подменяются bridge, facade или renderer. Host Save/launch/close отсутствуют.
Временный global binding удаляется, CDP object group освобождается.
Восстановление native undo/history/selection не обещается: сессия одноразовая,
после проверки её закрывает оператор без сохранения тестовых действий.

Evidence в Playwright output каждого case: original-model.json, canvas/inputPNG,
evidence.json с target/path/DPR/scale, metrics, comparisons и restored.
Один CDP transport импортирован из `src/r7/cdp/cdp-client.ts`; ни одного
R‑7 host/driver/API нет. Desktop-office suite выполняется с workers1.

## Test basis и ограничения

Source core8270b9b2/desktop2855c837, payload14.10MS12.0.0-rc.1→commit UNKNOWN.
Developer1043494 — WYSIWYG метки; квалифицированный actual MS helper
`artifacts/ms-text-layout.ts` — supporting evidence, не sole oracle.
Исследование core menu→EditLabelTemplateOption→LabelTemplateInput→makeEditable
и rich/canvas drawing зафиксировано в control-plane TEXT research и
`ms-office-input-routes-research-2026-10-15.md`.

Health/status GREEN; graph существующего R‑7 spec показывает5imports, новая
MS проверка оставляет только genericCDP. FW codemap до изменения устарел
по revision и не содержит нового модуля; root обновляет карту своим генератором.
Socrati source symbols для base restore: NO_SYMBOL, exact-content verification
подтвердила documented same-type fresh JSON.parse(snapshot) contract
`src/chartsData/base/chartDataBase.ts:194`. MS facade даёт actual controller;
это DYNAMIC_RUNTIME, проверяется precondition. Restore API не предназначен для
external/legacy JSON: тест возвращает только собственный snapshot same model.

Техники: классы plain/richuniform/richmixed; домен font×representation;
граница равного/меньшего inline font; позитивный plaincontrol;
негативные invalid session/fixture/cleanup guards. Native Enter, intentional
blankline, largerfont/wrapping и persistence остаются отдельным покрытием.
Source unit разработчика — supporting, NOT_RUN. Тест не ослабляет допуск и
не помечает известный баг xfail. Наличие спецификации не означает runtime PASS.

Проверка синтаксиса фактических generated CDP templates без DOM/GUI:

```powershell
npx playwright test tests/unit/ms-office-layout-evaluate-syntax.spec.ts --project=unit
```


## Фактический запуск 15.10.2026

На установленном MS payload12.0.0-rc.1: plain4 PASS, richuniform4 и richmixed4
FAIL_LAYOUT, ошибка5.3689413 CSSpx при допуске1 CSSpx. Во всех трёх случаях
restored=true, cleanup ошибок нет. Это integration результат старого payload;
не вердикт новой source-правке и не полный native regression.
Typecheck, scoped ESLint и generatedJS unit1/1 прошли.
