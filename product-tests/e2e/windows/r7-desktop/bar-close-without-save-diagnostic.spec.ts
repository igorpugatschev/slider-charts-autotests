import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type CdpConnection,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

test.setTimeout(90_000);

const CHART_TYPE = process.env.SLIDER_CLOSE_CHART_TYPE?.trim() || "bar";
const USER_CHART_NAME = CHART_TYPE === "100percent" ?
  "100% гистограмма с накоплением" : "Гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${USER_CHART_NAME}: закрытие без сохранения не меняет OLE`, async () => {
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 smoke отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-close-without-save-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-close-without-save-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType(CHART_TYPE);
    await slider.setCreationOptions({
      direction: "up",
      rounded: true,
      gradient: true,
      axes: false,
      embedTheme: false
    });
    await slider.createChart();
    if (CHART_TYPE === "100percent") await slider.setTotalRow(false);
    await slider.setData([
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]);
    await slider.saveChart();

    const before = await readCurrentOleModel(session.cdp);
    await slider.openExistingChart();
    await slider.setBarFillThemeColor();
    await slider.closeWithoutSave();
    const after = await readCurrentOleModel(session.cdp);

    expect(after).toEqual(before);

    await slider.openExistingChart();
    await expect(slider.readDataState()).resolves.toEqual({
      rows: 3,
      columns: 3,
      values: [
        [null, "A", "B"],
        ["План", 10, 20],
        ["Факт", 12, 18]
      ]
    });
    await slider.saveChart();
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: USER_CHART_NAME,
      chartTypeId: CHART_TYPE,
      rules: ["BAR-A120", "BAR-A121"],
      status: "passed",
      presentationPath,
      savedModelSha256: modelHash(before),
      afterDiscardModelSha256: modelHash(after),
      discardedChangePreservedModel: modelHash(before) === modelHash(after),
      reopenedData: [
        [null, "A", "B"],
        ["План", 10, 20],
        ["Факт", 12, 18]
      ]
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function readCurrentOleModel(
  cdp: CdpConnection
): Promise<Record<string, unknown>> {
  return cdp.evaluate<Record<string, unknown>>(`(() => {
    const frame = document.querySelector('iframe[name="frameEditor"]');
    const win = frame?.contentWindow;
    const api = win?.Asc?.editor ?? win?.editor;
    const logic = api?.WordControl?.m_oLogicDocument;
    const page = logic?.CurPage ?? 0;
    const slide = logic?.Slides?.[page];
    const ole = [...(slide?.cSld?.spTree ?? [])]
      .reverse()
      .find(object => object?.isOleObject?.());
    if (!ole?.m_sData) {
      throw new Error("OLE bar на текущем слайде не найден");
    }
    return JSON.parse(ole.m_sData);
  })()`);
}

function modelHash(model: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(model)).digest("hex");
}
