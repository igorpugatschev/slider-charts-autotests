import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver, type SliderDataValue } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const SAVED: SliderDataValue[][] = [
  [null, "До", "После"],
  ["100%=", 30, 30],
  ["Серия", 12, 18]
];
const UNSAVED: SliderDataValue[][] = [
  [null, "До", "После"],
  ["100%=", 30, 30],
  ["Серия", 999, 18]
];

test("100% гистограмма: аварийное закрытие не сохраняет изменение", async () => {
  test.setTimeout(150_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 crash recovery отключён");

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `percent-crash-recovery-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `percent-crash-recovery-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.createChart();
    await slider.setData(SAVED);
    await expectData(slider, SAVED);
    await slider.saveChart();
    await savePresentation(slider, presentationPath);

    const savedShape = await readPercentShape(presentationPath);
    const savedModel = JSON.stringify(savedShape.model);
    await slider.openExistingChart();
    await slider.setData(UNSAVED);
    await expectData(slider, UNSAVED);
    await session.close({ save: false });
    session = undefined;
    await new Promise(resolve => setTimeout(resolve, 1_000));

    const afterCrashShape = await readPercentShape(presentationPath);
    expect(JSON.stringify(afterCrashShape.model)).toBe(savedModel);

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    await expectData(slider, SAVED);
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      ruleId: "BAR-A123",
      chartType: "100percent",
      status: "passed",
      states: [
        "сохранено", "несохранённое изменение", "закрытие процессов",
        "новый запуск", "восстановлено сохранённое"
      ],
      checks: {
        unsavedVisibleBeforeClose: true,
        persistedModelUnchanged: true,
        compactSheetRestoredAfterRestart: true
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
  const expected = values.map(row => [...row]);
  expected[0]![0] = null;
  await expect(slider.readDataState()).resolves.toEqual({
    rows: expected.length,
    columns: expected[0]!.length,
    values: expected
  });
}

async function savePresentation(
  slider: SliderDiagramDriver,
  presentationPath: string
): Promise<void> {
  const previousMtime = (await stat(presentationPath)).mtimeMs;
  await slider.savePresentation();
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(presentationPath)).mtimeMs > previousMtime) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р-7 не сохранил recovery-презентацию на диск");
}

async function readPercentShape(presentationPath: string) {
  const shape = (await inspectSliderShapes(presentationPath)).find(item =>
    item.storage === "ole" && item.chartType === "100percent"
  );
  expect(shape, "OLE процентной диаграммы не найден").toBeDefined();
  return shape!;
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}
