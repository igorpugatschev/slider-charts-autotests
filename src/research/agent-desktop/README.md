# Исследовательский адаптер `agent-desktop`

Опциональный слой для изучения поведения Slider Diagram на этапе тест-дизайна.
Он вызывает CLI [`agent-desktop`](https://github.com/vercel-labs/agent-desktop) и
превращает accessibility-наблюдения в структурированный evidence.

## Что он делает и чего не делает

Делает:

- снимает дерево доступности окна (`snapshot --skeleton`) и считает метрики:
  узлы, глубина, refs, именованные и безымянные интерактивные элементы, webarea;
- собирает перечень именованных элементов — основной семантический якорь;
- фиксирует переход «снимок → действие → снимок» и разницу именованных узлов;
- пишет evidence-каталог с командами и результатами.

Не делает и не может:

- не подтверждает корректность продукта: наблюдение инструмента — не product contract;
- не видит canvas/SVG-содержимое диаграммы, геометрию, цвета, clipping;
- не доказывает сохранение документа, повторное открытие и целостность модели;
- не заменяет screenshot/document oracle и независимый expected result.

## Запуск

CLI не запускает GUI сам: приложение должно быть открыто, а разрешение
Accessibility выдано вручную пользователем.

```bash
npx tsx scripts/research-desktop.ts version --no-evidence
npx tsx scripts/research-desktop.ts permissions --no-evidence
npx tsx scripts/research-desktop.ts inventory --app "Р7-Офис"
```

Флаги:

- `--bin <путь>` — путь к CLI `agent-desktop` (иначе `AGENT_DESKTOP_BIN` или `agent-desktop` из PATH);
- `--evidence <каталог>` — корень evidence, по умолчанию `.reports/research-agent-desktop`;
- `--no-evidence` — не писать артефакты.

## Границы evidence

Snapshot, trace и screenshot содержат названия документов, тексты полей и другой
пользовательский контент. Поэтому `openEvidenceRun` отказывается писать в
Git-дерево вне ignored `.reports` (`EVIDENCE_LOCATION_INSIDE_REPO`).

## Программный интерфейс

```ts
import {AgentDesktopClient, openEvidenceRun, inventoryWindow, captureTransition} from "../../src/research/agent-desktop/index.js";

const evidence = await openEvidenceRun({root: ".reports/research-agent-desktop", label: "r7-pane"});
const client = new AgentDesktopClient({evidence});
const inventory = await inventoryWindow(client, {app: "Р7-Офис", evidence});
const transition = await captureTransition(client, {
  app: "Р7-Офис",
  label: "open-plugin-pane",
  action: () => client.click("@s1:e24"),
  evidence
});
```

`AgentDesktopClient.run` возвращает envelope 2.6 без интерпретации;
`runOk` бросает `AdCommandError` с машинным кодом, `delivery`, `retry` и
`requiresFreshSnapshot`. Ошибка процесса не превращается в пустой результат.

## Правила исследовательского сценария

1. Один writer на приложение. Параллельные чтения допустимы, одновременное
   изменение одного GUI — нет: физический ввод защищён машинной блокировкой.
2. Перед координатным (headed) кликом нужна активация окна: первый клик по
   неактивному окну macOS съедается активацией.
3. Повторный переход требует свежего snapshot: refs привязаны к сессии и
   устаревают.
4. `offscreen` не является признаком невидимости, `complete:false` — не
   доказательство отсутствия интерфейса, пустой `webarea` — граница наблюдения.
5. Каждый значимый вывод подтверждается независимым oracle, а не деревом
   доступности.

## Тесты

`tests/unit/research-agent-desktop.spec.ts` покрывает разбор envelope, метрики
дерева, поиск без угадывания при неоднозначности, delta и запрет evidence внутри
Git-дерева. Запуск:

```bash
npx playwright test --project=unit tests/unit/research-agent-desktop.spec.ts
```
