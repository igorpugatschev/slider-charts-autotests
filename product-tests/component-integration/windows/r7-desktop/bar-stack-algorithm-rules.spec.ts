import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarStackRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const SYSTEM_STACK_DATA: SliderDataValue[][] = [
  [null, "A", "B"],
  ["План", 10, 20],
  ["Факт", 15, 25]
];

test("Гистограмма с накоплением: source-derived правила stack runtime", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 stack rules отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-stack-rules-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-stack-rules-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await createBar(slider, SYSTEM_STACK_DATA);
    const systemRuntime = await slider.readBarStackRuntimeState();
    expectSystemStackIsNotUserSeries(systemRuntime, ["План", "Факт"]);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createBar(slider, SYSTEM_STACK_DATA);
    const hiddenRow = await slider.setBarSheetHidden("row", 2, true);
    expectHiddenRow(hiddenRow, 2, ["План"]);
    await slider.saveChart();
    await slider.openExistingChart();
    const hiddenRowReopened = await slider.readBarStackRuntimeState();
    expectHiddenRow(hiddenRowReopened, 2, ["План"]);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await createBar(slider, SYSTEM_STACK_DATA);
    const hiddenColumn = await slider.setBarSheetHidden("column", 2, true);
    expectHiddenColumn(hiddenColumn, 2, ["A"]);
    await slider.saveChart();
    await slider.openExistingChart();
    const hiddenColumnReopened = await slider.readBarStackRuntimeState();
    expectHiddenColumn(hiddenColumnReopened, 2, ["A"]);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(4);
    await createBar(slider, SYSTEM_STACK_DATA);
    await slider.setBarSheetHidden("row", 2, true);
    const restoredRow = await slider.setBarSheetHidden("row", 2, false);
    expectVisibleRow(restoredRow, 2, ["План", "Факт"]);
    await slider.saveChart();
    await slider.openExistingChart();
    const restoredRowReopened = await slider.readBarStackRuntimeState();
    expectVisibleRow(restoredRowReopened, 2, ["План", "Факт"]);
    await slider.saveChart();
    await slider.savePresentation();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      status: "passed",
      rules: [
        {
          ruleId: "BAR-A022",
          scenarioId: "bar.algorithm.system-stack",
          slideNumber: 1,
          inputClasses: ["несколько пользовательских серий"],
          runtime: systemRuntime
        },
        {
          ruleId: "BAR-A017",
          scenarioId: "bar.algorithm.hidden-row",
          slideNumber: 2,
          transitions: ["visible", "hidden", "save", "reopen"],
          runtime: { hiddenRow, hiddenRowReopened }
        },
        {
          ruleId: "BAR-A017",
          scenarioId: "bar.algorithm.hidden-column",
          slideNumber: 3,
          transitions: ["visible", "hidden", "save", "reopen"],
          runtime: { hiddenColumn, hiddenColumnReopened }
        },
        {
          ruleId: "BAR-A017",
          scenarioId: "bar.algorithm.hidden-row-restore",
          slideNumber: 4,
          transitions: ["visible", "hidden", "visible", "save", "reopen"],
          runtime: { restoredRow, restoredRowReopened }
        }
      ],
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function expectSystemStackIsNotUserSeries(
  state: BarStackRuntimeState,
  expectedSeries: string[]
): void {
  const userDatasets = state.datasets.filter(dataset => !dataset.isSystem);
  const systemDatasets = state.datasets.filter(dataset => dataset.isSystem);
  expect(userDatasets.map(dataset => dataset.label)).toEqual(expectedSeries);
  expect(systemDatasets).toHaveLength(1);
  expect(systemDatasets[0]!.points.every(point => point.isEmpty)).toBe(true);
  expect(state.legendLabels).toEqual(expectedSeries);
}

function expectHiddenRow(
  state: BarStackRuntimeState,
  index: number,
  expectedSeries: string[]
): void {
  expect(state.hidden.contextRows).toContain(index);
  expect(state.hidden.sheetRows).toContain(index);
  expect(state.datasets.filter(dataset => !dataset.isSystem)
    .map(dataset => dataset.label)).toEqual(expectedSeries);
  expect(state.legendLabels).toEqual(expectedSeries);
}

function expectHiddenColumn(
  state: BarStackRuntimeState,
  index: number,
  expectedLabels: string[]
): void {
  expect(state.hidden.contextColumns).toContain(index);
  expect(state.hidden.sheetColumns).toContain(index);
  expect(state.chartLabels).toEqual(expectedLabels);
  expect(state.datasets.every(dataset => dataset.points.length === 1)).toBe(true);
}

function expectVisibleRow(
  state: BarStackRuntimeState,
  index: number,
  expectedSeries: string[]
): void {
  expect(state.hidden.contextRows).not.toContain(index);
  expect(state.hidden.sheetRows).not.toContain(index);
  expect(state.datasets.filter(dataset => !dataset.isSystem)
    .map(dataset => dataset.label)).toEqual(expectedSeries);
  expect(state.legendLabels).toEqual(expectedSeries);
}

async function createBar(
  slider: SliderDiagramDriver,
  data: SliderDataValue[][]
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.createChart();
  await slider.setData(data);
  await expect(slider.readDataState()).resolves.toMatchObject({ values: data });
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}
