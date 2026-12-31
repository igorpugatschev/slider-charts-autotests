import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { findPresentationTarget } from "../../../../src/r7/cdp/cdp-targets.js";
import { R7Application } from "../../../../src/r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";

const context = `const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
const win=frame?.contentWindow,doc=frame?.contentDocument;`;

test("Гистограмма с накоплением: формат XLSX сохраняется после двойного клика и изменения ячейки", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-xlsx-cell-edit-${Date.now()}`);
  const file = `${base}.pptx`;
  await createBlankPresentation(file);
  let session = await new R7Application(options).openPresentation(file);
  let input: CdpClient | undefined;
  const observations: unknown[] = [];
  let passed = false;
  try {
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab();
    await driver.openCreateChart();
    await driver.selectChartType("bar");
    await driver.createChart();
    const preview = new XlsxPreviewDriver(session.cdp);
    await preview.importFile(path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx"), "Decimal2", "A1:D4");
    const target = await findPresentationTarget(options.debugPort, fetch, path.basename(file));
    input = await CdpClient.connect(target.webSocketDebuggerUrl!);
    const check = async (label: string, value: number, display: string) => {
      const cells = await driver.readBarSpreadsheetCells();
      const cell = cells.find(c => c.row === 2 && c.column === 2);
      const capture = await input!.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
      await writeFile(`${base}-${label}.png`, Buffer.from(capture.data, "base64"));
      observations.push({ label, cell, expected: { value, display, format: "#,##0.00" } });
      expect(cell?.value).toBe(value);
      expect(cell?.format).toBe("#,##0.00");
      expect(cell?.display.replace(/[\s\u00a0\u202f]/g, "")).toBe(display);
    };
    await check("import", 1234.567, "1234,57");
    await editB2(input);
    await check("unchanged", 1234.567, "1234,57");
    await editB2(input, "1500,236");
    await check("changed", 1500.236, "1500,24");
    await driver.saveChart();
    await driver.openExistingChart();
    await preview.openDataEditor();
    await check("reopened", 1500.236, "1500,24");
    await driver.saveChart();
    await driver.savePresentation();
    // Вызов команды не доказывает запись: ждём появления OLE в самом PPTX.
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(file)).length; }
      catch { return -1; } // Во время записи ZIP может быть временно недоступен.
    }, { timeout: 30_000, message: "Диаграмма должна быть записана в PPTX до закрытия Р-7" }).toBe(1);
    observations.push({ label: "saved-file", shapes: await inspectSliderShapes(file) });
    const savedHash = createHash("sha256").update(await readFile(file)).digest("hex");
    await input.close();
    input = undefined;
    await session.close({ save: false });
    session = await new R7Application(options).openPresentation(file);
    driver = new SliderDiagramDriver(session.cdp);
    await driver.openExistingChart();
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    const reopenedTarget = await findPresentationTarget(options.debugPort, fetch, path.basename(file));
    input = await CdpClient.connect(reopenedTarget.webSocketDebuggerUrl!);
    await check("restarted", 1500.236, "1500,24");
    const reopenedHash = createHash("sha256").update(await readFile(file)).digest("hex");
    observations.push({ label: "restart-file-integrity", savedHash, reopenedHash });
    expect(reopenedHash, "Проверка открытия не должна перезаписывать исходное доказательство").toBe(savedHash);
    passed = true;
  } finally {
    await input?.close();
    try { await session.close({ save: false }); }
    finally {
      await writeFile(`${base}.json`, JSON.stringify({ passed, file, observations,
        scope: "Двойной клик и изменение B2, запись PPTX и полный перезапуск; импорт через штатный предпросмотр с выбором диапазона API" }, null, 2));
    }
  }
});

async function editB2(cdp: CdpClient, value?: string): Promise<void> {
  // Только чтение геометрии; двойной клик выполняется настоящими событиями CDP.
  const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
    ${context}
    const sheet=win.luckysheet.getSheet();
    const file=win.luckysheet.getLuckysheetfile().find(f=>f.index===sheet.index);
    const main=doc.querySelector('#luckysheet-cell-main');
    const r=main.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return {x:a.x+b.x+r.x+(file.visibledatacolumn[0]+file.visibledatacolumn[1])/2-main.scrollLeft,
      y:a.y+b.y+r.y+(file.visibledatarow[0]+file.visibledatarow[1])/2-main.scrollTop};
  })()`);
  for (const clickCount of [1, 2]) {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await cdp.call("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount });
    }
  }
  await new Promise(resolve => setTimeout(resolve, 400));
  const warning = await cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    ${context}
    if(!doc.body.innerText.includes('Вы изменяете данные внутри диапазона с привязкой'))return null;
    const buttons=[...doc.querySelectorAll('button')].filter(e=>/^(ок|ok)$/i.test(e.textContent.trim())&&e.getBoundingClientRect().width);
    if(buttons.length!==1)throw new Error('Неоднозначная кнопка подтверждения связанного диапазона');
    const r=buttons[0].getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
  })()`);
  if (warning) await cdp.dispatchMouseClick(warning.x, warning.y);
  // Уведомление забирает фокус: возвращаем его кликом, не подменяя содержимое DOM.
  await cdp.dispatchMouseClick(point.x, point.y);
  if (value !== undefined) {
    for (const type of ["keyDown", "keyUp"]) {
      await cdp.call("Input.dispatchKeyEvent", { type, key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
    }
    await cdp.insertText(value);
  }
  await cdp.dispatchEnter();
  await new Promise(resolve => setTimeout(resolve, 500));
}
