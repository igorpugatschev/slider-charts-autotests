import { mkdir, stat } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

test("изменяет bar, выполняет undo/redo и повторно открывает редактор", async () => {
  test.setTimeout(120_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 smoke отключён");

  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-lifecycle-${Date.now()}.pptx`
  );
  await createBlankPresentation(presentationPath);

  const initialData = [
    [null, "План", "Факт"],
    ["A", 10, 12],
    ["B", 20, 18]
  ];
  const changedData = initialData.map(row => [...row]);
  changedData[1]![2] = 15;
  const reopenedData = changedData.map(row => [...row]);
  reopenedData[2]![1] = 24;

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await waitForOfficeUi();
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.createChart();
    await slider.setData(initialData);
    const initialFingerprint = await slider.readChartFingerprint();
    await slider.setData(changedData);
    const changedFingerprint = await slider.readChartFingerprint();
    expect(changedFingerprint).not.toBe(initialFingerprint);
    await slider.undo(initialFingerprint);
    await slider.redo(changedFingerprint);
    await slider.saveChart();

    await slider.openExistingChart();
    await expect(slider.readDataState()).resolves.toEqual({
      rows: reopenedData.length,
      columns: reopenedData[0]!.length,
      values: changedData
    });
    await slider.setData(reopenedData);
    await slider.commitExistingBarData(reopenedData);
    const savedAt = (await stat(presentationPath)).mtimeMs;
    await slider.savePresentation();
    await waitForFileChange(presentationPath, savedAt);
    const savedBar = (await inspectSliderShapes(presentationPath))
      .find(shape => shape.storage === "ole" && shape.chartType === "bar");
    expect(savedBar?.model.datasets).toMatchObject([
      { label: "A", values: [10, 15] },
      { label: "B", values: [24, 18] }
    ]);
  } finally {
    await session?.close({ save: false });
  }
});

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

async function waitForFileChange(
  filePath: string,
  previousMtime: number
): Promise<number> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const current = (await stat(filePath)).mtimeMs;
    if (current > previousMtime) {
      return current;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р7 не сохранил изменения презентации на диск");
}
