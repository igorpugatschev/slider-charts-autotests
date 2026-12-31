import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";

test("28132: оригинальные конфликтующие правила — priority 1 сохраняет синюю E4", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop Р‑7 выключен");
  const workbook = path.resolve("data/common/xlsx/release-28554-conditional-original.xlsx");
  expect(createHash('sha256').update(await readFile(workbook)).digest('hex').toUpperCase())
    .toBe('7C646172686B1EE0A6942C24C3E1CE9A2CA0AE61DFABE9152C31FFB9F9E9ABF9');
  await mkdir(options.artifactRoot, { recursive: true });
  const file = path.join(options.artifactRoot, `conditional-priority-${Date.now()}.pptx`);
  await createBlankPresentation(file);
  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = { taskId: 28132, sourceMessage: 1037190,
    expected: { C4: 'FF0000', E4: '5B9BD5', D4: 'без условной заливки', D9: 'вне sqref' } };
  try {
    session = await new R7Application(options).openPresentation(file);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab(); await slider.openCreateChart();
    await slider.selectChartType('bar'); await slider.createChart();
    await slider.setData([[null, 'C1', 'C2', 'C3'], ['S', 1, 1, 1]]);
    const imported = await new XlsxPreviewDriver(session.cdp).importFile(workbook, 'Лист1', 'B3:E9');
    evidence.imported = imported;
    if (session.cdp instanceof CdpClient) {
      const screenshot = await session.cdp.call<{ data: string }>('Page.captureScreenshot', { format: 'png' });
      await writeFile(file.replace(/\.pptx$/, '.png'), Buffer.from(screenshot.data, 'base64'));
    }
    const E4 = imported.cells.find(c => c.row === 2 && c.column === 4);
    const C4 = imported.cells.find(c => c.row === 2 && c.column === 2);
    expect(E4?.value).toBe(5);
    expect(C4?.value).toBe(3);
    const C4pixel = await cellPixel(session, 1, 1);
    const E4pixel = await cellPixel(session, 1, 3);
    evidence.pixels = { C4: C4pixel, E4: E4pixel };
    expect(C4pixel.rgb).toEqual([255, 0, 0]);
    expect(E4pixel.rgb).toEqual([91, 155, 213]);
    evidence.chartColorStatus = "NOT_RUN: требуется штатный GUI-путь заливки из таблицы";
    evidence.passed = true;
    await slider.saveChart(); await slider.savePresentation();
  } finally {
    try { await writeFile(file.replace(/\.pptx$/, '.json'), JSON.stringify(evidence, null, 2)); }
    finally { await session?.close({ save: false }); }
  }
});
async function cellPixel(session: R7Session, row: number, column: number): Promise<{ rgb: number[]; rect: unknown }> {
  return session.cdp.evaluate(`(async () => {
    const frame = document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
    const win = frame.contentWindow, doc = frame.contentDocument;
    win.luckysheet.setRangeShow({ row: [${row}, ${row}], column: [${column}, ${column}] });
    await new Promise(resolve => win.setTimeout(resolve, 150));
    const focus = doc.querySelector('#luckysheet-cell-selected-focus').getBoundingClientRect();
    const sx = focus.left + focus.width * 0.75, sy = focus.top + focus.height * 0.5;
    const canvases = [...doc.querySelectorAll('canvas.luckysheetTableContent, canvas#luckysheetTableContent')];
    const canvas = canvases.find(c => { const r = c.getBoundingClientRect(); return r.width > 0 && r.height > 0 && sx >= r.left && sx < r.right && sy >= r.top && sy < r.bottom; });
    if (!canvas || !focus.width || !focus.height) throw new Error('TESTABILITY_GAP: ' + JSON.stringify({
      focus: { left: focus.left, top: focus.top, width: focus.width, height: focus.height },
      canvases: canvases.map(c => { const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, bitmapWidth: c.width, bitmapHeight: c.height }; }) }));
    const rect = canvas.getBoundingClientRect();
    const x = Math.round((focus.left + focus.width * 0.75 - rect.left) * canvas.width / rect.width);
    const y = Math.round((focus.top + focus.height * 0.5 - rect.top) * canvas.height / rect.height);
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) throw new Error('TESTABILITY_GAP: pixel вне canvas');
    return { rgb: [...canvas.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3),
      rect: { left: focus.left, top: focus.top, width: focus.width, height: focus.height, x, y } };
  })()`);
}
