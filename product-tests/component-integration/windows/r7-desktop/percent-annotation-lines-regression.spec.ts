import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver, type PercentLineAnnotationsRuntimeState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

test("100% гистограмма с накоплением: линии привязаны к шкале и данным", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 annotation lines отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-annotation-lines-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `100percent-annotation-lines-${runId}.json`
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
    const applied = await slider.setBarAnnotationSettings("arrows-lines");
    expect(applied.checks).toMatchObject({
      levelLine: true, verticalLine: true, trendLine: true
    });
    const beforeRestart = await slider.readPercentLineAnnotationsRuntimeState();
    assertLines(beforeRestart);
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
    const afterRestart = await slider.readPercentLineAnnotationsRuntimeState();
    assertLines(afterRestart);
    expect(normalize(afterRestart)).toEqual(normalize(beforeRestart));
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100% гистограмма с накоплением", chartTypeId: "100percent",
      ruleId: "BAR-A091", status: "passed", beforeRestart, afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertLines(state: PercentLineAnnotationsRuntimeState): void {
  expect(state.lines.map(item => item.type).sort()).toEqual([
    "levelLine", "trendLine", "verticalLine"
  ]);
  for (const line of state.lines) {
    expect(line.visible).toBe(true);
    expect(line.length).toBeGreaterThan(0);
    expect(line.scaleId).not.toBeNull();
  }
  expect(state.lines.find(item => item.type === "levelLine")?.value).toBe(15);
  const trend = state.lines.find(item => item.type === "trendLine");
  expect(trend?.from).toEqual({ index: 0, datasetIndex: 0 });
  expect(trend?.to).toEqual({ index: 1, datasetIndex: 1 });
}

function normalize(state: PercentLineAnnotationsRuntimeState): unknown {
  return state.lines.map(line => ({
    type: line.type, id: line.id, scaleId: line.scaleId, value: line.value,
    from: line.from, to: line.to, visible: line.visible
  }))
    .sort((first, second) => first.type.localeCompare(second.type));
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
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
  throw new Error("Р-7 не сохранил процентную диаграмму с линиями");
}
