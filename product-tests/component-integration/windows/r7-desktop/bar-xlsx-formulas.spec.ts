import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarFormulaBarState,
  type BarXlsxCellState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const SHEET = "Формулы";
const RANGE = "A1:E4";
const SUPPORTED = new Map([
  ["B2", { formula: "=10+5-7", value: 8 }],
  ["C2", { formula: "=SUM(B3:C3)", value: 15 }],
  ["D2", { formula: "=B3+C3", value: 15 }]
]);
const UNSUPPORTED = { address: "E2", sourceFormula: "=ACOT(1)", value: Math.PI / 4 };
const CHART_TYPE = process.env.SLIDER_XLSX_FORMULA_CHART_TYPE?.trim() || "bar";
const USER_CHART_NAME = process.env.SLIDER_XLSX_FORMULA_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: формулы из XLSX импортируются и сохраняются`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX formula regression отключён");
  test.fail(
    ["100percent", "groupedBar"].includes(CHART_TYPE),
    "поддерживаемые формулы XLSX заменяются вычисленными результатами"
  );

  const workbookPath = path.resolve(
    "data/common/xlsx/bar-xlsx-formulas.xlsx"
  );
  await access(workbookPath);
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-formulas-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-formulas-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = {
    scenarioId: "bar.transition.data-link.formulas",
    workbookPath,
    sheet: SHEET,
    range: RANGE
  };
  let status: "passed" | "failed" = "failed";
  let failure: string | undefined;

  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);

    const imported = await slider.importBarDataLinkFromXlsx(
      workbookPath, SHEET, RANGE
    );
    Object.assign(evidence, { imported });
    assertCachedValues(imported.cells, "source parser");
    const runtimeCells = await slider.readBarSpreadsheetCells();
    Object.assign(evidence, { runtimeCells });
    assertCachedValues(runtimeCells, "runtime after import");
    const runtimeFormulaBars = await readFormulaBars(slider);
    assertFormulaBarContract(runtimeFormulaBars, "runtime after import");

    await slider.saveChart();
    await slider.savePresentation();
    await slider.openExistingChart();
    const reopenedCells = await slider.readBarSpreadsheetCells();
    assertCachedValues(reopenedCells, "save/reopen OLE");
    const reopenedFormulaBars = await readFormulaBars(slider);
    assertFormulaBarContract(reopenedFormulaBars, "save/reopen OLE");
    await slider.saveChart();

    await session.close({ save: false });
    session = undefined;
    await wait(1_000);
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const restartedCells = await slider.readBarSpreadsheetCells();
    assertCachedValues(restartedCells, "full R7 restart");
    const restartedFormulaBars = await readFormulaBars(slider);
    assertFormulaBarContract(restartedFormulaBars, "full R7 restart");
    await slider.saveChart();

    Object.assign(evidence, {
      runtimeCells,
      runtimeFormulaBars,
      reopenedCells,
      reopenedFormulaBars,
      restartedCells,
      restartedFormulaBars,
      processRestartChecked: true,
      unsupportedFormulaFallbackChecked: true
    });
    status = "passed";
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
    status = "failed";
    throw error;
  } finally {
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: USER_CHART_NAME,
      status,
      presentationPath,
      failure,
      evidence: [evidence]
    }, null, 2)}\n`, "utf8");
    await session?.close({ save: false });
  }
});

function assertCachedValues(
  cells: BarXlsxCellState[],
  stage: string
): void {
  for (const [address, expected] of SUPPORTED) {
    const actual = cell(cells, address);
    expect(Number(actual.value), `${stage}: ${address} value`).toBeCloseTo(
      expected.value, 10
    );
  }

  const fallback = cell(cells, UNSUPPORTED.address);
  expect(Number(fallback.value), `${stage}: unsupported cached value`)
    .toBeCloseTo(UNSUPPORTED.value, 10);
}

function assertFormulaBarContract(
  states: Record<string, BarFormulaBarState>,
  stage: string
): void {
  for (const [address, expected] of SUPPORTED) {
    const actual = states[address]!;
    const formulaAssertion = ["100percent", "groupedBar"].includes(CHART_TYPE) ?
      expect.soft(
        normalizeFormula(actual.formulaBar),
        `${stage}: ${address} formula bar`
      ) :
      expect(
        normalizeFormula(actual.formulaBar),
        `${stage}: ${address} formula bar`
      );
    formulaAssertion.toBe(normalizeFormula(expected.formula));
    expect(Number(actual.calculatedValue), `${stage}: ${address} calculated value`)
      .toBeCloseTo(expected.value, 10);
  }
  const fallback = states[UNSUPPORTED.address]!;
  expect(
    fallback.formulaBar.startsWith("="),
    `${stage}: unsupported formula должна быть cached-значением`
  ).toBe(false);
  expect(Number(fallback.formulaBar.replace(",", ".")))
    .toBeCloseTo(UNSUPPORTED.value, 8);
}

async function readFormulaBars(
  slider: SliderDiagramDriver
): Promise<Record<string, BarFormulaBarState>> {
  const result: Record<string, BarFormulaBarState> = {};
  for (const address of [...SUPPORTED.keys(), UNSUPPORTED.address]) {
    const { row, column } = decodeCell(address);
    result[address] = await slider.readBarFormulaBar(row - 1, column - 1);
  }
  return result;
}

function normalizeFormula(formula: string | undefined): string | undefined {
  if (!formula) return undefined;
  const withEquals = formula.startsWith("=") ? formula : `=${formula}`;
  return withEquals.replace(/\s+/g, "").toUpperCase();
}

function cell(cells: BarXlsxCellState[], address: string): BarXlsxCellState {
  const { row, column } = decodeCell(address);
  const result = cells.find(item => item.row === row && item.column === column);
  expect(result, `ячейка ${address} не найдена`).toBeDefined();
  return result!;
}

function decodeCell(address: string): { row: number; column: number } {
  const match = /^([A-Z]+)([1-9][0-9]*)$/.exec(address);
  if (!match) throw new Error(`некорректный адрес ${address}`);
  let column = 0;
  for (const char of match[1]!) {
    column = column * 26 + char.charCodeAt(0) - 64;
  }
  const row = Number(match[2]);
  return { row, column };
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
