# MS Office — read-only integration внедрённых шрифтов

Тест `tests/desktop-office/ms-embedded-fonts-integration.spec.ts` читает настоящий установленный MS editor через CDP. Сам не открывает PPTX, не управляет native UI, не сохраняет документ, не меняет модель, не устанавливает/инжектирует шрифты и не очищает профиль. Это deployed integration, не native E2E. Native открытие конкретного fixture отдельно подтверждает оператор.

## Подготовка

Основной агент штатно открывает собственный fixture в отдельном PowerPoint процессе и через Slider ribbon создаёт диаграмму. Оставляет единственный actual `ChartEditorWeb/editor.html` target. Для отрицательных случаев нельзя наследовать загруженный Pacifico от предыдущего документа: нужен чистый собственный host процесс. Вход не пересохранять до наблюдения.

Ignored данные и `manifest.json`: `artifacts/ms-office-retest-20261015/font-negative/`. Manifest создан исследованием; не менять expected по наблюдаемому результату. Вариант17 с неопределённым oracle тест намеренно отклоняет. Все human-readable notes manifest русские. SHA необходимо брать из текущего manifest: ZIP timestamps меняются при повторной генерации, font inputs остаются теми же.

## Запуск из корня charts-autotests

В текущем PowerShell процессе задать:

```powershell
$env:MS_OFFICE_FONTS_INTEGRATION='1'
$env:SLIDER_MS_OWNED_FIXTURE='1'
$env:MS_OFFICE_CDP_ENDPOINT='http://127.0.0.1:9335/'
$env:MS_OFFICE_INSTALLED_EDITOR_PATH='C:\Program Files\Slider\Slider Diagram\Source\ChartEditorWeb\editor.html'
$env:MS_OFFICE_FONT_MANIFEST=(Resolve-Path artifacts/ms-office-retest-20261015/font-negative/manifest.json).Path
$env:MS_OFFICE_FONT_FIXTURE_ID='02-valid-full'
$fontManifest=Get-Content $env:MS_OFFICE_FONT_MANIFEST -Raw | ConvertFrom-Json
$fontCase=$fontManifest.cases | Where-Object { [IO.Path]::GetFileNameWithoutExtension($_.file) -eq $env:MS_OFFICE_FONT_FIXTURE_ID }
$env:MS_OFFICE_FONT_FIXTURE_SHA256=$fontCase.sha256
npx playwright test tests/desktop-office/ms-embedded-fonts-integration.spec.ts --project=desktop-office --workers=1 --retries=0 --output=artifacts/ms-font-integration-02-valid-full --reporter=line
```

При повторе обязательно другое собственное `--output`: Playwright очищает указанный output при старте. Не использовать root `test-results` для параллельной работы. Не задавать глобальные системные env. После проверки убрать перечисленные переменные из своего процесса. Необязательная дополнительная защита — `MS_OFFICE_OWNED_MODEL_SHA256`, SHA256 точной строки `facade.getSerializedData()` текущего собственного editor.

Без двух opt-in тест SKIP до подключения. Он проверяет id, manifest/file SHA256, exactinstalledfiletarget, локальный endpoint без credentials, единственность facade. `Runtime.queryObjects` использует существующий facade без создания глобального binding. Читает fonts после document.fonts.ready и2секунд стабильности, требует ненулевой actual canvas/видимого размера. Valid case требует ровно1loaded Pacifico normal400 и отсутствие error face. Negative ожидает0loaded. Повторный model hash обязан совпасть. Результат и screenshot сохраняются только в собственном output.

Граница: тест не доказывает, какой native документ открыт, только сверяет supplied fixture с manifest и фактический editor. Поэтому native receipt с путём/PID и hash входа обязателен для итогового вердикта; optional modelhash усиливает связь с сессией. Canvas доступность — read-only health evidence, не полная проверка всех действий редактора. Host repair, lifecycle/persistence, glyph fidelity и выбор шрифта native selector выполняются отдельно.

## Проверки реализации

- TypeScript: `npm run typecheck`.
- Scoped lint: `npx eslint tests/desktop-office/ms-embedded-fonts-integration.spec.ts`.
- Без opt-in: та же Playwright команда с отдельным output даёт SKIP без CDP.

Research/control-plane: `docs/slider-diagram-autotests/ms-office-font-negative-research-2026-10-15.md`. Подготовка fixtures сама по себе не означает runtime PASS.
