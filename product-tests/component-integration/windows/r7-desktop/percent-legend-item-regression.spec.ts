import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver, type SliderDataValue } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "A", "B", "C"],
  ["План", 20, 35, 50],
  ["Факт", 80, 65, 50]
];

test("100% гистограмма с накоплением: элемент легенды скрывается без изменения данных", async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 percent legend item отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-legend-item-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `100percent-legend-item-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: unknown[] = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);

    await createChart(slider);
    const hidden = await slider.setBarLegendItemHidden(true);
    expect(hidden.conditional).toBe("hide");
    expect(hidden.visibleLegendTexts).not.toContain(hidden.label);
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.push({ slide: 1, state: "hidden", hidden });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createChart(slider);
    const hiddenThenRestored = await slider.setBarLegendItemHidden(true);
    const restored = await slider.setBarLegendItemHidden(false);
    expect(hiddenThenRestored.visibleLegendTexts).not.toContain(restored.label);
    expect(restored.conditional).toBe("legend");
    expect(restored.visibleLegendTexts).toContain(restored.label);
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.push({ slide: 2, state: "restored", restored });
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 2);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    const hiddenAfterRestart = await slider.readBarLegendItemState();
    expect(hiddenAfterRestart.conditional).toBe("hide");
    expect(hiddenAfterRestart.visibleLegendTexts)
      .not.toContain(hiddenAfterRestart.label);
    expect((await slider.readDataState()).values).toEqual(DATA);
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    const restoredAfterRestart = await slider.readBarLegendItemState();
    expect(restoredAfterRestart.conditional).toBe("legend");
    expect(restoredAfterRestart.visibleLegendTexts)
      .toContain(restoredAfterRestart.label);
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.push({ hiddenAfterRestart, restoredAfterRestart });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100% гистограмма с накоплением",
      chartTypeId: "100percent",
      status: "passed",
      ruleId: "BAR-A081",
      evidence,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("100percent");
  await slider.createChart();
  await slider.setTotalRow(false);
  await slider.setData(DATA);
  await wait(500);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function waitForSavedCharts(filePath: string, expected: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(item =>
        item.storage === "ole" && item.chartType === "100percent"
      ).length;
      if (count === expected) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил ${expected} процентные диаграммы`);
}
