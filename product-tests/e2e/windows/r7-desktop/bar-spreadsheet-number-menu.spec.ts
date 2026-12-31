import { mkdir, stat, writeFile } from "node:fs/promises";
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

const context = `const f=document.querySelector('iframe[name="frameEditor"]');
const p=f.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const w=p.contentWindow,doc=p.contentDocument,a=f.getBoundingClientRect(),b=p.getBoundingClientRect();`;

test("Гистограмма с накоплением: смена числового формата сохраняет значение и формулу", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-number-menu-${Date.now()}`);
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
    await new XlsxPreviewDriver(session.cdp).importFile(
      path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx"), "Decimal2", "A1:D4"
    );
    const target = await findPresentationTarget(options.debugPort, fetch, path.basename(file));
    input = await CdpClient.connect(target.webSocketDebuggerUrl!);
    const selectFormat = async (name: string) => {
    const locateSelected = () => input!.evaluate<{ x: number; y: number }>(`(() => { ${context}
      const r=doc.querySelector('#luckysheet-cell-selected-focus').getBoundingClientRect();
      if(r.width<=0||r.height<=0)throw new Error('Рамка выбранной ячейки не видна');
      return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
    })()`);
    // Завершение ввода может перестроить таблицу: каждый раз читаем рамку заново.
    await expect.poll(async () => {
      await driver.readBarFormulaBar(1, 1);
      const cell = await locateSelected();
      await input!.dispatchMouseClick(cell.x, cell.y);
      return input!.evaluate(`(() => { ${context} return w.luckysheet.getRange(); })()`);
    }, { timeout: 5_000, message: "Выбрана B2 перед изменением формата" })
      .toEqual([{ row: [1, 1], column: [1, 1] }]);
    const point = await locateSelected();
    for (const type of ["mousePressed", "mouseReleased"]) {
      await input!.call("Input.dispatchMouseEvent", { type, ...point, button: "right", clickCount: 1 });
    }
    const menu = await waitText(input!, "Числовой формат");
    await input!.dispatchMouseMove(menu.x, menu.y);
    const option = await waitText(input!, name);
    observations.push({ stage: `перед выбором ${name}`, menu, option,
      state: await input!.evaluate(`(() => { ${context}
        return {ranges:w.luckysheet.getRange?.(),active:doc.activeElement?.outerHTML,
          hit:doc.elementFromPoint(${option.x}-a.x-b.x,${option.y}-a.y-b.y)?.outerHTML};
      })()`) });
    const menuShot = await input!.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await writeFile(`${base}-menu-${observations.length}.png`, Buffer.from(menuShot.data, "base64"));
    await input!.dispatchMouseClick(option.x, option.y);
    };
    await selectFormat("Процентный");
    const check = async (stage: string, display = "123456,70%") => {
      await expect.poll(async () => (await driver.readBarFormulaBar(1, 1)).runtimeDisplay)
        .toBe(display);
      const selected = await driver.readBarFormulaBar(1, 1);
      const neighbour = await driver.readBarFormulaBar(1, 2);
      observations.push({ stage, selected, neighbour });
      expect(selected.calculatedValue).toBe(1234.567);
      expect(neighbour.calculatedValue).toBe(1234.567);
      expect(neighbour.runtimeDisplay.replace(/[\s\u00a0\u202f]/g, "")).toBe("1234,57");
    };
    await check("после выбора формата");
    const calculation = await driver.editFormulaCellThroughUi(5, 1, "=B2*2");
    observations.push({ stage: "расчёт процентной ячейки", calculation });
    expect(Number(calculation.value)).toBeCloseTo(2469.134, 6);
    for (const [name, display] of [
      ["Числовой", "1234,57"],
      ["Автоматический", "1234,567"],
      ["Процентный", "123456,70%"]
    ] as const) {
      await selectFormat(name);
      await check(`после перехода в ${name}`, display);
      const dependent = await driver.readBarFormulaBar(5, 1);
      observations.push({ stage: `формула после перехода в ${name}`, dependent });
      expect(Number(dependent.calculatedValue)).toBeCloseTo(2469.134, 6);
      expect(dependent.formulaBar).toBe("=B2*2");
    }
    const shot = await input.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await writeFile(`${base}.png`, Buffer.from(shot.data, "base64"));
    await driver.saveChart();
    const beforeWrite = (await stat(file)).mtimeMs;
    await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await stat(file)).mtimeMs > beforeWrite && (await inspectSliderShapes(file)).length === 1; }
      catch { return false; } // Не читаем незавершённую запись как окончательный результат.
    }, { timeout: 30_000 }).toBe(true);
    await input.close();
    input = undefined;
    await session.close({ save: false });
    session = await new R7Application(options).openPresentation(file);
    driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab();
    await driver.openExistingChart();
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    await check("после перезапуска");
    const reopenedCalculation = await driver.readBarFormulaBar(5, 1);
    observations.push({ stage: "формула после перезапуска", reopenedCalculation });
    expect(Number(reopenedCalculation.calculatedValue)).toBeCloseTo(2469.134, 6);
    expect(reopenedCalculation.formulaBar).toBe("=B2*2");
    passed = true;
  } finally {
    await input?.close();
    try { await session.close({ save: false }); }
    finally { await writeFile(`${base}.json`, JSON.stringify({ passed, file, observations,
      scope: "Меню формата B2, контроль C2, запись и перезапуск; импорт через API предпросмотра" }, null, 2)); }
  }
});

async function waitText(cdp: CdpClient, text: string): Promise<{ x: number; y: number }> {
  const locate = () => cdp.evaluate<{ x: number; y: number } | null>(`(() => { ${context}
    const e=[...doc.querySelectorAll('*')].reverse().find(e=>e.textContent.trim()===${JSON.stringify(text)}&&e.getBoundingClientRect().width>0);
    if(!e)return null;const r=e.getBoundingClientRect();
    return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
  })()`);
  await expect.poll(async () => Boolean(await locate()), { timeout: 5_000, message: `Пункт «${text}» должен появиться` }).toBe(true);
  const point = await locate();
  if (!point) throw new Error(`Пункт «${text}» исчез`);
  return point;
}
