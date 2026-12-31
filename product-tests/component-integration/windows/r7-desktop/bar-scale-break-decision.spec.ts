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

const chartType = process.env.SLIDER_SCALE_BREAK_CHART_TYPE?.trim() || "bar";
const chartName = process.env.SLIDER_SCALE_BREAK_CHART_NAME?.trim() ||
  "Гистограмма с накоплением";
const baseScenarioMarker = "bar.annotations.scale-break-decision";

test(`${chartName}: разрыв шкалы только в допустимой части`, async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 scale break отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${chartType}-scale-break-decision-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${chartType}-scale-break-decision-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(chartType);
    await slider.createChart();
    if (chartType === "100percent") await slider.setTotalRow(false);

    const decision = await slider.readBarScaleBreakDecision();
    expect(decision.partsWithoutBreakBefore).toBeGreaterThan(1);
    expect(decision.validPartLengthPixels)
      .toBeGreaterThan(decision.minimumPartLengthPixels);
    expect(decision.validApplicable).toBe(true);
    expect(decision.invalidApplicable).toBe(false);
    expect(decision.storedIdsBeforeCleanup).toContain("auto-break-valid");
    expect(decision.storedIdsBeforeCleanup).not.toContain("auto-break-outside");
    expect(decision.renderedIdsBeforeCleanup).toContain("auto-break-valid");
    expect(decision.renderedIdsBeforeCleanup).not.toContain(
      "auto-break-outside"
    );
    expect(decision.storedIdsAfterCleanup).toContain("auto-break-valid");
    expect(decision.storedIdsAfterCleanup).not.toContain("auto-break-outside");
    expect(decision.renderedIdsAfterCleanup).toContain("auto-break-valid");
    expect(decision.invalidValue).toBeGreaterThan(decision.validValue);

    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBreak(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await new Promise(resolve => setTimeout(resolve, 2_000));

    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    const reopenedSlider = new SliderDiagramDriver(session.cdp);
    await reopenedSlider.openSliderTab();
    await reopenedSlider.openExistingChart();
    const afterRestart = await reopenedSlider.readBarScaleBreakIds();
    expect(afterRestart.stored).toContain("auto-break-valid");
    expect(afterRestart.rendered).toContain("auto-break-valid");
    expect(afterRestart.stored).not.toContain("auto-break-outside");
    expect(afterRestart.rendered).not.toContain("auto-break-outside");
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: chartName,
      chartTypeId: chartType,
      status: "passed",
      ruleId: "BAR-A074",
      scenarioId: chartType === "bar" ? baseScenarioMarker :
        `${chartType}.annotations.scale-break-decision`,
      inputClasses: [
        "часть шкалы длиннее трёх размеров шрифта",
        "значение за пределами шкалы"
      ],
      decision,
      afterRestart,
      transitions: ["save", "close R7", "restart", "reopen OLE"],
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function waitForSavedBreak(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shape = (await inspectSliderShapes(filePath)).find(item =>
        item.storage === "ole" && item.chartType === chartType
      );
      const breaks = (shape?.model as {
        scaleBreaks?: Array<{ id?: string }>;
      } | undefined)?.scaleBreaks ?? [];
      if (breaks.some(item => item.id === "auto-break-valid") &&
          !breaks.some(item => item.id === "auto-break-outside")) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил допустимый разрыв шкалы ${chartType}`);
}
