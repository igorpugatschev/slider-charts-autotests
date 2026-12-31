import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type TestInfo } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarLabelCollisionState,
  type ChartPngCapture,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const DENSE_DATA: SliderDataValue[][] = [
  [null, "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь"],
  ["План", 101_001, 102_002, 103_003, 104_004, 105_005, 106_006],
  ["Факт", 201_001, 202_002, 203_003, 204_004, 205_005, 206_006],
  ["Прогноз", 301_001, 302_002, 303_003, 304_004, 305_005, 306_006]
];

const BOUNDARY_DATA: SliderDataValue[][] = [
  [null, "Ноль", "Отрицательные", "Смешанные", "Пустые"],
  ["План", 0, -1_001, 2_002, null],
  ["Факт", 0, -3_003, -4_004, 5_005],
  ["Прогноз", 0, -6_006, 7_007, null]
];

const chartType = process.env.SLIDER_COLLISION_CHART_TYPE?.trim() || "bar";
const chartName = process.env.SLIDER_COLLISION_CHART_NAME?.trim() ||
  "Гистограмма с накоплением";
const artifactPrefix = chartType === "bar" ? "bar" : chartType;

test(`${chartName}: подписи не перекрываются до и после перезапуска`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 label collision отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${artifactPrefix}-label-collision-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${artifactPrefix}-label-collision-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let denseBefore!: BarLabelCollisionState;
  let boundaryBefore!: BarLabelCollisionState;
  let denseAfterRestart!: BarLabelCollisionState;
  let boundaryAfterRestart!: BarLabelCollisionState;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    const presentationAccess = await slider.readPresentationAccessState();
    await testInfo.attach("presentation-access-before", {
      body: Buffer.from(JSON.stringify(presentationAccess, null, 2)),
      contentType: "application/json"
    });
    await writeFile(
      manifestPath,
      `${JSON.stringify({ status: "running", presentationAccess }, null, 2)}\n`,
      "utf8"
    );
    await createChart(slider, DENSE_DATA);
    denseBefore = await slider.readBarLabelCollisionState();
    assertCollisionContract(denseBefore);
    assertSourcePointsRemainObservable(denseBefore, DENSE_DATA);
    await attachCapture(testInfo, "dense-before-save", await slider.captureChartPng());
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createChart(slider, BOUNDARY_DATA);
    boundaryBefore = await slider.readBarLabelCollisionState();
    assertCollisionContract(boundaryBefore);
    assertSourcePointsRemainObservable(boundaryBefore, BOUNDARY_DATA);
    await attachCapture(
      testInfo,
      "zero-negative-empty-before-save",
      await slider.captureChartPng()
    );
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
    denseAfterRestart = await slider.readBarLabelCollisionState();
    assertCollisionContract(denseAfterRestart);
    assertSourcePointsRemainObservable(denseAfterRestart, DENSE_DATA);
    await attachCapture(
      testInfo,
      "dense-after-restart",
      await slider.captureChartPng()
    );
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    boundaryAfterRestart = await slider.readBarLabelCollisionState();
    assertCollisionContract(boundaryAfterRestart);
    assertSourcePointsRemainObservable(boundaryAfterRestart, BOUNDARY_DATA);
    await attachCapture(
      testInfo,
      "zero-negative-empty-after-restart",
      await slider.captureChartPng()
    );
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: chartName,
      chartTypeId: chartType,
      status: "passed",
      ruleId: "BAR-A064",
      scenarioId: "bar.labels.collision-runtime",
      inputClasses: ["плотные", "нулевые", "отрицательные", "пустые"],
      transitions: [
        "создание", "сохранение", "закрытие Р-7",
        "новый запуск", "повторное открытие диаграммы"
      ],
      states: {
        denseBefore,
        boundaryBefore,
        denseAfterRestart,
        boundaryAfterRestart
      },
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertCollisionContract(state: BarLabelCollisionState): void {
  const visible = state.labels.filter(label => label.visible);
  expect(visible.length).toBeGreaterThan(0);
  expect(visible.every(label => label.text.length > 0)).toBe(true);
  expect(visible.every(label => label.rect.width > 0 && label.rect.height > 0))
    .toBe(true);
  expect(visible.every(label => label.insideCanvas)).toBe(true);
  expect(state.intersections).toEqual([]);
}

function assertSourcePointsRemainObservable(
  state: BarLabelCollisionState,
  data: SliderDataValue[][]
): void {
  if (chartType === "100percent") {
    const visibleUserPoints = new Set(state.labels
      .filter(label => label.visible && !label.isSystem)
      .map(label => `${label.sourceDatasetIndex}:${label.sourcePointIndex}`));
    const expectedPoints = data.slice(1).flatMap((row, datasetIndex) =>
      row.slice(1).flatMap((value, pointIndex) =>
        typeof value === "number" && value !== 0
          ? [`${datasetIndex}:${pointIndex}`] : []
      )
    );
    for (const point of expectedPoints) expect(visibleUserPoints).toContain(point);
    return;
  }
  const visibleDigits = state.labels.filter(label => label.visible)
    .map(label => label.text.replace(/[^0-9-]/g, ""));
  const expected = data.slice(1).flatMap(row => row.slice(1))
    .filter((value): value is number => typeof value === "number" && value !== 0)
    .map(value => String(value));
  for (const value of expected) {
    expect(visibleDigits).toContain(value);
  }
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
