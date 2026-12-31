import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { LEGACY_ROUNDING_FIXTURE_SCHEMA, type LegacyRoundingEvidence } from "../../../../src/fixtures/legacy-rounding-fixture.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver, type BarRoundedElementGeometry } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { PHASE, LEGACY_CHART_TYPE, LEGACY_PRESENTATION, LEGACY_EVIDENCE, LEGACY_VISUAL, BUILD_UNDER_TEST, waitForOfficeUi, waitForSavedOleCount } from "../../../../shared-tests/windows/r7-desktop/bar-rounded-percent-regression.support.js";

export function registerScenario0(): void {


test("скругление: создать визуальный baseline старой версии", async () => {
  test.skip(
    PHASE !== "legacy",
    "запускается только для подготовки compatibility-fixture на legacy build"
  );
  test.setTimeout(120_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(options.artifactRoot, LEGACY_PRESENTATION);
  const evidencePath = path.join(options.artifactRoot, LEGACY_EVIDENCE);
  const visualPath = path.join(options.artifactRoot, LEGACY_VISUAL);
  if (!BUILD_UNDER_TEST) {
    throw new Error(
      "LEGACY_BUILD_ID_REQUIRED: legacy capture требует " +
      "SLIDER_R7_BUILD_ID предыдущего payload"
    );
  }
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(LEGACY_CHART_TYPE);
    await slider.createChart();
    const initial = await slider.readBarRoundedControl();
    expect(initial.min).toBe(0);
    expect(initial.max).toBeGreaterThan(0);
    const legacyValue = Math.min(20, initial.max);
    if (initial.value !== legacyValue) {
      await slider.setBarRoundedInAvailableRange(legacyValue);
    }
    const control = await slider.readBarRoundedControl();
    expect(control.value).toBe(legacyValue);
    const geometry = await slider.readBarRoundedGeometry();
    expect(geometry.length).toBeGreaterThan(0);
    const fingerprint = await slider.readChartFingerprint();
    const shapeFingerprint = (await slider.readChartShapeFingerprint())
      .fingerprint;
    const visual = await slider.captureChartPng();
    await writeFile(visualPath, Buffer.from(visual.base64, "base64"));
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedOleCount(presentationPath, 1);
    const presentationSha256 = createHash("sha256")
      .update(await readFile(presentationPath)).digest("hex");
    const oleCount = (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole").length;
    await writeFile(evidencePath, `${JSON.stringify({
      schemaVersion: LEGACY_ROUNDING_FIXTURE_SCHEMA,
      capturedAt: new Date().toISOString(),
      legacyBuildId: BUILD_UNDER_TEST,
      fingerprint,
      shapeFingerprint,
      geometry,
      control,
      legacyPixelValue: control.value,
      conversionBasis: "legacy-pixel-preserve-user-geometry",
      presentationSha256,
      oleCount,
      visual: {
        file: LEGACY_VISUAL,
        sha256: visual.sha256,
        width: visual.width,
        height: visual.height,
        layers: visual.layers,
        reviewStatus: "pending"
      }
    } satisfies LegacyRoundingEvidence<BarRoundedElementGeometry>, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});
}
