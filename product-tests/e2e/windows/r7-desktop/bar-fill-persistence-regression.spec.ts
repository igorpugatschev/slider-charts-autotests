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
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

interface FillState {
  colors: Array<{ value?: string; alpha?: number; pattern?: string }>;
  angle?: number;
}

const DATA: SliderDataValue[][] = [
  [null, "A", "B"],
  ["План", 10, 20],
  ["Факт", 12, 18]
];

const CHART_TYPE = process.env.SLIDER_FILL_CHART_TYPE ?? "bar";
const CHART_NAME = process.env.SLIDER_FILL_CHART_NAME ?? "Гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${CHART_NAME}: пользовательская заливка сохраняется после перезапуска`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 fill persistence отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-fill-persistence-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-fill-persistence-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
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
    await slider.setData(DATA);
    const initial = firstFill((await slider.readBarColumnFillState()).model);
    const themeChange = await slider.setBarFillThemeColor();
    const afterTheme = firstFill((await slider.readBarColumnFillState()).model);
    expect(afterTheme).not.toEqual(initial);
    const customChange = await slider.setBarFillCustomColor("#2F80ED");
    const afterCustom = firstFill((await slider.readBarColumnFillState()).model);
    expect(afterCustom?.colors.some(color => color.value === "#2F80ED")).toBe(true);
    const transparencyChange = await slider.setBarFillTransparency(35);
    const afterTransparency = firstFill((await slider.readBarColumnFillState()).model);
    expect(afterTransparency?.colors.some(color =>
      color.value === "#2F80ED" && color.alpha === 65
    )).toBe(true);
    await slider.setBarFillGradientAngle(135);
    await slider.setBarFillPattern(1);
    const beforeSave = firstFill((await slider.readBarColumnFillState()).model);
    expectFillApplied(beforeSave);

    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBar(presentationPath);
    const savedOle = firstFill(
      (await inspectSliderShapes(presentationPath)).find(shape =>
        shape.slideNumber === 1 && shape.chartType === CHART_TYPE
      )?.model
    );
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    const afterRestart = firstFill(
      (await slider.readBarColumnFillState()).model
    );
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      scenarioId: `${CHART_TYPE}.transition.column.fill-persistence`,
      status: "passed",
      ruleIds: ["BAR-A050", "BAR-A051", "BAR-A052"],
      stages: { initial, afterTheme, afterCustom, afterTransparency },
      visualChanges: { themeChange, customChange, transparencyChange },
      beforeSave,
      savedOle,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");

    expect(savedOle).toEqual(beforeSave);
    expect(afterRestart).toEqual(beforeSave);
  } finally {
    await session?.close({ save: false });
  }
});

function firstFill(model: unknown): FillState | undefined {
  const datasets = (model as {
    datasets?: Array<{ defaultColor?: FillState; colors?: FillState[] }>;
  } | undefined)?.datasets;
  return datasets?.[0]?.colors?.[0] ?? datasets?.[0]?.defaultColor;
}

function expectFillApplied(fill: FillState | undefined): void {
  expect(fill).toMatchObject({
    colors: [
      { value: "#2F80ED", alpha: 65, pattern: "diagonallyUp" },
      { value: "accent1" }
    ],
    angle: 135
  });
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

async function waitForSavedBar(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      if ((await inspectSliderShapes(filePath)).some(shape =>
        shape.storage === "ole" && shape.chartType === CHART_TYPE
      )) return;
    } catch {
      // Р-7 может удерживать или атомарно заменять PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил OLE диаграммы ${CHART_NAME} для проверки заливки`);
}
