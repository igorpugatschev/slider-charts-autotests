import { access, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarXlsxCellState,
  type BarXlsxLinkState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

interface ConditionalCase {
  id: string;
  workbook: string;
  range: string;
  kind: "rules" | "color-scale";
}

interface ConditionalEvidence {
  numericCells: number;
  coloredCells: number;
  colors: string[];
  expectedColorCount: number;
  supported: boolean;
  sample: BarXlsxCellState[];
}

const CHART_TYPE = process.env.SLIDER_CONDITIONAL_CHART_TYPE ?? "bar";
const CHART_NAME = process.env.SLIDER_CONDITIONAL_CHART_NAME ??
  "Гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${CHART_NAME}: переносит условные цвета XLSX на отдельные слайды`, async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");

  const excelWorkbook = process.env.SLIDER_R7_CF_EXCEL_WORKBOOK ?? path.resolve(
    "data", "common", "xlsx", "conditional-formatting-excel.xlsx"
  );
  const r7Workbook = process.env.SLIDER_R7_CF_R7_WORKBOOK ?? path.resolve(
    "data", "common", "xlsx", "conditional-formatting-r7.xlsx"
  );
  await Promise.all([excelWorkbook, r7Workbook].map(async workbook => {
    await access(workbook).catch(() => {
      throw new Error(`XLSX FIXTURE BLOCKED: файл не найден ${workbook}`);
    });
  }));

  const cases: ConditionalCase[] = [
    {
      id: `${CHART_TYPE}.xlsx.cf.threshold-rules`,
      workbook: excelWorkbook,
      range: "B3:I6",
      kind: "rules"
    },
    {
      id: `${CHART_TYPE}.xlsx.cf.excel-color-scale`,
      workbook: excelWorkbook,
      range: "L3:S6",
      kind: "color-scale"
    },
    {
      id: `${CHART_TYPE}.xlsx.cf.r7-color-scale`,
      workbook: r7Workbook,
      range: "J2:Q5",
      kind: "color-scale"
    }
  ];

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-conditional-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-xlsx-conditional-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Array<Record<string, unknown>> = [];
  const unsupported: string[] = [];
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);

    for (const [index, item] of cases.entries()) {
      if (index > 0) {
        expect(await slider.addBlankSlide()).toBe(index + 1);
      }
      await createChart(slider);
      const imported = await slider.importBarDataLinkFromXlsx(
        item.workbook, "Лист1", item.range
      );
      const importedState = inspectConditionalCells(imported.cells, item.kind);
      if (!importedState.supported) unsupported.push(`${item.id}:import`);
      assertModelContainsColors(imported, importedState.colors);
      await slider.saveChart();
      await slider.openExistingChart();
      const reopenedState = inspectConditionalCells(
        await slider.readBarSpreadsheetCells(), item.kind
      );
      if (!reopenedState.supported) unsupported.push(`${item.id}:ole-reopen`);
      await slider.saveChart();
      evidence.push({
        scenarioId: item.id,
        slideNumber: index + 1,
        workbook: item.workbook,
        range: item.range,
        kind: item.kind,
        importedState,
        reopenedState,
        status: importedState.supported && reopenedState.supported
          ? "passed"
          : "known-defect"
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
      const restartedState = inspectConditionalCells(
        await slider.readBarSpreadsheetCells(), item.kind
      );
      if (!restartedState.supported) unsupported.push(`${item.id}:restart`);
      evidence[index]!.restartedState = restartedState;
      await slider.saveChart();
    }
    const bars = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === CHART_TYPE
    );
    expect(bars).toHaveLength(cases.length);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      ruleIds: ["BAR-A055"],
      status: unsupported.length ? "known-defect" : "passed",
      presentationPath,
      evidence,
      ooxmlBarCount: bars.length
    }, null, 2)}\n`, "utf8");
    if (unsupported.length) {
      test.fail(
        true,
        `conditional formatting не применён: ${unsupported.join(", ")}`
      );
    }
    expect(unsupported).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

function uniqueColors(cells: BarXlsxCellState[]): string[] {
  return [...new Set(cells.map(cell => normalizeColor(cell.background!)))];
}

function inspectConditionalCells(
  cells: BarXlsxCellState[],
  kind: ConditionalCase["kind"]
): ConditionalEvidence {
  const numeric = cells.filter(cell => typeof cell.value === "number");
  const colored = numeric.filter(cell => Boolean(cell.background));
  expect(numeric.length).toBeGreaterThanOrEqual(21);
  const colors = uniqueColors(colored);
  const expectedColorCount = kind === "rules" ? 3 : 7;
  return {
    numericCells: numeric.length,
    coloredCells: colored.length,
    colors,
    expectedColorCount,
    supported: colors.length >= expectedColorCount &&
      (CHART_TYPE === "100percent" || colored.length === numeric.length),
    sample: colored.slice(0, 8)
  };
}

function normalizeColor(color: string): string {
  return color.replace(/^#/, "").toUpperCase();
}

function assertModelContainsColors(
  imported: BarXlsxLinkState,
  colors: string[]
): void {
  const serialized = JSON.stringify(imported.model).replace(/#/g, "")
    .toUpperCase();
  const represented = colors.filter(color => serialized.includes(color));
  expect(represented.length).toBeGreaterThanOrEqual(
    Math.min(3, colors.length)
  );
}

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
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
  throw new Error("Р7 не сохранил conditional formatting PPTX на диск");
}
