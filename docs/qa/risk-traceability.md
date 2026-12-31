# Матрица рисков и трассировки

| Риск | Источник/слой | Первичная проверка | Документ/Backlog |
|---|---|---|---|
| Изменился host/editor протокол | `slider-charts-core\src\ms-office-specific`, `PowerPointAddIn4.ChartEditor` | Contract inventory и drift tests | QA-0101, QA-0103 |
| Editor не загружается в WebView2-compatible окружении | `slider-charts-core` bundle + WebView2 bridge | Playwright smoke с mock webview | QA-0202 |
| Некорректные размеры chart между Office и editor | `editor.ts`, host controllers | Contract tests для conversion payloads | QA-0105, будущие conversion tests |
| Linked data flow ломает обновление chart | `chartsUpdateService.ts`, `dataLinksView.ts`, Office host | Contract + Office E2E smoke | QA-0305 |
| P0 тип диаграммы строится неверно | Пользовательские сценарии из видео N73, N75-N77 | Minimal chart fixtures + render smoke | QA-0502, QA-0503 |
| Настройки осей/дат и меток искажают данные | Видео N16, N18 | Editor smoke для axis/date/label settings | QA-0505 |
| Оформление диаграммы не сохраняется | Видео N20, N21, N24 | Style payload fixture + visual evidence | QA-0503, QA-0505 |
| AI-created chart теряет исходные данные | Видео N1, N3 | Manual charter до deterministic AI strategy | QA-0507 |
| Сборки core и Office несовместимы | `build-lib`, VSTO solution, scripts | Build smoke/artifact check | QA-0402, QA-0403 |
| Тесты случайно меняют product source repos | Все `slider-charts-*` | Read-only git guard до/после | QA-0003 |
| Секреты попадают в repo/logs | env/npm/auth flows | env docs без значений, secret scanning | QA-0004 |
| Office E2E нестабилен из-за стенда | Windows/Office runner | Decision record + runner prerequisites | QA-0301, QA-0302 |

## Правило обновления матрицы

Если добавляется новый тестовый слой, fixture, CI job или найденный дефект, нужно обновить эту матрицу либо явно записать причину пропуска в отчете задачи: `SKIP(reason)`.
