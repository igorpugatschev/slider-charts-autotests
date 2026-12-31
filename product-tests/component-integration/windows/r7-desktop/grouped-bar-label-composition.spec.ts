import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type CreateBarOptions,
  type PercentLabelRuntimeState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "План", "Факт"],
  ["Значение", 1234.5, -1234.5]
];

test("Гистограмма с группировкой: составной формат подписи сохраняется", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 проверка подписей отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `groupedBar-label-composition-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `groupedBar-label-composition-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const defects: string[] = [];
  let beforeRestart: readonly string[];
  let afterRestart: readonly string[];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);
    await slider.setData(DATA);
    expect((await slider.readDataState()).values).toEqual(DATA);

    await slider.setBarLabelFormats(true);
    expect(await slider.setBarLabelTemplateSettings(false, false)).toEqual({
      templateBefore: "",
      templateAfter: "",
      templateReset: false,
      separators: [
        "1234.5", "1 234.5", "1234,5",
        "1 234,5", "1,234.5", "1.234,5"
      ],
      postfixes: [" ед.", "", " ед."]
    });
    beforeRestart = visibleUserLabels(
      await slider.readPercentLabelRuntimeState()
    );
    validateComposedLabels(beforeRestart, defects, "до сохранения");
    expect((await slider.readDataState()).values).toEqual(DATA);
    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await wait(1_500);

    session = await new R7Application(options).openPresentation(presentationPath);
    await wait(5_000);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    afterRestart = visibleUserLabels(
      await slider.readPercentLabelRuntimeState()
    );
    validateComposedLabels(afterRestart, defects, "после нового запуска Р-7");
    if (JSON.stringify(afterRestart) !== JSON.stringify(beforeRestart)) {
      defects.push("видимые подписи изменились после нового запуска Р-7");
    }
    expect((await slider.readDataState()).values).toEqual(DATA);
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "Гистограмма с группировкой",
      chartTypeId: "groupedBar",
      status: defects.length === 0 ? "passed" : "known-defect",
      ruleIds: ["BAR-A062"],
      settings: {
        numberFormat: "числовой",
        precision: 2,
        multiplier: 1,
        negativeStyle: "знак минус",
        separator: "1.234,5",
        postfix: " ед."
      },
      beforeRestart,
      afterRestart,
      defects,
      presentationPath
    }, null, 2)}\n`, "utf8");
    test.fail(defects.length > 0, defects.join("; "));
    expect(defects).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
});

function validateComposedLabels(
  labels: readonly string[],
  defects: string[],
  stage: string
): void {
  const normalized = labels.map(text => text.replace(/[\s\u00A0]+/g, ""));
  const positive = normalized.some(text => /^1[.]234,50ед[.]$/.test(text));
  const negative = normalized.some(text => /^-1[.]234,50ед[.]$/.test(text));
  if (!positive || !negative) {
    defects.push(
      `${stage}: ожидались 1.234,50 ед. и -1.234,50 ед.; получены ${
        JSON.stringify(labels)
      }`
    );
  }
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

async function createChart(slider: SliderDiagramDriver): Promise<void> {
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

async function waitForSavedChart(filePath: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const count = (await inspectSliderShapes(filePath)).filter(item =>
      item.storage === "ole" && item.chartType === "groupedBar"
    ).length;
    if (count === 1) return;
    await wait(250);
  }
  throw new Error("Гистограмма с группировкой не сохранилась");
}

function wait(timeoutMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, timeoutMs));
}
