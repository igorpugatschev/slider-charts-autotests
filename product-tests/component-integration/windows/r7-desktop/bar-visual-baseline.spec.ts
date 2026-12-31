import path from "node:path";

import { expect, test, type TestInfo } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type ChartPngCapture,
  type CreateBarOptions,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const expectedRole = process.env.SLIDER_R7_ROLE === "ENTERPRISE" ?
  "ENTERPRISE" : "FREE";
const roleSlug = expectedRole.toLowerCase();
const beforeSaveBaselineName = `bar-${roleSlug}-canonical-before-save.png`;
const afterRestartBaselineName = `bar-${roleSlug}-canonical-after-restart.png`;
const boundaryBeforeSaveBaselineName =
  `bar-${roleSlug}-data-boundaries-before-save.png`;
const boundaryAfterRestartBaselineName =
  `bar-${roleSlug}-data-boundaries-after-restart.png`;
const axesLegendBeforeSaveBaselineName =
  `bar-${roleSlug}-axes-legend-table-before-save.png`;
const axesLegendAfterRestartBaselineName =
  `bar-${roleSlug}-axes-legend-table-after-restart.png`;
const stylingBeforeSaveBaselineName =
  `bar-${roleSlug}-column-styling-before-save.png`;
const stylingAfterRestartBaselineName =
  `bar-${roleSlug}-column-styling-after-restart.png`;
const annotationsBeforeSaveBaselineName =
  `bar-${roleSlug}-annotations-before-save.png`;
const annotationsAfterRestartBaselineName =
  `bar-${roleSlug}-annotations-after-restart.png`;

const boundaryData: SliderDataValue[][] = [
  ["Категория", "План", "Факт"],
  ["Нулевое значение", 0, 0],
  ["Отрицательное значение", -36.5, -12.25],
  ["Дробное значение", 0.125, 987.625],
  ["Очень длинная подпись категории для проверки обрезки", 125_000.75, 98_765.5]
];
const boundaryExpectedData = boundaryData.map(row => [...row]);
boundaryExpectedData[0]![0] = null;

// claim: visual canonical FREE/ENTERPRISE
test(`Гистограмма с накоплением: канонический visual baseline ${expectedRole} после restart`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 visual regression отключён");
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-visual-${roleSlug}-default.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let expectedCanvas: { width: number; height: number } | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createCanonicalBar(slider);
    await expectRoleAndWatermark(slider);
    const beforeSave = await slider.captureChartPng();
    expectedCanvas = assertCanvasContract(beforeSave);
    await attachCapture(
      testInfo, `bar-${roleSlug}-default-before-save`, beforeSave
    );
    expect(Buffer.from(beforeSave.base64, "base64")).toMatchSnapshot(
      beforeSaveBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBar(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRoleAndWatermark(slider);
    const afterRestart = await slider.captureChartPng();
    expect(afterRestart).toMatchObject(expectedCanvas);
    assertCanvasContract(afterRestart);
    await attachCapture(
      testInfo, `bar-${roleSlug}-default-after-restart`, afterRestart
    );
    expect(Buffer.from(afterRestart.base64, "base64")).toMatchSnapshot(
      afterRestartBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
  } finally {
    await session?.close({ save: false });
  }
});

// claim: visual boundaries FREE/ENTERPRISE
test(`Гистограмма с накоплением: visual baseline граничных данных ${expectedRole} после restart`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 visual regression отключён");
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-visual-${roleSlug}-data-boundaries.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let expectedCanvas: { width: number; height: number } | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createCanonicalBar(slider, boundaryData);
    await expectRoleAndWatermark(slider);
    await expect(slider.readDataState()).resolves.toMatchObject({
      values: boundaryExpectedData
    });
    const beforeSave = await slider.captureChartPng();
    expectedCanvas = assertCanvasContract(beforeSave);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-data-boundaries-before-save`,
      beforeSave
    );
    expect(Buffer.from(beforeSave.base64, "base64")).toMatchSnapshot(
      boundaryBeforeSaveBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBar(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRoleAndWatermark(slider);
    await expect(slider.readDataState()).resolves.toMatchObject({
      values: boundaryExpectedData
    });
    const afterRestart = await slider.captureChartPng();
    expect(afterRestart).toMatchObject(expectedCanvas);
    assertCanvasContract(afterRestart);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-data-boundaries-after-restart`,
      afterRestart
    );
    expect(Buffer.from(afterRestart.base64, "base64")).toMatchSnapshot(
      boundaryAfterRestartBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
  } finally {
    await session?.close({ save: false });
  }
});

