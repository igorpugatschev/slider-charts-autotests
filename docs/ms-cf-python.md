# Python-сценарии условного форматирования MS Office

Прямое указание пользователя15.10.2026: проверки этого сеанса должны стать
повторяемыми Python-сценариями. Существующий TypeScript-набор сохранён.
**Порт не завершён; полного Python E2E PASS нет.**

## Реализовано и проверено

- `python/ms_cf/fixtures.py`: deterministic stdlib XLSX для extra12,edges20,
  custom-scale и remaining29. Реальные numeric/нули, fg+bg DXF, inclusive
  metadata; существующий файл не перезаписывается. Новая книга NATIVE_NOT_RUN.
- `oracle.py`: независимые literal цвета, source SHA256, точный chart ID,
  path/range, значения/нули, fromTable/gradient, origin, геометрия и три
  непрозрачные внутренние пробы. Явный1LSB review и model-only для нуля.
  Читает сохранённую модель PPTX/XLSX через ZIP/XML.
- `scenario.py`: prepare/verify/capture/reopen. Offline replay **не**
  доказывает новый GUI прогон; native reopen не доказывает полный restart.
- `capture.py`: read-only подключение Python Playwright к установленному
  editor target, exact ID, прямой serialize без facade cache sync, PNG.
- `native_windows.py`: заготовка exact PID/start/document ownership,
  выбора shape через public host API и native кнопки ленты.

Последний pure-набор:22 unittest PASS (20.10.2026). Эти проверки не запускают Office.
Live capture/reopen и полный workflow Python пока не квалифицированы.

## Локальный запуск

Из корня charts-autotests (Python3.12, окружение остаётся в ignored `.local/`):

```powershell
python -m venv .local/python-ms-cf
.local/python-ms-cf/Scripts/python.exe -m pip install -r python/requirements-ms-cf.txt
Set-Location python
../.local/python-ms-cf/Scripts/python.exe -X utf8 -m unittest discover -s tests -p 'test_ms_cf_*.py' -v
../.local/python-ms-cf/Scripts/python.exe -X utf8 -m ms_cf.scenario prepare --case extra12 --output ../artifacts/own-new-run/extra12.xlsx
```

`prepare` создаёт XLSX и соседний `.manifest.json`. До продуктового вердикта
новую книгу необходимо независимо квалифицировать в native Excel.
Remaining29 пока имеет ограниченный literal basis; прежний fg-only fixture
не доказал полную эквивалентность Excel. Новый Python producer сам её не доказывает.

Проверка существующего evidence (также из каталога `python`):

```powershell
../.local/python-ms-cf/Scripts/python.exe -X utf8 -m ms_cf.scenario verify --manifest ../artifacts/own-run/source.manifest.json --source ../artifacts/own-run/source.xlsx --chart-id OWNED-ID --receipt ../artifacts/own-run/initial.receipt.json --document ../artifacts/own-run/saved.pptx --output ../artifacts/own-run/verification.json
```

Manifest должен соответствовать **именно этому** source SHA, а не другой
генерации книги. Старые direct receipts без flags visible/unique принимаются
только с явным `--legacy-offline`; это не аттестация native выполнения.
Коды выхода:0 PASS snapshot,1 продуктовый FAIL при пригодном evidence,
2 TEST_PRECONDITION,3 QUANTIZATION_REVIEW.

`capture` требует `--gui-slot-owned`, `--editor-file`, exact chart ID/source;
`reopen` дополнительно требует exact document, host, PID и timestamp запуска
с timezone. Флаг слота не заменяет координацию с другим Windows-сеансом.
Не запускать эти команды при ручной работе пользователя или чужом GUI-прогоне.
Playwright использует существующий CDP; отдельный браузер не скачивается.

## Ограничения и следующий шаг

Первое read-only COM чтение PowerPoint через pywin32 обнаружило ошибку
адаптера: `app.HWND` вернул method вместо числа (`TypeError`). Это **не баг
продукта**. Исправлен binding: `application_hwnd` принимает целочисленное property
либо вызывает zero-argument method один раз. Некорректный результат/ошибка COM
дают `NativePreconditionError`; signed32 LONG переводится в unsigned handle.
Проверка `GetWindowThreadProcessId` против точного PID сохранена. Шесть pure
тестов покрывают оба вида binding, signed32, неверные типы/границы и ошибки.
Live COM binding, остальные branches ownership и ожидание нового editor до
native reopen всё ещё требуют отдельной квалификации; GUI PASS не заявлен.

Точечная проверка callers: единственный вызов — ленивый Windows `reopen` в
`scenario.py`; Mac использует отдельный `tests/ms-office-macos-python`.
Исследование адаптера на FW `59a52291`: SocratiCode health/status GREEN,
`NativeOffice` найден, но callers графа отсутствуют (`DYNAMIC_RUNTIME` для
ленивого импорта). Карта и exact source подтверждают caller; граф старый,
поэтому его полнота не предполагается. Изменение относится к инструменту,
версии продукта не доказывает и продуктовый oracle не меняет.

Полная последовательность create/import → выбор диапазона → fromTable →
save → полный новый процесс → reopen пока не перенесена целиком в Python.
Отдельные функции и генератор не объявляются её заменой. Очередь порта:
extra12/inclusive,edges20/percent,custom-scale,manager persistence,
qualified remaining29; затем cross-sheet,live COM,clipboard и fallback.
Cross-positive не включён в каталог до native Excel qualification.

Источник алгоритмов: core10385a28, desktop2855c837; installed12.0.0-rc.1,
mapping payload→commit UNKNOWN. Исследование узлов/связей и native evidence:
`ms-office-cf-remaining-2026-10-15.md` управляющего репозитория и ignored
`artifacts/ms-cf-extra-20261015/root-inclusive-source-research.md`.
Новые remote commits требуют отдельного delta-анализа после возобновления.

API basis: [Playwright CDP](https://playwright.dev/python/docs/api/class-browsertype#browser-type-connect-over-cdp),
[pywinauto Application](https://pywinauto.readthedocs.io/en/latest/code/pywinauto.application.html).
Ограничения fidelity CDP учитываются отдельно от product verdict.
