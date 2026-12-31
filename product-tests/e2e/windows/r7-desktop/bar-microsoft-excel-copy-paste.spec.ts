import { access, copyFile, mkdir, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { WindowsProcessBackend, type LaunchedProcess } from "../../../../src/r7/windows/process-backend.js";

const execFileAsync = promisify(execFile);
const EXCEL_PATH = process.env.SLIDER_MS_EXCEL_EXECUTABLE ??
  "C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE";
const FIXTURE = path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx");

test("Гистограмма с накоплением: вставляет скопированный из Microsoft Excel диапазон", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");
  test.fail(true, "TESTABILITY_GAP: текущий CDP-адаптер не доставляет штатную вставку из открытого Microsoft Excel во встроенный редактор таблицы; нужен ручной сценарий");
  const backend = new WindowsProcessBackend();
  test.skip(!await backend.exists(EXCEL_PATH), `Microsoft Excel не найден: ${EXCEL_PATH}`);
  expect(await runningExcelCount()).toBe(0);
  await access(FIXTURE);
  await mkdir(options.artifactRoot, { recursive: true });

  const runId = Date.now();
  const workbookPath = path.join(options.artifactRoot, `bar-ms-excel-copy-source-${runId}.xlsx`);
  const presentationPath = path.join(options.artifactRoot, `bar-ms-excel-copy-paste-${runId}.pptx`);
  const manifestPath = path.join(options.artifactRoot, `bar-ms-excel-copy-paste-${runId}.json`);
  await copyFile(FIXTURE, workbookPath);
  await createBlankPresentation(presentationPath);

  let excel: LaunchedProcess | undefined;
  let session: R7Session | undefined;
  let beforeSave: Awaited<ReturnType<SliderDiagramDriver["readBarSpreadsheetCells"]>> = [];
  let afterRestart: typeof beforeSave;
  try {
    excel = await backend.launch(EXCEL_PATH, ["/x", workbookPath]);
    const copied = await waitForExcelCopy(workbookPath, "Decimal2", "A1:D4");
    expect(copied.range).toBe("A1:D4");

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.createChart();
    await slider.pasteDataFromClipboard(0, 0);
    await wait(1_000);
    beforeSave = await slider.readBarSpreadsheetCells();
    await slider.saveChart();
    await slider.savePresentation();
    await expect.poll(async () => (await inspectSliderShapes(presentationPath)).length,
      { timeout: 30_000 }).toBe(1);
    await session.close({ save: false });
    session = undefined;
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    afterRestart = await slider.readBarSpreadsheetCells();

    await writeFile(manifestPath, `${JSON.stringify({
      scenarioId: "bar.transition.copy-paste.microsoft-excel",
      status: "observed", workbookApplication: "Microsoft Excel", workbookPath,
      presentationPath, copied, beforeSave, afterRestart
    }, null, 2)}\n`, "utf8");

    for (const cells of [beforeSave, afterRestart]) {
      const b2 = cells.find(cell => cell.row === 2 && cell.column === 2);
      expect(b2?.value).toBe(1234.567);
      expect(b2?.display.replace(/[\s\u00a0\u202f]/g, "")).toBe("1234,57");
      expect(b2?.format).toBe("#,##0.00");
    }
  } finally {
    await session?.close({ save: false }).catch(() => undefined);
    if (excel) await backend.terminate(excel.pid).catch(() => undefined);
  }
});

async function runningExcelCount(): Promise<number> {
  const { stdout } = await execFileAsync("pwsh", ["-NoProfile", "-Command",
    "@(Get-Process EXCEL -ErrorAction SilentlyContinue).Count"]);
  return Number(stdout.trim());
}

async function copyExcelRange(workbookPath: string, sheetName: string, range: string): Promise<{ range: string }> {
  const script = [
    "$excel=[Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application')",
    `$book=$excel.Workbooks | Where-Object { $_.FullName -eq ${quotePs(workbookPath)} }`,
    "if($null -eq $book){throw 'Открытая книга Microsoft Excel не найдена'}",
    `$sheet=$book.Worksheets.Item(${quotePs(sheetName)})`,
    "[void]$sheet.Activate()",
    `$selection=$sheet.Range(${quotePs(range)})`,
    "[void]$selection.Select()",
    "[void]$selection.Copy()",
    "$excel.Visible=$true",
    "[pscustomobject]@{range=$excel.Selection.Address($false,$false)}|ConvertTo-Json -Compress"
  ].join("; ");
  const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", script]);
  return JSON.parse(stdout.trim()) as { range: string };
}

async function waitForExcelCopy(workbookPath: string, sheetName: string, range: string): Promise<{ range: string }> {
  const deadline = Date.now() + 30_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      return await copyExcelRange(workbookPath, sheetName, range);
    } catch (error) {
      lastError = error;
      await wait(500);
    }
  }
  throw lastError ?? new Error("Microsoft Excel не зарегистрировал открытую книгу");
}

function quotePs(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
