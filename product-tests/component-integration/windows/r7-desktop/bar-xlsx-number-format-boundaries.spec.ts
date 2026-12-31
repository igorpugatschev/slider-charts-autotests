import { access, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  inspectBarXlsxCells,
  type BarXlsxExpectedCell
} from "../../../../src/scenarios/bar/bar-xlsx-cell-oracle.js";
import {
  SliderDiagramDriver,
  type BarXlsxCellState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

interface BoundaryCase {
  id: string;
  sheet: string;
  formats: string[];
  expectedValue: (cell: BarXlsxCellState) => BarXlsxCellState["value"];
  expectedFormat: (cell: BarXlsxCellState) => string;
  expectedDisplay: (cell: BarXlsxCellState) => boolean;
  expectedType: (cell: BarXlsxCellState) => string;
}

const RANGE = "A1:D4";
const ACCOUNTING =
  '_("$"* #,##0.00_);_("$"* (#,##0.00);_("$"* "-"??_);_(@_)';
const FOUR_SECTION = '0.00;[Red](0.00);"-";"TXT:"@';
const CASES: BoundaryCase[] = [
  homogeneous("decimal-3", "Decimal3", "#,##0.000", 1234.5678,
    /1(?:[ ,.]?)234[.,]568/),
  homogeneous("accounting", "Accounting", ACCOUNTING, 1234.5,
    /\$\s*1(?:[ ,.]?)234[.,]50/),
  homogeneous("fraction", "Fraction", "# ?/?", 1.25, /1\s+1\/4/),
  homogeneous(
    "negative-parentheses", "NegativeParen",
    "#,##0.00;[Red](#,##0.00)", -1234.5,
    /\(1(?:[ ,.]?)234[.,]50\)/
  ),
  {
    id: "four-section-text",
    sheet: "TextSection",
    formats: [FOUR_SECTION],
    expectedValue: cell => [
      [12.5, -12.5, 0],
      ["abc", 7.25, -7.25],
      [3.5, "xyz", 0]
    ][cell.row - 2]![cell.column - 2]!,
    expectedFormat: cell => typeof cell.value === "string" ?
      "General" : FOUR_SECTION,
    expectedDisplay: cell => {
      if (typeof cell.value === "string") {
        return /^TXT:(?:abc|xyz)$/.test(cell.display);
      }
      if (cell.value === 0) return cell.display === "-";
      if (typeof cell.value === "number" && cell.value < 0) {
        return /^\([0-9]+[.,][0-9]{2}\)$/.test(cell.display);
      }
      return /^[0-9]+[.,][0-9]{2}$/.test(cell.display);
    },
    expectedType: cell => typeof cell.value === "string" ? "s" : "n"
  },
  {
    id: "mixed-precision",
    sheet: "MixedPrecision",
    formats: ["#,##0", "#,##0.0", "#,##0.000"],
    expectedValue: cell => [1234.5678, -98.7654, 0][cell.row - 2]!,
    expectedFormat: cell => ["#,##0", "#,##0.0", "#,##0.000"][
      cell.column - 2
    ]!,
    expectedDisplay: cell => {
      if (cell.column === 2) return /^-?(?:1[ ,.]?235|99|0)$/.test(
        cell.display
      );
      if (cell.column === 3) return /^-?[0-9 ,]+[.,][0-9]$/.test(cell.display);
      return /^-?[0-9 ,]+[.,][0-9]{3}$/.test(cell.display);
    },
    expectedType: () => "n"
  }
];

test("bar: сохраняет граничные Excel formats после restart", async () => {
  test.setTimeout(600_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");
  const workbookPath = process.env.SLIDER_R7_FORMAT_BOUNDARY_WORKBOOK ??
    path.resolve("data/common/xlsx/bar-number-format-boundaries.xlsx");
  await access(workbookPath).catch(() => {
    throw new Error(`XLSX FIXTURE BLOCKED: файл не найден ${workbookPath}`);
  });

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-xlsx-format-boundaries-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-xlsx-format-boundaries-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const unsupported = new Set<string>();
  const evidence: Array<Record<string, unknown>> = [];
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    for (const [index, item] of CASES.entries()) {
      if (index > 0) expect(await slider.addBlankSlide()).toBe(index + 1);
      await createBar(slider);
      const imported = await slider.importBarDataLinkFromXlsx(
        workbookPath, item.sheet, RANGE
      );
      const sourceParser = inspectCase(imported.cells, item);
      const modelFormats = inspectModelFormats(imported.model, item.formats);
      await slider.saveChart();
      await slider.openExistingChart();
      const editorAfterOleReopen = await waitForEditorCase(slider, item);
      if (!editorAfterOleReopen.supported) {
        unsupported.add(`${item.id}:ole-reopen`);
      }
      await slider.saveChart();
      evidence.push({
        scenarioId: `bar.xlsx.number-format.boundary.${item.id}`,
        slideNumber: index + 1,
        sheet: item.sheet,
        sourceParser,
        editorAfterOleReopen,
        importedModel: modelFormats
      });
    }

    const mtime = (await stat(presentationPath)).mtimeMs;
    await slider.savePresentation();
    await waitForFileChange(presentationPath, mtime);
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    for (const [index, item] of CASES.entries()) {
      await slider.goToSlide(index + 1);
      await slider.openSliderTab();
      await slider.openExistingChart();
      const reopened = await waitForEditorCase(slider, item);
      if (!reopened.supported) unsupported.add(`${item.id}:reopen`);
      evidence[index]!.reopenedAfterProcessRestart = reopened;
      await slider.saveChart();
    }
    await slider.savePresentation();
    await wait(1_000);

    const bars = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === "bar"
    );
    expect(bars).toHaveLength(CASES.length);
    for (const [index, item] of CASES.entries()) {
      const shape = bars.find(bar => bar.slideNumber === index + 1);
      expect(shape, `OLE не найден на слайде ${index + 1}`).toBeDefined();
      const ooxml = inspectModelFormats(
        shape!.model as Record<string, unknown>, item.formats
      );
      evidence[index]!.ooxmlModel = ooxml;
    }

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      status: unsupported.size ? "known-defect" : "passed",
      presentationPath,
      workbookPath,
      slides: CASES.length,
      unsupported: [...unsupported],
      evidence
    }, null, 2)}\n`, "utf8");
    if (unsupported.size) {
      test.fail(true, `редактор данных не сохранил boundary formats: ${[
        ...unsupported
      ].join(", ")}`);
    }
    expect([...unsupported]).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

function homogeneous(
  id: string,
  sheet: string,
  format: string,
  value: number,
  display: RegExp
): BoundaryCase {
  return {
    id,
    sheet,
    formats: [format],
    expectedValue: () => value,
    expectedFormat: () => format,
    expectedDisplay: cell => display.test(cell.display),
    expectedType: () => "n"
  };
}

function inspectCase(
  cells: BarXlsxCellState[],
  item: BoundaryCase
): Record<string, unknown> & { supported: boolean } {
  const data = cells.filter(cell =>
    cell.row >= 2 && cell.row <= 4 && cell.column >= 2 && cell.column <= 4
  );
  const expected = data.map(cell => ({
    row: cell.row,
    column: cell.column,
    value: item.expectedValue(cell),
    display: cell.display,
    format: item.expectedFormat(cell),
    type: item.expectedType(cell)
  } satisfies BarXlsxExpectedCell));
  const oracle = inspectBarXlsxCells(data, expected);
  const displayMatches = data.every(item.expectedDisplay);
  return {
    ...oracle,
    supported: data.length === 9 && oracle.supported && displayMatches,
    displayMatches,
    cells: data
  };
}

function inspectModelFormats(
  model: Record<string, unknown>,
  expected: string[]
): { supported: boolean; expected: string[]; actual: unknown[][] } {
  const typed = model as {
    contexts?: { numberFormats?: { formats?: unknown[][] } };
  };
  const actual = typed.contexts?.numberFormats?.formats ?? [];
  return {
    supported: expected.every(format => actual.some(row =>
      Array.isArray(row) && row.includes(format)
    )),
    expected,
    actual
  };
}

async function waitForEditorCase(
  slider: SliderDiagramDriver,
  item: BoundaryCase
): Promise<ReturnType<typeof inspectCase>> {
  const deadline = Date.now() + 3_000;
  let result = inspectCase(await slider.readBarSpreadsheetCells(), item);
  while (!result.supported && Date.now() < deadline) {
    await wait(200);
    result = inspectCase(await slider.readBarSpreadsheetCells(), item);
  }
  return result;
}

async function createBar(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.createChart();
}

function wait(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs));
}

async function waitForFileChange(
  filePath: string,
  previousMtime: number
): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(filePath)).mtimeMs > previousMtime) return;
    await wait(250);
  }
  throw new Error("Р7 не сохранил boundary XLSX-презентацию на диск");
}
