import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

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
const CHART_TYPE = process.env.SLIDER_LINK_BREAK_CHART_TYPE?.trim() ||
  "100percent";
const USER_CHART_NAME = process.env.SLIDER_LINK_BREAK_CHART_NAME?.trim() ||
  (CHART_TYPE === "100percent" ?
    "100% гистограмма с накоплением" : "Гистограмма с накоплением");
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: разрыв и восстановление XLSX-привязки`, async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");
  const workbookPath = path.resolve(
    "data", "common", "xlsx", "bar-xlsx-link-lifecycle.xlsx"
  );
  await access(workbookPath);
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-break-restore-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-link-break-restore-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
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
      workbookPath, SHEET, RANGE
    );
    const linkedRuntime = await slider.readBarDataLinkRuntimeState();
    const originalValues = userCells(linkedRuntime.cells);
    const originalId = imported.linkId;

    const broken = await slider.removeBarDataLinkFromEditor();
    expect(broken.links).toEqual([]);
    expect(userCells(broken.cells)).toEqual(originalValues);
    await slider.saveChart();
    await slider.savePresentation();
    await slider.openExistingChart();
    const reopenedBroken = await slider.readBarDataLinkRuntimeState();
    expect(reopenedBroken.links).toEqual([]);
    expect(userCells(reopenedBroken.cells)).toEqual(originalValues);

    const restored = await slider.importBarDataLinkFromXlsx(
      workbookPath, SHEET, RANGE
    );
    expect(restored.linkId).not.toBe(originalId);
    expect(restored.links).toHaveLength(1);
    expect(restored.links[0]).toMatchObject({
      path: workbookPath,
      sheet: SHEET,
      range: RANGE
    });
    const restoredRuntime = await slider.readBarDataLinkRuntimeState();
    expect(userCells(restoredRuntime.cells)).toEqual(originalValues);
    await slider.saveChart();
    const accessBeforeSave = await slider.readPresentationAccessState();
    expect(accessBeforeSave.readOnlyMarkers).toEqual([]);
    expect(accessBeforeSave.documentInfo.ReadOnly).not.toBe(true);
    expect(accessBeforeSave.documentInfo.ViewMode).not.toBe(true);
    await slider.savePresentation();
    await wait(2_000);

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
    const restarted = await slider.readBarDataLinkRuntimeState();
    const restartLinkPreserved = restarted.links.length === 1 &&
      restarted.links[0]?.id === restored.linkId &&
      restarted.links[0]?.path === workbookPath &&
      restarted.links[0]?.sheet === SHEET &&
      restarted.links[0]?.range === RANGE;
    const restartDataPreserved = JSON.stringify(userCells(restarted.cells)) ===
      JSON.stringify(originalValues);
    await slider.saveChart();

    const shape = (await inspectSliderShapes(presentationPath)).find(item =>
      item.storage === "ole" && item.chartType === CHART_TYPE
    );
    const persistedLink = (shape?.model as {
      dataLinks?: Array<Record<string, unknown>>;
    } | undefined)?.dataLinks?.[0];
    const pptxLinkPreserved = persistedLink?.id === restored.linkId &&
      persistedLink.path === workbookPath &&
      persistedLink.sheet === SHEET &&
      persistedLink.range === RANGE;
    const failedInvariants = [
      !pptxLinkPreserved ? "в PPTX не сохранена восстановленная привязка" : undefined,
      !restartLinkPreserved ? "после перезапуска восстановленная привязка отсутствует" : undefined,
      !restartDataPreserved ? "после перезапуска изменились данные диаграммы" : undefined
    ].filter((item): item is string => item !== undefined);
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_TYPE,
      status: failedInvariants.length ? "known-defect" : "passed",
      presentationPath,
      evidence: [{
        scenarioId: `${CHART_TYPE}.transition.data-link.break-restore`,
        originalId,
        restoredId: restored.linkId,
        broken,
        reopenedBroken,
        restored,
        restoredRuntime,
        accessBeforeSave,
        restarted,
        persistedLink,
        pptxLinkPreserved,
        restartLinkPreserved,
        restartDataPreserved,
        failedInvariants,
        processRestartChecked: true
      }]
    }, null, 2)}\n`, "utf8");
    if (failedInvariants.length) {
      test.fail(true, failedInvariants.join("; "));
    }
    expect(pptxLinkPreserved).toBe(true);
    expect(restartLinkPreserved).toBe(true);
    expect(restartDataPreserved).toBe(true);
  } finally {
    await session?.close({ save: false });
  }
});

function userCells(cells: Array<{
  row: number;
  column: number;
  value: unknown;
  display: string;
  format: string;
}>): Array<Record<string, unknown>> {
  return cells.filter(item => item.row <= 4 && item.column <= 8).map(item => ({
    row: item.row,
    column: item.column,
    value: item.value === "" || item.value === null ? null : item.value,
    display: item.display,
    format: item.format
  }));
}

function wait(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs));
}
