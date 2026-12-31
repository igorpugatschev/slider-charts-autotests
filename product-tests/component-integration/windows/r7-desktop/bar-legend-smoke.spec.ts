import { mkdir } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { R7BarRegressionExecutor } from "../../../../src/r7/slider/r7-bar-regression-executor.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { BAR_SCENARIOS } from "../../../../src/scenarios/bar/bar-catalog.js";
import {
  assertBarRegressionPassed,
  BarRegressionRunner,
  writeBarRegressionManifest
} from "../../../../src/scenarios/bar/bar-regression-runner.js";

test("сохраняет и повторно открывает легенду и таблицу данных bar", async ({ browserName }, testInfo) => {
  void browserName;
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 smoke отключён");
  const scenarios = BAR_SCENARIOS.slice(24, 27);
  await mkdir(options.artifactRoot, { recursive: true });
  const artifactBase = `bar-legend-free-${Date.now()}`;
  const presentationPath = path.join(options.artifactRoot, `${artifactBase}.pptx`);
  const manifestPath = path.join(options.artifactRoot, `${artifactBase}.json`);
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    const slider = new SliderDiagramDriver(session.cdp);
    const manifest = await new BarRegressionRunner(
      new R7BarRegressionExecutor(slider)
    ).run({ role: "FREE", scenarios });
    assertBarRegressionPassed(manifest);
    expect(manifest.entries).toHaveLength(3);
    expect(manifest.entries.every(entry =>
      entry.status === "passed" && entry.legendSettingsChecked
    )).toBe(true);
    await writeBarRegressionManifest(manifestPath, manifest);
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, 3);
    await session.close({ save: false });
    session = undefined;

    const savedBars = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === "bar"
    );
    expect(savedBars.map(shape => shape.slideNumber)).toEqual([1, 2, 3]);
    expect(savedBars[0]!.model).toMatchObject({
      chartOptions: {
        plugins: {
          legend: {
            display: true,
            position: "bottom",
            align: "end",
            labels: {
              font: {
                family: "Arial",
                size: 16,
                style: "italic",
                weight: "bold"
              }
            }
          }
        }
      }
    });
    expect(savedBars[1]!.model).toMatchObject({
      chartOptions: { plugins: { legend: { display: false } } },
      contexts: { legend: { detached: true } },
      dependencies: [{ type: "legend" }]
    });
    expect(savedBars[2]!.model).toMatchObject({
      chartOptions: {
        plugins: {
          datatable: {
            display: true,
            grid: { outline: false, vertical: false, horizontal: true },
            legend: { displayLabels: false, displayMarker: true },
            labels: { font: { family: "Arial", size: 14 } }
          }
        }
      }
    });

    session = await new R7Application(options).openPresentation(presentationPath);
    const reopened = new SliderDiagramDriver(session.cdp);
    await expect(reopened.readSlideCount()).resolves.toBe(3);
    await reopened.openSliderTab();
    for (const entry of manifest.entries) {
      await reopened.goToSlide(entry.slideNumber);
      await reopened.openExistingChart();
      await expect(reopened.readEditorState()).resolves.toMatchObject({
        chartType: "bar",
        editorOpen: true
      });
      await reopened.saveChart();
    }

    await testInfo.attach("bar-legend-free", {
      path: presentationPath,
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
    await testInfo.attach("bar-legend-free-manifest", {
      path: manifestPath,
      contentType: "application/json"
    });
  } finally {
    await session?.close({ save: false });
  }
});

async function waitForSavedBars(filePath: string, expectedCount: number): Promise<void> {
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
  throw new Error(`Р7 не сохранил ${expectedCount} bar OLE`, { cause: lastError });
}
