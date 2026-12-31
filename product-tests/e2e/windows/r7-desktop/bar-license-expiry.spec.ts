import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { validateLicenseExpiryFixture } from "../../../../src/fixtures/license-expiry-fixture.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver, type BarWatermarkState } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { PHASE, CHART_TYPE, CHART_NAME, PRESENTATION, ARM_EVIDENCE, VERIFY_EVIDENCE, expectRole, expectWatermark, sha256, waitForOfficeUi, waitForProcessRelease } from "../../../../shared-tests/windows/r7-desktop/bar-license-expiry.support.js";

export function registerScenario1(): void {


test(`${CHART_NAME}: истёкшая лицензия остаётся FREE после нового процесса`, async () => {
  // claim: authentic license expiry runtime/restart
  test.skip(PHASE !== "verify", "запускается только в фазе verify");
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license expiry отключён");
  const presentationPath = path.join(options.artifactRoot, PRESENTATION);
  const raw = JSON.parse(await readFile(
    path.join(options.artifactRoot, ARM_EVIDENCE), "utf8"
  )) as unknown;
  const content = await readFile(presentationPath);
  const oleCount = (await inspectSliderShapes(presentationPath))
    .filter(shape => shape.storage === "ole").length;
  const arm = validateLicenseExpiryFixture<BarWatermarkState>(raw, {
    now: new Date(),
    presentationFile: PRESENTATION,
    presentationSha256: sha256(content),
    oleCount
  });

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    await expectRole(slider, "FREE");
    const afterExpiry = await expectWatermark(slider, "FREE");
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    await expectRole(slider, "FREE");
    const afterRestart = await expectWatermark(slider, "FREE");
    await writeFile(
      path.join(options.artifactRoot, VERIFY_EVIDENCE),
      `${JSON.stringify({
        chartType: CHART_TYPE,
        scenarioId: `${CHART_TYPE}.transition.license.authentic-expiry`,
        status: "passed",
        armedAt: arm.armedAt,
        verifyNotBefore: arm.verifyNotBefore,
        states: ["ENTERPRISE", "natural-expiry", "FREE", "restart", "FREE"],
        watermark: { beforeExpiry: arm.initialWatermark, afterExpiry, afterRestart },
        processRestarts: 2,
        presentationPath
      }, null, 2)}\n`,
      "utf8"
    );
  } finally {
    await session?.close({ save: false });
  }
});
}
