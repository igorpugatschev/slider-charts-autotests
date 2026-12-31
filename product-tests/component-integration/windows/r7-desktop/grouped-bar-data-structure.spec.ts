import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { applyBarDataEdit } from "../../../../src/scenarios/bar/bar-data.js";
import {
  SliderDiagramDriver,
  type BarStackRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const BASE: SliderDataValue[][] = [
  [null, "Категория A", "Категория B"],
  ["Серия 1", 20, 30],
  ["Серия 2", 40, 50]
];

test("Гистограмма с группировкой: добавление и удаление строк и столбцов", async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 groupedBar data structure отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `groupedBar-data-structure-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `groupedBar-data-structure-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  const rowAdded = applyBarDataEdit(BASE, {
    kind: "add-row", index: 3, values: ["Серия 3", 60, 70]
  });
  const rowRestored = applyBarDataEdit(rowAdded, { kind: "delete-row", index: 3 });
  const columnAdded = applyBarDataEdit(BASE, {
    kind: "add-column", index: 3, values: ["Категория C", 80, 90]
  });
  const columnRestored = applyBarDataEdit(columnAdded, {
    kind: "delete-column", index: 3
  });
  expect(rowRestored).toEqual(BASE);
  expect(columnRestored).toEqual(BASE);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);

    await createGroupedBar(slider, BASE);
    await setDataAndWait(slider, rowAdded);
    assertRows(await slider.readBarStackRuntimeState(), [
      { label: "Серия 1", values: [20, 30], source: 0 },
      { label: "Серия 2", values: [40, 50], source: 1 },
      { label: "Серия 3", values: [60, 70], source: 2 }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    assertRows(await slider.readBarStackRuntimeState(), [
      { label: "Серия 1", values: [20, 30], source: 0 },
      { label: "Серия 2", values: [40, 50], source: 1 },
      { label: "Серия 3", values: [60, 70], source: 2 }
    ]);
    await setDataAndWait(slider, rowRestored);
    assertRows(await slider.readBarStackRuntimeState(), [
      { label: "Серия 1", values: [20, 30], source: 0 },
      { label: "Серия 2", values: [40, 50], source: 1 }
    ]);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createGroupedBar(slider, BASE);
    await setDataAndWait(slider, columnAdded);
    assertColumns(await slider.readBarStackRuntimeState(), [
      { category: 0, values: [20, 40] },
      { category: 1, values: [30, 50] },
      { category: 2, values: [80, 90] }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    assertColumns(await slider.readBarStackRuntimeState(), [
      { category: 0, values: [20, 40] },
      { category: 1, values: [30, 50] },
      { category: 2, values: [80, 90] }
    ]);
    await setDataAndWait(slider, columnRestored);
    assertColumns(await slider.readBarStackRuntimeState(), [
      { category: 0, values: [20, 40] },
      { category: 1, values: [30, 50] }
    ]);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 2);

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "groupedBar",
      userChartName: "Гистограмма с группировкой",
      status: "passed",
      rules: ["BAR-A013", "BAR-A014"],
      transitions: [
        "исходные данные", "добавление", "сохранение", "повторное открытие",
        "удаление", "возврат к исходным данным"
      ],
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createGroupedBar(
  slider: SliderDiagramDriver,
  data: SliderDataValue[][]
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  await slider.createChart();
  await setDataAndWait(slider, data);
}

async function setDataAndWait(
  slider: SliderDiagramDriver,
  data: SliderDataValue[][]
): Promise<void> {
  let actual: SliderDataValue[][] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await slider.setData(data);
    await new Promise(resolve => setTimeout(resolve, 350));
    actual = (await slider.readDataState()).values;
    if (JSON.stringify(actual) === JSON.stringify(data)) return;
  }
  expect(actual).toEqual(data);
}

function userDatasets(state: BarStackRuntimeState) {
  return state.datasets.filter(dataset => !dataset.isSystem);
}

function assertRows(
  state: BarStackRuntimeState,
  expected: Array<{ label: string; values: number[]; source: number }>
): void {
  expect(userDatasets(state).map(dataset => ({
    label: dataset.label,
    values: dataset.points.map(point => point.value),
    source: dataset.points[0]?.sourceDatasetIndex
  }))).toEqual(expected);
}

function assertColumns(
  state: BarStackRuntimeState,
  expected: Array<{ category: number; values: number[] }>
): void {
  const datasets = userDatasets(state);
  expect(state.chartLabels).toEqual(expected.map(item =>
    `Категория ${String.fromCharCode(65 + item.category)}`
  ));
  expect(expected.map(item => ({
    category: item.category,
    values: datasets.map(dataset => dataset.points[item.category]?.value)
  }))).toEqual(expected);
}

async function waitForSavedCharts(filePath: string, expected: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(shape =>
        shape.storage === "ole" && shape.chartType === "groupedBar"
      ).length;
      if (count === expected) return;
    } catch {
      // Р-7 атомарно заменяет PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил ${expected} groupedBar`);
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}
