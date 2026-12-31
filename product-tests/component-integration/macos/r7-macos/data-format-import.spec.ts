import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import { expect } from "@playwright/test";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { test } from "../../../../tests/r7-macos/mac-test-support.js";


export function registerScenario2(): void {


test("Mac-XLSX-literal-data-format-save-reopen", async ({ mac }) => {
  const xlsx = `${mac.file}.xlsx`;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Mac literal");
  sheet.addRows([[null,"План","Факт"],["A",10.25,-12],["B",0,18]]);
  sheet.getCell("B2").numFmt = "0.00";
  await book.xlsx.writeFile(xlsx);
  const hash = async () => createHash("sha256").update(await readFile(xlsx)).digest("hex");
  const before = await hash();
  await mac.create("bar");
  // Preview применяет диапазон поверх таблицы: baseline задаёт ровно3×3.
  await mac.slider.setData([[null,"План","Факт"],["A",1,1],["B",1,1]]);
  const link = await new XlsxPreviewDriver(mac.session.cdp).importFile(xlsx,"Mac literal","A1:C3");
  expect(link.path).toBe(xlsx);
  expect(link.cells.find(c=>c.row===2 && c.column===2)).toMatchObject({value:10.25,format:"0.00"});
  const saved = await mac.saveRestart("bar");
  expect(saved.datasets).toMatchObject([{label:"A",values:[10.25,-12]},{label:"B",values:[0,18]}]);
  expect(await hash()).toBe(before);
  mac.observations.push({sourceHash:before,expected:[[10.25,-12],[0,18]],scope:"preview API integration; native picker отдельно"});
});
}
