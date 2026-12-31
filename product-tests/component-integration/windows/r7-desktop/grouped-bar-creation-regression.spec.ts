import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarCreationRuntimeState,
  type CreateBarOptions
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from
  "../../../../src/r7/windows/r7-application.js";

const CASES: readonly CreateBarOptions[] = [
  { direction: "up", rounded: true, gradient: false, axes: true, embedTheme: false },
  { direction: "down", rounded: false, gradient: true, axes: false, embedTheme: true },
  { direction: "left", rounded: true, gradient: true, axes: true, embedTheme: true },
  { direction: "right", rounded: false, gradient: false, axes: false, embedTheme: false }
];

test("Гистограмма с группировкой: направления, параметры создания и отмена", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 groupedBar creation отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `groupedBar-creation-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `groupedBar-creation-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const beforeRestart: BarCreationRuntimeState[] = [];
  const afterRestart: BarCreationRuntimeState[] = [];
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    for (const [index, creation] of CASES.entries()) {
      if (index > 0) expect(await slider.addBlankSlide()).toBe(index + 1);
      await openCreation(slider, creation);
      expect(await slider.readCreationOptions()).toEqual(creation);
      await slider.createChart();
      const state = await slider.readBarCreationRuntimeState();
      assertCreationState(state, creation);
      beforeRestart.push(state);
      await slider.saveChart();
    }

    const cancelledSlide = await slider.addBlankSlide();
    expect(cancelledSlide).toBe(CASES.length + 1);
    const cancelledOptions: CreateBarOptions = {
      direction: "right", rounded: true, gradient: true,
      axes: false, embedTheme: true
    };
    await openCreation(slider, cancelledOptions);
    expect(await slider.readCreationOptions()).toEqual(cancelledOptions);
    await slider.cancelCreation();

    await slider.savePresentation();
    await waitForSavedState(presentationPath, CASES.length, cancelledSlide);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    for (const [index, creation] of CASES.entries()) {
      await slider.goToSlide(index + 1);
      await slider.openExistingChart();
      const state = await slider.readBarCreationRuntimeState();
      assertCreationState(state, creation);
      afterRestart.push(state);
      await slider.saveChart();
    }

    await slider.goToSlide(cancelledSlide);
    await slider.openCreateChart();
    await slider.selectChartType("groupedBar");
    expect(await slider.readCreationOptions()).toEqual(cancelledOptions);
    await slider.cancelCreation();

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "groupedBar",
      userChartName: "Гистограмма с группировкой",
      status: "passed",
      rules: ["BAR-A001", "BAR-A002", "BAR-A003", "BAR-A004"],
      directions: CASES.map(item => item.direction),
      optionClasses: {
        rounded: [false, true], gradient: [false, true],
        axes: [false, true], embedTheme: [false, true]
      },
      transitions: [
        "выбор типа", "изменение параметров", "создание", "сохранение",
        "закрытие Р-7", "новый запуск", "повторное открытие", "отмена"
      ],
      cancelledSlide,
      beforeRestart,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function openCreation(
  slider: SliderDiagramDriver,
  options: CreateBarOptions
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("groupedBar");
  await slider.setCreationOptions(options);
}

function assertCreationState(
  state: BarCreationRuntimeState,
  expected: CreateBarOptions
): void {
  expect(state.direction).toBe(expected.direction);
  expect(state.orientation).toBe(["left", "right"].includes(expected.direction)
    ? "horizontal" : "vertical");
  expect(state.useRoundedCorners).toBe(expected.rounded);
  expect(state.useGradient).toBe(expected.gradient);
  expect(state.axesVisible).toEqual({ x: expected.axes, y: expected.axes });
  expect(state.hasEmbeddedTheme).toBe(expected.embedTheme);
  if (expected.rounded) expect(state.visibleRoundedSegments).toBeGreaterThan(0);
}

async function waitForSavedState(
  filePath: string,
  expectedCharts: number,
  cancelledSlide: number
): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = await inspectSliderShapes(filePath);
      const charts = shapes.filter(shape =>
        shape.storage === "ole" && shape.chartType === "groupedBar"
      );
      const cancelled = shapes.some(shape => shape.slideNumber === cancelledSlide);
      if (charts.length === expectedCharts && !cancelled) return;
    } catch {
      // Р-7 атомарно заменяет PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р-7 не сохранил ожидаемое состояние создания/отмены groupedBar");
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 2_000));
}
