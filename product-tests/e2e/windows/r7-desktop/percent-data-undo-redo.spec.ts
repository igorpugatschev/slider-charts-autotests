import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type SliderDataState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";
import { BAR_STRUCTURE_DATA } from "../../../../src/scenarios/bar/bar-data.js";

const VALUE_A = withCell(BAR_STRUCTURE_DATA, 2, 1, 30);
const VALUE_B = withCell(BAR_STRUCTURE_DATA, 2, 1, 40);

test("100% гистограмма: отмена и повтор восстанавливают данные", async () => {
  test.setTimeout(120_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 regression отключён");

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot,
    `percent-data-undo-redo-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `percent-data-undo-redo-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);

    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.createChart();
    await slider.setData(BAR_STRUCTURE_DATA);
    await expectData(slider, BAR_STRUCTURE_DATA);

    await slider.editDataCellThroughUi(2, 1, 30);
    await expectData(slider, VALUE_A);
    const valueAFingerprint = await slider.readChartFingerprint();

    await slider.editDataCellThroughUi(2, 1, 40);
    await expectData(slider, VALUE_B);
    const valueBFingerprint = await slider.readChartFingerprint();

    await slider.editDataCellThroughUi(2, 1, 12);
    await expectData(slider, BAR_STRUCTURE_DATA);
    const resetFingerprint = await slider.readChartFingerprint();

    await slider.undoDataEdit();
    await expectData(slider, VALUE_B);
    expect(await slider.readChartFingerprint()).toBe(valueBFingerprint);

    await slider.redoDataEdit();
    await expectData(slider, BAR_STRUCTURE_DATA);
    expect(await slider.readChartFingerprint()).toBe(resetFingerprint);
    expect(new Set([valueAFingerprint, valueBFingerprint, resetFingerprint]).size)
      .toBe(3);

    await slider.saveChart();
    await slider.openExistingChart();
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.saveChart();
    await slider.savePresentation();

    const saved = await waitForSavedPercentChart(presentationPath);
    expect(saved).toHaveLength(1);

    await writeFile(manifestPath, `${JSON.stringify({
      ruleId: "BAR-A122",
      chartType: "100percent",
      status: "passed",
      states: [
        "исходные данные", "значение A", "значение B", "сброс",
        "отмена", "повтор", "сохранение", "повторное открытие"
      ],
      checks: {
        compactSheet: true,
        visibleChart: true,
        savedOleType: true
      },
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function expectData(
  slider: SliderDiagramDriver,
  values: SliderDataValue[][]
): Promise<void> {
  const expected = normalize(values);
  const deadline = Date.now() + 3_000;
  let actual = await slider.readDataState();
  while (JSON.stringify(actual) !== JSON.stringify(expected) &&
      Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    actual = await slider.readDataState();
  }
  expect(actual).toEqual(expected);
}

function normalize(values: SliderDataValue[][]): SliderDataState {
  const normalized = values.map(row => [...row]);
  if (normalized[0]) normalized[0][0] = null;
  if (normalized[1]) normalized[1][0] = "100%=";
  return {
    rows: normalized.length,
    columns: normalized[0]?.length ?? 0,
    values: normalized
  };
}

function withCell(
  source: SliderDataValue[][],
  row: number,
  column: number,
  value: SliderDataValue
): SliderDataValue[][] {
  const result = source.map(item => [...item]);
  result[row]![column] = value;
  return result;
}

async function waitForOfficeUi(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 3_000));
}

async function waitForSavedPercentChart(presentationPath: string) {
  const deadline = Date.now() + 10_000;
  let saved = (await inspectSliderShapes(presentationPath)).filter(
    shape => shape.storage === "ole" && shape.chartType === "100percent"
  );
  while (saved.length === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 250));
    saved = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === "100percent"
    );
  }
  return saved;
}
