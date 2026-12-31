import { mkdir, writeFile } from "node:fs/promises";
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

test("диагностирует текущую роль без активации и деактивации", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 role probe отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-license-role-probe-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-license-role-probe-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.createChart();
    const storedRole = await slider.readStoredLicense();
    const userRole = await slider.readBarWatermarkState();
    expect(["FREE", "ENTERPRISE"]).toContain(userRole.license);
    expect(userRole.exportWithWatermark).toBe(userRole.license === "FREE");
    await writeFile(manifestPath, `${JSON.stringify({
      scenarioId: "bar.license.role-probe",
      status: "passed",
      role: userRole.license,
      rawRole: userRole.rawLicense,
      storedRole,
      watermark: userRole,
      activationAttempted: false,
      deactivationAttempted: false,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});
