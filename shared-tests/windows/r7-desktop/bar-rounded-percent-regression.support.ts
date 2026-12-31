import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../src/presentation/blank-presentation.js";
import { ROUNDING_COLUMN_CHART_TYPES } from "../../../src/scenarios/bar/column-chart-types.js";
import { effectiveObservedCornerRadii, elementIdentity, expectedRoundingGeometry, resolveRoundingColumnLimits, ROUNDING_CORNERS, ROUNDING_DEPENDENCY_DATA } from "../../../src/scenarios/bar/rounding-oracle.js";
import { SliderDiagramDriver, type BarRoundedElementGeometry } from "../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../src/r7/windows/r7-application.js";


export const PHASE = process.env.SLIDER_ROUNDING_PHASE ?? "current";

export const SKIP_LEGACY_CURRENT = process.env.SLIDER_ROUNDING_SKIP_LEGACY === "true";

export const MATRIX_FILTER = process.env.SLIDER_ROUNDING_MATRIX ?? "all";

export const LEGACY_CHART_TYPE = process.env.SLIDER_ROUNDING_LEGACY_CHART_TYPE ===
  "100percent" ? "100percent" : "bar";

export const LEGACY_PREFIX = LEGACY_CHART_TYPE === "bar"
  ? "rounding-legacy" : "100percent-rounding-legacy";

export const LEGACY_PRESENTATION = `${LEGACY_PREFIX}-baseline.pptx`;

export const LEGACY_CURRENT_PRESENTATION = `${LEGACY_PREFIX}-current.pptx`;

export const LEGACY_EVIDENCE = `${LEGACY_PREFIX}-baseline.json`;

export const LEGACY_VISUAL = `${LEGACY_PREFIX}-baseline.png`;

export const LEGACY_CURRENT_EVIDENCE = `${LEGACY_PREFIX}-current.json`;

export const BUILD_UNDER_TEST = process.env.SLIDER_R7_BUILD_ID ?? null;

export const ALL_BAR_TYPES = ROUNDING_COLUMN_CHART_TYPES.map(item => item.chartType);

