import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { strFromU8, strToU8 } from "fflate";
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
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;
const chart=win.SliderChartEditor.registry.getEditorController().getChartController().currentChart;
const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();`;

for (const mode of ["формат", "сброс формата", "год", "MMMyyyy", "MM.yyyy", "MMMyy"] as const) {
test(`Гистограмма с накоплением: ${mode} дат оси сохраняется после перезапуска`, async () => {
  const resetFormat = mode === "сброс формата";
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-xlsx-date-axis-${Date.now()}`);
  const file = `${base}.pptx`;
  await createBlankPresentation(file);
  let workbookPath=path.resolve('data/common/xlsx/bar-date-axis.xlsx');
  if(['MMMyyyy','MM.yyyy','MMMyy'].includes(mode)) {
    const zip=(await unzipArchive(await readFile(workbookPath)));
    const sheet='xl/worksheets/sheet1.xml';
    zip[sheet]=strToU8(strFromU8(zip[sheet]!).replace('46247','46143').replace('46278','46144').replace('46308','46173'));
    workbookPath=base+'.xlsx';await writeFile(workbookPath,(await zipArchive(zip)));
  }
  let session = await new R7Application(options).openPresentation(file);
  let input: CdpClient | undefined;
  const observations: unknown[] = [];
  let passed = false;
  const monthExpected = {MMMyyyy:'май.2026','MM.yyyy':'05.2026',MMMyy:'май.26'};
  const monthly = mode in monthExpected;
  const formatted = monthly ? Array(3).fill(monthExpected[mode as keyof typeof monthExpected]) : mode === "год" ? ["2026", "2026", "2026"] : ["13.08.2026", "13.09.2026", "13.10.2026"];
  const original = ["2026-08-13", "13.09.2026", "2026.10.13"];
  const expected = resetFormat ? original : formatted;
  try {
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab();
    await driver.openCreateChart();
    await driver.selectChartType("bar");
    await driver.createChart();
    await new XlsxPreviewDriver(session.cdp).importFile(
      workbookPath, "Даты первой строки", "A1:D3"
    );
    // Явная предпосылка: в новых defaults ось может быть скрыта.
    // Проверка формата требует видимой оси, а не конкретного default style.
    const axisVisible = await session.cdp.evaluate<boolean>(`(() => {
      ${context}
      const controller=win.SliderChartEditor.registry.getEditorController().getChartController();
      const axis=chart.options.indexAxis === 'y' ? 'y' : 'x';
      controller.editScale(axis,{mode:'set',prop:'display',value:true});
      return chart.options.scales[axis].display === true;
    })()`);
    expect(axisVisible).toBe(true);
    observations.push({stage:"исходные подписи до форматирования",state:await driver.readBarAxisLabelLayoutState()});
    const target = await findPresentationTarget(options.debugPort, fetch, path.basename(file));
    input = await CdpClient.connect(target.webSocketDebuggerUrl!);
    const center = await input.evaluate<{ x: number; y: number }>(`(() => {
      ${context} const r=chart.canvas.getBoundingClientRect();
      return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
    })()`);
    await input.dispatchMouseClick(center.x, center.y);
    const openDateMenu = async (currentFormat = "Без формата") => {
    // Позиция подписи меняется после закрытия таблицы: считываем её заново.
    await expect.poll(async () => {
      const state = await driver.readBarAxisLabelLayoutState();
      const rect = state.ticks[0]?.rect;
      if (!rect) return false;
      const point = await input!.evaluate<{ x: number; y: number }>(`(() => {
        ${context} const r=chart.canvas.getBoundingClientRect(),t=${JSON.stringify(rect)};
        return {x:a.x+b.x+r.x+(t.x+t.width/2)*r.width/chart.width,
          y:a.y+b.y+r.y+(t.y+t.height/2)*r.height/chart.height};
      })()`);
      if (await textPoint(input!, currentFormat)) return true;
      await input!.dispatchMouseClick(point.x, point.y);
      return false;
    }, { timeout: 10_000, intervals: [600], message: "Меню подписи должно открыться" }).toBe(true);
    await clickText(input!, currentFormat);
    };
    await openDateMenu();
    const initialFormat = await input.evaluate(`(() => { ${context}
      return [...doc.querySelectorAll('button.dropdown-item')]
        .filter(e=>e.classList.contains('disabled')).map(e=>e.textContent.trim());
    })()`);
    observations.push({ stage: "начальный выбранный формат", initialFormat });
    expect(initialFormat).toEqual(["Без формата"]);
    await clickText(input, monthly ? mode+" | "+formatted[0] : mode === "год" ? "yyyy | 2026" : "dd.MM.yyyy | 13.08.2026");
    await expect.poll(async () => (await driver.readBarAxisLabelLayoutState())
      .ticks.slice(0, 3).map(t => t.text)).toEqual(formatted);
    observations.push({ stage: "после выбора формата", state: await driver.readBarAxisLabelLayoutState() });
    if (resetFormat) {
      await openDateMenu("dd.MM.yyyy");
      await clickText(input, "Без формата");
      await expect.poll(async () => (await driver.readBarAxisLabelLayoutState())
        .ticks.slice(0, 3).map(t => t.text)).toEqual(original);
      observations.push({ stage: "после сброса", state: await driver.readBarAxisLabelLayoutState() });
    }
    const capture = await input.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await writeFile(`${base}-format.png`, Buffer.from(capture.data, "base64"));
    await driver.saveChart();
    const beforeWrite = (await stat(file)).mtimeMs;
    await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await stat(file)).mtimeMs > beforeWrite && (await inspectSliderShapes(file)).length === 1; }
      catch { return false; } // ZIP может быть недоступен во время записи.
    }, { timeout: 30_000, message: "Новая запись диаграммы в PPTX должна завершиться" }).toBe(true);
    const savedHash = createHash("sha256").update(await readFile(file)).digest("hex");
    await input.close();
    input = undefined;
    await session.close({ save: false });
    session = await new R7Application(options).openPresentation(file);
    driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab();
    await driver.openExistingChart();
    await expect.poll(async () => (await driver.readBarAxisLabelLayoutState())
      .ticks.slice(0, 3).map(t => t.text), {
      timeout: 10_000, message: "Подписи должны восстановиться после открытия диаграммы"
    }).toEqual(expected);
    const afterRestart = await driver.readBarAxisLabelLayoutState();
    observations.push({ stage: "после перезапуска", state: afterRestart, savedHash });
    expect(afterRestart.ticks.slice(0, 3).map(t => t.text)).toEqual(expected);
    expect(createHash("sha256").update(await readFile(file)).digest("hex")).toBe(savedHash);
    passed = true;
  } finally {
    await input?.close();
    try { await session.close({ save: false }); }
    finally {
      await writeFile(`${base}.json`, JSON.stringify({ passed, file, mode, resetFormat, observations,
        scope: "Формат дат через меню и полный перезапуск; выбор XLSX/листа/диапазона через API предпросмотра" }, null, 2));
    }
  }
});
}

async function textPoint(cdp: CdpClient, text: string): Promise<{ x: number; y: number } | null> {
  return cdp.evaluate(`(() => { ${context}
    const elements=[...doc.querySelectorAll('.contextMenu-item .menu-option_name')].filter(e=>e.children.length===0&&e.textContent.trim()===${JSON.stringify(text)}&&e.getBoundingClientRect().width>0);
    if(elements.length!==1)return null;
    elements[0].scrollIntoView({block:'nearest'});
    const r=elements[0].getBoundingClientRect();
    return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
  })()`);
}

async function clickText(cdp: CdpClient, text: string): Promise<void> {
  await expect.poll(async () => Boolean(await textPoint(cdp, text)), {
    timeout: 5_000, message: `Пункт «${text}» должен быть видимым`
  }).toBe(true);
  const point = await textPoint(cdp, text);
  if (!point) throw new Error(`Пункт «${text}» исчез перед нажатием`);
  await cdp.dispatchMouseClick(point.x, point.y);
}
