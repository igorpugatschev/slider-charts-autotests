import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { findPresentationTarget } from "../../../../src/r7/cdp/cdp-targets.js";

const displayed = ["2026-08-13 00:00:00", "2026-08-13 12:00:00",
  "2026-08-13 23:59:59", "2026-08-14 00:00:00"];
const values = [46247, 46247.5, 46248 - 1 / 86400, 46248];

test("Гистограмма с накоплением: дата со временем сохраняет значение и расчёты", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-xlsx-datetime-${Date.now()}`);
  await createBlankPresentation(`${base}.pptx`);
  const evidence: Record<string, unknown> = { stages: [] };
  let session: R7Session | undefined;
  let input: CdpClient | undefined;
  const currentValues = [...values];
  const currentDisplayed = [...displayed];
  const check = async (driver: SliderDiagramDriver, stage: string) => {
    const cells = [];
    for (let i = 0; i < 4; i++) {
      const numeric = await driver.readBarFormulaBar(1, i + 1);
      const text = await driver.readBarFormulaBar(2, i + 1);
      cells.push({ numeric, text });
      expect.soft(numeric.runtimeDisplay, `${stage}: вид ${i}`).toBe(currentDisplayed[i]);
      // После ручного ввода дата может храниться строкой: её пригодность проверяет расчёт разности.
      if (currentDisplayed[i] === displayed[i]) {
        expect.soft(Math.abs(Number(numeric.calculatedValue) - currentValues[i]!) * 86400,
          `${stage}: точность ${i}, секунды`).toBeLessThan(0.01);
      }
      expect.soft(text.calculatedValue, `${stage}: текст ${i}`).toBe(displayed[i]);
    }
    (evidence.stages as unknown[]).push({ stage, cells });
  };
  try {
    session = await new R7Application(options).openPresentation(`${base}.pptx`);
    let driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    await new XlsxPreviewDriver(session.cdp).importFile(
      path.resolve("data/common/xlsx/bar-datetime.xlsx"), "Дата и время", "A1:E3"
    );
    await check(driver, "импорт");
    const formulas = ["=(C2-B2)*24", "=(E2-D2)*86400"];
    const expected = [12, 1];
    for (let i = 0; i < formulas.length; i++) {
      const result = await driver.editFormulaCellThroughUi(5 + i, 1, formulas[i]!);
      evidence[`calculation${i}`] = result;
      expect.soft(Number(result.value), `расчёт ${formulas[i]}`).toBeCloseTo(expected[i]!, 2);
    }
    const target = await findPresentationTarget(options.debugPort, fetch, path.basename(`${base}.pptx`));
    input = await CdpClient.connect(target.webSocketDebuggerUrl!);
    await editNoon(input);
    await check(driver, "двойной клик без изменения");
    await editNoon(input, "2026-08-13 13:00:00");
    currentValues[1] = 46247 + 13 / 24;
    currentDisplayed[1] = "2026-08-13 13:00:00";
    expected[0] = 13;
    await check(driver, "изменение на 13 часов");
    const recalculated = await driver.readBarFormulaBar(5, 1);
    evidence.recalculatedAfterEdit = recalculated;
    expect.soft(Number(recalculated.calculatedValue)).toBeCloseTo(13, 2);
    await input.close(); input = undefined;
    await driver.saveChart(); await driver.openExistingChart();
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    await check(driver, "повторное открытие диаграммы");
    evidence.calculationAfterOleReopen = await driver.readBarFormulaBar(5, 1);
    await driver.saveChart(); await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(`${base}.pptx`)).length; }
      catch { return -1; }
    }, { timeout: 30_000 }).toBe(1);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(`${base}.pptx`);
    driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openExistingChart();
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    await check(driver, "перезапуск Р-7");
    const reopenedTarget = await findPresentationTarget(options.debugPort, fetch, path.basename(`${base}.pptx`));
    input = await CdpClient.connect(reopenedTarget.webSocketDebuggerUrl!);
    for (let i = 0; i < formulas.length; i++) {
      const result = await driver.readBarFormulaBar(5 + i, 1);
      evidence[`restartedCalculation${i}`] = result;
      const png = await input.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
      await writeFile(`${base}-formula-${i}.png`, Buffer.from(png.data, "base64"));
      if (i !== 0) expect.soft(result.formulaBar).toBe(formulas[i]);
      expect.soft(Number(result.calculatedValue)).toBeCloseTo(expected[i]!, 2);
    }
    // Не маскируем ошибки других проверок известным дефектом сохранения первой формулы.
    expect(test.info().errors).toEqual([]);
    test.fail(true, "BUG-R7-BAR-033: после изменения даты теряется зависимая формула");
    expect((evidence.restartedCalculation0 as { formulaBar: string }).formulaBar).toBe(formulas[0]);
  } finally {
    evidence.errors = test.info().errors.map(error => error.message);
    await writeFile(`${base}.json`, JSON.stringify(evidence, null, 2));
    await input?.close();
    await session?.close({ save: false });
  }
});

async function editNoon(cdp: CdpClient, value?: string): Promise<void> {
  const context = `const outer=document.querySelector('iframe[name="frameEditor"]');
    const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
    const win=frame.contentWindow,doc=frame.contentDocument;`;
  const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
    ${context}
    const sheet=win.luckysheet.getSheet();
    const file=win.luckysheet.getLuckysheetfile().find(f=>f.index===sheet.index);
    const main=doc.querySelector('#luckysheet-cell-main');
    const r=main.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return {x:a.x+b.x+r.x+(file.visibledatacolumn[1]+file.visibledatacolumn[2])/2-main.scrollLeft,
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
    if(buttons.length!==1)throw new Error('Неоднозначное подтверждение редактирования привязки');
    const r=buttons[0].getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
  })()`);
  if (warning) await cdp.dispatchMouseClick(warning.x, warning.y);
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
