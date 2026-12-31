import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";

test("Гистограмма с накоплением: начальные пустые строки и столбцы сохраняют диапазон", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р‑7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const workbookPath = path.join(options.artifactRoot, `bar-leading-empty-${runId}.xlsx`);
  const presentationPath = path.join(options.artifactRoot, `bar-leading-empty-${runId}.pptx`);
  const manifestPath = path.join(options.artifactRoot, `bar-leading-empty-${runId}.json`);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Начальные пустоты");
  sheet.getCell("B2").value = "Категория 1";
  sheet.getCell("C2").value = "Метка 1";
  sheet.getCell("D2").value = "Метка 2";
  sheet.getCell("B3").value = "Категория 2";
  sheet.getCell("C3").value = 11.25;
  sheet.getCell("D3").value = 12.5;
  sheet.getCell("B4").value = "Категория 3";
  sheet.getCell("C4").value = 21.25;
  sheet.getCell("D4").value = 22.5;
  for (const row of [3, 4]) for (const column of [3, 4]) {
    sheet.getCell(row, column).numFmt = "#,##0.00";
  }
  await workbook.xlsx.writeFile(workbookPath);
  await createBlankPresentation(presentationPath);
  let session: R7Session | undefined;
  const observations: unknown[] = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    const imported = await driver.importBarDataLinkFromXlsx(workbookPath, "Начальные пустоты", "A1:E5");
    const values = imported.cells.filter(cell => cell.row >= 2 && cell.row <= 4 && cell.column >= 2 && cell.column <= 4);
    expect(values.find(cell => cell.row === 3 && cell.column === 3)?.value).toBe(11.25);
    expect(values.find(cell => cell.row === 4 && cell.column === 4)?.value).toBe(22.5);
    expect(imported.links[0]).toMatchObject({ sheet: "Начальные пустоты", range: "A1:E5" });
    observations.push({ stage: "import", cells: values, links: imported.links });
    await driver.saveChart(); await driver.savePresentation();
    await expect.poll(async () => (await inspectSliderShapes(presentationPath)).length).toBe(1);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openExistingChart();
    const reopened = await driver.readBarSpreadsheetCells();
    const reopenedValues = reopened.filter(cell => cell.row >= 3 && cell.row <= 4 && cell.column >= 3 && cell.column <= 4);
    const leadingEmptyFailure = reopened.find(cell => cell.row === 3 && cell.column === 3)?.value !== 11.25 ||
      reopened.find(cell => cell.row === 4 && cell.column === 4)?.value !== 22.5;
    if (leadingEmptyFailure) test.fail(true, "BUG-R7-BAR-036: после перезапуска числовые значения диапазона с начальными пустотами восстановлены как текст");
    expect(reopened.find(cell => cell.row === 3 && cell.column === 3)?.value).toBe(11.25);
    expect(reopened.find(cell => cell.row === 4 && cell.column === 4)?.value).toBe(22.5);
    observations.push({ stage: "restart", cells: reopened, reopenedValues });
    await writeFile(manifestPath, `${JSON.stringify({ status: "passed", workbookPath, presentationPath, observations }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false }).catch(() => undefined);
    if (!await fileExists(manifestPath)) await writeFile(manifestPath, `${JSON.stringify({ status: "failed", workbookPath, presentationPath, observations }, null, 2)}\n`, "utf8");
  }
});

async function fileExists(filePath: string): Promise<boolean> {
  try { await import("node:fs/promises").then(fs => fs.access(filePath)); return true; } catch { return false; }
}