export const requestedTypes = new Set(
  (process.env.SLIDER_ROUNDING_TYPES ?? "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean)
);

export const BAR_TYPES = requestedTypes.size === 0
  ? ALL_BAR_TYPES
  : ALL_BAR_TYPES.filter(chartType => requestedTypes.has(chartType));

export const PERCENT_VALUES = [
  1, 20, 39, 40, 41, 50, 60, 70, 80, 90, 99, 100
] as const;

export const UPPER_VISUAL_VALUES = [40, 50, 60, 70, 80, 90, 100] as const;

export const GEOMETRY_DEPENDENCY_DATA = ROUNDING_DEPENDENCY_DATA;

export const defaultGeometryReference = new Map<string, {
  sharedLimit: number;
  radius: number;
}>();


export async function runCurrentRoundingMatrix(
  matrixName: string,
  data?: Array<Array<string | number | null>>
): Promise<void> {
  test.skip(PHASE !== "current", "основной regression процентной шкалы отключён");
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-rounded-${matrixName}-${Date.now()}.pptx`
  );
  await createBlankPresentation(presentationPath);
  const evidence: Array<Record<string, unknown>> = [];
  const failures: Array<{ chartType: string; phase: string; error: string }> = [];
  const manifestPath = presentationPath.replace(/\.pptx$/i, ".json");
  const finalRadius = new Map<string, number>();
  const finalRadiusRatio = new Map<string, number>();

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    for (const [index, chartType] of BAR_TYPES.entries()) {
      const chart = ROUNDING_COLUMN_CHART_TYPES.find(item =>
        item.chartType === chartType
      )!;
      if (index > 0) expect(await slider.addBlankSlide()).toBe(index + 1);
      const record: Record<string, unknown> = {
        chartType,
        matrix: matrixName,
        status: "running"
      };
      evidence.push(record);
      try {
        await createChart(slider, chartType);
        if (data) await setRoundingData(slider, data);
        const initialGeometry = await slider.readBarRoundedGeometry();
        const columnKeys = [...new Set(initialGeometry
          .filter(item => !item.isSystem && item.columnKey)
          .map(item => item.columnKey!))].sort();
        expect(columnKeys.length).toBeGreaterThan(0);
        await slider.selectBarColumnsForRounding(columnKeys);
        const control = await slider.readBarRoundedControlForSelection();
        expectRoundingControlRange(control);
        if (control.value !== 0) await slider.setBarRoundedForSelection(0);
        const fingerprints = [await slider.readChartFingerprint()];
        const shapeByValue = new Map<number, {
          fingerprint: string;
          foregroundPixels: number;
        }>();
        const firstGeometry = await slider.readBarRoundedGeometry();
        expectCornerGeometry(firstGeometry, expectedRoundingGeometry({
          geometry: firstGeometry,
          target: chart.roundingTarget,
          selectedColumnKeys: columnKeys,
          allColumnKeys: columnKeys,
          percent: 0
        }), chart.roundingTarget);
        const firstMeasurement = radiusMeasurement(firstGeometry);
        const radii = [firstMeasurement.radius];
        const maxGeometries = [firstMeasurement.maxGeometry];
        const appliedPercentValues = [0];
        let finalGeometry = firstGeometry;
        for (const value of PERCENT_VALUES) {
          await slider.setBarRoundedForSelection(value);
          const appliedControl = await slider.readBarRoundedControlForSelection();
          expectRoundingControlRange(appliedControl);
          fingerprints.push(await slider.readChartFingerprint());
          if (UPPER_VISUAL_VALUES.includes(
            value as typeof UPPER_VISUAL_VALUES[number]
          )) {
            const shape = await slider.readChartShapeFingerprint();
            shapeByValue.set(value, {
              fingerprint: shape.fingerprint,
              foregroundPixels: shape.foregroundPixels
            });
          }
          finalGeometry = await slider.readBarRoundedGeometry();
          expectCornerGeometry(finalGeometry, expectedRoundingGeometry({
            geometry: finalGeometry,
            target: chart.roundingTarget,
            selectedColumnKeys: columnKeys,
            allColumnKeys: columnKeys,
            percent: appliedControl.value
          }), chart.roundingTarget);
          const measurement = radiusMeasurement(finalGeometry);
          radii.push(measurement.radius);
          maxGeometries.push(measurement.maxGeometry);
          appliedPercentValues.push(appliedControl.value);
        }
        const maxGeometry = sharedReferenceRadius(
          finalGeometry,
          chart.roundingTarget
        );
        Object.assign(record, {
          status: "measured",
          requestedPercentValues: [0, ...PERCENT_VALUES],
          appliedPercentValues,
          radii,
          maxGeometries,
          maxGeometricRadius: maxGeometry,
          minPositiveElementSize: minPositiveElementSize(finalGeometry),
          uniqueFingerprints: new Set(fingerprints).size,
          shapeSamples: [...shapeByValue].map(([value, shape]) => ({
            value,
            ...shape
          })),
          uniqueUpperShapeFingerprints: new Set(
            [...shapeByValue.values()].map(shape => shape.fingerprint)
          ).size
        });
        if (matrixName === "geometry-dependency" &&
            chartType === "100percent") {
          record.independentDataFactors =
            assertPercentStackRoundingFactors(finalGeometry);
        }
        const violations = collectPercentScaleViolations(radii, chartType);
        if (matrixName === "default") {
          defaultGeometryReference.set(chartType, {
            sharedLimit: maxGeometry,
            radius: radii.at(-1)!
          });
        } else {
          const reference = defaultGeometryReference.get(chartType);
          if (reference) {
            const limitDrift = Math.abs(maxGeometry - reference.sharedLimit);
            const radiusDrift = Math.abs(radii.at(-1)! - reference.radius);
            record.dataGeometryDependency = { limitDrift, radiusDrift };
            if (limitDrift > 0.001 && radiusDrift <= 0.001) {
              violations.push(
                `${chartType}: геометрический предел изменился, radius — нет`
              );
            }
          }
        }
        record.violations = violations;
        if (violations.length > 0) {
          throw new Error(violations.join("; "));
        }
        const lastRadius = radii.at(-1)!;
        if (Number.isFinite(lastRadius) && Math.abs(lastRadius) < 1_000_000) {
          finalRadius.set(chartType, lastRadius);
          finalRadiusRatio.set(chartType, lastRadius / (maxGeometry || 1));
        }
        record.status = "passed-runtime";
        await slider.saveChart();
        await new Promise(resolve => setTimeout(resolve, 300));
      } catch (error) {
        failures.push({ chartType, phase: "runtime", error: String(error) });
        record.status = "failed-runtime";
        record.error = String(error);
        try {
          await slider.saveChart();
        } catch {
          // Основная ошибка типа важнее cleanup-ошибки редактора.
        }
      }
      await writeRoundingManifest(manifestPath, "running", evidence, failures);
    }

    await slider.savePresentation();
    await waitForSavedOleCount(presentationPath, BAR_TYPES.length);
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    for (const [index, chartType] of BAR_TYPES.entries()) {
      const chart = ROUNDING_COLUMN_CHART_TYPES.find(item =>
        item.chartType === chartType
      )!;
      try {
        await slider.goToSlide(index + 1);
        await slider.openExistingChart();
        const reopenedGeometry = await slider.readBarRoundedGeometry();
        const columnKeys = [...new Set(reopenedGeometry
          .filter(item => !item.isSystem && item.columnKey)
          .map(item => item.columnKey!))].sort();
        await slider.selectBarColumnsForRounding(columnKeys);
        const control = await slider.readBarRoundedControlForSelection();
        const reopenedRadius = maxRadius(reopenedGeometry);
        const reopenedShape = await slider.readChartShapeFingerprint();
        expectRoundingControlRange(control);
        const expectedRadius = finalRadius.get(chartType);
        if (expectedRadius !== undefined) {
          const expectedRatio = finalRadiusRatio.get(chartType)!;
          const reopenedRatio = reopenedRadius /
            (sharedReferenceRadius(reopenedGeometry, chart.roundingTarget) || 1);
          expect(Math.abs(reopenedRatio - expectedRatio),
            `${chartType}: относительный радиус после открытия`)
            .toBeLessThanOrEqual(0.05);
          const record = evidence.find(item => item.chartType === chartType)!;
          record.normalizedReopenRadiusDrift = reopenedRatio - expectedRatio;
        }
        const record = evidence.find(item => item.chartType === chartType)!;
        if (matrixName === "geometry-dependency" &&
            chartType === "100percent") {
          record.reopenedIndependentDataFactors =
            assertPercentStackRoundingFactors(reopenedGeometry);
        }
        record.persistence = {
          status: "passed",
          control,
          reopenedRadius,
          reopenedRadiusRatio: reopenedRadius /
            (sharedReferenceRadius(reopenedGeometry, chart.roundingTarget) || 1),
          reopenedShape
        };
        if (record.status === "passed-runtime") record.status = "passed";
        await slider.saveChart();
      } catch (error) {
        failures.push({ chartType, phase: "reopen", error: String(error) });
        const record = evidence.find(item => item.chartType === chartType)!;
        record.persistence = { status: "failed", error: String(error) };
        try {
          await slider.saveChart();
        } catch {
          // Сохраняем исходную ошибку reopen.
        }
      }
    }
    await writeRoundingManifest(
      manifestPath,
      failures.length === 0 ? "passed" : "failed",
      evidence,
      failures
    );
    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  } finally {
    await session?.close({ save: false });
  }
}


export async function createChart(
  slider: SliderDiagramDriver,
  chartType: string
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType(chartType);
  await slider.setCreationOptions({
    direction: "up",
    rounded: true,
    gradient: false,
    axes: true,
    embedTheme: true
  });
  await slider.createChart();
}


export function maxRadius(geometry: BarRoundedElementGeometry[]): number {
  expect(geometry.length).toBeGreaterThan(0);
  return Math.max(...geometry.map(item => item.radius));
}


export function radiusMeasurement(geometry: BarRoundedElementGeometry[]): {
  radius: number;
  maxGeometry: number;
} {
  const candidates = geometry.filter(item => !item.isSystem);
  expect(candidates.length).toBeGreaterThan(0);
  const measured = candidates.reduce((current, item) =>
    item.radius > current.radius ? item : current
  );
  return {
    radius: measured.radius,
    maxGeometry: Math.min(measured.width, measured.height) / 2
  };
}


export function assertPercentStackRoundingFactors(
  geometry: BarRoundedElementGeometry[]
): Record<string, unknown> {
  const limits = resolveRoundingColumnLimits(geometry, "stack");
  const keys = [...limits.keys()].sort((left, right) =>
    Number.parseInt(left, 10) - Number.parseInt(right, 10));
  expect(keys).toHaveLength(4);
  const values = keys.map(key => limits.get(key)!.independentMaxRadius);

  // В A/C одинаковы нижние сегменты, но меняется верхний внешний сегмент.
  // Его увеличение должно увеличить предел до насыщения шириной столбца.
  expect(values[2]!).toBeGreaterThan(values[0]! + 0.5);
  expect(values[3]!).toBeGreaterThanOrEqual(values[1]! - 0.05);

  // В A/B и C/D одинаков верхний сегмент, но увеличиваются нижние части.
  // Для Stack это меняет нижний внешний край; модель «только верх» неверна.
  expect(values[1]!).toBeGreaterThan(values[0]! + 0.5);
  expect(values[3]!).toBeGreaterThan(values[2]! + 0.5);

  return {
    columnLimits: Object.fromEntries(keys.map((key, index) => [key, values[index]])),
    upperSegmentChangesLimitUntilGeometryCap: true,
    lowerExternalSegmentChangesStackLimit: true
  };
}


export function collectPercentScaleViolations(
  radii: number[],
  chartType: string
): string[] {
  const violations: string[] = [];
  const values = [0, ...PERCENT_VALUES];
  const fullRadius = radii.at(-1)!;
  if (!Number.isFinite(fullRadius)) {
    violations.push(`${chartType}: radius 100% не является конечным числом`);
    return violations;
  }
  if (Math.abs(radii[0]!) > 0.000_001) {
    violations.push(`${chartType}: radius при 0% равен ${radii[0]}`);
  }
  for (let index = 1; index < values.length; index += 1) {
    if (!(radii[index]! > radii[index - 1]!)) {
      violations.push(
        `${chartType}: radius не растёт ${values[index - 1]}→${values[index]}`
      );
    }
  }
  return violations;
}


export function expectRoundingControlRange(control: {
  min: number;
  max: number;
  value: number;
}): void {
  expect(control.min).toBe(0);
  expect(control.max).toBe(100);
  expect(control.value).toBeGreaterThanOrEqual(control.min);
  expect(control.value).toBeLessThanOrEqual(control.max);
}


export async function setRoundingData(
  slider: SliderDiagramDriver,
  data: Array<Array<string | number | null>>
): Promise<void> {
  try {
    await slider.setData(data);
  } catch (error) {
    const state = await slider.readDataState();
    const normalized = data.map(row => [...row]);
    normalized[0]![0] = null;
    normalized[1]![0] = "100%=";
    if (JSON.stringify(state.values) !== JSON.stringify(normalized)) {
      throw error;
    }
  }
}


export function sharedReferenceRadius(
  geometry: BarRoundedElementGeometry[],
  target: typeof ROUNDING_COLUMN_CHART_TYPES[number]["roundingTarget"]
): number {
  const limits = [...resolveRoundingColumnLimits(geometry, target).values()]
    .map(limit => limit.sharedMaxRadius)
    .filter(value => value > 0);
  expect(limits.length).toBeGreaterThan(0);
  return Math.min(...limits);
}


export function expectCornerGeometry(
  geometry: BarRoundedElementGeometry[],
  expected: Map<string, Record<typeof ROUNDING_CORNERS[number], number>>,
  target: typeof ROUNDING_COLUMN_CHART_TYPES[number]["roundingTarget"]
): void {
  for (const element of geometry.filter(item => !item.isSystem)) {
    const expectedCorners = expected.get(elementIdentity(element));
    const actualCorners = effectiveObservedCornerRadii(element, target);
    expect(expectedCorners, `нет oracle для элемента ${elementIdentity(element)}`)
      .toBeDefined();
    for (const corner of ROUNDING_CORNERS) {
      expect(actualCorners[corner],
        `${element.columnKey}/${elementIdentity(element)}/${corner}`)
        .toBeCloseTo(expectedCorners![corner], 2);
    }
  }
}


export function minPositiveElementSize(geometry: BarRoundedElementGeometry[]): number {
  const sizes = geometry
    .filter(item => !item.isSystem)
    .flatMap(item => [item.width, item.height])
    .filter(value => value > 0);
  expect(sizes.length).toBeGreaterThan(0);
  return Math.min(...sizes);
}


export function expectGeometryClose(
  actual: BarRoundedElementGeometry[],
  expected: BarRoundedElementGeometry[],
  soft = false
): void {
  const assert = <T>(value: T, message: string) =>
    soft ? expect.soft(value, message) : expect(value, message);
  const actualUserGeometry = actual.filter(item => !item.isSystem);
  const expectedUserGeometry = expected.filter(item => !item.isSystem);
  assert(actualUserGeometry, "legacy user geometry count")
    .toHaveLength(expectedUserGeometry.length);
  actualUserGeometry.forEach((item, index) => {
    const reference = expectedUserGeometry[index]!;
    assert(item.datasetIndex, `legacy dataset ${index}`)
      .toBe(reference.datasetIndex);
    assert(item.elementIndex, `legacy element ${index}`)
      .toBe(reference.elementIndex);
    assert(item.width, `legacy width ${index}`).toBeCloseTo(reference.width, 2);
    assert(item.height, `legacy height ${index}`)
      .toBeCloseTo(reference.height, 2);
    assert(item.radius, `legacy radius ${index}`)
      .toBeCloseTo(reference.radius, 2);
  });
}


export function expectDistinctPerColumnPercentages(
  datasets: Array<{ datasetIndex: number; roundedBar: Array<number | null> }>,
  soft = false
): void {
  const assertion = <T>(value: T, message: string) =>
    soft ? expect.soft(value, message) : expect(value, message);
  const finite = datasets.flatMap(dataset => dataset.roundedBar)
    .filter((value): value is number =>
      value !== null && Number.isFinite(value)
    );
  assertion(finite.length, "migration должна записать проценты по столбцам")
    .toBeGreaterThan(0);
  assertion(new Set(finite.map(value => value.toFixed(6))).size,
    "геометрически разные legacy-столбцы должны получить разные проценты")
    .toBeGreaterThan(1);
}


export async function writeRoundingManifest(
  filePath: string,
  status: string,
  evidence: Array<Record<string, unknown>>,
  failures: Array<{ chartType: string; phase: string; error: string }>
): Promise<void> {
  await writeFile(filePath, `${JSON.stringify({
    buildUnderTest: BUILD_UNDER_TEST,
    status,
    evidence,
    failures
  }, null, 2)}\n`, "utf8");
}


export function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}


export async function waitForSavedOleCount(
  filePath: string,
  expectedCount: number
): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const shapes = await inspectSliderShapes(filePath);
      if (shapes.filter(shape => shape.storage === "ole").length ===
          expectedCount) return;
    } catch {
      // Р-7 может удерживать файл между операциями сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р7 не сохранил ${expectedCount} OLE скругления`);
}
