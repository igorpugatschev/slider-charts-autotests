import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type TestInfo } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarAxisLabelLayoutState,
  type ChartPngCapture,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const WIDE_LABELS = [
  "Северный регион",
  "Центральный регион",
  "Южный регион"
];

const NARROW_LABELS = [
  "Северный федеральный округ",
  "Северо-западный федеральный округ",
  "Центральный федеральный округ",
  "Приволжский федеральный округ",
  "Уральский федеральный округ",
  "Дальневосточный федеральный округ"
];

const chartType = process.env.SLIDER_AXIS_LAYOUT_CHART_TYPE?.trim() || "bar";
const chartName = process.env.SLIDER_AXIS_LAYOUT_CHART_NAME?.trim() ||
  "Гистограмма с накоплением";
const artifactPrefix = chartType === "bar" ? "bar" : chartType;

test(`${chartName}: компоновка подписей шкалы зависит от места, поворота и шага`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 axis-label layout отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${artifactPrefix}-axis-label-layout-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${artifactPrefix}-axis-label-layout-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const states: Record<string, BarAxisLabelLayoutState> = {};
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createChart(slider, dataFor(WIDE_LABELS));
    states.wideBefore = await slider.setBarAxisLabelLayout(0, 1);
    assertLayout(states.wideBefore, WIDE_LABELS, 0, 1);
    await attachCapture(testInfo, "wide-rotation-0-skip-1", await slider.captureChartPng());
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createChart(slider, dataFor(NARROW_LABELS));
    states.narrowBefore = await slider.setBarAxisLabelLayout(-45, 2);
    assertLayout(states.narrowBefore, everySecond(NARROW_LABELS), 45, 2);
    expect(states.narrowBefore.ticks.length).toBeLessThan(NARROW_LABELS.length);
    await attachCapture(testInfo, "narrow-rotation-45-skip-2", await slider.captureChartPng());
    await slider.saveChart();

    await slider.savePresentation();
    await waitForSavedBars(presentationPath, 2);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await slider.goToSlide(1);
    await slider.openExistingChart();
    states.wideAfterRestart = await slider.readBarAxisLabelLayoutState();
    assertLayout(states.wideAfterRestart, WIDE_LABELS, 0, 1);
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    states.narrowAfterRestart = await slider.readBarAxisLabelLayoutState();
    assertLayout(states.narrowAfterRestart, everySecond(NARROW_LABELS), 45, 2);
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: chartName,
      chartTypeId: chartType,
      status: "passed",
      ruleId: "BAR-A072",
      scenarioId: "bar.axes.label-layout",
      inputClasses: ["широкое место", "узкое место", "rotation 0", "rotation 45", "skip 1", "skip 2"],
      oracle: ["видимый текст", "перенос строк", "bounds canvas", "polygon intersections"],
      transitions: ["create", "configure", "save", "close R7", "restart", "reopen OLE"],
      states,
      presentationPath
    }, null, 2)}\n`, "utf8");
    await testInfo.attach("bar-axis-label-layout-manifest", {
      path: manifestPath,
      contentType: "application/json"
    });
    await testInfo.attach("bar-axis-label-layout-presentation", {
      path: presentationPath,
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
  } finally {
    await session?.close({ save: false });
  }
});

function dataFor(labels: string[]): SliderDataValue[][] {
  return [
    [null, ...labels],
    ["План", ...labels.map((_, index) => 20 + index * 3)],
    ["Факт", ...labels.map((_, index) => 10 + index * 2)],
    ["Прогноз", ...labels.map((_, index) => 5 + index)]
  ];
}

function everySecond(labels: string[]): string[] {
  return labels.filter((_, index) => index % 2 === 0);
}

function normalize(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function assertLayout(
  state: BarAxisLabelLayoutState,
  expectedLabels: string[],
  expectedRotation: number,
  expectedSkip: number
): void {
  expect(state.configuredSkip).toBe(expectedSkip);
  expect(state.autoSkip).toBe(false);
  expect(Math.abs(state.configuredRotation)).toBe(expectedRotation);
  expect(Math.abs(state.runtimeRotation)).toBe(expectedRotation);
  expect(state.chartArea.right).toBeGreaterThan(state.chartArea.left);
  expect(state.chartArea.bottom).toBeGreaterThan(state.chartArea.top);
  expect(state.ticks.map(tick => normalize(tick.text)))
    .toEqual(expectedLabels.map(normalize));
  expect(state.ticks.every(tick => tick.lines.length > 0)).toBe(true);
  expect(state.ticks.every(tick => tick.rect.width > 0 && tick.rect.height > 0))
    .toBe(true);
  expect(state.ticks.every(tick => tick.insideCanvas)).toBe(true);
  expect(state.intersections).toEqual([]);
}

async function createChart(
  slider: SliderDiagramDriver,
  data: SliderDataValue[][]
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(chartType);
  await slider.createChart();
  if (chartType === "100percent") await slider.setTotalRow(false);
  await slider.setData(data);
  await expect(slider.readDataState()).resolves.toMatchObject({ values: data });
}

async function attachCapture(
  testInfo: TestInfo,
  name: string,
  capture: ChartPngCapture
): Promise<void> {
  await testInfo.attach(name, {
    body: Buffer.from(capture.base64, "base64"),
    contentType: "image/png"
  });
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 2_000));
}

async function waitForSavedBars(
  filePath: string,
  expectedCount: number
): Promise<void> {
  const deadline = Date.now() + 30_000;
  let actualCount = 0;
  while (Date.now() < deadline) {
    try {
      actualCount = (await inspectSliderShapes(filePath)).filter(shape =>
      shape.storage === "ole" && shape.chartType === chartType
      ).length;
      if (actualCount === expectedCount) return;
    } catch {
      // Р-7 атомарно заменяет PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(
    `Р-7 не сохранил ${expectedCount} OLE ${chartType}: найдено ${actualCount}`
  );
}
