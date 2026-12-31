import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type PercentManualBoundsRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "A", "B", "C"],
  ["План", 25, 40, 55],
  ["Факт", 75, 60, 45]
];
const CHART_TYPE = process.env.SLIDER_AXES_CHART_TYPE ?? "100percent";
const CHART_NAME = CHART_TYPE === "groupedBar"
  ? "Гистограмма с группировкой" : "100% гистограмма с накоплением";

test(`${CHART_NAME}: диапазон и шаг шкалы`, async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 percent scale range отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-scale-range-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-scale-range-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const states: Record<string, PercentManualBoundsRuntimeState> = {};
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createPercentChart(slider);
    states.manualA = await slider.setPercentManualBounds(0, 100, 20);
    assertManual(states.manualA, 0, 100, 20);
    states.manualB = await slider.setPercentManualBounds(-25, 125, 25);
    assertManual(states.manualB, -25, 125, 25);
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createPercentChart(slider);
    states.beforeReset = await slider.setPercentManualBounds(-25, 125, 25);
    assertManual(states.beforeReset, -25, 125, 25);
    states.auto = await slider.resetPercentManualBounds();
    assertAuto(states.auto);
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 2);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    states.manualAfterRestart = await slider.readPercentManualBounds();
    assertManual(states.manualAfterRestart, -25, 125, 25);
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    states.autoAfterRestart = await slider.readPercentManualBounds();
    assertAuto(states.autoAfterRestart);
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleId: "BAR-A071",
      inputClasses: ["auto", "0..100 шаг 20", "-25..125 шаг 25"],
      transitions: ["auto", "manual A", "manual B", "auto", "save", "close R7", "restart", "reopen OLE"],
      states,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertManual(
  state: PercentManualBoundsRuntimeState,
  min: number,
  max: number,
  step: number
): void {
  expect(state).toMatchObject({
    configuredMin: min,
    configuredMax: max,
    configuredStep: step,
    scaleMin: min,
    scaleMax: max
  });
  expect(state.tickValues).toEqual(
    Array.from({ length: Math.floor((max - min) / step) + 1 },
      (_, index) => min + index * step)
  );
}

function assertAuto(state: PercentManualBoundsRuntimeState): void {
  expect(state).toMatchObject({
    configuredMin: null,
    configuredMax: null,
    configuredStep: null
  });
  expect(state.scaleMin).not.toBeNull();
  expect(state.scaleMax).not.toBeNull();
  expect(state.scaleMax!).toBeGreaterThan(state.scaleMin!);
  expect(state.tickValues.length).toBeGreaterThan(1);
}

async function createPercentChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  await slider.setTotalRow(false);
  await slider.setData(DATA);
  await waitForData(slider);
}

async function waitForData(slider: SliderDiagramDriver): Promise<void> {
  const deadline = Date.now() + 10_000;
  let actual: SliderDataValue[][] = [];
  while (Date.now() < deadline) {
    actual = (await slider.readDataState()).values;
    if (JSON.stringify(actual) === JSON.stringify(DATA)) return;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  expect(actual).toEqual(DATA);
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 2_000));
}

async function waitForSavedCharts(filePath: string, expected: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(shape =>
        shape.storage === "ole" && shape.chartType === CHART_TYPE
      ).length;
      if (count === expected) return;
    } catch {
      // Р-7 атомарно заменяет PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил ${expected} OLE ${CHART_TYPE}`);
}
