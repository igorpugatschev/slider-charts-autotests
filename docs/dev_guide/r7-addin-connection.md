# Подключение автотестов к Slider Diagram в Р‑7 Офис

Эта инструкция описывает действующий интеграционный путь в `charts-autotests` на Windows: открыть презентацию в редакторе Р‑7, подключиться к её отладочному интерфейсу и управлять установленной надстройкой Slider Diagram. Это пример для тестов установленного приложения, **не** обязательная архитектура юнит-тестов внутри исходников надстройки. Для чистых алгоритмов и функций разработчикам достаточно собственного unit runner без Р‑7, CDP и окон.

## Что именно подключается

1. `R7Application` запускает `DesktopEditors.exe` с `--ascdesktop-support-debug-info` и аргументом презентации или `--new:slide`.
2. На `http://127.0.0.1:<порт>/json` выбирается единственное окно презентации (`type=page`, URL содержит `doctype=presentation`). Если передан файл, проверяется и его заголовок. Из найденной записи берётся `webSocketDebuggerUrl`.
3. `CdpClient` соединяется по WebSocket и отправляет команды Chrome DevTools Protocol: исполнение JavaScript в окне, события мыши и клавиатуры.
4. `SliderDiagramDriver` проходит через `iframe[name="frameEditor"]` редактора и `iframe[name="pluginFrameEditor"]` надстройки, открывает вкладку «Слайдер Диаграммы» и выполняет действия с диаграммой.
5. Тест сохраняет наблюдения и завершает **свою** сессию в `finally`. Существовавшие до запуска окна пользователя не закрываются.

Здесь нет прямого подключения к DLL/VSTO и нет `playwright.chromium.connectOverCDP()`: соединение реализовано собственным клиентом на библиотеке `ws`. Playwright служит тестовым runner, системой проверок и отчётности.

## Требования и подготовка

- Windows, Node.js 20+ и установленный Р‑7 Офис с надстройкой Slider Diagram. Запускать на том же компьютере, где открыт интерфейс Р‑7.
- Найти фактический путь к `DesktopEditors.exe`; путь по умолчанию в `loadR7Options()` привязан к конкретной установленной версии Р‑7 и может не совпасть с текущей.
- Не должно быть уже открытых процессов Р‑7 или занятого отладочного порта. Runner намеренно останавливается с ошибкой конфликта, а не захватывает чужое окно. Тесты Р‑7 выполняются последовательно.
- Для примера ниже нужен файл презентации в каталоге артефактов. Его создаёт сам тест через `createBlankPresentation()`; исходный пользовательский PPTX не меняется.

Из корня репозитория:

```powershell
npm ci
$env:SLIDER_R7_EXECUTABLE = 'C:\Program Files\R7-Office\Editors-2025.4.1\DesktopEditors.exe' # замените на установленный путь
$env:SLIDER_R7_DEBUG_PORT = '8080'
npm run typecheck
```

`SLIDER_R7_RUNNER_ENABLED=true` включает запуск Р‑7 в Playwright-тестах. Специальные команды `npm run test:r7:*` устанавливают этот флаг сами; обычный `npm test` без флага пропускает соответствующие сценарии. Другие настройки: `SLIDER_R7_ARTIFACT_ROOT` (куда писать тестовые файлы), `SLIDER_R7_STARTUP_TIMEOUT_MS` (время ожидания запуска). Для обычного подключения ключ лицензии не нужен; не запускайте лицензионные сценарии только для проверки соединения.

Для просмотра живого примера запуска можно использовать:

```powershell
npm run test:r7:formula-language-matrix
```

Этот сценарий проверяет не только подключение, но и формулы; известные продуктовые отклонения в нём оформлены как ожидаемые ошибки. Результат сценария нельзя трактовать как отдельный универсальный тест исправности соединения. Перед запуском убедитесь, что нет пользовательской сессии Р‑7.

## Минимальная схема теста

Следующий образец можно разместить в новом `.spec.ts` внутри `tests/r7-desktop/`. Он создаёт собственную презентацию и закрывает запущенную им сессию:

