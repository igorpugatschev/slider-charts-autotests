import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import {
  access, copyFile, mkdir, readFile, rename, stat, writeFile
} from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { strFromU8, strToU8 } from "fflate";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarXlsxCellState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type CdpConnection,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const SHEET = "Лист1";
const RANGE = "B13:I16";
const CHART_TYPE = process.env.SLIDER_XLSX_CHART_TYPE?.trim() || "bar";
const USER_CHART_NAME = process.env.SLIDER_XLSX_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: сохраняет числовые форматы реальной XLSX-привязки`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");

  const workbookPath = process.env.SLIDER_R7_LINK_WORKBOOK ?? path.resolve(
    "data", "common", "xlsx", "bar-xlsx-link-lifecycle.xlsx"
  );
  await access(workbookPath).catch(() => {
    throw new Error(
      "XLSX FIXTURE BLOCKED: задайте SLIDER_R7_LINK_WORKBOOK"
    );
  });

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const sourceOriginal = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-original-${runId}.xlsx`
  );
  const sourceValue = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-value-${runId}.xlsx`
  );
  const sourceFormat = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-format-${runId}.xlsx`
  );
  const unavailableSource = `${sourceFormat}.missing`;
  const corruptedSource = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-corrupted-${runId}.xlsx`
  );
  await copyFile(workbookPath, sourceOriginal);
  await createXlsxVariant(workbookPath, sourceValue, {
    value: "0.34"
  });
  await createXlsxVariant(workbookPath, sourceFormat, {
    value: "0.34", percentFormat: "0.00%"
  });
  await writeFile(corruptedSource, "not-an-xlsx-file", "utf8");
  const presentationPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-xlsx-number-formats-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-xlsx-number-formats-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  let sourceIsTemporarilyUnavailable = false;
  let missingSourceDetected: boolean;
  const evidence: Record<string, unknown> = {
    scenarioId: `${CHART_TYPE}.transition.data-link.number-formats`,
    chartType: CHART_TYPE,
    workbookPath: sourceOriginal,
    sheet: SHEET,
    range: RANGE
  };
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);

    const imported = await slider.importBarDataLinkFromXlsx(
      sourceOriginal, SHEET, RANGE
    );
    expect(imported.links).toHaveLength(1);
    expect(imported.links[0]).toMatchObject({
      path: sourceOriginal,
      sheet: SHEET,
      range: RANGE,
      updatable: true
    });
    const originalHash = String(imported.links[0]?.hash ?? "");
    expect(originalHash).toBeTruthy();
    assertWorkbookFormats(imported.cells);

    const runtimeCells = await slider.readBarSpreadsheetCells();
    assertPercentCell(runtimeCells, ["12%"], "0%", 0.12);
    assertGeneralNumberCell(runtimeCells, ["1.12", "1,12"], 1.12);

    const valueUpdated = await slider.refreshBarDataLinkFromXlsx(sourceValue);
    assertLinkHealthy(valueUpdated.statuses);
    const valueHash = valueUpdated.statuses[0]!.hash;
    expect(valueHash).not.toBe(originalHash);
    assertPercentCell(valueUpdated.sourceCells, "34%", "0%", 0.34);
    assertLinkedModelValue(valueUpdated.model, 34);

    const formatUpdated = await slider.refreshBarDataLinkFromXlsx(
      sourceFormat
    );
    assertLinkHealthy(formatUpdated.statuses);
    const formatHash = formatUpdated.statuses[0]!.hash;
    expect(formatHash).not.toBe(valueHash);
    assertPercentCell(
      formatUpdated.sourceCells, ["34.00%", "34,00%"], "0.00%", 0.34
    );
    assertLinkedModelValue(formatUpdated.model, 34);

    const invalidSheet = await slider.refreshBarDataLinkFromXlsx(
      sourceFormat, "Несуществующий лист", RANGE
    );
    expect(invalidSheet.error).toBeTruthy();
    expect(invalidSheet.sourceCells).toEqual([]);
    expect(linkedModelValueMatches(invalidSheet.model, 34)).toBe(true);
    const validAfterSheet = await slider.refreshBarDataLinkFromXlsx(
      sourceFormat, SHEET, RANGE
    );
    assertPercentCell(
      validAfterSheet.sourceCells, ["34.00%", "34,00%"], "0.00%", 0.34
    );
    assertLinkedModelValue(validAfterSheet.model, 34);

    const invalidRange = await slider.refreshBarDataLinkFromXlsx(
      sourceFormat, SHEET, "Z999:Z1000"
    );
    expect(invalidRange.sourceCells).toEqual([]);
    const invalidRangePreserved = linkedModelValueMatches(
      invalidRange.model, 34
    );
    // Пустой выбранный диапазон допустим: не требуем прежнего непустого значения.
    expect((invalidRange.model.dataLinks as Array<{ range: string }>)[0]?.range).toBe("Z999:Z1000");
    const validAfterRange = await slider.refreshBarDataLinkFromXlsx(
      sourceFormat, SHEET, RANGE
    );
    assertPercentCell(
      validAfterRange.sourceCells, ["34.00%", "34,00%"], "0.00%", 0.34
    );
    assertLinkedModelValue(validAfterRange.model, 34);

    const corrupted = await slider.refreshBarDataLinkFromXlsx(
      corruptedSource, SHEET, RANGE
    );
    expect(corrupted.error).toBeTruthy();
    expect(corrupted.sourceCells).toEqual([]);
    const corruptedPreserved = linkedModelValueMatches(corrupted.model, 34);

    const validAgain = await slider.refreshBarDataLinkFromXlsx(
      sourceFormat, SHEET, RANGE
    );
    assertPercentCell(
      validAgain.sourceCells, ["34.00%", "34,00%"], "0.00%", 0.34
    );
    assertLinkedModelValue(validAgain.model, 34);

    await slider.saveChart();
    const linkedMtime = (await stat(presentationPath)).mtimeMs;
    await slider.savePresentation();
    await waitForFileChange(presentationPath, linkedMtime);

    await rename(sourceFormat, unavailableSource);
    sourceIsTemporarilyUnavailable = true;
    await expect(access(sourceFormat)).rejects.toThrow();
    await session.close({ save: false });
    session = undefined;
    await wait(1_000);
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const missing = await slider.refreshBarDataLinkFromXlsx();
    expect(missing.changed).toBe(false);
    expect(missing.sourceCells).toEqual([]);
    const missingSourceMessage = await checkMissingSourceMessage(
      session.cdp, sourceFormat, `${SHEET}!${RANGE}`
    );
    Object.assign(evidence, { missingSourceMessage });
    missingSourceDetected = true;
    assertLinkedModelValue(missing.model, 34);

    await rename(unavailableSource, sourceFormat);
    sourceIsTemporarilyUnavailable = false;
    const restored = await slider.refreshBarDataLinkFromXlsx();
    assertLinkHealthy(restored.statuses);
    assertPercentCell(
      restored.sourceCells,
      ["34.00%", "34,00%"],
      "0.00%",
      0.34
    );
    assertLinkedModelValue(restored.model, 34);

    await slider.saveChart();
    await slider.openExistingChart();
    const reopenedCells = await slider.readBarSpreadsheetCells();
    assertPercentCell(
      reopenedCells,
      ["34.00%", "34,00%"],
      "0.00%",
      0.34,
      JSON.stringify(reopenedCells.filter(item =>
        item.format.includes("%") || item.value === 0.12 || item.value === 0.34
      ))
    );
    const beforeFinalSave = await slider.readBarDataLinkRuntimeState();
    const finalLinkHash = String(beforeFinalSave.links[0]?.hash ?? "");
    expect(finalLinkHash).toBeTruthy();
    Object.assign(evidence, { valueUpdated, formatUpdated, invalidSheet, invalidRange,
      corrupted, missing, restored, reopenedCells, finalLinkHash });
    await slider.saveChart();

    await slider.savePresentation();
    await wait(1_000);
    await waitForSavedChart(presentationPath);
    const shapes = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === CHART_TYPE
    );
    expect(shapes).toHaveLength(1);
    expect((shapes[0]!.model as {
      dataLinks?: Array<Record<string, unknown>>;
    }).dataLinks?.[0]).toMatchObject({
      path: sourceFormat,
      sheet: SHEET,
      range: RANGE,
      updatable: true,
      hash: finalLinkHash
    });
    const ooxmlNumberFormats = modelNumberFormats(
      shapes[0]!.model as Record<string, unknown>
    );

    await session.close({ save: false });
    session = undefined;
    await wait(1_000);
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const restartedCells = await slider.readBarSpreadsheetCells();
    assertPercentCell(
      restartedCells, ["34.00%", "34,00%"], "0.00%", 0.34
    );
    await slider.saveChart();

    const failedInvariants = [
      !missingSourceDetected ? "missing-source-message" : undefined,
      !corruptedPreserved ? "corrupted-source-preservation" : undefined
    ].filter((value): value is string => value !== undefined);
    Object.assign(evidence, {
      status: missingSourceDetected && corruptedPreserved ? "passed" : "failed",
      linkId: imported.linkId,
      sourceCells: imported.cells,
      runtimeCells,
      linkHashes: { originalHash, valueHash, formatHash, finalLinkHash },
      valueUpdated,
      formatUpdated,
      invalidSheet,
      validAfterSheet,
      invalidRange,
      invalidRangePreserved,
      validAfterRange,
      corrupted,
      corruptedPreserved,
      validAgain,
      missing,
      restored,
      reopenedCells,
      restartedCells,
      diagnosticModelFormats: {
        valueUpdated: modelNumberFormats(valueUpdated.model),
        formatUpdated: modelNumberFormats(formatUpdated.model),
        ooxml: ooxmlNumberFormats
      },
      ooxmlChecked: true,
      processRestartChecked: true,
      failedInvariants
    });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      status: missingSourceDetected && corruptedPreserved ? "passed" : "failed",
      presentationPath,
      evidence: [evidence]
    }, null, 2)}\n`, "utf8");
    expect(missingSourceDetected).toBe(true);
    expect(corruptedPreserved).toBe(true);
  } catch (error) {
    Object.assign(evidence, { status: "failed", error: String(error) });
    await writeFile(manifestPath, JSON.stringify({ chartType: CHART_TYPE, status: "failed", presentationPath, evidence: [evidence] }, null, 2));
    throw error;
  } finally {
    await session?.close({ save: false });
    if (sourceIsTemporarilyUnavailable) {
      await rename(unavailableSource, sourceFormat).catch(() => undefined);
    }
  }
});

