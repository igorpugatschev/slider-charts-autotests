import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import {
  inspectSlideImageFingerprints,
  inspectSliderShapes
} from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarWatermarkState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

test("Гистограмма с накоплением: ENTERPRISE → FREE", async () => {
  // claim: accepted ENTERPRISE persists through process restart
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-license-deactivation-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-license-deactivation-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await expectRole(slider, "ENTERPRISE");
    await finishCreatingBar(slider);
    const enterpriseBeforeRestart = await expectWatermark(slider, "ENTERPRISE");
    const enterpriseCanvas = await slider.readChartFingerprint();
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, 1);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    await expectRole(slider, "ENTERPRISE");
    const enterpriseAfterRestart = await expectWatermark(slider, "ENTERPRISE");
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.deactivateEnterpriseLicense();
    await expectRole(slider, "FREE");
    await slider.openSliderTab();
    await slider.openCreateChart();
    await finishCreatingBar(slider);
    const freeBeforeRestart = await expectWatermark(slider, "FREE");
    const freeCanvas = await slider.readChartFingerprint();
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, 2);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(2);
    await slider.openExistingChart();
    await expectRole(slider, "FREE");
    const freeAfterRestart = await expectWatermark(slider, "FREE");
    await slider.saveChart();
    await slider.savePresentation();

    const shapes = await inspectSliderShapes(presentationPath);
    expect(shapes.filter(item => item.chartType === "bar")).toHaveLength(2);
    const previews = await inspectSlideImageFingerprints(presentationPath);
    const slidePreviewHashes = Object.fromEntries([1, 2].map(slide => [
      slide,
      previews.filter(item => item.slideNumber === slide).map(item => item.sha256)
    ]));
    expect(slidePreviewHashes[1]?.length).toBeGreaterThan(0);
    expect(slidePreviewHashes[2]?.length).toBeGreaterThan(0);
    expect(slidePreviewHashes[1]).not.toEqual(slidePreviewHashes[2]);

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      scenarioId: "bar.transition.license.enterprise-free",
      status: "passed",
      states: [
        "ENTERPRISE", "process-restart", "ENTERPRISE", "deactivate",
        "FREE", "process-restart", "FREE"
      ],
      watermark: {
        enterpriseBeforeRestart, enterpriseAfterRestart,
        freeBeforeRestart, freeAfterRestart
      },
      canvasFingerprints: { enterprise: enterpriseCanvas, free: freeCanvas },
      slidePreviewHashes,
      savedOleCharts: shapes.length,
      processRestarts: 2,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function finishCreatingBar(slider: SliderDiagramDriver): Promise<void> {
  await slider.selectChartType("bar");
  await slider.createChart();
}

async function expectRole(
  slider: SliderDiagramDriver,
  role: "FREE" | "ENTERPRISE"
): Promise<void> {
  await expect(slider.readStoredLicense()).resolves.toMatchObject({
    license: role
  });
}

async function expectWatermark(
  slider: SliderDiagramDriver,
  role: "FREE" | "ENTERPRISE"
): Promise<BarWatermarkState> {
  const state = await slider.readBarWatermarkState();
  expect(state).toMatchObject({
    license: role,
    exportWithWatermark: role === "FREE",
    watermarkConfigured: true
  });
  return state;
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_000));
}

async function waitForSavedBars(
  filePath: string,
  expectedCount: number
): Promise<void> {
  const deadline = Date.now() + 30_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const bars = (await inspectSliderShapes(filePath)).filter(
        shape => shape.storage === "ole" && shape.chartType === "bar"
      );
      if (bars.length === expectedCount) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р7 не сохранил ${expectedCount} bar OLE`, {
    cause: lastError
  });
}
