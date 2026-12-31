import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { strFromU8, strToU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

interface ImportCase { id: string; format: string; values: number[]; displays: string[] }
// 05.10.2026 — понедельник, Excel serial 46300; современная дата исключает
// неоднозначность weekday для фиктивного високосного дня Excel 1900 года.
const DAY = 46300;
const seconds = [43199, 43200, 43201, 86399, 0, 1];
const cases: ImportCase[] = [
  { id: "time-raw", format: "hh:mm:ss", values: [0.5242592593], displays: ["12:34:56"] },
  { id: "weekday", format: "ddd dd.mm.yyyy", values: [DAY], displays: ["Пн 05.10.2026"] },
  { id: "ampm-boundaries", format: "h:mm:ss AM/PM", values: seconds.map(s => DAY + s / 86400),
    displays: ["11:59:59 AM", "12:00:00 PM", "12:00:01 PM", "11:59:59 PM", "12:00:00 AM", "12:00:01 AM"] },
  { id: "quoted-ampm", format: 'hh:mm:ss "AM/PM"', values: [DAY + 50824 / 86400, DAY + 43200 / 86400],
    displays: ["14:07:04 AM/PM", "12:00:00 AM/PM"] }
];

for (const item of cases) test(`28142/28302: ${item.id}, дата/время XLSX через Preview и restart`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "Р-7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `date-time-import-${item.id}-${Date.now()}`);
  const source = `${base}.xlsx`, file = `${base}.pptx`;
  const evidence: Record<string, unknown> = { case: item, status: "running",
    scope: "Закрытый XLSX, actual Preview; fixture подготовлена API, пользовательский файловый диалог вне слоя" };
  let session: R7Session | undefined;
  try {
    await createWorkbook(source, item);
    evidence.fixtureXml = await verifyWorkbookXml(source, item);
    const sourceHash = await hash(source); evidence.sourceHash = sourceHash;
    await createBlankPresentation(file);
    session = await new R7Application(options).openPresentation(file);
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    const lastColumn = String.fromCharCode(65 + item.values.length);
    const imported = await new XlsxPreviewDriver(session.cdp).importFile(source, "Даты", `A1:${lastColumn}3`);
    evidence.imported = imported;
    const link = imported.links.find(value => (value as { path?: string }).path === source) as
      { position?: { row: number; column: number } } | undefined;
    expect(link, "Привязка к созданной fixture").toBeTruthy();
    expect(link?.position, "Фактическое размещение диапазона обязательно").toBeTruthy();
    const position = link!.position!; evidence.position = position;
    const check = async (stage: string) => {
      const results: unknown[] = [];
      const cells = await driver.readBarSpreadsheetCells();
      for (let index = 0; index < item.values.length; index++) {
        const row = position.row + 1, column = position.column + index + 1;
        const state = await driver.readBarFormulaBar(row, column);
        const cell = cells.find(value => value.row === row + 1 && value.column === column + 1);
        results.push({ state, cell });
        expect.soft(Number.isFinite(Number(state.calculatedValue)), `${stage}: число ${index}`).toBe(true);
        expect.soft(Math.abs(Number(state.calculatedValue) - item.values[index]!) * 86400,
          `${stage}: raw serial ${index}, ошибка в секундах`).toBeLessThan(0.01);
        expect.soft(state.runtimeDisplay, `${stage}: отображение ${index}`).toBe(item.displays[index]);
        expect.soft(cell?.format?.toLowerCase(), `${stage}: числовой формат ${index}`).toBe(item.format.toLowerCase());
        const neighbor = await driver.readBarFormulaBar(position.row + 2, column);
        expect.soft(Number(neighbor.calculatedValue), `${stage}: неизменный сосед General`).toBe(20);
        expect.soft(neighbor.runtimeDisplay, `${stage}: вид соседа General`).toBe("20");
      }
      evidence[stage] = results;
      expect(await hash(source), "Исходный XLSX не изменён").toBe(sourceHash);
    };
    await check("import");
    await driver.saveChart();
    const beforeWrite = (await stat(file)).mtimeMs;
    await nativeSave(session);
    await expect.poll(async () => {
      try { return (await stat(file)).mtimeMs > beforeWrite &&
        (await inspectSliderShapes(file)).filter(shape => shape.storage === "ole").length === 1; }
      catch { return false; }
    }, { timeout: 30_000, message: "Новая запись PPTX с ровно одной OLE" }).toBe(true);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(file);
    driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openExistingChart({ allowModelMigration: true });
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    await check("restart");
    evidence.status = test.info().errors.length ? "failed" : "passed";
  } catch (error) { evidence.status = "failed"; evidence.error = String(error); throw error; }
  finally {
    evidence.errors = test.info().errors.map(error => error.message);
    try { await writeFile(`${base}.json`, JSON.stringify(evidence, null, 2)); }
    finally { await session?.close({ save: false }); }
  }
});

