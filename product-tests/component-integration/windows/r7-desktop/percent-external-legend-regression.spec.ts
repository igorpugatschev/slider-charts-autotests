import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const CHART_TYPE = process.env.SLIDER_EXTERNAL_LEGEND_CHART_TYPE ?? "100percent";
const CHART_NAME = process.env.SLIDER_EXTERNAL_LEGEND_CHART_NAME ??
  "100% гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "100percent" ? "100percent" : CHART_TYPE;

test(`${CHART_NAME}: внешняя легенда сохраняет связь`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 external legend отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-external-legend-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-external-legend-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(CHART_TYPE);
    await slider.createChart();
    if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
    const applied = await slider.setBarLegendSettings("external");
    expect(applied.checks).toMatchObject({
      detached: true, externalId: true, dependency: true, internalHidden: true
    });
    const beforeRestart = await slider.readBarExternalLegendState();
    assertExternalLegend(beforeRestart);
    await slider.saveChart();
    await slider.savePresentation();
    const saved = await waitForSavedPair(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const afterRestart = await slider.readBarExternalLegendState();
    assertExternalLegend(afterRestart);
    expect(afterRestart.externalId).toBe(beforeRestart.externalId);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleId: "BAR-A082",
      beforeRestart,
      afterRestart,
      saved,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertExternalLegend(state: {
  detached: boolean;
  externalId: string | null;
  internalDisplay: boolean;
  dependencies: Array<{ type: string; id: string }>;
}): void {
  expect(state.detached).toBe(true);
  expect(state.internalDisplay).toBe(false);
  expect(state.externalId).not.toBeNull();
  expect(state.dependencies).toContainEqual({ type: "legend", id: state.externalId });
}

async function waitForSavedPair(filePath: string): Promise<unknown> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = await inspectSliderShapes(filePath);
      const chart = shapes.find(item => item.chartType === CHART_TYPE);
      const legend = shapes.find(item => item.chartType === "legend");
      if (chart && legend) return {
        chart: { slide: chart.slideNumber, storage: chart.storage },
        legend: { slide: legend.slideNumber, storage: legend.storage }
      };
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error("Р-7 не сохранил связанную внешнюю легенду");
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
