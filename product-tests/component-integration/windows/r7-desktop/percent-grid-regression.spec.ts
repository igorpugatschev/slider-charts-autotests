import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarGridVisibilityState,
  type ChartPngCapture,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "A", "B", "C", "D"],
  ["План", 20, 35, 50, 65],
  ["Факт", 80, 65, 50, 35]
];
const CHART_TYPE = process.env.SLIDER_AXES_CHART_TYPE ?? "100percent";
const CHART_NAME = CHART_TYPE === "groupedBar"
  ? "Гистограмма с группировкой" : "100% гистограмма с накоплением";

test(`${CHART_NAME}: две сетки независимы`, async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 percent grid отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-grid-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-grid-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const states: Record<string, BarGridVisibilityState> = {};
  const images: Record<string, ChartPngCapture> = {};
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createPercentChart(slider);
    states.indexHidden = await slider.setBarGridVisibility(false, true);
    expect(states.indexHidden).toMatchObject({
      indexGridVisible: false,
      valueGridVisible: true
    });
    images.indexHidden = await slider.captureChartPng();
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createPercentChart(slider);
    states.valueHidden = await slider.setBarGridVisibility(true, false);
    expect(states.valueHidden).toMatchObject({
      indexGridVisible: true,
      valueGridVisible: false
    });
    images.valueHidden = await slider.captureChartPng();
    expect(images.valueHidden.sha256).not.toBe(images.indexHidden.sha256);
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
    states.indexHiddenAfterRestart = await slider.readBarGridVisibility();
    expect(states.indexHiddenAfterRestart).toMatchObject({
      indexGridVisible: false,
      valueGridVisible: true
    });
    images.indexHiddenAfterRestart = await slider.captureChartPng();
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    states.valueHiddenAfterRestart = await slider.readBarGridVisibility();
    expect(states.valueHiddenAfterRestart).toMatchObject({
      indexGridVisible: true,
      valueGridVisible: false
    });
    images.valueHiddenAfterRestart = await slider.captureChartPng();
    expect(images.valueHiddenAfterRestart.sha256)
      .not.toBe(images.indexHiddenAfterRestart.sha256);
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleId: "BAR-A073",
      inputClasses: ["сетка категорий выключена", "сетка значений выключена"],
      transitions: ["create", "configure", "save", "close R7", "restart", "reopen OLE"],
      states,
      images,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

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
  let nextRetry = Date.now() + 1_000;
  let actual: SliderDataValue[][] = [];
  while (Date.now() < deadline) {
    actual = (await slider.readDataState()).values;
    if (JSON.stringify(actual) === JSON.stringify(DATA)) return;
    if (Date.now() >= nextRetry) {
      await slider.setData(DATA);
      nextRetry = Date.now() + 1_000;
    }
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
