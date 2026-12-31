import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type TestInfo } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type ChartPngCapture,
  type GroupedBarAnnotationsRuntimeState,
  type GroupedBarSortRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

const SORT_DATA: SliderDataValue[][] = [
  [null, "Категория A", "Категория B", "Категория C"],
  ["Серия 1", 20, 10, 5],
  ["Серия 2", 5, 40, 10],
  ["Серия 3", 30, -5, 15]
];

// eslint-disable-next-line no-empty-pattern
test("Гистограмма с группировкой: сортировка и аннотации", async ({}, testInfo) => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R-7 groupedBar отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(options.artifactRoot, `grouped-bar-sorting-annotations-${runId}.pptx`);
  const evidencePath = path.join(options.artifactRoot, `grouped-bar-sorting-annotations-${runId}.json`);
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);

    await createGroupedChart(slider);
    const segmentSheet = await slider.readDataState();
    const segmentStates: GroupedBarSortRuntimeState[] = [];
    for (const variant of ["none", "asc", "desc", "reverse"] as const) {
      const state = await slider.setGroupedBarSegmentSortVariant(0, variant);
      assertSeriesOrder(state, variant === "none" ? [0, 1, 2] :
        variant === "asc" ? [1, 0, 2] : variant === "desc" ? [2, 0, 1] : [2, 1, 0]);
      expect((await slider.readDataState()).values).toEqual(segmentSheet.values);
      segmentStates.push(state);
    }
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createGroupedChart(slider);
    const categorySheet = await slider.readDataState();
    const categoryStates: GroupedBarSortRuntimeState[] = [];
    for (const [variant, labels] of [
      ["none", ["Категория A", "Категория B", "Категория C"]],
      ["asc", ["Категория C", "Категория B", "Категория A"]],
      ["desc", ["Категория A", "Категория B", "Категория C"]],
      ["reverse", ["Категория C", "Категория B", "Категория A"]]
    ] as const) {
      expect(await slider.setBarCategorySortVariant(variant)).toBe(variant);
      const state = await slider.readGroupedBarSortRuntimeState();
      expect(state.chartLabels).toEqual(labels);
      assertCategoryOrigins(state, variant === "none" ? [0, 1, 2] :
        variant === "asc" ? [2, 1, 0] : variant === "desc" ? [0, 1, 2] : [2, 1, 0]);
      expect((await slider.readDataState()).values).toEqual(categorySheet.values);
      categoryStates.push(state);
    }
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await createGroupedChart(slider);
    expect((await slider.readGroupedBarAnnotationsRuntimeState()).annotations
      .filter(item => item.type === "barConnector")).toHaveLength(0);
    const applied = await slider.setBarAnnotationSettings("arrows-lines");
    expect(applied.checks).toMatchObject({
      horizontalDiff: true,
      verticalDiff: true,
      levelLine: true,
      verticalLine: true,
      trendLine: true
    });
    const annotationsBefore = await slider.readGroupedBarAnnotationsRuntimeState();
    assertAnnotations(annotationsBefore);
    const annotationsBeforePng = await slider.captureChartPng();
    assertCapture(annotationsBeforePng);
    await attachCapture(testInfo, "аннотации-до-сохранения", annotationsBeforePng);
    expect(Buffer.from(annotationsBeforePng.base64, "base64")).toMatchSnapshot(
      "grouped-bar-free-annotations-before-save.png",
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedShapes(presentationPath, 3);

    await session.close({ save: false });
    session = undefined;
    await wait(1_500);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await openSlideChart(slider, 1);
    const segmentAfter = await slider.readGroupedBarSortRuntimeState();
    assertSeriesOrder(segmentAfter, [2, 1, 0]);
    expect(segmentAfter.segmentSorts[0]).toBe("reverse");
    expect((await slider.readDataState()).values).toEqual(segmentSheet.values);
    await slider.saveChart();

    await openSlideChart(slider, 2);
    const categoryAfter = await slider.readGroupedBarSortRuntimeState();
    expect(categoryAfter.categorySort).toBe("reverse");
    expect(categoryAfter.chartLabels).toEqual(["Категория C", "Категория B", "Категория A"]);
    assertCategoryOrigins(categoryAfter, [2, 1, 0]);
    expect((await slider.readDataState()).values).toEqual(categorySheet.values);
    await slider.saveChart();

    await openSlideChart(slider, 3);
    const annotationsAfter = await slider.readGroupedBarAnnotationsRuntimeState();
    assertAnnotations(annotationsAfter);
    expect(normalizeAnnotations(annotationsAfter)).toEqual(normalizeAnnotations(annotationsBefore));
    await wait(1_000);
    const annotationsAfterPng = await slider.captureChartPng();
    assertCapture(annotationsAfterPng);
    await attachCapture(testInfo, "аннотации-после-перезапуска", annotationsAfterPng);
    expect(Buffer.from(annotationsAfterPng.base64, "base64")).toMatchSnapshot(
      "grouped-bar-free-annotations-after-restart.png",
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();

    await writeFile(evidencePath, `${JSON.stringify({
      chartType: "groupedBar",
      userChartName: "Гистограмма с группировкой",
      rules: ["GROUPED-A004", "GROUPED-A005", "GROUPED-A006"],
      segmentStates,
      categoryStates,
      afterRestart: { segmentAfter, categoryAfter, annotationsAfter },
      captures: {
        beforeSave: annotationsBeforePng.sha256,
        afterRestart: annotationsAfterPng.sha256
      },
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createGroupedChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  await slider.createChart();
  await slider.setData(SORT_DATA);
  await wait(400);
  expect((await slider.readDataState()).values).toEqual(SORT_DATA);
}

function assertSeriesOrder(state: GroupedBarSortRuntimeState, expectedOrigins: number[]): void {
  const actual = state.points
    .filter(point => point.displayCategoryIndex === 0 && point.value !== null)
    .sort((first, second) => first.displayDatasetIndex - second.displayDatasetIndex)
    .map(point => point.sourceDatasetIndex);
  expect(actual).toEqual(expectedOrigins);
  expect(state.points.filter(point => point.displayCategoryIndex === 0)
    .map(point => point.sourceCategoryIndex).filter(value => value !== null))
    .toEqual(expectedOrigins.map(() => 0));
}

function assertCategoryOrigins(state: GroupedBarSortRuntimeState, expectedOrigins: number[]): void {
  const firstSeries = state.points
    .filter(point => point.sourceDatasetIndex === 0 && point.value !== null)
    .sort((first, second) => first.displayCategoryIndex - second.displayCategoryIndex)
    .map(point => point.sourceCategoryIndex);
  expect(firstSeries).toEqual(expectedOrigins);
}

function assertAnnotations(state: GroupedBarAnnotationsRuntimeState): void {
  expect(state.indexScaleType).toBe("groupcategory");
  expect(state.annotations.filter(item => item.type === "barConnector")).toHaveLength(0);
  for (const id of ["auto-diff-h", "auto-diff-v", "auto-trend"]) {
    const item = state.annotations.find(candidate => candidate.id === id);
    expect(item, id).toBeDefined();
    expect(item?.visible, id).toBe(true);
    expect(item?.length, id).toBeGreaterThan(0);
    expect(item?.from, id).not.toBeNull();
    expect(item?.to, id).not.toBeNull();
  }
}

function normalizeAnnotations(state: GroupedBarAnnotationsRuntimeState): unknown {
  return state.annotations.map(item => ({
    type: item.type,
    id: item.id,
    from: item.from,
    to: item.to,
    visible: item.visible
  })).sort((first, second) => String(first.id).localeCompare(String(second.id)));
}

function assertCapture(capture: ChartPngCapture): void {
  expect(capture.width).toBeGreaterThanOrEqual(200);
  expect(capture.height).toBeGreaterThanOrEqual(150);
  expect(capture.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(capture.base64.length).toBeGreaterThan(1_000);
}

async function attachCapture(testInfo: TestInfo, name: string, capture: ChartPngCapture): Promise<void> {
  await testInfo.attach(name, {
    body: Buffer.from(capture.base64, "base64"),
    contentType: "image/png"
  });
}

async function waitForSavedShapes(presentationPath: string, count: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = (await inspectSliderShapes(presentationPath)).filter(
        shape => shape.storage === "ole" && shape.chartType === "groupedBar"
      );
      if (shapes.length === count) return;
    } catch { /* Р-7 может удерживать PPTX при атомарном сохранении. */ }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил ${count} диаграммы groupedBar`);
}

async function openSlideChart(slider: SliderDiagramDriver, slideNumber: number): Promise<void> {
  await slider.goToSlide(slideNumber);
  await wait(750);
  await slider.openExistingChart();
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