// claim: visual axes legend table FREE/ENTERPRISE
test(`Гистограмма с накоплением: visual baseline осей, легенды и таблицы ${expectedRole} после restart`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 visual regression отключён");
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-visual-${roleSlug}-axes-legend-table.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let expectedCanvas: { width: number; height: number } | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createCanonicalBar(slider);
    await expectRoleAndWatermark(slider);
    const axis = await slider.setBarAxisSettings("style-range");
    expect(axis.checks).toMatchObject({
      lineWidth: 3,
      min: 0,
      max: 100,
      step: 10,
      labelStyle: true
    });
    const legend = await slider.setBarLegendSettings("basic");
    expect(legend.checks).toMatchObject({
      hidden: true,
      restored: true,
      itemRemoved: true,
      itemRestored: true,
      position: true,
      align: true,
      font: true
    });
    const table = await slider.setBarLegendSettings("all-options");
    expect(table.checks).toMatchObject({
      visible: true,
      outline: true,
      vertical: true,
      horizontal: true,
      labels: true,
      markers: true,
      font: true,
      color: true
    });
    const beforeSave = await slider.captureChartPng();
    expectedCanvas = assertCanvasContract(beforeSave);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-axes-legend-table-before-save`,
      beforeSave
    );
    expect(Buffer.from(beforeSave.base64, "base64")).toMatchSnapshot(
      axesLegendBeforeSaveBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBar(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRoleAndWatermark(slider);
    const afterRestart = await slider.captureChartPng();
    expect(afterRestart).toMatchObject(expectedCanvas);
    assertCanvasContract(afterRestart);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-axes-legend-table-after-restart`,
      afterRestart
    );
    expect(Buffer.from(afterRestart.base64, "base64")).toMatchSnapshot(
      axesLegendAfterRestartBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
  } finally {
    await session?.close({ save: false });
  }
});

test(`Гистограмма с накоплением: visual baseline оформления столбцов ${expectedRole} после restart`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 visual regression отключён");
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-visual-${roleSlug}-column-styling.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let expectedCanvas: { width: number; height: number } | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createCanonicalBar(slider, undefined, { gradient: true });
    await expectRoleAndWatermark(slider);
    const changes = [
      await slider.setBarFillCustomColor("#27AE60"),
      await slider.setBarFillTransparency(35),
      await slider.setBarFillGradientAngle(135),
      await slider.setBarFillPattern(1),
      await slider.setBarBorderStyle(3),
      await slider.setBarBorderCustomColor("#EB5757"),
      await slider.setBarShadowType(2)
    ];
    for (const change of changes) {
      expect(change.afterFingerprint).not.toBe(change.beforeFingerprint);
    }
    const beforeSave = await slider.captureChartPng();
    expectedCanvas = assertCanvasContract(beforeSave);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-column-styling-before-save`,
      beforeSave
    );
    expect(Buffer.from(beforeSave.base64, "base64")).toMatchSnapshot(
      stylingBeforeSaveBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBar(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRoleAndWatermark(slider);
    const afterRestart = await slider.captureChartPng();
    expect(afterRestart).toMatchObject(expectedCanvas);
    assertCanvasContract(afterRestart);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-column-styling-after-restart`,
      afterRestart
    );
    expect(Buffer.from(afterRestart.base64, "base64")).toMatchSnapshot(
      stylingAfterRestartBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
  } finally {
    await session?.close({ save: false });
  }
});

