import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type TestInfo } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarFillPixelState,
  type ChartPngCapture,
  type CreateBarOptions,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const DATA: SliderDataValue[][] = [
  [null, "План", "Факт"],
  ["Север", 60, 55],
  ["Центр", 25, 30],
  ["Юг", 15, 15]
];

type FillCase =
  | { id: "gradient-vertical"; direction: "up"; angle: 0 }
  | { id: "gradient-horizontal"; direction: "right"; angle: 90 }
  | { id: "pattern-up"; direction: "up"; pattern: 1 }
  | { id: "pattern-down"; direction: "right"; pattern: 2 };

const CASES: FillCase[] = [
  { id: "gradient-vertical", direction: "up", angle: 0 },
  { id: "gradient-horizontal", direction: "right", angle: 90 },
  { id: "pattern-up", direction: "up", pattern: 1 },
  { id: "pattern-down", direction: "right", pattern: 2 }
];

const CHART_TYPE = process.env.SLIDER_FILL_CHART_TYPE ?? "bar";
const CHART_NAME = process.env.SLIDER_FILL_CHART_NAME ?? "Гистограмма с накоплением";
const ARTIFACT_PREFIX = CHART_TYPE === "bar" ? "bar" : CHART_TYPE;

test(`${CHART_NAME}: градиент и штриховка имеют независимую проверку изображения`, async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 fill pixel oracle отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-fill-pixel-oracle-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `${ARTIFACT_PREFIX}-fill-pixel-oracle-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const before: Record<string, BarFillPixelState> = {};
  const afterRestart: Record<string, BarFillPixelState> = {};
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    for (const [index, fillCase] of CASES.entries()) {
      if (index > 0) expect(await slider.addBlankSlide()).toBe(index + 1);
      await createBar(slider, fillCase.direction);
      await slider.setBarFillCustomColor("#2F80ED");
      if ("angle" in fillCase) {
        await slider.setBarFillGradientAngle(fillCase.angle === 0 ? 135 : 0);
        await slider.setBarFillGradientAngle(fillCase.angle);
      } else {
        await slider.setBarFillPattern(fillCase.pattern);
      }
      const state = await slider.readBarFillPixelState();
      before[fillCase.id] = state;
      assertCase(state, fillCase);
      await attachCapture(testInfo, `${fillCase.id}-before-save`, await slider.captureChartPng());
      await slider.saveChart();
    }
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, CASES.length);
    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    for (const [index, fillCase] of CASES.entries()) {
      await slider.goToSlide(index + 1);
      await slider.openExistingChart();
      const state = await slider.readBarFillPixelState();
      afterRestart[fillCase.id] = state;
      assertCase(state, fillCase);
      expect(state.fill).toEqual(before[fillCase.id]?.fill);
      await attachCapture(testInfo, `${fillCase.id}-after-restart`, await slider.captureChartPng());
      await slider.saveChart();
    }

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: CHART_NAME,
      chartTypeId: CHART_TYPE,
      status: "passed",
      ruleIds: ["BAR-A051", "BAR-A052"],
      scenarioId: CHART_TYPE === "bar"
        ? "bar.columns.fill-pixel-oracle"
        : `${CHART_TYPE}.columns.fill-pixel-oracle`,
      inputClasses: ["vertical", "horizontal", "gradient 0°", "gradient 90°", "diagonallyUp", "diagonallyDown"],
      oracle: ["directional color distance", "cross-axis invariance", "periodic similarity", "pixel transitions"],
      transitions: ["create", "style", "save", "close R7", "restart", "reopen OLE"],
      before,
      afterRestart,
      presentationPath
    }, null, 2)}\n`, "utf8");
    await testInfo.attach("bar-fill-pixel-oracle-manifest", {
      path: manifestPath,
      contentType: "application/json"
    });
    await testInfo.attach("bar-fill-pixel-oracle-presentation", {
      path: presentationPath,
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
  } finally {
    await session?.close({ save: false });
  }
});

function assertCase(state: BarFillPixelState, fillCase: FillCase): void {
  expect(state.bounds.right).toBeGreaterThan(state.bounds.left);
  expect(state.bounds.bottom).toBeGreaterThan(state.bounds.top);
  expect(state.fill.colors).toContain("#2F80ED");
  expect(state.orientation).toBe(fillCase.direction === "right" ? "horizontal" : "vertical");
  if ("angle" in fillCase) {
    expect(state.fill.pattern).toBeNull();
    expect(state.fill.angle).toBe(fillCase.angle);
    const primary = fillCase.angle === 0 ? state.horizontal : state.vertical;
    const cross = fillCase.angle === 0 ? state.vertical : state.horizontal;
    // Абсолютная разница зависит от ширины отдельного столбца. Пользовательский
    // признак градиента — заметное изменение цвета вдоль выбранной оси и более
    // слабое изменение поперёк неё.
    expect(primary.endpointDistance).toBeGreaterThan(15);
    expect(primary.endpointDistance).toBeGreaterThan(cross.endpointDistance * 1.5);
    expect(primary.transitions).toBeLessThanOrEqual(5);
  } else {
    expect(state.fill.pattern).toBe(
      fillCase.pattern === 1 ? "diagonallyUp" : "diagonallyDown"
    );
    expect(state.horizontal.transitions + state.vertical.transitions)
      .toBeGreaterThan(5);
    expect(Math.max(
      state.periodicity.x.similarity,
      state.periodicity.y.similarity
    )).toBeGreaterThan(0.65);
  }
}

async function createBar(
  slider: SliderDiagramDriver,
  direction: "up" | "right"
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(CHART_TYPE);
  const creation: CreateBarOptions = {
    direction,
    rounded: false,
    gradient: true,
    axes: true,
    embedTheme: false
  };
  await slider.setCreationOptions(creation);
  await slider.createChart();
  await slider.setData(DATA);
  const state = await slider.readDataState();
  const comparableValues = state.values.map((row, index) =>
    CHART_TYPE === "100percent" && index === 1
      ? [DATA[index]?.[0] ?? null, ...row.slice(1)]
      : row
  );
  expect(comparableValues).toEqual(DATA);
}

async function attachCapture(
  testInfo: TestInfo,
  name: string,
  capture: ChartPngCapture
): Promise<void> {
  await testInfo.attach(name, {
    body: Buffer.from(capture.base64, "base64"),
    contentType: "image/png"
  });
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 2_000));
}

async function waitForSavedBars(filePath: string, expected: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const count = (await inspectSliderShapes(filePath)).filter(shape =>
        shape.storage === "ole" && shape.chartType === CHART_TYPE
      ).length;
      if (count === expected) return;
    } catch {
      // Р-7 атомарно заменяет PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р-7 не сохранил ${expected} OLE диаграммы ${CHART_NAME}`);
}