```ts
import path from "node:path";
import { test } from "@playwright/test";

import { loadR7Options } from "../../src/config/r7-options.js";
import { createBlankPresentation } from "../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../src/r7/windows/r7-application.js";

test("подключение к Slider Diagram в Р‑7", async () => {
  const options = loadR7Options();
  test.skip(!options.enabled, "Р‑7 runner отключён");
  const presentationPath = path.join(
    options.artifactRoot, `connection-${Date.now()}.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.createChart();
    // Здесь нужны конкретное действие и независимая проверка результата.
  } finally {
    await session?.close({ save: false });
  }
});
```

`launchNewPresentation()` также существует, но для повторяемого теста с проверкой сохранения удобнее сначала создать отдельный PPTX и вызвать `openPresentation(path)`. `session.close({ save: false })` **не является командой сохранения**: параметр `save` сейчас не используется реализацией. Если проверяете сохранение, выполните его отдельным действием до закрытия сессии и подтвердите результат после открытия файла.

## Библиотеки и их роли

| Компонент | Для чего нужен |
| --- | --- |
| Node.js + TypeScript | Код фреймворка и тестов |
| `@playwright/test` | Запуск сценариев, `expect`, отчёты и управляемые пропуски; не CDP-транспорт Р‑7 |
| `ws` | WebSocket-соединение собственного `CdpClient` с отладочным окном Р‑7 |
| `tsx` | Запуск TypeScript-команд из `scripts/run-r7-*.ts` |
| `pptxgenjs` | Создание пустой тестовой презентации; к соединению не относится |
| `fflate` | Проверки содержимого PPTX/OOXML после сохранения; к соединению не относится |
| `exceljs` | Генерация XLSX-фикстур для сценариев с данными; к соединению не относится |

Для переноса подхода в другой репозиторий разработчикам нужны прежде всего `R7Application`, `CdpClient`, поиск презентационного target и небольшой драйвер нужных UI-действий. Большой `SliderDiagramDriver` содержит множество специальных проверок и не требуется целиком для юнит-тестов продукта.

## Изоляция, сохранение и ошибки

- `R7Application` проверяет отсутствие чужих процессов Р‑7 и владельца порта, удерживает lock на время сессии, связывает запущенный процесс с найденной CDP-целью. Произвольный уже открытый пользовательский процесс не присоединяется.
- Рабочий PPTX и дополнительные файлы размещайте под `artifacts/` либо в `SLIDER_R7_ARTIFACT_ROOT`. Не открывайте оригинал ручной проверки для сценария, который его меняет.
- Закрывайте `session` в `finally` при успехе и ошибке. Реализация завершает только PID, которыми владеет тест; не завершайте все процессы Р‑7 по имени.
- `R7_PROCESS_CONFLICT` означает открытый Р‑7 до запуска. Сообщение о занятом порте означает, что его уже использует другой процесс. Сначала установите владельца и освободите ресурс штатно; тест не должен убивать чужой PID.
- `Presentation CDP target не найден` означает, что порт доступен, но окно презентации ещё не обнаружено. Проверьте запуск именно редактора презентаций, путь к файлу, порт и время ожидания. Если найдено несколько окон, выбор намеренно завершается ошибкой неоднозначности.
- Отладочный доступ локальный: адрес `127.0.0.1`. Не публикуйте порт в сеть и не записывайте в отчёты содержимое лицензионных ключей или пользовательских документов.

## Точные места в коде

- [`src/config/r7-options.ts`](../../src/config/r7-options.ts) — параметры запуска и флаг включения.
- [`src/r7/windows/r7-application.ts`](../../src/r7/windows/r7-application.ts) — запуск, проверка владельца порта, выбор окна, управление сессией и очистка.
- [`src/r7/cdp/cdp-targets.ts`](../../src/r7/cdp/cdp-targets.ts) — выбор окна презентации из `/json`.
- [`src/r7/cdp/cdp-client.ts`](../../src/r7/cdp/cdp-client.ts) — WebSocket/CDP-команды.
- [`src/r7/slider/selectors.ts`](../../src/r7/slider/selectors.ts) и [`src/r7/slider/slider-diagram-driver.ts`](../../src/r7/slider/slider-diagram-driver.ts) — переход к интерфейсу надстройки и действия.
- [`tests/r7-desktop/bar-formula-language-matrix.spec.ts`](../../tests/r7-desktop/bar-formula-language-matrix.spec.ts) — полный пример теста с `try/finally`.
- [`scripts/run-r7-formula-language-matrix.ts`](../../scripts/run-r7-formula-language-matrix.ts) — команда запуска примера с включённым Р‑7 runner.


## Полный smoke пользовательских типов

Существующий family smoke по умолчанию использует шесть представителей.
SLIDER_R7_FAMILY_TYPES теперь выбирает любые типы из пользовательского каталога,
включая bubble; неизвестный тип вызывает ошибку, а не пустой успешный запуск.
Пример focused-проверки двух XY типов:

~~~powershell
$env:SLIDER_R7_RUNNER_ENABLED = 'true'
$env:SLIDER_R7_FAMILY_TYPES = 'bubble,scatter'
npm run test:r7:families:smoke
Remove-Item Env:SLIDER_R7_FAMILY_TYPES
~~~

Runtime.enable и ограниченный сбор Runtime.exceptionThrown включаются в двух
сессиях. <presentation>-runtime.json содержит безопасные поля событий и dropped.
Полный список типов берётся из USER_CHART_TYPE_CATALOG; успешное создание
не заменяет проверку пяти техник каждой функции. Unit baseline и GUI не запускать
одновременно: R7Application unit-проверки используют тот же application lock.
