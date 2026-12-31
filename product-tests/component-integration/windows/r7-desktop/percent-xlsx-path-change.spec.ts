import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { strFromU8, strToU8 } from "fflate";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const SHEET = "Лист1";
const RANGE = "B13:I16";
const CHART_TYPE = process.env.SLIDER_LINK_PATH_CHART_TYPE?.trim() ||
  "100percent";
const USER_CHART_NAME = process.env.SLIDER_LINK_PATH_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: смена файла сохраняет диапазон и откатывается при ошибке`, async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");
  const fixture = path.resolve(
    "data", "common", "xlsx", "bar-xlsx-link-lifecycle.xlsx"
  );
  await access(fixture);
  await mkdir(options.artifactRoot, { recursive: true });

  const runId = Date.now();
  const firstSource = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-path-first-${runId}.xlsx`
  );
  const secondSource = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-path-second-${runId}.xlsx`
  );
  const missingSource = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-path-missing-${runId}.xlsx`
  );
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-path-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-path-${runId}.json`
  );
  await copyFile(fixture, firstSource);
  await createValueVariant(fixture, secondSource, "0.34");
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = {
    scenarioId: `${CHART_TYPE}.transition.data-link.change-path`,
    sheet: SHEET,
    range: RANGE,
    firstSource,
    secondSource,
    missingSource
  };
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(CHART_TYPE);
    await slider.createChart();
    if (CHART_TYPE === "100percent") await slider.setTotalRow(false);

    const imported = await slider.importBarDataLinkFromXlsx(
      firstSource, SHEET, RANGE
    );
    expect(imported.links[0]).toMatchObject({
      path: firstSource,
      sheet: SHEET,
      range: RANGE
    });
    await slider.saveChart();
    await slider.savePresentation();

    const successfulAction = await slider.changeBarDataLinkFileFromManager(
      secondSource
    );
    expect(successfulAction.confirmationShown).toBe(true);
    expect(successfulAction.errorShown).toBe(false);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const changed = await slider.refreshBarDataLinkFromXlsx();
    expect(changed.links[0]).toMatchObject({
      path: secondSource,
      sheet: SHEET,
      range: RANGE
    });
    expect(modelHasValue(changed.model, 34)).toBe(true);
    await slider.saveChart();

    const failedAction = await slider.changeBarDataLinkFileFromManager(
      missingSource
    );
    expect(failedAction.confirmationShown).toBe(true);
    expect(failedAction.errorShown).toBe(true);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const rolledBack = await slider.refreshBarDataLinkFromXlsx();
    expect(rolledBack.links[0]).toMatchObject({
      path: secondSource,
      sheet: SHEET,
      range: RANGE
    });
    expect(modelHasValue(rolledBack.model, 34)).toBe(true);
    await slider.saveChart();
    const accessBeforeSave = await slider.readPresentationAccessState();
    expect(accessBeforeSave.readOnlyMarkers).toEqual([]);
    expect(accessBeforeSave.documentInfo.ReadOnly).not.toBe(true);
    expect(accessBeforeSave.documentInfo.ViewMode).not.toBe(true);
    await slider.savePresentation();
    await wait(3_000);
    const persistedBeforeRestart = await readPersistedLink(presentationPath);
    const persistencePreserved = persistedBeforeRestart?.path === secondSource &&
      persistedBeforeRestart.sheet === SHEET &&
      persistedBeforeRestart.range === RANGE;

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
    const restarted = await slider.refreshBarDataLinkFromXlsx();
    const restartPreserved = restarted.links[0]?.path === secondSource &&
      restarted.links[0]?.sheet === SHEET &&
      restarted.links[0]?.range === RANGE &&
      modelHasValue(restarted.model, 34);
    await slider.saveChart();

    const shapes = (await inspectSliderShapes(presentationPath)).filter(
      item => item.storage === "ole" && item.chartType === CHART_TYPE
    );
    expect(shapes).toHaveLength(1);
    const persistedLink = (shapes[0]!.model as {
      dataLinks?: Array<Record<string, unknown>>;
    }).dataLinks?.[0];
    const failedInvariants = [
      !persistencePreserved ? "новый путь не сохранён в PPTX" : undefined,
      !restartPreserved ? "после перезапуска восстановлен старый путь" : undefined
    ].filter((item): item is string => item !== undefined);
    Object.assign(evidence, {
      status: failedInvariants.length ? "known-defect" : "passed",
      successfulAction,
      failedAction,
      changed,
      rolledBack,
      accessBeforeSave,
      persistedBeforeRestart,
      restarted,
      persistedLink,
      ooxmlChecked: true,
      processRestartChecked: true,
      failedInvariants
    });
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      status: failedInvariants.length ? "known-defect" : "passed",
      presentationPath,
      evidence: [evidence]
    }, null, 2)}\n`, "utf8");
    if (failedInvariants.length) {
      test.fail(true, `BUG-R7-BAR-035: ${failedInvariants.join("; ")}`);
    }
    expect(persistencePreserved).toBe(true);
    expect(restartPreserved).toBe(true);
  } finally {
    await session?.close({ save: false });
  }
});

function modelHasValue(model: Record<string, unknown>, value: number): boolean {
  const datasets = (model as {
    datasets?: Array<{ label?: string; values?: unknown[] }>;
  }).datasets ?? [];
  return datasets.some(item =>
    item.label?.trim() === "Лимон" && item.values?.includes(value)
  );
}

async function createValueVariant(
  sourcePath: string,
  outputPath: string,
  value: string
): Promise<void> {
  const archive = (await unzipArchive(new Uint8Array(await readFile(sourcePath))));
  const sheetPath = "xl/worksheets/sheet1.xml";
  const sheet = strFromU8(archive[sheetPath]!);
  const sourceCell = '<c r="E15" s="1"><v>0.12</v></c>';
  if (!sheet.includes(sourceCell)) {
    throw new Error("XLSX fixture не содержит ожидаемую ячейку E15");
  }
  archive[sheetPath] = strToU8(sheet.replace(
    sourceCell,
    `<c r="E15" s="1"><v>${value}</v></c>`
  ));
  await writeFile(outputPath, (await zipArchive(archive, { level: 6 })));
}

function wait(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs));
}

async function readPersistedLink(
  filePath: string
): Promise<Record<string, unknown> | undefined> {
  const shape = (await inspectSliderShapes(filePath)).find(item =>
    item.storage === "ole" && item.chartType === CHART_TYPE
  );
  return (shape?.model as {
    dataLinks?: Array<Record<string, unknown>>;
  } | undefined)?.dataLinks?.[0];
}
