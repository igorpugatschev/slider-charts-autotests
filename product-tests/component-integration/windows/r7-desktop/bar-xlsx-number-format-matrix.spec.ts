import { randomUUID } from "node:crypto";
import { access, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  buildNumberFormatEvidenceBinding,
  inspectNumberFormatPhase,
  NUMBER_FORMAT_CASE_OBLIGATIONS,
  type NumberFormatDeclaredIdentity,
  type NumberFormatCaseObligation,
} from "../../../../src/scenarios/bar/number-format-traceability.js";
import {
  SliderDiagramDriver,
  type BarXlsxCellState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

type NumberFormatCase = NumberFormatCaseObligation & {
  id: string;
};

const RANGE = "A1:D4";
const CHART_TYPE = process.env.SLIDER_XLSX_CHART_TYPE?.trim() || "bar";
const USER_CHART_NAME = process.env.SLIDER_XLSX_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;
const CASES: NumberFormatCase[] = NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => ({
  ...item,
  id: item.caseId
}));

test(`${USER_CHART_NAME}: сохраняет матрицу форматов Excel после перезапуска`, async () => {
  test.setTimeout(900_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");

  const workbookPath = process.env.SLIDER_R7_FORMAT_MATRIX_WORKBOOK ??
    path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx");
  const cases = selectCases(process.env.SLIDER_R7_FORMAT_MATRIX_CASES);
  await access(workbookPath).catch(() => {
    throw new Error(`XLSX FIXTURE BLOCKED: файл не найден ${workbookPath}`);
  });
  await mkdir(options.artifactRoot, { recursive: true });
  const startedAt = new Date().toISOString();
  const runId = randomUUID();
  const artifactId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-format-matrix-${artifactId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-format-matrix-${artifactId}.json`
  );
  const declaredIdentity = readDeclaredIdentity();
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Array<Record<string, unknown>> = [];
  const unsupported = new Set<string>();
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);

    for (const [index, item] of cases.entries()) {
      if (index > 0) expect(await slider.addBlankSlide()).toBe(index + 1);
      await createChart(slider);
      const imported = await new XlsxPreviewDriver(session.cdp).importFile(
        workbookPath, item.sheet, RANGE
      );
      const editorAfterImport = inspectFormatCase(
        imported.cells, item, runId, presentationPath, declaredIdentity.payloadSha256
      );
      if (!editorAfterImport.supported) unsupported.add(`${item.id}:import`);
      const importedModelFormat = modelContainsFormat(
        imported.model, item.format
      );
      await slider.saveChart();
      await slider.openExistingChart();
      await new XlsxPreviewDriver(session.cdp).openDataEditor();
      const editorAfterOleReopen = await waitForEditorFormatCase(
        slider, item, runId, presentationPath, declaredIdentity.payloadSha256
      );
      const formulaBarAfterOleReopen = await slider.readBarFormulaBar(1, 1);
      expect(
        formulaBarMatchesCase(formulaBarAfterOleReopen, item),
        JSON.stringify({ item: item.id, formulaBarAfterOleReopen })
      ).toBe(true);
      if (!editorAfterOleReopen.supported) {
        unsupported.add(`${item.id}:ole-reopen`);
      }
      await slider.saveChart();
      evidence.push({
        scenarioId: `${CHART_TYPE}.xlsx.number-format.${item.id}`,
        caseId: item.id,
        slideNumber: index + 1,
        sheet: item.sheet,
        range: RANGE,
        expectedFormat: item.format,
        runId,
        documentId: presentationPath,
        ...(declaredIdentity.payloadSha256 === undefined ? {} : {
          payloadSha256: declaredIdentity.payloadSha256
        }),
        observedAt: new Date().toISOString(),
        editorAfterImport,
        editorAfterOleReopen,
        formulaBarAfterOleReopen,
        importedModelFormat
      });
    }

    const previousMtime = (await stat(presentationPath)).mtimeMs;
    await slider.savePresentation();
    await waitForFileChange(presentationPath, previousMtime);
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    for (const [index, item] of cases.entries()) {
      await slider.goToSlide(index + 1);
      await slider.openSliderTab();
      await slider.openExistingChart();
      await new XlsxPreviewDriver(session.cdp).openDataEditor();
      const reopened = await waitForEditorFormatCase(
        slider, item, runId, presentationPath, declaredIdentity.payloadSha256
      );
      const formulaBarAfterProcessRestart = await slider.readBarFormulaBar(1, 1);
      expect(
        formulaBarMatchesCase(formulaBarAfterProcessRestart, item),
        JSON.stringify({ item: item.id, formulaBarAfterProcessRestart })
      ).toBe(true);
      if (!reopened.supported) unsupported.add(`${item.id}:reopen`);
      await slider.saveChart();
      evidence[index]!.reopenedAfterProcessRestart = reopened;
      evidence[index]!.formulaBarAfterProcessRestart =
        formulaBarAfterProcessRestart;
    }
    await slider.savePresentation();
    await wait(1_000);

    const bars = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === CHART_TYPE
    );
    expect(bars).toHaveLength(cases.length);
    for (const [index, item] of cases.entries()) {
      const ooxmlModelFormat = modelContainsFormat(
        bars[index]!.model as Record<string, unknown>, item.format
      );
      evidence[index]!.ooxmlModelFormat = ooxmlModelFormat;
    }
    const completedAt = new Date().toISOString();
    const binding = buildNumberFormatEvidenceBinding(declaredIdentity, {
      runId, documentId: presentationPath, startedAt, completedAt
    });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      status: unsupported.size ? "failed" : "passed",
      presentationPath,
      workbookPath,
      slides: cases.length,
      selectedCases: cases.map(item => item.id),
      importRoute: "product-preview-and-merge-buttons",
      fileDialogAutomated: false,
      rangeSelection: "spreadsheet-api",
      sheetSelection: "spreadsheet-api",
      unsupported: [...unsupported],
      ...(binding === undefined ? {} : { binding }),
      evidence
    }, null, 2)}\n`, "utf8");
    // Новое расхождение не становится известным дефектом по факту падения.
    expect([...unsupported]).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

function selectCases(filter: string | undefined): NumberFormatCase[] {
  if (!filter) return CASES;
  const requested = filter.split(",").map(value => value.trim()).filter(Boolean);
  const unknown = requested.filter(id => !CASES.some(item => item.id === id));
  if (unknown.length > 0) {
    throw new Error(`неизвестные format matrix cases: ${unknown.join(", ")}`);
  }
  return CASES.filter(item => requested.includes(item.id));
}

function inspectFormatCase(
  cells: BarXlsxCellState[],
  item: NumberFormatCase,
  runId: string,
  documentId: string,
  payloadSha256: string | undefined
): Record<string, unknown> & { supported: boolean } {
  const dataCells = cells.filter(cell =>
    cell.row >= 2 && cell.row <= 4 && cell.column >= 2 && cell.column <= 4
  );
  const populated = dataCells.filter(cell =>
    cell.value !== null && cell.value !== undefined && cell.value !== ""
  );
  const oracle = inspectNumberFormatPhase(dataCells, item);
  return {
    ...oracle,
    cells: dataCells,
    runId,
    documentId,
    ...(payloadSha256 === undefined ? {} : { payloadSha256 }),
    observedAt: new Date().toISOString(),
    populatedCells: populated.length,
    formats: [...new Set(populated.map(cell => cell.format))],
    displays: [...new Set(populated.map(cell => cell.display))],
    blankPreserved: oracle.blankPreserved
  };
}

async function waitForEditorFormatCase(
  slider: SliderDiagramDriver,
  item: NumberFormatCase,
  runId: string,
  documentId: string,
  payloadSha256: string | undefined
): Promise<ReturnType<typeof inspectFormatCase>> {
  const deadline = Date.now() + 3_000;
  let result = inspectFormatCase(
    await slider.readBarSpreadsheetCells(), item, runId, documentId, payloadSha256
  );
  while (!result.supported && Date.now() < deadline) {
    await wait(200);
    result = inspectFormatCase(
      await slider.readBarSpreadsheetCells(), item, runId, documentId, payloadSha256
    );
  }
  return result;
}

function readDeclaredIdentity(): NumberFormatDeclaredIdentity {
  return {
    scenarioId: optionalEnvironment('SLIDER_NUMBER_FORMAT_SCENARIO_ID'),
    variantId: optionalEnvironment('SLIDER_NUMBER_FORMAT_VARIANT_ID'),
    profileId: optionalEnvironment('SLIDER_NUMBER_FORMAT_PROFILE_ID'),
    manifestRevision: optionalEnvironment('SLIDER_NUMBER_FORMAT_MANIFEST_REVISION'),
    payloadSha256: optionalEnvironment('SLIDER_NUMBER_FORMAT_PAYLOAD_SHA256')
  };
}

function optionalEnvironment(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function modelContainsFormat(
  model: Record<string, unknown>,
  format: string
): boolean {
  const typed = model as {
    contexts?: { numberFormats?: { formats?: unknown[][] } };
  };
  const formats = typed.contexts?.numberFormats?.formats;
  if (format === "General" && formats === undefined) return true;
  return formats?.some(row => Array.isArray(row) && row.includes(format)) ===
    true;
}

function formulaBarMatchesCase(
  state: { calculatedValue: unknown; formulaBar: string },
  item: NumberFormatCase
): boolean {
  if (item.blankCell?.row === 2 && item.blankCell.column === 2) {
    return state.calculatedValue === null && state.formulaBar === "";
  }
  return state.calculatedValue !== null && state.formulaBar.length > 0;
}

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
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
  throw new Error("Р7 не сохранил презентацию матрицы XLSX на диск");
}
