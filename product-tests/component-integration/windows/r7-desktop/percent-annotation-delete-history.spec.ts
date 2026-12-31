import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver, type PercentAnnotationDeleteHistoryState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const chartType = process.env.SLIDER_ANNOTATION_CHART_TYPE ?? "100percent";
const chartName = process.env.SLIDER_ANNOTATION_CHART_NAME ??
  "100% гистограмма с накоплением";

test(`${chartName}: удаление аннотаций поддерживает отмену и повтор`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 annotation delete отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${chartType}-annotation-delete-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${chartType}-annotation-delete-${runId}.json`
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

    const history = await slider.exercisePercentAnnotationDeleteHistory();
    assertHistory(history);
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
    const afterRestart = await slider.readPercentDeleteAnnotationIds();
    expect(afterRestart.levelLineIds).toContain("delete-menu");
    expect(afterRestart.verticalLineIds).not.toContain("delete-key");
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: chartName,
      chartTypeId: chartType, ruleId: "BAR-A094", status: "passed",
      history, afterRestart, presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertHistory(state: PercentAnnotationDeleteHistoryState): void {
  const phase = (name: PercentAnnotationDeleteHistoryState["phases"][number]["phase"]) =>
    state.phases.find(item => item.phase === name)!;
  expect(phase("created").levelLineIds).toContain("delete-menu");
  expect(phase("created").verticalLineIds).toContain("delete-key");
  expect(phase("menu-delete").levelLineIds).not.toContain("delete-menu");
  expect(phase("menu-undo").levelLineIds).toContain("delete-menu");
  expect(phase("menu-redo").levelLineIds).not.toContain("delete-menu");
  expect(phase("key-delete").verticalLineIds).not.toContain("delete-key");
  expect(phase("key-undo").verticalLineIds).toContain("delete-key");
  expect(phase("key-redo").verticalLineIds).not.toContain("delete-key");
  expect(state.canUndo).toBe(true);
  expect(state.canRedo).toBe(false);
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
  throw new Error(`Р-7 не сохранил диаграмму ${chartName} после удаления аннотации`);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
