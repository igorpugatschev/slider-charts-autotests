import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";

const cases = [
  { sheet: "Пустая строка", range: "A1:D5", rows: [2, 4, 5], columns: [2, 3, 4], blankRow: 3, blankColumn: 0 },
  { sheet: "Пустой столбец", range: "A1:E4", rows: [2, 3, 4], columns: [2, 4, 5], blankRow: 0, blankColumn: 3 },
  { sheet: "Строка и столбец", range: "A1:E5", rows: [2, 4, 5], columns: [2, 4, 5], blankRow: 3, blankColumn: 3 },
  { sheet: "Пустая строка", range: "A1:D6", rows: [2, 4, 5], columns: [2, 3, 4], blankRow: 6, blankColumn: 0 },
  { sheet: "Пустой столбец", range: "A1:F4", rows: [2, 3, 4], columns: [2, 4, 5], blankRow: 0, blankColumn: 6 },
  { sheet: "Строка и столбец", range: "A1:F6", rows: [2, 4, 5], columns: [2, 4, 5], blankRow: 6, blankColumn: 6 }
].filter(item => !process.env.SLIDER_XLSX_EMPTY_RANGE || item.range === process.env.SLIDER_XLSX_EMPTY_RANGE);
const values = [[11.25, 12.5, 13.75], [21.25, 22.5, 23.75], [31.25, 32.5, 33.75]];

test("Гистограмма с накоплением: пустые строки и столбцы XLSX не смещают соседние данные", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options(); test.skip(!options.enabled, "проверка Р-7 отключена");
  expect(cases.length, "Фильтр должен выбрать существующий диапазон проверки").toBeGreaterThan(0);
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-xlsx-empty-${Date.now()}`);
  await createBlankPresentation(`${base}.pptx`);
  let session: R7Session | undefined;
  const observations: unknown[] = [];
  try {
    session = await new R7Application(options).openPresentation(`${base}.pptx`);
    let driver = new SliderDiagramDriver(session.cdp);
    const check = async (index: number, stage: string) => {
      const item = cases[index]!;
      const cells = await driver.readBarSpreadsheetCells();
      const linkState = await driver.readBarDataLinkRuntimeState();
      observations.push({ sheet: item.sheet, range: item.range, stage, cells, linkState });
      expect.soft(linkState.links.some(link => link.sheet === item.sheet && link.range === item.range),
        `${stage}: выбранная граница диапазона должна сохраниться`).toBe(true);
      for (const [r, row] of item.rows.entries()) for (const [c, column] of item.columns.entries()) {
        const cell = cells.find(x => x.row === row && x.column === column);
        expect.soft(cell?.value, `${item.sheet}/${stage}/${row}:${column}`).toBe(values[r]![c]);
        expect.soft(cell?.display.replace(/\s/g, "")).toBe(values[r]![c]!.toFixed(2).replace(".", ","));
      }
      for (const cell of cells.filter(x =>
        (item.blankRow > 0 && x.row === item.blankRow && x.column <= Math.max(...item.columns)) ||
        (item.blankColumn > 0 && x.column === item.blankColumn && x.row <= Math.max(...item.rows)))) {
        expect.soft(cell.value === null || cell.value === "", `${item.sheet}/${stage}: пустота ${cell.row}:${cell.column}`).toBe(true);
        expect.soft(cell.display).toBe("");
      }
    };
    for (const [index, item] of cases.entries()) {
      if (index) await driver.addBlankSlide();
      await driver.openSliderTab(); await driver.openCreateChart();
      await driver.selectChartType("bar"); await driver.createChart();
      try {
        await new XlsxPreviewDriver(session.cdp).importFile(path.resolve("data/common/xlsx/bar-blank-rows-columns.xlsx"), item.sheet, item.range);
      } catch (error) {
        const state = await session.cdp.evaluate<{text?:string}>(`(() => {
            const outer=document.querySelector('iframe[name="frameEditor"]');
            const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
            const w=frame?.contentWindow,d=frame?.contentDocument;
            return {text:d?.body.innerText,range:w?.luckysheet?.getRange?.(),
              buttons:[...(d?.querySelectorAll('button')??[])].map(b=>({id:b.id,text:b.innerText,disabled:b.disabled}))};
          })()`);
        observations.push({sheet:item.sheet,range:item.range,stage:"import-error",error:String(error),state});
        if (["A1:D6", "A1:F4", "A1:F6"].includes(item.range) && state.text?.includes("The data to be set does not match the selection.")) {
          test.fail(true, "BUG-R7-BAR-034: пустая конечная строка/столбец вызывает ошибку размещения");
          expect(state.text).not.toContain("The data to be set does not match the selection.");
        }
        throw error;
      }
      await check(index, "import"); await driver.saveChart();
      observations.push({ sheet: item.sheet, stage: "host-after-save", state: await session.cdp.evaluate(`(() => {
        const w=document.querySelector('iframe[name="frameEditor"]').contentWindow;
        const api=w.Asc?.editor??w.editor;
        return {count:api.getCountPages(),page:api.getCurrentPage(),body:w.document.body.innerText.slice(-1800)};
      })()`) });
    }
    await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(`${base}.pptx`)).length; } catch { return -1; }
    }, { timeout: 30_000 }).toBe(cases.length);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(`${base}.pptx`);
    driver = new SliderDiagramDriver(session.cdp);
    for (const [index] of cases.entries()) {
      await driver.goToSlide(index + 1); await driver.openSliderTab(); await driver.openExistingChart();
      await new XlsxPreviewDriver(session.cdp).openDataEditor(); await check(index, "restart");
      await driver.saveChart();
    }
  } finally {
    try { await session?.close({ save: false }); }
    finally { await writeFile(`${base}.json`, JSON.stringify({ observations, scope: "Внутренние и конечные пустые строка/столбец: импорт и перезапуск; начальные пустоты и обновление источника не проверены" }, null, 2)); }
  }
});
