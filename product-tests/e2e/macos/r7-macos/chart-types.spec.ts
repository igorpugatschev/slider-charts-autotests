import { writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { USER_CHART_TYPE_CATALOG } from "../../../../src/scenarios/charts/chart-type-catalog.js";
import { test } from "../../../../tests/r7-macos/mac-test-support.js";
import { saveAndReopenChart } from "../../../../src/scenarios/charts/chart-persistence.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";

for (const { chartType } of USER_CHART_TYPE_CATALOG) {
  test(`Mac-type-${chartType}-save-reopen`, async ({ mac }) => {
    await saveAndReopenChart(chartType, {
      editor: () => mac.slider,
      saveAndRestart: async () => { await mac.saveRestart(chartType); },
      savedTypes: async () => (await inspectSliderShapes(mac.file)).filter(s=>s.storage==="ole").map(s=>s.chartType)
    });
    if (chartType !== "gantt") {
      const png = await mac.slider.captureChartPng();
      await writeFile(`${mac.file}.reopened.png`, Buffer.from(png.base64, "base64"));
      expect(png.base64.length).toBeGreaterThan(100);
    }
    mac.observations.push({ scope: "тип/OLE/reopen; геометрия default chart не аттестована" });
  });
}
