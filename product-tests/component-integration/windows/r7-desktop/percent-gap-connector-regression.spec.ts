import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver, type PercentGapConnectorRuntimeState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";
import { PERCENT_TWO_CATEGORY_DATA } from
  "../../../../src/scenarios/percent/percent-fixtures.js";

test("100% гистограмма с накоплением: разрыв и соединитель следуют выбору", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 gap/connector отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-gap-connector-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `100percent-gap-connector-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.createChart();
    await slider.setTotalRow(false);
    await slider.setData(PERCENT_TWO_CATEGORY_DATA.map(row => [...row]));
    const sheetBefore = await slider.readDataState();
    const beforeRestart = await slider.createPercentGapAndConnectorFromSelection(0, 0);
    assertSelectionResult(beforeRestart);
    expect((await slider.readDataState()).values).toEqual(sheetBefore.values);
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
    const afterRestart = await slider.readPercentGapConnectorRuntimeState();
    assertSelectionResult(afterRestart);
    expect(normalize(afterRestart)).toEqual(normalize(beforeRestart));
    expect((await slider.readDataState()).values).toEqual(sheetBefore.values);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100% гистограмма с накоплением", chartTypeId: "100percent",
      ruleId: "BAR-A092", status: "passed", selected: {
        from: { index: 0, datasetIndex: 0 },
        to: { index: 1, datasetIndex: 0 }
      }, beforeRestart, afterRestart, sheetBefore, presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertSelectionResult(state: PercentGapConnectorRuntimeState): void {
  expect(state.connector.from).toEqual({ index: 0, datasetIndex: 0 });
  expect(state.connector.to).toEqual({ index: 1, datasetIndex: 0 });
  expect(state.connector.visible).toBe(true);
  expect(state.connector.length).toBeGreaterThan(0);
  expect(state.connector.scaleId).not.toBeNull();
  expect(state.gap.boundaryIndex).toBe(1);
  expect(state.gap.visible).toBe(true);
  expect(state.gap.length).toBeGreaterThan(0);
}

function normalize(state: PercentGapConnectorRuntimeState): unknown {
  return {
    gap: { id: state.gap.id, boundaryIndex: state.gap.boundaryIndex, visible: state.gap.visible },
    connector: {
      id: state.connector.id, from: state.connector.from, to: state.connector.to,
      scaleId: state.connector.scaleId, visible: state.connector.visible
    }
  };
}

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const chart = (await inspectSliderShapes(filePath)).find(
        item => item.storage === "ole" && item.chartType === "100percent"
      );
      if (chart) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error("Р-7 не сохранил процентную диаграмму с gap/connector");
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
