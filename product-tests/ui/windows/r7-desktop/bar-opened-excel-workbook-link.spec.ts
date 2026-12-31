import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { CHART_TYPE, USER_CHART_NAME, ARTIFACT_PREFIX, createChart, wait } from "../../../../shared-tests/windows/r7-desktop/bar-opened-excel-workbook-link.support.js";

export function registerScenario0(): void {


test(`${USER_CHART_NAME}: отклоняет привязку без открытой таблицы Р-7`, async () => {
  test.setTimeout(120_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 XLSX regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-opened-excel-workbook-negative-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-opened-excel-workbook-negative-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await wait(5_000);
    const slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);

    const actual = await slider.importBarDataLinkFromOpenedWorkbook();
    await writeFile(manifestPath, `${JSON.stringify({
      scenarioId: `${CHART_TYPE}.transition.data-link.opened-workbook.no-source`,
      chartType: CHART_TYPE,
      status: "observed",
      workbookApplication: "Р-7",
      presentationPath,
      actual
    }, null, 2)}\n`, "utf8");

    expect(actual.success, JSON.stringify(actual)).toBe(false);
    expect(actual.mergeOpened, JSON.stringify(actual)).toBe(false);
    expect(actual.links, JSON.stringify(actual)).toHaveLength(0);
    expect(actual.requests.some(item =>
      item.url.includes("command=getRangeSelection")
    )).toBe(true);
    expect(actual.requests.some(item =>
      item.url.includes("command=getRangeSelection") && item.ok === false &&
      item.status === 503
    ), JSON.stringify(actual)).toBe(true);
  } finally {
    await session?.close({ save: false }).catch(() => undefined);
  }
});
}
