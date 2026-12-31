import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { transposeBarData } from "../../../../src/scenarios/bar/bar-data.js";
import {
  SliderDiagramDriver,
  type BarStackRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "A", "B", "C"],
  ["Серия 1", 20, 30, 40],
  ["Серия 2", 50, 60, 70]
];

test("Гистограмма с группировкой: развороты, итоговая строка и скрытые данные", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 groupedBar data transitions отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `groupedBar-data-transitions-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `groupedBar-data-transitions-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);

    await createGroupedBar(slider, DATA);
    const beforeTranspose = await slider.readBarStackRuntimeState();
    assertShape(beforeTranspose, ["A", "B", "C"], [
      { label: "Серия 1", values: [20, 30, 40] },
      { label: "Серия 2", values: [50, 60, 70] }
    ]);
    const transposed = transposeBarData(DATA);
    await slider.transposeData(DATA);
    expect((await slider.readDataState()).values).toEqual(transposed);
    assertShape(await slider.readBarStackRuntimeState(), ["A", "B", "C"], [
      { label: "Серия 1", values: [20, 30, 40] },
      { label: "Серия 2", values: [50, 60, 70] }
    ]);
    await slider.transposeChart(transposed);
    expect((await slider.readDataState()).values).toEqual(transposed);
    assertShape(await slider.readBarStackRuntimeState(), ["Серия 1", "Серия 2"], [
      { label: "A", values: [20, 50] },
      { label: "B", values: [30, 60] },
      { label: "C", values: [40, 70] }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    expect((await slider.readDataState()).values).toEqual(transposed);
    assertShape(await slider.readBarStackRuntimeState(), ["Серия 1", "Серия 2"], [
      { label: "A", values: [20, 50] },
      { label: "B", values: [30, 60] },
      { label: "C", values: [40, 70] }
    ]);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createGroupedBar(slider, DATA);
    await slider.setTotalRow(true);
    expect((await slider.readDataState()).values.flat()).toContain("100%=");
    assertUserDataUnchanged(await slider.readBarStackRuntimeState());
    await slider.setTotalRow(false);
    expect((await slider.readDataState()).values.flat()).not.toContain("100%=");
    assertUserDataUnchanged(await slider.readBarStackRuntimeState());
    await slider.saveChart();
    await slider.openExistingChart();
    expect((await slider.readDataState()).values.flat()).not.toContain("100%=");
    assertUserDataUnchanged(await slider.readBarStackRuntimeState());
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await createGroupedBar(slider, DATA);
    const hiddenRow = await slider.setBarSheetHidden("row", 2, true);
    expect(hiddenRow.hidden.contextRows).toContain(2);
    assertShape(hiddenRow, ["A", "B", "C"], [
      { label: "Серия 1", values: [20, 30, 40] }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    expect((await slider.readBarStackRuntimeState()).hidden.contextRows).toContain(2);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(4);
    await createGroupedBar(slider, DATA);
    const hiddenColumn = await slider.setBarSheetHidden("column", 2, true);
    expect(hiddenColumn.hidden.contextColumns).toContain(2);
    assertShape(hiddenColumn, ["A", "C"], [
      { label: "Серия 1", values: [20, 40] },
      { label: "Серия 2", values: [50, 70] }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    const hiddenColumnAfterReopen = await slider.readBarStackRuntimeState();
    expect(hiddenColumnAfterReopen.hidden.contextColumns).toContain(2);
    assertShape(hiddenColumnAfterReopen, ["A", "C"], [
      { label: "Серия 1", values: [20, 40] },
      { label: "Серия 2", values: [50, 70] }
    ]);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 4);

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "groupedBar",
      userChartName: "Гистограмма с группировкой",
      status: "passed",
      rules: ["BAR-A015", "BAR-A016", "BAR-A017"],
      slides: 4,
      transitions: [
        "разворот таблицы", "разворот диаграммы", "итоговая строка вкл/выкл",
        "скрыть строку", "скрыть столбец", "сохранить", "повторно открыть"
      ],
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createGroupedBar(slider: SliderDiagramDriver, data: SliderDataValue[][]) {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  await slider.createChart();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await slider.setData(data);
    await new Promise(resolve => setTimeout(resolve, 350));
    if (JSON.stringify((await slider.readDataState()).values) === JSON.stringify(data)) return;
  }
  expect((await slider.readDataState()).values).toEqual(data);
}

function assertShape(
  state: BarStackRuntimeState,
  labels: string[],
  expected: Array<{ label: string; values: Array<number | null> }>
) {
  expect(state.chartLabels).toEqual(labels);
  expect(state.datasets.filter(dataset => !dataset.isSystem).map(dataset => ({
    label: dataset.label,
    values: dataset.points.map(point => point.value)
  }))).toEqual(expected);
}

function assertUserDataUnchanged(state: BarStackRuntimeState) {
  assertShape(state, ["A", "B", "C"], [
    { label: "Серия 1", values: [20, 30, 40] },
    { label: "Серия 2", values: [50, 60, 70] }
  ]);
}

async function waitForSavedCharts(filePath: string, expected: number) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(shape =>
        shape.storage === "ole" && shape.chartType === "groupedBar"
      ).length;
      if (count === expected) return;
    } catch { /* Р-7 атомарно заменяет PPTX. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил ${expected} groupedBar`);
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}
