import { mkdir } from "node:fs/promises";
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
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const CANONICAL_DATA: SliderDataValue[][] = [
  [null, "Север", "Центр", "Юг"],
  ["План", 10, 18, 24],
  ["Факт", 12, 14, 27]
];
const BOUNDARY_DATA: SliderDataValue[][] = [
  [null, "Нулевое значение", "Отрицательное значение", "Дробное значение",
    "Очень длинная подпись категории для проверки обрезки"],
  ["План", 0, -36.5, 0.125, 125_000.75],
  ["Факт", 0, -12.25, 987.625, 98_765.5]
];
const EXPECTED_ROLE = process.env.SLIDER_R7_ROLE === "ENTERPRISE"
  ? "ENTERPRISE" : "FREE";

test(`100% гистограмма: канонический вид ${EXPECTED_ROLE} после перезапуска`, async (
  // eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
  {}, testInfo
) => {
  await runVisualCase(testInfo, "canonical", CANONICAL_DATA);
});

test(`100% гистограмма: граничные данные и подписи ${EXPECTED_ROLE} после перезапуска`, async (
  // eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
  {}, testInfo
) => {
  await runVisualCase(testInfo, "data-boundaries", BOUNDARY_DATA, async slider => {
    assertLabels(slider, await slider.readBarLabelCollisionState());
  });
});

test(`100% гистограмма: оси, легенда и таблица ${EXPECTED_ROLE} после перезапуска`, async (
  // eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
  {}, testInfo
) => {
  await runVisualCase(testInfo, "axes-legend-table", CANONICAL_DATA, async slider => {
    await expect(slider.setBarAxisSettings("style-range")).resolves.toMatchObject({
      checks: { lineWidth: 3, min: 0, max: 100, step: 10, labelStyle: true }
    });
    await expect(slider.setBarLegendSettings("basic")).resolves.toMatchObject({
      checks: { hidden: true, restored: true, position: true, align: true, font: true }
    });
    await expect(slider.setBarLegendSettings("all-options")).resolves.toMatchObject({
      checks: { visible: true, outline: true, vertical: true, horizontal: true,
        labels: true, markers: true, font: true, color: true }
    });
  });
});

async function runVisualCase(
  testInfo: TestInfo,
  caseId: string,
  data: SliderDataValue[][],
  configure?: (slider: SliderDiagramDriver) => Promise<void>
): Promise<void> {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "визуальная проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-visual-${caseId}-${runId}.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createPercentChart(slider, data);
    await configure?.(slider);
    await expectRole(slider);
    await assertExportWatermark(slider);
    const beforeSave = await slider.captureChartPng();
    assertCanvas(beforeSave);
    await attachCapture(testInfo, `${caseId}-before-save`, beforeSave);
    expect(Buffer.from(beforeSave.base64, "base64")).toMatchSnapshot(
      `100percent-free-${caseId}-before-save.png`,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );

    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    await expectRole(slider);
    await assertExportWatermark(slider);
    if (caseId === "data-boundaries") {
      assertLabels(slider, await slider.readBarLabelCollisionState());
    }
    const afterRestart = await slider.captureChartPng();
    expect(afterRestart).toMatchObject({
      width: beforeSave.width,
      height: beforeSave.height
    });
    assertCanvas(afterRestart);
    await attachCapture(testInfo, `${caseId}-after-restart`, afterRestart);
    expect(Buffer.from(afterRestart.base64, "base64")).toMatchSnapshot(
      `100percent-free-${caseId}-after-restart.png`,
      { threshold: 0.12, maxDiffPixelRatio: 0.005 }
    );
    await slider.saveChart();
  } finally {
    await session?.close({ save: false });
  }
}

async function createPercentChart(
  slider: SliderDiagramDriver,
  data: SliderDataValue[][]
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("100percent");
  await slider.setCreationOptions({
    direction: "up",
    rounded: false,
    gradient: false,
    axes: true,
    embedTheme: false
  });
  await slider.createChart();
  await slider.setTotalRow(false);
  await slider.setData(data);
  await expect(slider.setEditorTheme("light")).resolves.toMatchObject({ type: "light" });
  const fill = await slider.setBarFillCustomColor("#2F80ED");
  expect(fill.afterFingerprint).not.toBe(fill.beforeFingerprint);
}

async function expectRole(slider: SliderDiagramDriver): Promise<void> {
  await expect(slider.readStoredLicense()).resolves.toMatchObject({
    license: EXPECTED_ROLE
  });
  await expect(slider.readBarWatermarkState()).resolves.toMatchObject({
    license: EXPECTED_ROLE,
    exportWithWatermark: EXPECTED_ROLE === "FREE",
    watermarkConfigured: true
  });
}

async function assertExportWatermark(slider: SliderDiagramDriver): Promise<void> {
  const comparison = await slider.captureWatermarkExportComparison();
  expect(comparison.changedPixels).toBeGreaterThan(0);
  if (EXPECTED_ROLE === "ENTERPRISE") {
    expect(comparison.configuredExportWithWatermark).toBe(false);
    expect(comparison.configured.sha256).toBe(comparison.withoutWatermark.sha256);
  } else {
    expect(comparison.configuredExportWithWatermark).toBe(true);
    expect(comparison.configured.sha256).toBe(comparison.withWatermark.sha256);
  }
}

function assertCanvas(capture: ChartPngCapture): void {
  expect(capture.width).toBeGreaterThanOrEqual(200);
  expect(capture.height).toBeGreaterThanOrEqual(150);
  expect(capture.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(capture.base64.length).toBeGreaterThan(1_000);
}

function assertLabels(
  _slider: SliderDiagramDriver,
  state: BarLabelCollisionState
): void {
  const visible = state.labels.filter(label => label.visible);
  expect(visible.length).toBeGreaterThan(0);
  expect(visible.every(label => label.text.length > 0 && label.insideCanvas)).toBe(true);
  expect(state.intersections).toEqual([]);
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

async function waitForSavedChart(presentationPath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = (await inspectSliderShapes(presentationPath)).filter(
        shape => shape.storage === "ole" && shape.chartType === "100percent"
      );
      if (shapes.length === 1) return;
    } catch {
      // Р-7 может удерживать файл между атомарными операциями сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р-7 не сохранил 100% гистограмму с накоплением");
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_500));
}
