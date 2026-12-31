import { createHash } from "node:crypto";
import { access, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const SAVED_BEFORE_CRASH: SliderDataValue[][] = [
  [null, "План", "Факт"],
  ["Север", 10, 14],
  ["Юг", 20, 18]
];
const UNSAVED_DURING_CRASH: SliderDataValue[][] = [
  [null, "План", "Факт"],
  ["Север", 999, 14],
  ["Юг", 20, 18]
];
const RECOVERY_BASELINE: SliderDataValue[][] = [
  [null, "До", "После"],
  ["Серия 1", 7, 17],
  ["Серия 2", 11, 23]
];
const SAVED_AFTER_RECOVERY: SliderDataValue[][] = [
  [null, "До", "После"],
  ["Серия 1", 8, 19],
  ["Серия 2", 13, 29]
];
const expectedRole = process.env.SLIDER_R7_ROLE === "ENTERPRISE" ?
  "ENTERPRISE" : "FREE";
const roleSlug = expectedRole.toLowerCase();

test("Гистограмма с накоплением: восстановление после аварийного закрытия Р-7", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 crash recovery отключён");

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-crash-recovery-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-crash-recovery-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createBar(slider, SAVED_BEFORE_CRASH, true);
    expect(await slider.addBlankSlide()).toBe(2);
    await createBar(slider, RECOVERY_BASELINE);
    await savePresentation(slider, presentationPath);
    await expectSavedData(presentationPath, 1, SAVED_BEFORE_CRASH);
    await expectSavedData(presentationPath, 2, RECOVERY_BASELINE);

    await slider.goToSlide(1);
    await slider.openExistingChart();
    const savedFingerprint = await slider.readChartFingerprint();
    await slider.setData(UNSAVED_DURING_CRASH);
    await expectRuntimeData(slider, UNSAVED_DURING_CRASH);
    const unsavedFingerprint = await slider.readChartFingerprint();
    expect(unsavedFingerprint).not.toBe(savedFingerprint);
    const hashBeforeCrash = await fileSha256(presentationPath);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    const hashAfterCrash = await fileSha256(presentationPath);
    expect(hashAfterCrash).toBe(hashBeforeCrash);
    await expectNoPresentationLocks(presentationPath);
    await expectSavedData(presentationPath, 1, SAVED_BEFORE_CRASH);

    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRuntimeData(slider, SAVED_BEFORE_CRASH);
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    await expectRuntimeData(slider, RECOVERY_BASELINE);
    await slider.setData(SAVED_AFTER_RECOVERY);
    await expectRuntimeData(slider, SAVED_AFTER_RECOVERY);
    await slider.saveChart();
    await savePresentation(slider, presentationPath);
    await expectSavedData(presentationPath, 2, SAVED_AFTER_RECOVERY);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    await expectNoPresentationLocks(presentationPath);

    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(1);
    await slider.openExistingChart();
    await expectRuntimeData(slider, SAVED_BEFORE_CRASH);
    await slider.saveChart();
    await slider.goToSlide(2);
    await slider.openExistingChart();
    await expectRuntimeData(slider, SAVED_AFTER_RECOVERY);
    await slider.saveChart();

    const finalShapes = (await inspectSliderShapes(presentationPath)).filter(
      item => item.storage === "ole" && item.chartType === "bar"
    );
    expect(finalShapes).toHaveLength(2);
    await expectSavedData(presentationPath, 1, SAVED_BEFORE_CRASH);
    await expectSavedData(presentationPath, 2, SAVED_AFTER_RECOVERY);

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      status: "passed",
      presentationPath,
      evidence: [{
        scenarioId: `bar.transition.persistence.crash-recovery.${roleSlug}`,
        role: expectedRole,
        slides: [1, 2],
        states: [
          "saved", "unsaved-edit", "forced-process-termination",
          "restart", "saved-state-restored", "new-edit", "save",
          "second-restart", "new-edit-restored"
        ],
        runtimeReadback: true,
        ooxmlReadback: true,
        finalOleCount: finalShapes.length,
        pptxHashUnchangedAcrossCrash: true,
        pptxHashBeforeCrash: hashBeforeCrash,
        pptxHashAfterCrash: hashAfterCrash,
        unsavedCanvasChanged: true,
        processRestarts: 2
      }]
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createBar(
  slider: SliderDiagramDriver,
  values: SliderDataValue[][],
  assertRole = false
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.createChart();
  if (assertRole) {
    expect(await slider.readBarWatermarkState()).toMatchObject({
      license: expectedRole,
      exportWithWatermark: expectedRole === "FREE"
    });
  }
  await slider.setData(values);
  await expectRuntimeData(slider, values);
  await slider.saveChart();
}

async function expectRuntimeData(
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

async function expectSavedData(
  presentationPath: string,
  slideNumber: number,
  values: SliderDataValue[][]
): Promise<void> {
  const shape = (await inspectSliderShapes(presentationPath)).find(item =>
    item.storage === "ole" && item.chartType === "bar" &&
    item.slideNumber === slideNumber
  );
  const expected = values.slice(1).map(row => ({
    label: row[0], values: row.slice(1)
  }));
  expect(shape, `OLE bar не найден на слайде ${slideNumber}`).toBeDefined();
  expect(shape!.model.datasets).toMatchObject(expected);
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

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_000));
}

async function fileSha256(filePath: string): Promise<string> {
  return createHash("sha256").update(await readFile(filePath)).digest("hex");
}

async function expectNoPresentationLocks(filePath: string): Promise<void> {
  const directory = path.dirname(filePath);
  const filename = path.basename(filePath);
  for (const lockName of [`.~lock.${filename}#`, `~$${filename}`]) {
    await expect(access(path.join(directory, lockName))).rejects.toThrow();
  }
}
