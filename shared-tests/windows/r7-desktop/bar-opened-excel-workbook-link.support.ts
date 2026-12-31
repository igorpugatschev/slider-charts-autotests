import { expect } from "@playwright/test";
import { inspectSliderShapes } from "../../../src/ooxml/pptx-inspector.js";
import { CdpClient } from "../../../src/r7/cdp/cdp-client.js";
import type { CdpTarget } from "../../../src/r7/cdp/cdp-targets.js";
import type { SliderDiagramDriver} from "../../../src/r7/slider/slider-diagram-driver.js";
import { type BarXlsxCellState } from "../../../src/r7/slider/slider-diagram-driver.js";


export const CHART_TYPE = process.env.SLIDER_OPENED_WORKBOOK_CHART_TYPE?.trim() ||
  "bar";

export const USER_CHART_NAME = process.env.SLIDER_OPENED_WORKBOOK_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");

export const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

export const SOURCE_SHEETS = process.env.SLIDER_R7_OPENED_WORKBOOK_SHEET
  ? [process.env.SLIDER_R7_OPENED_WORKBOOK_SHEET]
  : process.env.SLIDER_R7_OPENED_WORKBOOK ? ["General"] : ["General", "Decimal2", "Percent2", "Currency", "Date", "Time"];

export const EXPECTED_B2: Record<string, { value: number; display: string }> = {
  Decimal2: { value: 1234.567, display: "1234,57" },
  Percent2: { value: 0.12345, display: "12,35%" },
  Currency: { value: 1234.5, display: "$1234,50" },
  Date: { value: 46247, display: "2026-08-13" },
  Time: { value: 0.5242592593, display: "12:34:56" }
};


export async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
}


export function userCells(cells: BarXlsxCellState[]): Array<Record<string, unknown>> {
  return cells.filter(item => item.value !== null && item.value !== "").map(item => ({
    row: item.row, column: item.column, value: item.value,
    display: item.display, format: item.format
  }));
}


export interface SpreadsheetSelectionEvidence {
  targetTitle: string;
  editorAvailable: boolean;
  worksheetAvailable: boolean;
  selectedRangeBefore: string | null;
  selectedRangeAfter: string | null;
}


export async function prepareSpreadsheetSelection(
  port: number,
  rangeName: string,
  sheetName: string
): Promise<SpreadsheetSelectionEvidence> {
  const deadline = Date.now() + 30_000;
  let lastError = "Spreadsheet CDP target не найден";
  while (Date.now() < deadline) {
    const response = await fetch(`http://127.0.0.1:${port}/json`);
    expect(response.ok).toBe(true);
    const targets = await response.json() as CdpTarget[];
    const target = targets.find(item => item.type === "page" &&
      item.url.includes("doctype=spreadsheet") && item.webSocketDebuggerUrl);
    if (!target?.webSocketDebuggerUrl) {
      await wait(750);
      continue;
    }
    const cdp = await CdpClient.connect(target.webSocketDebuggerUrl);
    try {
      return await cdp.evaluate<SpreadsheetSelectionEvidence>(`(async () => {
      const frameEditor = document.querySelector('iframe[name="frameEditor"]');
      const editorWindow = frameEditor?.contentWindow;
      const editor = editorWindow?.Asc?.editor ?? editorWindow?.editor;
      const sheetIndex = Array.from({length:editor?.asc_getWorksheetsCount?.() ?? 0},
        (_,index)=>index).find(index=>editor.asc_getWorksheetName(index)===${JSON.stringify(sheetName)});
      if(sheetIndex===undefined)throw new Error("Лист источника не найден");
      editor.asc_showWorksheet(sheetIndex);
      const worksheet = editor?.wb?.getWorksheet?.();
      if (!editor?.wb || !worksheet?.model) {
        throw new Error("редактор открытой XLSX-книги не готов");
      }
      const selectedRangeBefore = worksheet.getSelectedRange?.()?.getName?.()
        ?? null;
      const range = worksheet.model.getRange2(${JSON.stringify(rangeName)});
      if (!range?.getBBox0) {
        throw new Error("диапазон открытой XLSX-книги не найден");
      }
      editor.wb._onSetSelection(range.getBBox0());
      await new Promise(resolve => setTimeout(resolve, 1200));
      return {
        targetTitle: document.title,
        editorAvailable: Boolean(editor),
        worksheetAvailable: Boolean(worksheet),
        selectedRangeBefore,
        selectedRangeAfter: worksheet.getSelectedRange?.()?.getName?.() ?? null
      };
      })()`);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    } finally {
      await cdp.close();
    }
    await wait(750);
  }
  throw new Error(`XLSX-редактор не готов за 30 секунд: ${lastError}`);
}


export function wait(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs));
}


export async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shape = (await inspectSliderShapes(filePath)).find(item =>
        item.storage === "ole" && item.chartType === CHART_TYPE
      );
      if (shape) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил диаграмму ${USER_CHART_NAME}`);
}
