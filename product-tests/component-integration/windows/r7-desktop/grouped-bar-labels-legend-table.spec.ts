import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarDataTableRuntimeState,
  type BarLegendRuntimeState,
  type CreateBarOptions,
  type PercentLabelRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "Категория A", "Категория B"],
  ["План", 25.12, 40],
  ["Факт", 74.88, 60]
];
const XLSX_RANGE = "A1:D4";
const XLSX_FORMAT = "#,##0.00";
const XLSX_DISPLAY = /1(?:[ ,.]?)234[.,]57/;

test("Гистограмма с группировкой: подписи, легенда и таблица сохраняются", async () => {
  test.setTimeout(540_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 groupedBar wave отключён");
  const workbookPath = path.resolve(
    "data", "common", "xlsx", "bar-number-format-matrix.xlsx"
  );
  await access(workbookPath);
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `grouped-bar-labels-legend-table-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `grouped-bar-labels-legend-table-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = {};
  const defects: string[] = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);

    await createGroupedBar(slider);
    await slider.setData(DATA);
    await wait(500);
    await slider.setBarLabelFormats(true);
    const labelsBefore = visibleUserLabels(await slider.readPercentLabelRuntimeState());
    if (!labelsBefore.some(text => /25[.,]12/.test(text)) ||
        !labelsBefore.some(text => /74[.,]88/.test(text))) {
      defects.push(
        "числовой формат с двумя знаками не применился к видимым подписям: " +
        JSON.stringify(labelsBefore)
      );
    }
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.labelsBefore = labelsBefore;
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createGroupedBar(slider);
    await slider.setData(DATA);
    await wait(500);
    const legendApplied = await slider.setBarLegendSettings("basic");
    expect(legendApplied.checks).toMatchObject({
      hidden: true, restored: true, position: true, align: true, font: true
    });
    const hidden = await slider.setBarLegendItemHidden(true);
    expect(hidden.visibleLegendTexts).not.toContain(hidden.label);
    const restored = await slider.setBarLegendItemHidden(false);
    expect(restored.visibleLegendTexts).toContain(restored.label);
    const legendBefore = await slider.readBarLegendRuntimeState();
    assertLegend(legendBefore);
    if (!["План", "Факт"].every(text => legendBefore.itemTexts.includes(text))) {
      defects.push(
        "легенда не соответствует названиям исходных серий План/Факт: " +
        JSON.stringify(legendBefore.itemTexts)
      );
    }
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.legendBefore = { legendApplied, hidden, restored, legendBefore };
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(3);
    await createGroupedBar(slider);
    const imported = await slider.importBarDataLinkFromXlsx(
      workbookPath, "Decimal2", XLSX_RANGE
    );
    const expectedDisplays = imported.cells
      .filter(cell => cell.format === XLSX_FORMAT && XLSX_DISPLAY.test(cell.display))
      .map(cell => cell.display);
    expect(expectedDisplays.length).toBeGreaterThan(0);
    await slider.setBarLegendSettings("all-options");
    const tableBefore = await slider.readBarDataTableRuntimeState();
    assertTable(tableBefore, expectedDisplays);
    evidence.tableBefore = { expectedDisplays, tableBefore };
    await slider.saveChart();

    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 3);
    await session.close({ save: false });
    session = undefined;
    await wait(2_000);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await slider.goToSlide(1);
    await slider.openExistingChart();
    const labelsAfter = visibleUserLabels(await slider.readPercentLabelRuntimeState());
    expect(labelsAfter).toEqual(labelsBefore);
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.labelsAfter = labelsAfter;
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    const legendAfter = await slider.readBarLegendRuntimeState();
    assertLegend(legendAfter);
    expect(legendAfter.itemTexts).toEqual(legendBefore.itemTexts);
    expect(await slider.readBarLegendItemState()).toMatchObject({ conditional: "legend" });
    expect((await slider.readDataState()).values).toEqual(DATA);
    evidence.legendAfter = legendAfter;
    await slider.saveChart();

    await slider.goToSlide(3);
    await slider.openExistingChart();
    const tableAfter = await slider.readBarDataTableRuntimeState();
    assertTable(tableAfter, expectedDisplays);
    evidence.tableAfter = tableAfter;
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "Гистограмма с группировкой",
      chartTypeId: "groupedBar",
      status: defects.length === 0 ? "passed" : "known-defect",
      ruleIds: ["BAR-A061", "BAR-A080", "BAR-A081", "BAR-A083"],
      slides: { labels: 1, legend: 2, dataTable: 3 },
      checked: [
        "числовой формат подписи отдельного столбца",
        "оформление легенды и скрытие/восстановление серии без изменения данных",
        "таблица данных и формат числа из XLSX",
        "сохранение и восстановление после полного перезапуска Р-7"
      ],
      evidence,
      defects,
      presentationPath,
      workbookPath
    }, null, 2)}\n`, "utf8");
    test.fail(defects.length > 0, defects.join("; "));
    expect(defects).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

async function createGroupedBar(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  const creation: CreateBarOptions = {
    direction: "up", rounded: false, gradient: false,
    axes: true, embedTheme: false
  };
  await slider.setCreationOptions(creation);
  await slider.createChart();
  await slider.setTotalRow(false);
}

function visibleUserLabels(state: PercentLabelRuntimeState): readonly string[] {
  const userKeys = new Set(state.resolvedLabels
    .filter(label => !label.isSystem)
    .map(label => `${label.datasetIndex}:${label.dataIndex}`));
  return state.visibleLabels
    .filter(label => label.visible &&
      userKeys.has(`${label.datasetIndex}:${label.dataIndex}`))
    .map(label => label.text)
    .filter(Boolean)
    .sort();
}

function assertLegend(state: BarLegendRuntimeState): void {
  expect(state).toMatchObject({
    display: true,
    position: "bottom",
    align: "end",
    font: { family: "Arial", size: 16, style: "italic", weight: "bold" }
  });
  expect(state.itemTexts.length).toBeGreaterThan(0);
  expect(state.legendBox.width).toBeGreaterThan(0);
  expect(state.legendBox.height).toBeGreaterThan(0);
}

function assertTable(
  state: BarDataTableRuntimeState,
  expectedDisplays: readonly string[]
): void {
  expect(state.visible).toBe(true);
  expect(state.foregroundPixels).toBeGreaterThan(100);
  expect(state.bounds.right).toBeGreaterThan(state.bounds.left);
  expect(state.bounds.bottom).toBeGreaterThan(state.bounds.top);
  const actualDisplays = state.rows.flat()
    .filter(cell => cell.format === XLSX_FORMAT && XLSX_DISPLAY.test(cell.display))
    .map(cell => cell.display);
  expect(actualDisplays).toEqual(expect.arrayContaining([...expectedDisplays]));
}

async function waitForSavedCharts(filePath: string, expected: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(item =>
        item.storage === "ole" && item.chartType === "groupedBar"
      ).length;
      if (count === expected) return;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await wait(250);
  }
  throw new Error(`Р-7 не сохранил ${expected} группированные гистограммы`);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
