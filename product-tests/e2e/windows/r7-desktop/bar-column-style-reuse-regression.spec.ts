import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type CreateBarOptions,
  type SliderDataState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const CHART_TYPE = process.env.SLIDER_STYLE_CHART_TYPE ?? "bar";
const CHART_NAME = process.env.SLIDER_STYLE_CHART_NAME ??
  "Гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

const DATA: SliderDataValue[][] = [
  [null, "Январь", "Февраль", "Март"],
  ["План", 35, 50, 65],
  ["Факт", 25, 45, 55]
];

test(`${CHART_NAME}: обводка, тень и ширина сохраняются после перезапуска`, async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 проверка оформления отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-column-style-reuse-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-column-style-reuse-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const beforeRestart: Record<string, unknown> = {};
  const afterRestart: Record<string, unknown> = {};
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createChart(slider);
    await setAndVerifyData(slider);
    const borderInitial = await slider.readChartFingerprint();
    await slider.setBarBorderStyle(3);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "value-a"
    });
    const borderA = await slider.readChartFingerprint();
    expect(borderA).not.toBe(borderInitial);
    await slider.setBarBorderCustomColor("#2F80ED");
    expect(JSON.stringify((await slider.readBarColumnBorderState()).model))
      .toContain("#2F80ED");
    await slider.setBarBorderStyle(7);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "value-b"
    });
    await slider.setBarBorderStyle(0);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    const borderReset = await slider.readChartFingerprint();
    const borderUndo = await slider.undoVisualChange(borderReset);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "value-b"
    });
    await slider.redoVisualChange(borderUndo);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    await slider.setBarBorderStyle(3);
    await slider.setBarBorderCustomColor("#2F80ED");
    beforeRestart.border = await slider.readBarColumnBorderState();
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createChart(slider);
    await setAndVerifyData(slider);
    const shadowInitial = await slider.readChartFingerprint();
    await slider.setBarShadowType(1);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "soft"
    });
    const shadowA = await slider.readChartFingerprint();
    expect(shadowA).not.toBe(shadowInitial);
    await slider.setBarShadowType(2);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "regular"
    });
    await slider.setBarShadowType(0);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    const shadowReset = await slider.readChartFingerprint();
    const shadowUndo = await slider.undoVisualChange(shadowReset);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "regular"
    });
    await slider.redoVisualChange(shadowUndo);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    await slider.setBarShadowType(2);
    beforeRestart.shadow = await slider.readBarColumnShadowState();
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await createChart(slider);
    const widthData = await setAndVerifyData(slider);
    const initialGeometry = await slider.readBarColumnGeometryState();
    const initialWidth = initialGeometry.barPercentage;
    expect(initialGeometry.renderedBarWidths.length).toBeGreaterThan(0);
    expect(initialWidth).toBeGreaterThanOrEqual(0.1);
    expect(initialWidth).toBeLessThanOrEqual(1);
    const widthInitial = await slider.readChartFingerprint();
    await slider.setBarWidth(0.3);
    const narrowGeometry = await slider.readBarColumnGeometryState();
    expect(narrowGeometry).toMatchObject({
      barPercentage: 0.3
    });
    const narrowRenderedWidth = Math.max(...narrowGeometry.renderedBarWidths);
    const widthA = await slider.readChartFingerprint();
    await expectDataUnchanged(slider, widthData);
    await slider.setBarWidth(0.8);
    const wideGeometry = await slider.readBarColumnGeometryState();
    expect(wideGeometry).toMatchObject({
      barPercentage: 0.8
    });
    expect(Math.max(...wideGeometry.renderedBarWidths))
      .toBeGreaterThan(narrowRenderedWidth * 1.5);
    const widthB = await slider.readChartFingerprint();
    await expectDataUnchanged(slider, widthData);
    expect(new Set([widthInitial, widthA, widthB]).size).toBe(3);
    await slider.setBarWidth(initialWidth);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      barPercentage: initialWidth
    });
    const widthReset = await slider.readChartFingerprint();
    const widthUndo = await slider.undoVisualChange(widthReset);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      barPercentage: 0.8
    });
    await slider.redoVisualChange(widthUndo);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      barPercentage: initialWidth
    });
    await slider.setBarWidth(0.8);
    await expectDataUnchanged(slider, widthData);
    beforeRestart.width = await slider.readBarColumnGeometryState();
    await slider.saveChart();

    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 3);
    const savedShapes = (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole" && shape.chartType === CHART_TYPE);
    expect(savedShapes).toHaveLength(3);
    expect(JSON.stringify(savedShapes[0]?.model)).toContain("#2F80ED");
    expect(JSON.stringify(savedShapes[1]?.model)).toContain("regular");
    const savedWidthModel = savedShapes[2]?.model as {
      chartOptions?: { datasets?: { bar?: { barPercentage?: number } } };
    };
    expect(savedWidthModel.chartOptions?.datasets?.bar)
      .toMatchObject({ barPercentage: 0.8 });

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await slider.goToSlide(1);
    await slider.openExistingChart();
    const borderAfter = await slider.readBarColumnBorderState();
    expect(borderAfter).toMatchObject({ preset: "value-a" });
    expect(JSON.stringify(borderAfter.model)).toContain("#2F80ED");
    afterRestart.border = borderAfter;
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    const shadowAfter = await slider.readBarColumnShadowState();
    expect(shadowAfter).toMatchObject({ preset: "regular" });
    afterRestart.shadow = shadowAfter;
    await slider.saveChart();

    await slider.goToSlide(3);
    await slider.openExistingChart();
    const widthAfter = await slider.readBarColumnGeometryState();
    expect(widthAfter).toMatchObject({ barPercentage: 0.8 });
    expect(Math.max(...widthAfter.renderedBarWidths))
      .toBeGreaterThan(narrowRenderedWidth * 1.5);
    await expectDataUnchanged(slider, widthData);
    afterRestart.width = widthAfter;
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleIds: ["BAR-A053", "BAR-A054", "BAR-A056"],
      slides: {
        border: 1,
        shadow: 2,
        width: 3
      },
      transitions: [
        "исходное значение", "значение A", "значение B", "сброс",
        "отмена", "повтор", "сохранение", "закрытие Р-7",
        "новый запуск", "повторное открытие диаграммы"
      ],
      userOracles: [
        "изменение изображения",
        "неизменность данных при изменении ширины",
        "сохранённый OLE",
        "восстановленное состояние после нового запуска"
      ],
      beforeRestart,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  const creation: CreateBarOptions = {
    direction: "up",
    rounded: false,
    gradient: true,
    axes: true,
    embedTheme: false
  };
  await slider.setCreationOptions(creation);
  await slider.createChart();
}

async function setAndVerifyData(
  slider: SliderDiagramDriver
): Promise<SliderDataState> {
  await slider.setData(DATA);
  const state = await slider.readDataState();
  const expected: SliderDataState = {
    rows: DATA.length,
    columns: DATA[0]?.length ?? 0,
    values: DATA.map((row, index) =>
      index === 0 ? [null, ...row.slice(1)] : [...row]
    )
  };
  expect(normalizeServiceCell(state)).toEqual(expected);
  return state;
}

async function expectDataUnchanged(
  slider: SliderDiagramDriver,
  expected: SliderDataState
): Promise<void> {
  const actual = await slider.readDataState();
  expect(normalizeServiceCell(actual)).toEqual(normalizeServiceCell(expected));
}

function normalizeServiceCell(state: SliderDataState): SliderDataState {
  return {
    ...state,
    values: state.values.map((row, index) =>
      CHART_TYPE === "100percent" && index === 1
        ? [DATA[index]?.[0] ?? null, ...row.slice(1)]
        : row
    )
  };
}

async function waitForSavedCharts(
  filePath: string,
  expected: number
): Promise<void> {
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
  throw new Error(`Р-7 не сохранил ${expected} OLE диаграммы ${CHART_NAME}`);
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 2_000));
}
