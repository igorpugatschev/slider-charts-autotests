import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver, type BarLegendRuntimeState } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

test("100% гистограмма с накоплением: легенда сохраняет оформление", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 percent legend отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-legend-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `100percent-legend-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let beforeRestart: BarLegendRuntimeState;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.createChart();
    await slider.setTotalRow(false);

    const applied = await slider.setBarLegendSettings("basic");
    expect(applied.checks).toMatchObject({
      hidden: true, restored: true, position: true, align: true, font: true
    });
    beforeRestart = await slider.readBarLegendRuntimeState();
    assertLegend(beforeRestart);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedLegend(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const afterRestart = await slider.readBarLegendRuntimeState();
    assertLegend(afterRestart);
    expect(afterRestart.itemTexts).toEqual(beforeRestart.itemTexts);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100% гистограмма с накоплением",
      chartTypeId: "100percent",
      status: "passed",
      ruleId: "BAR-A080",
      checked: ["visibility", "position", "align", "font", "restart"],
      beforeRestart,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertLegend(state: BarLegendRuntimeState): void {
  expect(state).toMatchObject({
    display: true,
    position: "bottom",
    align: "end",
    font: { family: "Arial", size: 16, style: "italic", weight: "bold" }
  });
  expect(state.itemTexts.length).toBeGreaterThan(0);
  expect(state.legendBox.width).toBeGreaterThan(0);
  expect(state.legendBox.height).toBeGreaterThan(0);
  expect(state.legendBox.top).toBeGreaterThanOrEqual(state.chartArea.bottom);
}

async function waitForSavedLegend(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shape = (await inspectSliderShapes(filePath)).find(item =>
        item.storage === "ole" && item.chartType === "100percent"
      );
      const legend = (shape?.model as {
        chartOptions?: { plugins?: { legend?: {
          display?: boolean;
          position?: string;
          align?: string;
          labels?: { font?: { family?: string } };
        } } };
      } | undefined)?.chartOptions?.plugins?.legend;
      if (legend?.display === true && legend.position === "bottom" &&
          legend.align === "end" && legend.labels?.font?.family === "Arial") return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error("Р-7 не сохранил настройки легенды процентной диаграммы");
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
