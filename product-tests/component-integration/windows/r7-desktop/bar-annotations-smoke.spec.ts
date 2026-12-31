import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { R7BarRegressionExecutor } from "../../../../src/r7/slider/r7-bar-regression-executor.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { BAR_SCENARIOS } from "../../../../src/scenarios/bar/bar-catalog.js";
import { assertBarRegressionPassed, BarRegressionRunner, writeBarRegressionManifest } from "../../../../src/scenarios/bar/bar-regression-runner.js";

test("сохраняет и повторно открывает три сценария аннотаций bar", async ({ browserName }) => {
  void browserName;
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 smoke отключён");
  const scenarios = BAR_SCENARIOS.slice(27, 30);
  const base = `bar-annotations-free-${Date.now()}`;
  const pptx = path.join(options.artifactRoot, `${base}.pptx`);
  const json = path.join(options.artifactRoot, `${base}.json`);
  await createBlankPresentation(pptx);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(pptx);
    const slider = new SliderDiagramDriver(session.cdp);
    const manifest = await new BarRegressionRunner(new R7BarRegressionExecutor(slider))
      .run({ role: "FREE", scenarios });
    assertBarRegressionPassed(manifest);
    expect(manifest.entries).toHaveLength(3);
    await writeBarRegressionManifest(json, manifest);
    await slider.savePresentation();
    await new Promise(resolve => setTimeout(resolve, 1000));
    await session.close({ save: false });
    session = undefined;
    const bars = (await inspectSliderShapes(pptx)).filter(x => x.chartType === "bar");
    expect(bars).toHaveLength(3);
    expect((bars[0]!.model as { diffArrows?: unknown[] }).diffArrows).toHaveLength(2);
    expect((bars[0]!.model as { annotations?: { levelLine?: unknown[]; verticalLine?: unknown[]; trendLine?: unknown[] } }).annotations)
      .toMatchObject({ levelLine: [{ id: "auto-level" }], verticalLine: [{ id: "auto-vertical" }], trendLine: [{ id: "auto-trend" }] });
    expect((bars[1]!.model as { scaleBreaks?: unknown[] }).scaleBreaks).toHaveLength(1);
    session = await new R7Application(options).openPresentation(pptx);
    const reopened = new SliderDiagramDriver(session.cdp);
    await expect(reopened.readSlideCount()).resolves.toBe(3);
    await reopened.openSliderTab();
    for (const entry of manifest.entries) {
      await reopened.goToSlide(entry.slideNumber);
      await reopened.openExistingChart();
      await expect(reopened.readEditorState()).resolves.toMatchObject({ chartType: "bar", editorOpen: true });
      await reopened.saveChart();
    }
  } finally {
    await session?.close({ save: false });
  }
});