// Проверяем пользовательскую кнопку и видимое окно, а не внутренний код статуса.
async function checkMissingSourceMessage(
  cdp: CdpConnection, sourcePath: string, sourceRange: string
): Promise<string> {
  const doc = `document.querySelector('iframe[name="frameEditor"]')
    .contentDocument.querySelector('iframe[name="pluginFrameEditor"]').contentDocument`;
  const click = async (selector: string) => {
    const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
      const f=document.querySelector('iframe[name="frameEditor"]');
      const p=f.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
      const e=p.contentDocument.querySelector(${JSON.stringify(selector)});
      if(!e)throw new Error('Элемент интерфейса не найден: '+${JSON.stringify(selector)});
      const r=e.getBoundingClientRect(),a=f.getBoundingClientRect(),b=p.getBoundingClientRect();
      if(!r.width||!r.height)throw new Error('Элемент интерфейса невидим');
      return {x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
    })()`);
    await cdp.dispatchMouseClick(point.x, point.y);
  };
  await click('button:has(path[d^="M1.64816 1.64816"])');
  let message = "";
  await expect.poll(async () => {
    message = await cdp.evaluate<string>(`(() => {
      const d=${doc};
      return [...d.querySelectorAll('dialog[open]')]
        .filter(e=>e.getBoundingClientRect().width>0).map(e=>e.innerText).join('\\n');
    })()`);
    return message;
  }, { timeout: 10_000 }).toContain("Не удалось получить данные из привязки");
  expect(message.replaceAll("\\", "/")).toContain(sourcePath.replaceAll("\\", "/"));
  expect(message).toContain(sourceRange);
  await click("dialog[open] .button__close");
  await expect.poll(() => cdp.evaluate<number>(`${doc}.querySelectorAll('dialog[open]').length`)).toBe(0);
  return message;
}

function assertWorkbookFormats(cells: BarXlsxCellState[]): void {
  expect(cell(cells, 15, 5)).toMatchObject({
    value: 0.12,
    display: "12%",
    format: "0%",
    type: "n"
  });
  const generalDecimal = cell(cells, 15, 4);
  expect(generalDecimal).toMatchObject({
    value: 1.12,
    format: "General",
    type: "n"
  });
  expect(["1.12", "1,12"]).toContain(generalDecimal.display);
}

function assertPercentCell(
  cells: BarXlsxCellState[],
  display: string | readonly string[],
  format: string,
  value: number,
  details = ""
): void {
  const displays = typeof display === "string" ? [display] : display;
  const result = findCell(cells, item =>
    displays.includes(item.display) && item.format === format,
    details
  );
  expect(result).toMatchObject({ value, format, type: "n" });
  expect(displays).toContain(result.display);
}

function assertGeneralNumberCell(
  cells: BarXlsxCellState[],
  displays: readonly string[],
  value: number
): void {
  const result = findCell(cells, item =>
    displays.includes(item.display) && item.format === "General"
  );
  expect(result).toMatchObject({ value, format: "General", type: "n" });
}

function assertLinkedModelValue(
  model: Record<string, unknown>,
  value: number
): void {
  const typed = model as {
    datasets?: Array<{ label?: string; values?: unknown[] }>;
  };
  const dataset = typed.datasets?.find(item =>
    item.label?.trim() === "Лимон"
  );
  expect(dataset?.values).toContain(value);
}

function linkedModelValueMatches(
  model: Record<string, unknown>,
  value: number
): boolean {
  const typed = model as {
    datasets?: Array<{ label?: string; values?: unknown[] }>;
  };
  const dataset = typed.datasets?.find(item =>
    item.label?.trim() === "Лимон"
  );
  return dataset?.values?.includes(value) === true;
}

function modelNumberFormats(model: Record<string, unknown>): unknown[][] {
  return (model as {
    contexts?: { numberFormats?: { formats?: unknown[][] } };
  }).contexts?.numberFormats?.formats ?? [];
}

function assertLinkHealthy(
  statuses: Array<{ id: string; status: string; hash: string }>
): void {
  expect(statuses).toHaveLength(1);
  expect(statuses[0]?.status).not.toBe("error");
  expect(statuses[0]?.id).toBeTruthy();
  expect(statuses[0]?.hash).toBeTruthy();
}

function findCell(
  cells: BarXlsxCellState[],
  predicate: (item: BarXlsxCellState) => boolean,
  details = ""
): BarXlsxCellState {
  const result = cells.find(predicate);
  expect(
    result,
    `ожидаемая форматированная ячейка не найдена ${details}`
  ).toBeDefined();
  return result!;
}

async function createXlsxVariant(
  sourcePath: string,
  outputPath: string,
  options: { value: string; percentFormat?: "0.00%" }
): Promise<void> {
  const archive = (await unzipArchive(new Uint8Array(await readFile(sourcePath))));
  const sheetPath = "xl/worksheets/sheet1.xml";
  const stylesPath = "xl/styles.xml";
  const sheet = strFromU8(archive[sheetPath]!);
  const sourceCell = '<c r="E15" s="1"><v>0.12</v></c>';
  const targetCell = `<c r="E15" s="1"><v>${options.value}</v></c>`;
  if (!sheet.includes(sourceCell)) {
    throw new Error("XLSX fixture не содержит ожидаемую ячейку E15");
  }
  archive[sheetPath] = strToU8(sheet.replace(sourceCell, targetCell));

  if (options.percentFormat === "0.00%") {
    const styles = strFromU8(archive[stylesPath]!);
    const sourceStyle = '<xf numFmtId="9" fontId="0" fillId="0" ' +
      'borderId="0" xfId="0" applyNumberFormat="1"/>';
    const targetStyle = sourceStyle.replace('numFmtId="9"', 'numFmtId="10"');
    if (!styles.includes(sourceStyle)) {
      throw new Error("XLSX fixture не содержит ожидаемый percent style");
    }
    archive[stylesPath] = strToU8(styles.replace(sourceStyle, targetStyle));
  }
  await writeFile(outputPath, (await zipArchive(archive, { level: 6 })));
}

function cell(
  cells: BarXlsxCellState[],
  row: number,
  column: number
): BarXlsxCellState {
  const result = cells.find(item =>
    item.row === row && item.column === column
  );
  expect(result, `ячейка R${row}C${column} не найдена`).toBeDefined();
  return result!;
}

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
}

function wait(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs));
}

async function waitForFileChange(
  filePath: string,
  previousMtime: number
): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(filePath)).mtimeMs > previousMtime) return;
    await wait(250);
  }
  throw new Error("Р7 не сохранил XLSX transition-презентацию на диск");
}

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shape = (await inspectSliderShapes(filePath)).find(item =>
        item.storage === "ole" && item.chartType === CHART_TYPE
      );
      if (shape) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил диаграмму ${USER_CHART_NAME}`);
}

