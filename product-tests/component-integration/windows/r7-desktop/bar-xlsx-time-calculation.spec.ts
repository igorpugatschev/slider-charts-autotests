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

test("Гистограмма с накоплением: расчёт часов из времени XLSX не добавляет сутки", async () => {
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "проверка Р-7 отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const base = path.join(options.artifactRoot, `bar-xlsx-time-calculation-${Date.now()}`);
  await createBlankPresentation(`${base}.pptx`);
  const session = await new R7Application(options).openPresentation(`${base}.pptx`);
  let capture: CdpClient | undefined;
  try {
    const driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    await new XlsxPreviewDriver(session.cdp).importFile(
      path.resolve("data/common/xlsx/bar-number-format-matrix.xlsx"), "Time", "A1:D4"
    );
    const imported = await driver.readBarFormulaBar(1, 1);
    expect(imported.runtimeDisplay).toBe("12:34:56");
    const calculated = await driver.editFormulaCellThroughUi(5, 1, "=B2*24");
    const formulaBar = await driver.readBarFormulaBar(5, 1);
    expect(formulaBar.formulaBar).toBe("=B2*24");
    const target = await findPresentationTarget(options.debugPort, fetch, path.basename(`${base}.pptx`));
    capture = await CdpClient.connect(target.webSocketDebuggerUrl!);
    const png = await capture.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await writeFile(`${base}.png`, Buffer.from(png.data, "base64"));
    await driver.saveChart(); await driver.savePresentation();
    await expect.poll(async () => {
      try { return (await inspectSliderShapes(`${base}.pptx`)).length; }
      catch { return -1; }
    }, { timeout: 30_000 }).toBe(1);
    const expectedHours = 12 + 34 / 60 + 56 / 3600;
    await writeFile(`${base}.json`, JSON.stringify({ imported, calculated, formulaBar, expectedHours,
      bug: "BUG-R7-BAR-031", scope: "Импорт Time и расчёт часов; без проверки перезапуска" }, null, 2));
    // Ожидается только доказанное числовое расхождение; ошибки подготовки выше не маскируются.
    test.fail(true, "BUG-R7-BAR-031: импорт времени добавляет сутки к результату расчёта");
    expect(Number(calculated.value)).toBeCloseTo(expectedHours, 5);
  } finally {
    await capture?.close();
    await session.close({ save: false });
  }
});
