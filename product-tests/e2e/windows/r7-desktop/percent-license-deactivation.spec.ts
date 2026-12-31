import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver, type WatermarkExportComparison } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

test("100% гистограмма: ENTERPRISE → FREE и новый процесс Р-7", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка лицензии Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-license-deactivation-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `100percent-license-deactivation-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createPercentChart(slider);
    const enterpriseBefore = await expectRoleAndExport(slider, "ENTERPRISE");
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 1);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const enterpriseAfterRestart = await expectRoleAndExport(slider, "ENTERPRISE");
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.deactivateEnterpriseLicense();
    await expect(slider.readStoredLicense()).resolves.toMatchObject({ license: "FREE" });
    await slider.openSliderTab();
    await createPercentChart(slider, false);
    const freeBeforeRestart = await expectRoleAndExport(slider, "FREE");
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 2);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(2);
    await slider.openExistingChart();
    const freeAfterRestart = await expectRoleAndExport(slider, "FREE");
    await slider.saveChart();
    await slider.savePresentation();

    const shapes = (await inspectSliderShapes(presentationPath)).filter(
      item => item.storage === "ole" && item.chartType === "100percent"
    );
    expect(shapes).toHaveLength(2);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100percent",
      scenarioId: "100percent.transition.license.enterprise-free",
      status: "passed",
      states: ["ENTERPRISE", "restart", "ENTERPRISE", "deactivate",
        "FREE", "restart", "FREE"],
      exportComparison: {
        enterpriseBefore, enterpriseAfterRestart, freeBeforeRestart, freeAfterRestart
      },
      savedOleCharts: shapes.length,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createPercentChart(
  slider: SliderDiagramDriver,
  openMenus = true
): Promise<void> {
  if (openMenus) {
    await slider.openSliderTab();
    await slider.openCreateChart();
  }
  await slider.selectChartType("100percent");
  await slider.createChart();
}

async function expectRoleAndExport(
  slider: SliderDiagramDriver,
  role: "FREE" | "ENTERPRISE"
): Promise<WatermarkExportComparison> {
  await expect(slider.readStoredLicense()).resolves.toMatchObject({ license: role });
  await expect(slider.readBarWatermarkState()).resolves.toMatchObject({
    license: role,
    exportWithWatermark: role === "FREE",
    watermarkConfigured: true
  });
  const comparison = await slider.captureWatermarkExportComparison();
  expect(comparison.changedPixels).toBeGreaterThan(0);
  if (role === "ENTERPRISE") {
    expect(comparison.configuredExportWithWatermark).toBe(false);
    expect(comparison.configured.sha256).toBe(comparison.withoutWatermark.sha256);
  } else {
    expect(comparison.configuredExportWithWatermark).toBe(true);
    expect(comparison.configured.sha256).toBe(comparison.withWatermark.sha256);
  }
  return comparison;
}

async function waitForSavedCharts(filePath: string, count: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = (await inspectSliderShapes(filePath)).filter(
        item => item.storage === "ole" && item.chartType === "100percent"
      );
      if (shapes.length === count) return;
    } catch {
      // Р-7 может удерживать файл во время атомарного сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил ${count} процентных диаграмм`);
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_500));
}