async function createWorkbook(file: string, item: ImportCase): Promise<void> {
  const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet("Даты");
  sheet.getCell("A1").value = "Категория";
  sheet.getCell("A2").value = "Дата/время";
  sheet.getCell("A3").value = "Контроль";
  for (let index = 0; index < item.values.length; index++) {
    sheet.getCell(1, index + 2).value = `К${index + 1}`;
    sheet.getCell(2, index + 2).value = item.values[index]!;
    sheet.getCell(2, index + 2).numFmt = item.format;
    sheet.getCell(3, index + 2).value = 20;
    sheet.getCell(3, index + 2).numFmt = "General";
  }
  await workbook.xlsx.writeFile(file);
  // h:mm:ss AM/PM ExcelJS кодирует встроенным19. Для проверки буквального
  // AM/PM-контракта нужен настоящий custom format, иначе ru-localization
  // встроенного19 меняет семантику ещё до нашего независимого oracle.
  if (item.id === "ampm-boundaries") {
    const entries = (await unzipArchive(await readFile(file)));
    let styles = strFromU8(entries["xl/styles.xml"]!);
    expect(styles).toContain('numFmtId="19"');
    expect(styles).not.toContain('<numFmt numFmtId="164"');
    const definition = '<numFmts count="1"><numFmt numFmtId="164" formatCode="h:mm:ss AM/PM"/></numFmts>';
    styles = /<numFmts[^>]*\/>/.test(styles) ? styles.replace(/<numFmts[^>]*\/>/, definition)
      : styles.replace(/(<styleSheet[^>]*>)/, '$1' + definition);
    styles = styles.replace(/numFmtId="19"/g, 'numFmtId="164"');
    entries["xl/styles.xml"] = strToU8(styles);
    await writeFile(file, (await zipArchive(entries)));
  }
}

async function verifyWorkbookXml(file: string, item: ImportCase): Promise<unknown[]> {
  const entries = (await unzipArchive(await readFile(file)));
  const sheet = strFromU8(entries["xl/worksheets/sheet1.xml"]!);
  const styles = strFromU8(entries["xl/styles.xml"]!);
  const custom = new Map([...styles.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"[^>]*\/?\s*>/g)]
    .map(match => [Number(match[1]), decodeXml(match[2]!)]));
  const xfBody = styles.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1];
  expect(xfBody, "XML cellXfs").toBeTruthy();
  const formats = [...xfBody!.matchAll(/<xf\b[^>]*numFmtId="(\d+)"[^>]*>/g)]
    .map(match => { const id = Number(match[1]); return custom.get(id) ?? ({ 0: "General", 21: "h:mm:ss" } as Record<number, string>)[id]; });
  const observations = [];
  for (let index = 0; index < item.values.length; index++) {
    const address = `${String.fromCharCode(66 + index)}2`;
    const cell = sheet.match(new RegExp(`<c\\b[^>]*r="${address}"[^>]*>([\\s\\S]*?)<\\/c>`));
    expect(cell, `XML ${address}`).toBeTruthy();
    const value = Number(cell![1]!.match(/<v>([^<]*)<\/v>/)?.[1]);
    const style = Number(cell![0]!.match(/\bs="(\d+)"/)?.[1] ?? 0);
    expect(value, `XML raw ${address}`).toBe(item.values[index]);
    // ExcelJS может сворачивать hh:mm:ss во встроенный21, чей код h:mm:ss.
    // Это допустимо только для Time (час12); custom AM/PM и weekday должны быть буквальными.
    const expectedFormats = item.id === "time-raw" ? ["hh:mm:ss", "h:mm:ss"] : [item.format];
    expect(expectedFormats, `XML format ${address}`).toContain(formats[style]);
    observations.push({ address, value, format: formats[style], style });
  }
  expect(DAY).toBe((Date.UTC(2026, 9, 5) - Date.UTC(1899, 11, 30)) / 86400000);
  return observations;
}
function decodeXml(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
async function hash(file: string): Promise<string> { return createHash("sha256").update(await readFile(file)).digest("hex"); }
async function nativeSave(session: R7Session): Promise<void> {
  if (!(session.cdp instanceof CdpClient)) throw new Error("Native CDP отсутствует");
  const point = await session.cdp.evaluate<{ x: number; y: number }>("(()=>{const outer=document.querySelector('iframe[name=\"frameEditor\"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()");
  await session.cdp.dispatchMouseClick(point.x, point.y);
  for (const type of ["keyDown", "keyUp"]) await session.cdp.call("Input.dispatchKeyEvent", { type, key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2 });
}
