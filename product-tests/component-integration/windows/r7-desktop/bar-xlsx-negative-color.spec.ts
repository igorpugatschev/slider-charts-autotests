import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { R7Application } from "../../../../src/r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { findPresentationTarget } from "../../../../src/r7/cdp/cdp-targets.js";

test("Гистограмма с накоплением: красный цвет отрицательного числа переносится из XLSX", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-xlsx-negative-color-${Date.now()}`);
  await createBlankPresentation(`${base}.pptx`);
  const session = await new R7Application(options).openPresentation(`${base}.pptx`);
  let capture: CdpClient | undefined;
  try {
    const driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    await new XlsxPreviewDriver(session.cdp).importFile(
      path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx"), "Negative", "A1:D4"
    );
    const cell = (await driver.readBarSpreadsheetCells()).find(c => c.row === 2 && c.column === 2);
    expect(cell?.value).toBe(-1234.5);
    expect(cell?.display.replace(/\s/g, "")).toBe("-1234,50");
    const target = await findPresentationTarget(options.debugPort, fetch, path.basename(`${base}.pptx`));
    capture = await CdpClient.connect(target.webSocketDebuggerUrl!);
    const clip = await capture.evaluate<{ x: number; y: number; width: number; height: number; scale: number }>(`(() => {
      const outer=document.querySelector('iframe[name="frameEditor"]');
      const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
      const w=frame.contentWindow,doc=frame.contentDocument;
      const sheet=w.luckysheet.getLuckysheetfile().find(f=>f.index===w.luckysheet.getSheet().index);
      const main=doc.querySelector('#luckysheet-cell-main');
      const r=main.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
      return {x:a.x+b.x+r.x+sheet.visibledatacolumn[0]+2-main.scrollLeft,
        y:a.y+b.y+r.y+sheet.visibledatarow[0]+2-main.scrollTop,
        width:sheet.visibledatacolumn[1]-sheet.visibledatacolumn[0]-4,
        height:sheet.visibledatarow[1]-sheet.visibledatarow[0]-4,scale:1};
    })()`);
    const png = await capture.call<{ data: string }>("Page.captureScreenshot", { format: "png", clip });
    await writeFile(`${base}-B2.png`, Buffer.from(png.data, "base64"));
    // Разбирается снимок экрана в отдельном canvas; таблица продукта не изменяется.
    const pixels = await capture.evaluate<{ red: number; dark: number }>(`(async () => {
      const img=new Image();img.src='data:image/png;base64,${png.data}';await img.decode();
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      const data=ctx.getImageData(0,0,img.width,img.height).data;let red=0,dark=0;
      for(let i=0;i<data.length;i+=4){if(data[i]>120&&data[i+1]<data[i]*0.6&&data[i+2]<data[i]*0.6)red++;
      if(data[i]<100&&data[i+1]<100&&data[i+2]<100)dark++;}
      return {red,dark};
    })()`);
    expect(pixels.red + pixels.dark, "В снимке должны присутствовать символы числа").toBeGreaterThan(5);
    await driver.saveChart(); await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(`${base}.pptx`)).length; } catch { return -1; }
    }, { timeout: 30_000 }).toBe(1);
    await writeFile(`${base}.json`, JSON.stringify({ cell, pixels, clip, expected: "Красные символы числа B2" }, null, 2));
    test.fail(true, "BUG-R7-BAR-032: теряется красный цвет отрицательного числового формата");
    expect(pixels.red).toBeGreaterThan(5);
  } finally { await capture?.close(); await session.close({ save: false }); }
});