test(`Гистограмма с накоплением: visual baseline аннотаций ${expectedRole} после restart`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 visual regression отключён");
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-visual-${roleSlug}-annotations.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let expectedCanvas: { width: number; height: number } | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createCanonicalBar(slider);
    await expectRoleAndWatermark(slider);
    const lines = await slider.setBarAnnotationSettings("arrows-lines");
    expect(lines.checks).toMatchObject({
      horizontalDiff: true,
      verticalDiff: true,
      levelLine: true,
      verticalLine: true,
      trendLine: true
    });
    const structural = await slider.setBarAnnotationSettings(
      "break-gap-connector"
    );
    expect(structural.checks).toMatchObject({
      scaleBreak: true,
      gap: true,
      connector: true
    });
    const beforeSave = await slider.captureChartPng();
    expectedCanvas = assertCanvasContract(beforeSave);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-annotations-before-save`,
      beforeSave
    );
    expect(Buffer.from(beforeSave.base64, "base64")).toMatchSnapshot(
      annotationsBeforeSaveBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBar(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRoleAndWatermark(slider);
    const afterRestart = await slider.captureChartPng();
    expect(afterRestart).toMatchObject(expectedCanvas);
    assertCanvasContract(afterRestart);
    await attachCapture(
      testInfo,
      `bar-${roleSlug}-annotations-after-restart`,
      afterRestart
    );
    expect(Buffer.from(afterRestart.base64, "base64")).toMatchSnapshot(
      annotationsAfterRestartBaselineName,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
  } finally {
    await session?.close({ save: false });
  }
});

async function createCanonicalBar(
  slider: SliderDiagramDriver,
  data: SliderDataValue[][] = [
    ["Категория", "План", "Факт"],
    ["Север", 10, 12],
    ["Центр", 18, 14],
    ["Юг", 24, 27]
  ],
  options: Partial<CreateBarOptions> = {}
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await expect(slider.readStoredLicense()).resolves.toMatchObject({
    license: expectedRole
  });
  await slider.selectChartType("bar");
  await slider.setCreationOptions({
    direction: "up",
    rounded: false,
    gradient: false,
    axes: true,
    embedTheme: false,
    ...options
  });
  await slider.createChart();
  await slider.setData(data);
  await expect(slider.setEditorTheme("light")).resolves.toMatchObject({
    type: "light"
  });
  const fill = await slider.setBarFillCustomColor("#2F80ED");
  expect(fill.afterFingerprint).not.toBe(fill.beforeFingerprint);
}

async function expectRoleAndWatermark(
  slider: SliderDiagramDriver
): Promise<void> {
  await expect(slider.readStoredLicense()).resolves.toMatchObject({
    license: expectedRole
  });
  await expect(slider.readBarWatermarkState()).resolves.toMatchObject({
    license: expectedRole,
    exportWithWatermark: expectedRole === "FREE",
    watermarkConfigured: true
  });
}

function assertCanvasContract(
  capture: ChartPngCapture
): { width: number; height: number } {
  expect(capture.width).toBeGreaterThanOrEqual(200);
  expect(capture.height).toBeGreaterThanOrEqual(150);
  expect(capture.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(capture.layers).toBeGreaterThanOrEqual(1);
  expect(capture.base64.length).toBeGreaterThan(1_000);
  return { width: capture.width, height: capture.height };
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

async function waitForSavedBar(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const bars = (await inspectSliderShapes(filePath)).filter(
        shape => shape.storage === "ole" && shape.chartType === "bar"
      );
      if (bars.length === 1) return;
    } catch {
      // Р-7 может удерживать файл между атомарными операциями сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р7 не сохранил OLE Гистограммы с накоплением");
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_000));
}
