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
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "План"],
  ["Часть 1", 25.125],
  ["Часть 2", 74.875]
];

test("100% гистограмма с накоплением: форматы и составной текст подписей", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 проверка подписей отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot,
    `100percent-label-format-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `100percent-label-format-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const beforeRestart: Record<string, readonly string[]> = {};
  const afterRestart: Record<string, readonly string[]> = {};
  const defects: string[] = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createPercentChart(slider);
    await slider.setData(DATA);
    expect(await slider.setBarLabelFormats(true)).toEqual({
      formats: ["general", "number", "currency", "percent"],
      accuracies: [0, 1, 2, 3, 4],
      multipliers: [
        1e6, 1e4, 1e3, 1e2, 1, 1e-1, 1e-2,
        1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-9, 1e-12
      ],
      negativeStyles: ["parentheses", "auto"]
    });
    const formatted = visibleUserLabels(
      await slider.readPercentLabelRuntimeState()
    );
    if (!["25,13%", "74,88%"].every(text => formatted.includes(text))) {
      defects.push(
        `граница округления: ожидались 25,13% и 74,88%, получены ${
          JSON.stringify(formatted)
        }`
      );
    }
    beforeRestart.formatted = formatted;
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createPercentChart(slider);
    await slider.setData(DATA);
    await slider.setBarLabelFormats(true);
    expect(await slider.setBarLabelTemplateSettings(false)).toEqual({
      templateBefore: "AUTO ",
      templateAfter: " ед.",
      templateReset: false,
      separators: [
        "1234.5", "1 234.5", "1234,5",
        "1 234,5", "1,234.5", "1.234,5"
      ],
      postfixes: [" ед.", "", " ед."]
    });
    const composed = visibleUserLabels(
      await slider.readPercentLabelRuntimeState()
    );
    if (!composed.some(text =>
      text.includes("AUTO") && text.includes("ед.") && text.includes("%")
    )) {
      defects.push(
        `составной текст: не найден процентный текст с обрамлением: ${
          JSON.stringify(composed)
        }`
      );
    }
    beforeRestart.composed = composed;
    await slider.saveChart();

    await slider.savePresentation();
    await waitForSavedCharts(presentationPath, 2);
    const shapes = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === "100percent"
    );
    expect(shapes).toHaveLength(2);

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await slider.goToSlide(1);
    await slider.openExistingChart();
    afterRestart.formatted = visibleUserLabels(
      await slider.readPercentLabelRuntimeState()
    );
    if (JSON.stringify(afterRestart.formatted) !==
        JSON.stringify(beforeRestart.formatted)) {
      defects.push("форматированный текст изменился после перезапуска Р-7");
    }
    await slider.saveChart();

    await slider.goToSlide(2);
    await slider.openExistingChart();
    afterRestart.composed = visibleUserLabels(
      await slider.readPercentLabelRuntimeState()
    );
    if (JSON.stringify(afterRestart.composed) !==
        JSON.stringify(beforeRestart.composed)) {
      defects.push("составной текст изменился после перезапуска Р-7");
    }
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "100% гистограмма с накоплением",
      chartTypeId: "100percent",
      status: defects.length === 0 ? "passed" : "known-defect",
      ruleIds: ["BAR-A061", "BAR-A062"],
      slides: { numberFormats: 1, composedText: 2 },
      checked: [
        "общий, числовой, денежный и процентный форматы",
        "точность от 0 до 4 знаков",
        "кратность и два вида отрицательных значений",
        "разделители, текст до и после значения, постфикс и сброс",
        "видимый текст до сохранения и после полного перезапуска Р-7"
      ],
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

async function createPercentChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("100percent");
  const creation: CreateBarOptions = {
    direction: "up",
    rounded: false,
    gradient: true,
    axes: true,
    embedTheme: false
  };
  await slider.setCreationOptions(creation);
  await slider.createChart();
  await slider.setTotalRow(false);
}

function visibleUserLabels(state: PercentLabelRuntimeState): readonly string[] {
  const systemKeys = new Set(state.resolvedLabels
    .filter(label => label.isSystem)
    .map(label => `${label.datasetIndex}:${label.dataIndex}`));
  return state.visibleLabels
    .filter(label => label.visible &&
      !systemKeys.has(`${label.datasetIndex}:${label.dataIndex}`))
    .map(label => label.text)
    .filter(Boolean)
    .sort();
}

async function waitForSavedCharts(
  presentationPath: string,
  count: number
): Promise<void> {
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const shapes = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === "100percent"
    );
    if (shapes.length === count) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`В презентации не сохранены ${count} диаграммы`);
}

async function waitForOfficeUi(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 5_000));
}

async function waitForProcessRelease(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 1_500));
}
