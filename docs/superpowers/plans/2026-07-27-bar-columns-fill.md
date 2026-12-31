# Автоматизация заливки столбцов bar — план реализации

> **Для agentic workers:** обязательный навык исполнения — `superpowers:executing-plans`. Все изменения выполняются через TDD.

**Цель:** добавить в общий FREE regression deck сценарий `bar.columns.fill` на отдельном слайде 13 с проверкой theme color, custom color, прозрачности, градиента и паттерна.

**Архитектура:** `R7BarRegressionExecutor` оркестрирует один сценарий и сохраняет компактное evidence. `SliderDiagramDriver` выполняет реальные действия в HTML-меню выбранного сегмента bar. После сохранения OOXML-инспектор подтверждает сериализованную заливку, а повторное открытие — работоспособность OLE и превью.

**Стек:** Node.js 20+, TypeScript, Playwright, CDP, OOXML/PPTX.

## Общие ограничения

- Продуктовые репозитории используются только для чтения и анализа.
- Все действия выполняются в установленном Р‑7 в режиме FREE.
- Каждый сценарий занимает отдельный слайд общей презентации.
- После полного прогона все процессы Р‑7 должны быть закрыты.
- Изменения коммитятся и отправляются только в `main-charts`.

---

### Задача 1: контракт executor для полного fill-сценария

**Файлы:**

- Изменить: `src/r7/slider/r7-bar-regression-executor.ts`
- Изменить: `src/scenarios/bar/bar-regression-runner.ts`
- Тест: `tests/unit/r7/r7-bar-regression-executor.spec.ts`

**Интерфейсы:**

- Driver предоставляет `setBarFillThemeColor`, `setBarFillCustomColor`, `setBarFillTransparency`, `setBarFillGradientAngle`, `setBarFillPattern`.
- Evidence содержит `fillVariantsChecked` и итоговый `data`.

- [x] Добавить unit-тест сценария `BAR_SCENARIOS[12]`, ожидающий пять последовательных UI-действий и evidence.
- [x] Запустить точечный тест и подтвердить отказ из-за неподдерживаемого `set-fill`.
- [x] Добавить минимальный handler `set-fill/all-variants`.
- [x] Повторно запустить тест и получить PASS.

### Задача 2: реальные UI-действия custom color, gradient и pattern

**Файлы:**

- Изменить: `src/r7/slider/slider-diagram-driver.ts`
- Тест: `tests/unit/r7/slider-diagram-driver.spec.ts`

**Интерфейсы:**

- `setBarFillCustomColor("#2F80ED")` выбирает `other`, вводит HEX и подтверждает Pickr.
- `setBarFillGradientAngle(135)` меняет input с диапазоном `0..360`.
- `setBarFillPattern(1)` выбирает `diagonallyUp` в pattern dropdown.
- Каждый метод возвращает `BarVisualChange` и требует изменения canvas fingerprint.

- [x] Для каждого нового метода сначала добавить unit-тест выражения CDP.
- [x] Запустить тесты и подтвердить RED из-за отсутствующего метода.
- [x] Реализовать действия через существующий `openBarStyleMenu()` и устойчивую DOM-структуру исходников.
- [x] Запустить unit-тесты и получить PASS.

### Задача 3: слайд 13, сохранение и OOXML-подтверждение

**Файлы:**

- Изменить: `tests/r7-desktop/bar-regression-smoke.spec.ts`

**Интерфейсы:**

- Desktop slice расширяется до `BAR_SCENARIOS.slice(0, 13)`.
- Ожидаемые OLE-слайды дополняются номером 13.
- Manifest подтверждает все пять вариантов заливки.
- OOXML-модель слайда 13 содержит custom fill, alpha, gradient angle и pattern.

- [x] Сначала расширить desktop assertions до слайда 13.
- [x] Запустить desktop-тест и подтвердить RED до подключения handler.
- [x] Подключить сценарий и уточнить OOXML assertions по фактической сериализации.
- [x] Выполнить полный desktop-прогон, сохранить PPTX/JSON и повторно открыть все OLE.
- [x] Выполнить `lint`, `typecheck`, полный unit suite, `git diff --check`, hooks и проверку отсутствия процессов Р‑7.
- [ ] Создать коммит и отправить его в `origin/main-charts`.
