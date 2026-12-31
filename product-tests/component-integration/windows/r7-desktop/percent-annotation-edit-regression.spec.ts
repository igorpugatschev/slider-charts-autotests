import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver, type PercentEditedAnnotationRuntimeState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const chartType = process.env.SLIDER_ANNOTATION_CHART_TYPE ?? "100percent";
const chartName = process.env.SLIDER_ANNOTATION_CHART_NAME ??
  "100% гистограмма с накоплением";

test(`${chartName}: изменение сохраняет идентичность аннотации`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 annotation edit отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${chartType}-annotation-edit-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${chartType}-annotation-edit-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(chartType);
    await slider.createChart();
    await slider.setTotalRow(false);
    const changed = await slider.setBarAnnotationSettings("style-position");
    expect(changed.checks).toMatchObject({ style: true, position: true });
    const beforeRestart = await slider.readPercentEditedAnnotationRuntimeState();
    assertEdited(beforeRestart);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const afterRestart = await slider.readPercentEditedAnnotationRuntimeState();
    assertEdited(afterRestart);
    expect({ ...afterRestart, length: 0 }).toEqual({ ...beforeRestart, length: 0 });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: chartName, chartTypeId: chartType,
      ruleId: "BAR-A093", status: "passed", beforeRestart, afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertEdited(state: PercentEditedAnnotationRuntimeState): void {
  expect(state.countWithId).toBe(1);
  expect(state.id).toBe("auto-edit");
  expect(state.value).toBe(18);
  expect(state.borderWidth).toBe(3);
  expect(state.borderDash).toEqual([6, 3]);
  expect(state.visible).toBe(true);
  expect(state.length).toBeGreaterThan(0);
}

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const chart = (await inspectSliderShapes(filePath)).find(
        item => item.storage === "ole" && item.chartType === chartType
      );
      if (chart) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил диаграмму ${chartName} с аннотацией`);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
