import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver, type BarXlsxCellState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const SHEET = "Лист1";
const RANGE = "B13:I16";
const START_ROW = 13;
const START_COLUMN = 2;
const CHART_TYPE = process.env.SLIDER_LOCAL_LINK_CHART_TYPE?.trim() ||
  "100percent";
const USER_CHART_NAME = process.env.SLIDER_LOCAL_LINK_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: локальная XLSX-привязка сохраняет диапазон`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX link отключён");
  const workbookPath = path.resolve(
    "data", "common", "xlsx", "bar-xlsx-link-lifecycle.xlsx"
  );
  await access(workbookPath);
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-local-link-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-local-link-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(CHART_TYPE);
    await slider.createChart();
    if (CHART_TYPE === "100percent") await slider.setTotalRow(false);

    const imported = await slider.importBarDataLinkFromXlsx(
      workbookPath, SHEET, RANGE
    );
    expect(imported.links).toHaveLength(1);
    expect(imported.links[0]).toMatchObject({
      path: workbookPath, sheet: SHEET, range: RANGE, updatable: true
    });
    expect(imported.cells.length).toBeGreaterThan(10);
    const runtimeBeforeRestart = await slider.readBarSpreadsheetCells();
    assertRangeCopied(imported.cells, runtimeBeforeRestart);

    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    const shape = (await inspectSliderShapes(presentationPath)).find(
      item => item.storage === "ole" && item.chartType === CHART_TYPE
    );
    expect(shape).toBeDefined();
    expect((shape!.model as { dataLinks?: Array<Record<string, unknown>> })
      .dataLinks?.[0]).toMatchObject({
        path: workbookPath, sheet: SHEET, range: RANGE, updatable: true
      });

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const runtimeAfterRestart = await slider.readBarSpreadsheetCells();
    assertRangeCopied(imported.cells, runtimeAfterRestart);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: USER_CHART_NAME, chartTypeId: CHART_TYPE,
      ruleId: "BAR-A100", status: "passed", workbookPath,
      sheet: SHEET, range: RANGE, sourceCells: imported.cells,
      runtimeBeforeRestart, runtimeAfterRestart, presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

function assertRangeCopied(
  sourceCells: BarXlsxCellState[], runtimeCells: BarXlsxCellState[]
): void {
  const sample = sourceCells.filter(item =>
    item.value !== null && item.value !== ""
  ).slice(0, 12);
  expect(sample.length).toBeGreaterThanOrEqual(8);
  for (const source of sample) {
    const row = source.row - START_ROW + 1;
    const column = source.column - START_COLUMN + 1;
    const actual = runtimeCells.find(item =>
      item.row === row && item.column === column
    );
    expect(actual, `ячейка R${row}C${column} не перенесена`).toBeDefined();
    expect(actual).toMatchObject({
      value: source.value, display: source.display,
      format: source.format
    });
  }
}

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const chart = (await inspectSliderShapes(filePath)).find(
        item => item.storage === "ole" && item.chartType === CHART_TYPE
      );
      if (chart) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил диаграмму ${USER_CHART_NAME} с XLSX-привязкой`);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
