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
import { EnterpriseKeyPool } from
  "../../../../src/r7/slider/enterprise-key-pool.js";
import {
  EnterpriseActivationError,
  SliderDiagramDriver,
  type BarWatermarkState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

test("Гистограмма с накоплением: FREE → ENTERPRISE → FREE", async () => {
  test.setTimeout(420_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license regression отключён");
  if (!options.keysWorkbookPath) {
    throw new Error("путь к локальному пулу ENTERPRISE-ключей не задан");
  }

  const keyPool = new EnterpriseKeyPool(options.keysWorkbookPath);
  const lease = await keyPool.acquire();
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-license-transitions-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-license-transitions-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let remainingAfterUse: number | undefined;
  const evidence: Array<Record<string, unknown>> = [];
  let activationSessionIsolation: R7Session["isolation"] | undefined;
  let enterpriseRestartIsolation: R7Session["isolation"] | undefined;
  let freeRestartIsolation: R7Session["isolation"] | undefined;
  let activationDiagnostic: Awaited<
    ReturnType<SliderDiagramDriver["activateEnterpriseKey"]>
  > | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    activationSessionIsolation = session.isolation;
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await slider.openSliderTab();
    await slider.openCreateChart();
    const initialRole = await slider.readStoredLicense();
    if (initialRole.license === "ENTERPRISE") {
      await slider.deactivateEnterpriseLicense();
      await slider.openSliderTab();
      await slider.openCreateChart();
    }
    await expectRole(slider, "FREE");
    await finishCreatingBar(slider);
    const freeBefore = await expectWatermark(slider, "FREE");
    const freeBeforeCanvas = await slider.readChartFingerprint();
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await slider.openSliderTab();
    await slider.openCreateChart();
    try {
      activationDiagnostic = await slider.activateEnterpriseKey(lease.key);
      remainingAfterUse = (await keyPool.markUsed(lease)).remaining;
    } catch (error) {
      if (
        error instanceof EnterpriseActivationError &&
        error.diagnostic.rejection === "invalid-key"
      ) {
        remainingAfterUse = (await keyPool.markUsed(lease)).remaining;
      }
      throw error;
    }
    await slider.openSliderTab();
    await slider.openCreateChart();
    await finishCreatingBar(slider);
    const enterpriseBeforeRestart = await expectWatermark(slider, "ENTERPRISE");
    const enterpriseCanvas = await slider.readChartFingerprint();
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, 2);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    enterpriseRestartIsolation = session.isolation;
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(2);
    await slider.openExistingChart();
    await expectRole(slider, "ENTERPRISE");
    const enterpriseAfterRestart = await expectWatermark(slider, "ENTERPRISE");
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.deactivateEnterpriseLicense();
    await expectRole(slider, "FREE");
    await slider.openSliderTab();
    await slider.openCreateChart();
    await finishCreatingBar(slider);
    const freeAfter = await expectWatermark(slider, "FREE");
    const freeAfterCanvas = await slider.readChartFingerprint();
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, 3);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    freeRestartIsolation = session.isolation;
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(3);
    await slider.openExistingChart();
    await expectRole(slider, "FREE");
    const freeAfterRestart = await expectWatermark(slider, "FREE");
    await slider.saveChart();
    await slider.savePresentation();

    const shapes = await inspectSliderShapes(presentationPath);
    expect(shapes.filter(item => item.chartType === "bar")).toHaveLength(3);
    const previews = await inspectSlideImageFingerprints(presentationPath);
    const slidePreviewHashes = Object.fromEntries([1, 2, 3].map(slide => [
      slide,
      previews.filter(item => item.slideNumber === slide).map(item => item.sha256)
    ]));
    expect(slidePreviewHashes[1]?.length).toBeGreaterThan(0);
    expect(slidePreviewHashes[2]?.length).toBeGreaterThan(0);
    expect(slidePreviewHashes[3]?.length).toBeGreaterThan(0);
    expect(slidePreviewHashes[1]).not.toEqual(slidePreviewHashes[2]);
    expect(slidePreviewHashes[2]).not.toEqual(slidePreviewHashes[3]);

    evidence.push({
      scenarioId: "bar.transition.license.free-enterprise-free",
      status: "passed",
      states: [
        "FREE", "activate", "ENTERPRISE", "process-restart", "ENTERPRISE",
        "deactivate", "FREE", "process-restart", "FREE"
      ],
      initialRole: initialRole.license,
      watermark: {
        freeBefore, enterpriseBeforeRestart, enterpriseAfterRestart,
        freeAfter, freeAfterRestart
      },
      canvasFingerprints: {
        freeBefore: freeBeforeCanvas,
        enterprise: enterpriseCanvas,
        freeAfter: freeAfterCanvas
      },
      slidePreviewHashes,
      savedOleCharts: shapes.length,
      processRestarts: 2,
      isolation: {
        activationSession: activationSessionIsolation,
        enterpriseRestartSession: enterpriseRestartIsolation,
        freeRestartSession: freeRestartIsolation
      },
      keyPool: {
        remainingBeforeUse: lease.remainingBeforeUse,
        remainingAfterUse,
        keyConsumptionReason: "activated"
      },
      activationDiagnostic
    });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      status: "passed",
      presentationPath,
      evidence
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
