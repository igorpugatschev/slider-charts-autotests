import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  EnterpriseActivationError,
  SliderDiagramDriver
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const INVALID_NON_SECRET_KEY = "AUTOTEST-INVALID-ONE-DAY-KEY-000000000000";
const CHART_TYPE = process.env.SLIDER_R7_CHART_TYPE === "100percent"
  ? "100percent" : "bar";
const CHART_NAME = CHART_TYPE === "100percent"
  ? "100% гистограмма с накоплением" : "Гистограмма с накоплением";

test(`${CHART_NAME}: отклонённый ключ сохраняет роль FREE`, async () => {
  // claim: invalid key rejection remains FREE through process restart
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-license-invalid-key-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${CHART_TYPE}-license-invalid-key-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await expectFree(slider);

    const rejection = await slider.activateEnterpriseKey(INVALID_NON_SECRET_KEY)
      .then(() => undefined)
      .catch(error => error);
    expect(rejection).toBeInstanceOf(EnterpriseActivationError);
    expect((rejection as EnterpriseActivationError).diagnostic).toMatchObject({
      status: "rejected",
      rejection: "invalid-key",
      license: "FREE"
    });
    await expectFree(slider);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await expectFree(slider);
    await slider.selectChartType(CHART_TYPE);
    await slider.createChart();
    const afterRestart = await slider.readBarWatermarkState();
    expect(afterRestart).toMatchObject({
      license: "FREE", exportWithWatermark: true, watermarkConfigured: true
    });
    await slider.saveChart();
    await slider.savePresentation();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      scenarioId: `${CHART_TYPE}.transition.license.invalid-key-rejection`,
      status: "passed",
      states: [
        "FREE", "invalid-key-submit", "rejected", "FREE",
        "process-restart", "FREE", `create-${CHART_TYPE}`, "save"
      ],
      rejection: "invalid-key",
      keyPoolAccessed: false,
      watermark: { afterRestart },
      processRestarts: 1,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function expectFree(slider: SliderDiagramDriver): Promise<void> {
  await expect(slider.readStoredLicense()).resolves.toMatchObject({
    license: "FREE"
  });
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_000));
}
