import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { strFromU8, strToU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";

test("Гистограмма с накоплением: нестандартный формат даты из XLSX сохраняется", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options(); test.skip(!options.enabled, "проверка Р‑7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const workbookPath = path.join(options.artifactRoot, `bar-custom-date-source-${runId}.xlsx`);
  const presentationPath = path.join(options.artifactRoot, `bar-custom-date-${runId}.pptx`);
  const manifestPath = path.join(options.artifactRoot, `bar-custom-date-${runId}.json`);
  await createCustomDateWorkbook(workbookPath);
  await createBlankPresentation(presentationPath);
  let session: R7Session | undefined;
  const observations: unknown[] = [];
  let status = "failed";
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    const imported = await driver.importBarDataLinkFromXlsx(workbookPath, "Лист1", "B1:F4");
    const dateCells = imported.cells.filter(cell => cell.row >= 2 && cell.column >= 3 && cell.column <= 6);
    const custom = dateCells.find(cell => cell.row === 2 && cell.column === 3);
    if (custom?.format !== "mm-dd-yy") {
      test.fail(true, `BUG-R7-BAR-037: формат даты mm-dd-yy нормализован в ${custom?.format ?? "отсутствует"}`);
    }
    expect(custom?.format).toBe("mm-dd-yy");
    expect(typeof custom?.value).toBe("number");
    observations.push({ stage: "import", custom, dateCells, links: imported.links });
    await driver.saveChart(); await driver.savePresentation();
    await expect.poll(async () => (await inspectSliderShapes(presentationPath)).length).toBe(1);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000); driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openExistingChart();
    const reopened = await driver.readBarSpreadsheetCells();
    const reopenedCustom = reopened.find(cell => cell.row === 2 && cell.column === 3);
    observations.push({ stage: "restart", custom: reopenedCustom });
    expect(reopenedCustom?.format).toBe("mm-dd-yy");
    expect(typeof reopenedCustom?.value).toBe("number");
    status = "passed";
  } finally {
    await session?.close({ save: false }).catch(() => undefined);
    try { await writeFile(manifestPath, `${JSON.stringify({ status, workbookPath, presentationPath, observations }, null, 2)}\n`, "utf8"); } catch { /* best effort */ }
  }
});

function wait(ms: number): Promise<void> { return new Promise(resolve => setTimeout(resolve, ms)); }

async function createCustomDateWorkbook(filePath: string): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Лист1");
  sheet.getCell("B1").value = "Категория";
  sheet.getCell("C1").value = "Дата";
  sheet.getCell("D1").value = "Дата 2";
  sheet.getCell("B2").value = "Строка 1";
  sheet.getCell("C2").value = new Date(Date.UTC(2023, 7, 2));
  sheet.getCell("D2").value = new Date(Date.UTC(2023, 7, 7));
  sheet.getCell("B3").value = "Строка 2";
  sheet.getCell("C3").value = new Date(Date.UTC(2023, 7, 12));
  sheet.getCell("D3").value = new Date(Date.UTC(2023, 7, 18));
  for (const address of ["C2", "D2", "C3", "D3"]) sheet.getCell(address).numFmt = "mm-dd-yy";
  await workbook.xlsx.writeFile(filePath);
  // ExcelJS сворачивает этот код во встроенный формат 14. Задаём настоящий
  // пользовательский numFmt, чтобы проверять контракт сохранения custom format.
  const entries = (await unzipArchive(await readFile(filePath)));
  let styles = strFromU8(entries["xl/styles.xml"]!);
  expect(styles).not.toContain('numFmtId="164"');
  expect(styles).toContain('numFmtId="14"');
  const formats = '<numFmts count="1"><numFmt numFmtId="164" formatCode="mm-dd-yy"/></numFmts>';
  styles = /<numFmts[^>]*\/>/.test(styles)
    ? styles.replace(/<numFmts[^>]*\/>/, formats)
    : styles.replace(/(<styleSheet[^>]*>)/, '$1' + formats);
  styles = styles.replace(/numFmtId="14"/g, 'numFmtId="164"');
  expect(styles).toContain('formatCode="mm-dd-yy"');
  entries["xl/styles.xml"] = strToU8(styles);
  await writeFile(filePath, (await zipArchive(entries)));
}
