import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "Январь", "Февраль", "Март"],
  ["План", 25, 40, 35],
  ["Факт", 75, 60, 65]
];
const CHART_TYPE = process.env.SLIDER_AXES_CHART_TYPE ?? "100percent";
const CHART_NAME = CHART_TYPE === "groupedBar"
  ? "Гистограмма с группировкой" : "100% гистограмма с накоплением";

test(`${CHART_NAME}: видимость и положение шкал`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 percent axes отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-axis-visibility-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-axis-visibility-${runId}.json`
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
    await slider.createChart();
    await slider.setTotalRow(false);
    await slider.setData(DATA);
    await waitForData(slider);

    const visibility = await slider.setBarAxisSettings("visibility-position");
    expect(visibility.checks).toMatchObject({
      indexHidden: true,
      indexRestored: true,
      valueHidden: true,
      valueRestored: true,
      opposite: true,
      positionRestored: true
    });
    expect(await slider.readDataState()).toMatchObject({ values: DATA });

    const opposite = await slider.setBarAxisTransition("position", "value-a");
    expect(opposite).toMatchObject({ property: "position", preset: "value-a" });
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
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
    const afterRestart = await slider.readBarAxisTransition("position");
    expect(afterRestart).toMatchObject({ property: "position", preset: "value-a" });
    expect(await slider.readDataState()).toMatchObject({ values: DATA });
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleId: "BAR-A070",
      inputClasses: ["скрытая и видимая шкала категорий", "скрытая и видимая шкала значений", "противоположная сторона"],
      transitions: ["create", "hide/restore", "opposite", "save", "close R7", "restart", "reopen OLE"],
      visibility,
      opposite,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 2_000));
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

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(shape =>
        shape.storage === "ole" && shape.chartType === CHART_TYPE
      ).length;
      if (count === 1) return;
    } catch {
      // Р-7 атомарно заменяет PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил OLE ${CHART_TYPE}`);
}
