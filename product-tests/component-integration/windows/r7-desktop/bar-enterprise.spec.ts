import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { BAR_SCENARIOS } from "../../../../src/scenarios/bar/bar-catalog.js";

test("проверяет ENTERPRISE без watermark", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 smoke отключён");
  const base = `bar-enterprise-${Date.now()}`;
  const pptx = path.join(options.artifactRoot, `${base}.pptx`);
  const json = path.join(options.artifactRoot, `${base}.json`);
  await createBlankPresentation(pptx);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(pptx);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.setCreationOptions(BAR_SCENARIOS[0]!.creation);
    await slider.createChart();
    const watermark = await slider.readBarWatermarkState();
    expect(watermark).toMatchObject({
      license: "ENTERPRISE", exportWithWatermark: false, watermarkConfigured: true
    });
    await slider.saveChart();
    await slider.savePresentation();
    await import("node:fs/promises").then(fs => fs.writeFile(json, JSON.stringify({
      chartType: "bar", role: "ENTERPRISE", status: "passed",
      scenarioId: "bar.license.watermark", watermark
    }, null, 2)));
  } finally { await session?.close({ save: false }); }
});
