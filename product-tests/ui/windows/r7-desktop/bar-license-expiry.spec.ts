import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { LICENSE_EXPIRY_FIXTURE_SCHEMA, nextLocalDayStart } from "../../../../src/fixtures/license-expiry-fixture.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { PHASE, CHART_TYPE, CHART_NAME, PRESENTATION, ARM_EVIDENCE, expectRole, expectWatermark, waitForSavedChart, sha256, waitForOfficeUi } from "../../../../shared-tests/windows/r7-desktop/bar-license-expiry.support.js";

export function registerScenario0(): void {


test(`${CHART_NAME}: подготовить естественное истечение ENTERPRISE`, async () => {
  test.skip(PHASE !== "arm", "запускается только в фазе arm");
  expect(process.env.SLIDER_R7_ALLOW_EXPIRY_ARM).toBe("true");
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license expiry отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(options.artifactRoot, PRESENTATION);
  await createBlankPresentation(presentationPath);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await expectRole(slider, "ENTERPRISE");
    await slider.selectChartType(CHART_TYPE);
    await slider.createChart();
    const initialWatermark = await expectWatermark(slider, "ENTERPRISE");
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    const content = await readFile(presentationPath);
    const armedAt = new Date();
    await writeFile(
      path.join(options.artifactRoot, ARM_EVIDENCE),
      `${JSON.stringify({
        schemaVersion: LICENSE_EXPIRY_FIXTURE_SCHEMA,
        status: "armed",
        armedAt: armedAt.toISOString(),
        verifyNotBefore: nextLocalDayStart(armedAt).toISOString(),
        presentationFile: PRESENTATION,
        presentationSha256: sha256(content),
        oleCount: 1,
        initialRole: "ENTERPRISE",
        initialWatermark
      }, null, 2)}\n`,
      "utf8"
    );
  } finally {
    await session?.close({ save: false });
  }
});
}
