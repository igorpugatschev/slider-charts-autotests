import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarXlsxCellState,
  type BarXlsxRefreshState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const SHEET = "Лист1";
const RANGE = "A1:D4";
const RED = "FFFF0000";
const BLUE = "FF2F80ED";
const BASE_SCENARIO_ID = "bar.links.color-hash-update";
const CHART_TYPE = process.env.SLIDER_XLSX_COLOR_CHART_TYPE?.trim() || "bar";
const USER_CHART_NAME = CHART_TYPE === "100percent" ?
  "100% гистограмма с накоплением" : "Гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: фон ячейки участвует в решении об обновлении`, async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 color-hash regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const workbookPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-color-hash-${runId}.xlsx`
  );
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-color-hash-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-color-hash-${runId}.json`
  );
  await writeWorkbook(workbookPath, { color: RED, value: 10 });
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = {
    scenarioId: CHART_TYPE === "bar" ? BASE_SCENARIO_ID :
      `${CHART_TYPE}.links.color-hash-update`,
    sheet: SHEET,
    range: RANGE
  };
  const failures: string[] = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);
    const imported = await slider.importBarDataLinkFromXlsx(
      workbookPath, SHEET, RANGE
    );
    const baseHash = String(imported.links[0]?.hash ?? "");
    expect(baseHash).toBeTruthy();
    expectCellBackground(imported.cells, 2, 2, "FF0000");

    const unchanged = await slider.refreshBarDataLinkFromXlsx();
    assertNoChange(unchanged, baseHash);

    await writeWorkbook(workbookPath, { color: BLUE, value: 10 });
    const colorOnly = await slider.refreshBarDataLinkFromXlsx();
    const colorHash = linkHash(colorOnly);
    expect(colorHash).not.toBe(baseHash);
    expectCellBackground(colorOnly.sourceCells, 2, 2, "2F80ED");
    if (!cellBackgroundMatches(colorOnly.cells, 2, 2, "2F80ED")) {
      failures.push("color-only-background-not-applied");
    }

    await writeWorkbook(workbookPath, { color: BLUE, value: 99 });
    const valueOnly = await slider.refreshBarDataLinkFromXlsx();
    const valueHash = linkHash(valueOnly);
    expect(valueHash).not.toBe(colorHash);
    expectCellBackground(valueOnly.sourceCells, 2, 2, "2F80ED");
    if (cell(valueOnly.cells, 2, 2)?.value !== 99) {
      failures.push("value-update-keeps-stale-value");
    }
    if (!cellBackgroundMatches(valueOnly.cells, 2, 2, "2F80ED")) {
      failures.push("value-update-keeps-stale-background");
    }

    const identical = await slider.refreshBarDataLinkFromXlsx();
    if (linkHash(identical) !== valueHash) {
      failures.push("identical-source-changes-link-hash");
    }
    if (identical.statuses[0]?.status !== "no_changes") {
      failures.push("identical-source-does-not-settle");
    }
    await slider.saveChart();
    const previousMtime = (await stat(presentationPath)).mtimeMs;
    await slider.savePresentation();
    await waitForFileChange(presentationPath, previousMtime);
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const persistedCells = await slider.readBarSpreadsheetCells();
    if (cell(persistedCells, 2, 2)?.value !== 99) {
      failures.push("restart-readback-keeps-stale-value");
    }
    if (!cellBackgroundMatches(persistedCells, 2, 2, "2F80ED")) {
      failures.push("restart-readback-keeps-stale-background");
    }
    const afterRestart = await slider.refreshBarDataLinkFromXlsx();
    if (linkHash(afterRestart) !== valueHash) {
      failures.push("restart-changes-link-hash");
    }
    if (cell(afterRestart.cells, 2, 2)?.value !== 99) {
      failures.push("restart-keeps-stale-value");
    }
    expectCellBackground(afterRestart.sourceCells, 2, 2, "2F80ED");
    if (!cellBackgroundMatches(afterRestart.cells, 2, 2, "2F80ED")) {
      failures.push("restart-keeps-stale-background");
    }
    await slider.saveChart();

    Object.assign(evidence, {
      status: failures.length ? "known-defect" : "passed",
      failures,
      baseHash,
      unchanged,
      colorOnly,
      valueOnly,
      identical,
      persistedCells,
      afterRestart,
      processRestartChecked: true
    });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      status: failures.length ? "known-defect" : "passed",
      presentationPath,
      evidence: [evidence]
    }, null, 2)}\n`, "utf8");
    if (failures.length) {
      test.fail(true, "BUG-R7-BAR-022: color hash меняется, фон листа не обновляется");
      expect(failures, "подтверждённый дефект обновления cell background")
        .toEqual([]);
    }
  } finally {
    await session?.close({ save: false });
  }
});

async function writeWorkbook(
  filePath: string,
  input: { color: string; value: number }
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(SHEET);
  sheet.addRows([
    ["", "Q1", "Q2", "Q3"],
    ["Series A", input.value, 20, 30],
    ["Series B", 15, 25, 35],
    ["Series C", 12, 22, 32]
  ]);
  sheet.getCell("B2").fill = {
    type: "pattern", pattern: "solid", fgColor: { argb: input.color }
  };
  await workbook.xlsx.writeFile(filePath);
}

function linkHash(state: BarXlsxRefreshState): string {
  const hash = String(state.links[0]?.hash ?? "");
  expect(hash).toBeTruthy();
  return hash;
}

function assertNoChange(state: BarXlsxRefreshState, expectedHash: string): void {
  expect(linkHash(state)).toBe(expectedHash);
  expect(state.statuses[0]?.status).toBe("no_changes");
}

function cell(cells: BarXlsxCellState[], row: number, column: number) {
  return cells.find(item => item.row === row && item.column === column);
}

function expectCellBackground(
  cells: BarXlsxCellState[], row: number, column: number, expected: string
): void {
  expect(cellBackgroundMatches(cells, row, column, expected)).toBe(true);
}

function cellBackgroundMatches(
  cells: BarXlsxCellState[], row: number, column: number, expected: string
): boolean {
  const background = String(cell(cells, row, column)?.background ?? "")
    .replace(/^#/, "").toUpperCase();
  return background.includes(expected);
}

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function waitForFileChange(filePath: string, previousMtime: number) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(filePath)).mtimeMs > previousMtime) return;
    await wait(250);
  }
  throw new Error("Р7 не сохранил color-hash PPTX на диск");
}
