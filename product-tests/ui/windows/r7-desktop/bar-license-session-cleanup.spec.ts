import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

test("аварийно завершает дневную ENTERPRISE-сессию в состоянии FREE", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license cleanup отключён");
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-license-session-cleanup-${Date.now()}.pptx`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    if ((await slider.readStoredLicense()).license === "ENTERPRISE") {
      await slider.deactivateEnterpriseLicense();
    }
    await expect(slider.readStoredLicense()).resolves.toMatchObject({
      license: "FREE"
    });
    await session.close({ save: false });
    session = undefined;
    await new Promise(resolve => setTimeout(resolve, 1_500));

    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await expect(slider.readStoredLicense()).resolves.toMatchObject({
      license: "FREE"
    });
  } finally {
    await session?.close({ save: false });
  }
});
