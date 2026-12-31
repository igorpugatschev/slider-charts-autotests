import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarLabelCollisionState,
  type SliderDataState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "План", "Факт"],
  ["Часть 1", 25, 40],
  ["Часть 2", 75, 60]
];
const CHART_TYPE = process.env.SLIDER_LABEL_LAYOUT_CHART_TYPE ?? "100percent";
const CHART_NAME = process.env.SLIDER_LABEL_LAYOUT_CHART_NAME ??
  "100% гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "100percent" ? "100percent" : CHART_TYPE;

test(`${CHART_NAME}: перемещение, сброс и группы подписей`, async () => {
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 проверка компоновки подписей отключена");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-label-layout-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `${ARTIFACT_PREFIX}-label-layout-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await createChart(slider);
    await slider.setData(DATA);
    const initialData = await slider.readDataState();
    expect(normalizeData(initialData)).toEqual(normalizeData({
      rows: DATA.length,
      columns: DATA[0]?.length ?? 0,
      values: DATA
    }));
    const initialLayout = await slider.readBarLabelCollisionState();

    const toggleGroups = CHART_TYPE !== "groupedBar";
    const transition = await slider.setBarLabelLayoutSettings(toggleGroups);
    expect(transition).toEqual({
      backgroundVisibility: [false, true],
      backgroundColor: "#2F80ED",
      positionMoved: true,
      positionReset: true,
      segmentVisibility: toggleGroups ? [false, true] : [true, true],
      totalVisibility: toggleGroups ? [false, true] : [true, true]
    });
    expect(normalizeData(await slider.readDataState()))
      .toEqual(normalizeData(initialData));
    const afterReset = await slider.readBarLabelCollisionState();
    assertSameComputedPositions(initialLayout, afterReset);
    assertVisibleGroupsRestored(initialLayout, afterReset);

    await slider.saveChart();
    await slider.savePresentation();
    await waitForSavedChart(presentationPath);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const afterRestart = await slider.readBarLabelCollisionState();
    assertSameComputedPositions(afterReset, afterRestart);
    assertVisibleGroupsRestored(initialLayout, afterRestart);
    expect(normalizeData(await slider.readDataState()))
      .toEqual(normalizeData(initialData));
    await slider.saveChart();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleIds: CHART_TYPE === "groupedBar"
        ? ["BAR-A063"]
        : ["BAR-A063", "BAR-A065"],
      transitions: [
        "исходное положение", "ручное перемещение", "сброс положения",
        ...(toggleGroups ? [
          "скрытие и восстановление подписей сегментов",
          "скрытие и восстановление итоговых подписей"
        ] : []),
        "сохранение", "закрытие Р-7", "новый запуск", "открытие диаграммы"
      ],
      userOracles: [
        "возврат геометрии подписи к вычисленному положению",
        ...(toggleGroups ? ["восстановление количества видимых подписей"] : []),
        "неизменность данных компактного листа",
        "сохранение состояния после нового запуска"
      ],
      initialLayout,
      afterReset,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createChart(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  await slider.createChart();
  await slider.setTotalRow(false);
}

function assertSameComputedPositions(
  expected: BarLabelCollisionState,
  actual: BarLabelCollisionState
): void {
  const positions = (state: BarLabelCollisionState) => state.labels
    .filter(label => label.visible)
    .map(label => ({
      key: `${label.datasetIndex}:${label.dataIndex}:${label.text}`,
      x: Math.round(label.rect.x),
      y: Math.round(label.rect.y),
      width: Math.round(label.rect.width),
      height: Math.round(label.rect.height)
    }))
    .sort((left, right) => left.key.localeCompare(right.key));
  const left = positions(expected);
  const right = positions(actual);
  expect(right.map(item => item.key)).toEqual(left.map(item => item.key));
  for (let index = 0; index < left.length; index += 1) {
    expect(Math.abs(right[index]!.x - left[index]!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(right[index]!.y - left[index]!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(right[index]!.width - left[index]!.width))
      .toBeLessThanOrEqual(1);
    expect(Math.abs(right[index]!.height - left[index]!.height))
      .toBeLessThanOrEqual(1);
  }
}

function assertVisibleGroupsRestored(
  initial: BarLabelCollisionState,
  actual: BarLabelCollisionState
): void {
  expect(actual.labels.filter(label => label.visible).length)
    .toBe(initial.labels.filter(label => label.visible).length);
  expect(actual.labels.filter(label => label.visible)
    .every(label => label.text.length > 0 && label.insideCanvas)).toBe(true);
}

function normalizeData(state: SliderDataState): SliderDataState {
  return {
    ...state,
    values: state.values.map((row, index) =>
      index === 1 ? [DATA[index]?.[0] ?? null, ...row.slice(1)] : row
    )
  };
}

async function waitForSavedChart(presentationPath: string): Promise<void> {
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const shapes = (await inspectSliderShapes(presentationPath)).filter(
      shape => shape.storage === "ole" && shape.chartType === CHART_TYPE
    );
    if (shapes.length === 1) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`${CHART_NAME} не сохранилась в презентации`);
}

async function waitForOfficeUi(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 5_000));
}

async function waitForProcessRelease(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 1_500));
}
