import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

test("100% гистограмма: FREE добавляет водяной знак в экспорт", async () => {
  test.setTimeout(150_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 FREE watermark отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `percent-free-watermark-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `percent-free-watermark-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await expect(slider.readStoredLicense()).resolves.toMatchObject({
      license: "FREE"
    });
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.createChart();
    const beforeSave = await expectFreeWatermarkPolicy(slider);
    const beforeSaveVisual = await expectVisibleWatermark(slider, options.artifactRoot, runId, "before-save");
    await slider.saveChart();
    await savePresentation(slider, presentationPath);

    const shapes = (await inspectSliderShapes(presentationPath)).filter(shape =>
      shape.storage === "ole" && shape.chartType === "100percent"
    );
    expect(shapes).toHaveLength(1);

    await slider.openExistingChart();
    const afterReopen = await expectFreeWatermarkPolicy(slider);
    const afterReopenVisual = await expectVisibleWatermark(slider, options.artifactRoot, runId, "after-reopen");
    await slider.saveChart();
    await writeFile(manifestPath, `${JSON.stringify({
      ruleId: "BAR-A130",
      chartType: "100percent",
      status: "passed",
      role: "FREE",
      beforeSave,
      afterReopen,
      beforeSaveVisual,
      afterReopenVisual,
      persistedOleCount: shapes.length,
      visualCriterion: "PASS",
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function expectFreeWatermarkPolicy(slider: SliderDiagramDriver) {
  const state = await slider.readBarWatermarkState();
  expect(state).toMatchObject({
    license: "FREE",
    exportWithWatermark: true,
    watermarkConfigured: true
  });
  return state;
}

async function expectVisibleWatermark(
  slider: SliderDiagramDriver,
  artifactRoot: string,
  runId: number,
  phase: string
) {
  const comparison = await slider.captureWatermarkExportComparison();
  expect(comparison.withWatermark.sha256)
    .not.toBe(comparison.withoutWatermark.sha256);
  expect(comparison.changedPixelRatio).toBeGreaterThan(0.01);
  expect(comparison.changedBounds).not.toBeNull();
  const bounds = comparison.changedBounds!;
  expect(bounds.right - bounds.left).toBeGreaterThan(comparison.withWatermark.width * 0.5);
  expect(bounds.bottom - bounds.top).toBeGreaterThan(comparison.withWatermark.height * 0.5);
  await Promise.all([
    writeFile(
      path.join(artifactRoot, `percent-free-watermark-${runId}-${phase}.png`),
      Buffer.from(comparison.withWatermark.base64, "base64")
    ),
    writeFile(
      path.join(artifactRoot, `percent-free-watermark-${runId}-${phase}-control.png`),
      Buffer.from(comparison.withoutWatermark.base64, "base64")
    )
  ]);
  return {
    withWatermarkSha256: comparison.withWatermark.sha256,
    withoutWatermarkSha256: comparison.withoutWatermark.sha256,
    changedPixels: comparison.changedPixels,
    changedPixelRatio: comparison.changedPixelRatio,
    changedBounds: comparison.changedBounds
  };
}

async function savePresentation(
  slider: SliderDiagramDriver,
  presentationPath: string
): Promise<void> {
  const previousMtime = (await stat(presentationPath)).mtimeMs;
  await slider.savePresentation();
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(presentationPath)).mtimeMs > previousMtime) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р-7 не сохранил FREE watermark-презентацию");
}
