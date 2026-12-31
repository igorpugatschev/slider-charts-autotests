import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver, type BarDataTableRuntimeState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const RANGE = "A1:D4";
const CASES = [
  { id: "decimal", sheet: "Decimal2", format: "#,##0.00", display: /1(?:[ ,.]?)234[.,]57/ },
  { id: "percent", sheet: "Percent2", format: "0.00%", display: /12[.,]35%/ },
  { id: "custom", sheet: "Custom", format: '0.0 "ед."', display: /42[.,]3\s*ед\./i }
] as const;

test("100% гистограмма с накоплением: таблица отражает серии и форматы", async () => {
  test.setTimeout(420_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 data table отключён");
  const workbookPath = path.resolve(
    "data", "common", "xlsx", "bar-number-format-matrix.xlsx"
  );
  await access(workbookPath);
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `100percent-data-table-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `100percent-data-table-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Array<Record<string, unknown>> = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    for (const [index, item] of CASES.entries()) {
      if (index > 0) expect(await slider.addBlankSlide()).toBe(index + 1);
      await createPercent(slider);
      const imported = await slider.importBarDataLinkFromXlsx(
        workbookPath, item.sheet, RANGE
      );
      const expectedDisplays = imported.cells
        .filter(cell => cell.format === item.format && item.display.test(cell.display))
        .map(cell => cell.display);
      expect(expectedDisplays.length).toBeGreaterThan(0);
      await slider.setBarLegendSettings("all-options");
      const beforeRestart = await slider.readBarDataTableRuntimeState();
      assertTable(beforeRestart, item.format, item.display, expectedDisplays);
      await slider.saveChart();
      evidence.push({
        slide: index + 1, case: item.id, sheet: item.sheet,
        expectedDisplays, beforeRestart
      });
    }
    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, CASES.length);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    for (const [index, item] of CASES.entries()) {
      await slider.goToSlide(index + 1);
      await slider.openSliderTab();
      await slider.openExistingChart();
      const afterRestart = await slider.readBarDataTableRuntimeState();
      assertTable(
        afterRestart, item.format, item.display,
        evidence[index]!.expectedDisplays as string[]
      );
      evidence[index]!.afterRestart = afterRestart;
      await slider.saveChart();
    }
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100% гистограмма с накоплением",
      chartTypeId: "100percent", ruleId: "BAR-A083", status: "passed",
      workbookPath, range: RANGE, evidence, presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createPercent(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("100percent");
  await slider.createChart();
  await slider.setTotalRow(false);
}

function assertTable(
  state: BarDataTableRuntimeState,
  format: string,
  display: RegExp,
  expectedDisplays: readonly string[]
): void {
  expect(state.visible).toBe(true);
  expect(state.foregroundPixels).toBeGreaterThan(100);
  expect(state.bounds.right).toBeGreaterThan(state.bounds.left);
  expect(state.bounds.bottom).toBeGreaterThan(state.bounds.top);
  const cells = state.rows.flat();
  const actualDisplays = cells
    .filter(cell => cell.format === format && display.test(cell.display))
    .map(cell => cell.display);
  expect(actualDisplays).toEqual(expect.arrayContaining([...expectedDisplays]));
}

async function waitForSavedCharts(filePath: string, count: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const charts = (await inspectSliderShapes(filePath)).filter(
        item => item.storage === "ole" && item.chartType === "100percent"
      );
      if (charts.length === count) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил ${count} процентных диаграмм`);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
