import { pathToFileURL } from "node:url";
import ExcelJS from "exceljs";
import type { Page } from "@playwright/test";
import { expect, test } from "../../../../src/fixtures/webview-fixtures.js";

test.use({ channel: process.env.SLIDER_TEST_CHROMIUM_CHANNEL });

// Bitrix 19112, сообщения 962206 и 1066434: D18 внутри A13:D18, не заголовок.
const rows: (string | number | null)[][] = [
  [null, "Метка 1", "Метка 2", "Метка 3"],
  ["Категория 1", 87, 74, 72],
  ["Категория 2", 178, 278, 167],
  ["Категория 3", 76, 65, 71],
  ["Категория 4", 1, 2, 3],
  ["Категория 5", 12, "10;", "12$"]
];

async function workbook(values: typeof rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Данные");
  values.forEach((row, i) => { sheet.getRow(13 + i).values = row; });
  return Array.from(new Uint8Array(await book.xlsx.writeBuffer()));
}

async function observeLink(page: Page, values: typeof rows) {
  const changed = structuredClone(values);
  changed[5]![3] = "12;";
  const input = { rows: values, initial: await workbook(values), changed: await workbook(changed) };
  return page.evaluate(async ({ rows, initial, changed }) => {
    const api = Reflect.get(window, "SliderChartEditor");
    const chart = api.createDataController(JSON.stringify({ chartType: "bar" }));
    const link = { type: "file", path: "linked-text.xlsx", sheet: "Данные", range: "A13:D18" };
    let bytes = initial;
    api.registry.registerFsSpreadsheetAdapter({
      isAvailable: (operation: string) => operation === "readFile",
      async readFile(file: string) {
        if (file !== link.path) throw Error("Неожиданный источник: " + file);
        return Uint8Array.from(bytes).buffer;
      }
    });
    const cells = rows.map(row => row.map(v => ({
      v: v ?? "", m: String(v ?? ""), ct: { t: typeof v === "string" ? "s" : "n", fa: "General" }
    })));
    const links = chart.linksController;
    await links.add(link, cells, { row: 0, column: 0 }, { hiddenRows: [], hiddenCols: [] });
    const adapter = chart.spreadsheetAdapter;
    adapter.updateFromSpreadsheetData(cells, cells.length, {});
    const snapshot = async () => {
      await links.updateStatus(true);
      const [, number, punctuation, currency] = adapter.getSpreadsheetData()[5];
      return {
        number: number?.v, punctuation: punctuation?.v, text: currency?.v, display: currency?.m,
        status: links.mainStatus
      };
    };
    const linked = await snapshot();
    bytes = changed;
    const edited = await snapshot();
    await api.updateDataFromLink(chart, false);
    return { linked, edited, refreshed: await snapshot() };
  }, input);
}

test("SD-19112-01: текст с числовым префиксом и статус привязки при смене суффикса", async ({ page }) => {
  const editor = process.env.MS_OFFICE_INSTALLED_EDITOR_PATH;
  test.skip(!editor, "Укажите MS_OFFICE_INSTALLED_EDITOR_PATH до ChartEditorWeb/editor.html");
  await page.goto(pathToFileURL(editor!).href);
  const sparse = [...rows.slice(0, 4), [null, null, null, null], [null, null, null, "12$"]];
  const numeric = [...sparse.slice(0, 5), [null, null, null, 12]];
  const result = await observeLink(page, rows);
  const reported = await observeLink(page, sparse);
  const control = await observeLink(page, numeric);
  await test.info().attach("linked-text", {
    body: JSON.stringify({ result, reported, control }), contentType: "application/json"
  });
  // На исходном разреженном диапазоне отделяем преобразование строки от статуса пустот.
  expect(control.linked.text).toBe(12);
  expect(reported.linked).toMatchObject({ text: "12$", display: "12$" });
  expect(reported.linked.status).toBe(control.linked.status);
  expect(reported.refreshed).toMatchObject({ text: "12;", display: "12;" });
  // Полный диапазон: проверяем абсолютные статусы, меняется только суффикс D18.
  const original = { number: 12, punctuation: "10;", text: "12$", display: "12$" };
  expect(result.linked).toEqual({ ...original, status: "no_changes" });
  expect(result.edited).toEqual({ ...original, status: "file" });
  expect(result.refreshed).toEqual({ ...original, text: "12;", display: "12;", status: "no_changes" });
});
