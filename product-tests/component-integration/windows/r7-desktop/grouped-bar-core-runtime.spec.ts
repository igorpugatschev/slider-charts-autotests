import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type TestInfo } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarRoundedElementGeometry,
  type BarStackRuntimeState,
  type ChartPngCapture,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import {
  effectiveObservedCornerRadii,
  elementIdentity,
  expectedRoundingGeometry,
  ROUNDING_CORNERS
} from "../../../../src/scenarios/bar/rounding-oracle.js";

const INDEPENDENT_DATA: SliderDataValue[][] = [
  [null, "Категория A", "Категория B"],
  ["Серия 1", 20, 5],
  ["Серия 2", 30, -7]
];
const INVALID_DATA: SliderDataValue[][] = [
  [null, "Число", "Пусто", "Текст"],
  ["Серия 1", 10, null, "не число"],
  ["Серия 2", -4, 0, null]
];
const ROUNDING_DATA: SliderDataValue[][] = [
  [null, "Узкий высокий", "Широкий низкий"],
  ["Серия 1", 90, 12],
  ["Серия 2", 45, 8]
];

// eslint-disable-next-line no-empty-pattern
test("Гистограмма с группировкой: независимые столбцы, данные и скругление", async ({}, testInfo) => {
  test.fail(true, "BUG-R7-GROUPED-001: общее скругление становится неодинаковым после нового запуска Р-7");
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R-7 groupedBar отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(options.artifactRoot, `grouped-bar-core-${runId}.pptx`);
  const evidencePath = path.join(options.artifactRoot, `grouped-bar-core-${runId}.json`);
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createGroupedChart(slider, INDEPENDENT_DATA);
    await expect(slider.readStoredLicense()).resolves.toMatchObject({ license: "FREE" });
    await expect(slider.readBarWatermarkState()).resolves.toMatchObject({
      license: "FREE",
      exportWithWatermark: true,
      watermarkConfigured: true
    });
    const independent = await slider.readBarStackRuntimeState();
    assertIndependentBars(independent);
    const independentPng = await slider.captureChartPng();
    assertCapture(independentPng);
    await attachCapture(testInfo, "отдельные-столбцы", independentPng);
    expect(Buffer.from(independentPng.base64, "base64")).toMatchSnapshot(
      "grouped-bar-free-independent-before-save.png",
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createGroupedChart(slider, INVALID_DATA);
    const invalid = await slider.readBarStackRuntimeState();
    const invalidSheet = await slider.readDataState();
    expect(invalidSheet.values).toEqual(INVALID_DATA);
    assertInvalidCells(invalid);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await createGroupedChart(slider, ROUNDING_DATA);
    const initialGeometry = await slider.readBarRoundedGeometry();
    const keys = availableKeys(initialGeometry);
    expect(keys.length).toBeGreaterThanOrEqual(4);
    await slider.selectBarColumnsForRounding(keys);
    await slider.setBarRoundedForSelection(0);
    const zeroGeometry = eligible(await slider.readBarRoundedGeometry());
    expect(zeroGeometry.every(item => item.radius === 0)).toBe(true);
    await slider.selectBarColumnsForRounding(keys);
    await slider.setBarRoundedForSelection(100);
    const fullGeometry = eligible(await slider.readBarRoundedGeometry());
    assertElementRounding(fullGeometry, fullGeometry, keys);
    const roundedPng = await slider.captureChartPng();
    assertCapture(roundedPng);
    await attachCapture(testInfo, "скругление-100", roundedPng);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedShapes(presentationPath, 3);

    await session.close({ save: false });
    session = undefined;
    await new Promise(resolve => setTimeout(resolve, 1_500));

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await openSlideChart(slider, 1);
    assertIndependentBars(await slider.readBarStackRuntimeState());
    await new Promise(resolve => setTimeout(resolve, 1_500));
    const independentAfterRestart = await slider.captureChartPng();
    assertCapture(independentAfterRestart);
    await attachCapture(testInfo, "отдельные-столбцы-после-перезапуска", independentAfterRestart);
    expect(Buffer.from(independentAfterRestart.base64, "base64")).toMatchSnapshot(
      "grouped-bar-free-independent-after-restart.png",
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();

    await openSlideChart(slider, 2);
    expect((await slider.readDataState()).values).toEqual(INVALID_DATA);
    assertInvalidCells(await slider.readBarStackRuntimeState());
    await slider.saveChart();

    await openSlideChart(slider, 3);
    const restartedGeometry = eligible(await slider.readBarRoundedGeometry());
    const restartedPng = await slider.captureChartPng();
    assertCapture(restartedPng);
    await attachCapture(testInfo, "скругление-после-перезапуска", restartedPng);
    await slider.saveChart();

    await writeFile(evidencePath, `${JSON.stringify({
      chartType: "groupedBar",
      userChartName: "Гистограмма с группировкой",
      rules: ["GROUPED-A001", "GROUPED-A002", "GROUPED-A003"],
      slides: 3,
      independentBars: independent,
      invalidCells: invalid,
      rounding: { zeroGeometry, fullGeometry, restartedGeometry },
      captures: {
        independent: independentPng.sha256,
        rounded: roundedPng.sha256,
        restarted: restartedPng.sha256
      },
      presentationPath
    }, null, 2)}\n`, "utf8");
    await testInfo.attach("grouped-bar-evidence", { path: evidencePath, contentType: "application/json" });
    await testInfo.attach("grouped-bar-presentation", {
      path: presentationPath,
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
    assertElementRounding(
      restartedGeometry,
      restartedGeometry,
      availableKeys(restartedGeometry)
    );
  } finally {
    await session?.close({ save: false });
  }
});

async function createGroupedChart(slider: SliderDiagramDriver, data: SliderDataValue[][]): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  await slider.setCreationOptions({ direction: "up", rounded: false, gradient: false, axes: true, embedTheme: false });
  await slider.createChart();
  await slider.setData(data);
  await new Promise(resolve => setTimeout(resolve, 500));
  expect((await slider.readDataState()).values).toEqual(data);
}

function userPoints(state: BarStackRuntimeState) {
  return state.datasets.filter(dataset => !dataset.isSystem).flatMap(dataset =>
    dataset.points.map(point => ({ ...point, label: dataset.label }))
  );
}

function assertIndependentBars(state: BarStackRuntimeState): void {
  expect(state.chartLabels).toEqual(["Категория A", "Категория B"]);
  expect(state.legendLabels).toEqual(["Серия 1", "Серия 2"]);
  const points = userPoints(state).filter(point => point.value !== null);
  expect(points.map(point => ({ value: point.value, bounds: point.bounds, source: point.sourceDatasetIndex, category: point.pointIndex })))
    .toEqual([
      { value: 20, bounds: [0, 20], source: 0, category: 0 },
      { value: 5, bounds: [0, 5], source: 0, category: 1 },
      { value: 30, bounds: [0, 30], source: 1, category: 0 },
      { value: -7, bounds: [-7, 0], source: 1, category: 1 }
    ]);
}

function assertInvalidCells(state: BarStackRuntimeState): void {
  const numeric = userPoints(state).filter(point => point.value !== null);
  expect(numeric.map(point => ({ value: point.value, source: point.sourceDatasetIndex, category: point.pointIndex })))
    .toEqual([
      { value: 10, source: 0, category: 0 },
      { value: -4, source: 1, category: 0 },
      { value: 0, source: 1, category: 1 }
    ]);
}

function eligible(geometry: BarRoundedElementGeometry[]): BarRoundedElementGeometry[] {
  return geometry.filter(item => !item.isSystem && item.isRoundingEligible);
}

function availableKeys(geometry: BarRoundedElementGeometry[]): string[] {
  return [...new Set(eligible(geometry).map(item => item.columnKey).filter((value): value is string => Boolean(value)))].sort();
}

function assertElementRounding(
  basis: BarRoundedElementGeometry[],
  observed: BarRoundedElementGeometry[],
  keys: string[]
): void {
  expect(observed.length).toBeGreaterThanOrEqual(4);
  const expected = expectedRoundingGeometry({
    geometry: basis,
    target: "element",
    selectedColumnKeys: keys,
    allColumnKeys: keys,
    percent: 100
  });
  for (const element of observed) {
    const actualCorners = effectiveObservedCornerRadii(element, "element");
    const expectedCorners = expected.get(elementIdentity(element));
    expect(expectedCorners).toBeDefined();
    for (const corner of ROUNDING_CORNERS) {
      expect(
        actualCorners[corner],
        JSON.stringify({
          element: elementIdentity(element),
          columnKey: element.columnKey,
          width: element.width,
          height: element.height,
          rawCorners: element.cornerRadii,
          actualCorners,
          expectedCorners
        })
      ).toBeCloseTo(expectedCorners![corner], 1);
    }
  }
}

function assertCapture(capture: ChartPngCapture): void {
  expect(capture.width).toBeGreaterThanOrEqual(200);
  expect(capture.height).toBeGreaterThanOrEqual(150);
  expect(capture.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(capture.base64.length).toBeGreaterThan(1_000);
}

async function attachCapture(testInfo: TestInfo, name: string, capture: ChartPngCapture): Promise<void> {
  await testInfo.attach(name, { body: Buffer.from(capture.base64, "base64"), contentType: "image/png" });
}

async function waitForSavedShapes(presentationPath: string, count: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = (await inspectSliderShapes(presentationPath)).filter(shape => shape.storage === "ole" && shape.chartType === "groupedBar");
      if (shapes.length === count) return;
    } catch { /* Р-7 может удерживать PPTX при атомарном сохранении. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил ${count} диаграммы groupedBar`);
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

async function openSlideChart(
  slider: SliderDiagramDriver,
  slideNumber: number
): Promise<void> {
  await slider.goToSlide(slideNumber);
  await new Promise(resolve => setTimeout(resolve, 750));
  try {
    await slider.openExistingChart();
  } catch (firstError) {
    await slider.openSliderTab();
    await slider.goToSlide(slideNumber);
    await new Promise(resolve => setTimeout(resolve, 1_500));
    try {
      await slider.openExistingChart();
    } catch (secondError) {
      throw new AggregateError(
        [firstError, secondError],
        `диаграмма groupedBar на слайде ${slideNumber} не открылась после повторной попытки`,
        { cause: secondError }
      );
    }
  }
}
