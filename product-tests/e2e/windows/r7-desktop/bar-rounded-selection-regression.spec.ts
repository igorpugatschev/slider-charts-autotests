import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import {
  ROUNDING_COLUMN_CHART_TYPES,
  type RoundingTarget
} from
  "../../../../src/scenarios/bar/column-chart-types.js";
import {
  effectiveObservedCornerRadii,
  elementIdentity,
  expectedRoundingGeometry,
  resolveRoundingColumnLimits,
  ROUNDING_CORNERS,
  ROUNDING_DEPENDENCY_DATA
} from "../../../../src/scenarios/bar/rounding-oracle.js";
import {
  SliderDiagramDriver,
  type BarRoundedElementGeometry
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

const BUILD_UNDER_TEST = process.env.SLIDER_R7_BUILD_ID ?? null;
const PRODUCT_OWNER_REQUIREMENT = {
  all: "общий максимум равен минимальному возможному; радиусы одинаковы",
  single: "один столбец может получить больший радиус",
  subset: "предел равен максимуму выбранных; каждый столбец ограничен своей геометрией"
} as const;
const DATA = ROUNDING_DEPENDENCY_DATA;
const ALL_SCENARIOS = ["all", "single", "subset"] as const;
const requestedScenario=process.env.SLIDER_ROUNDING_SCENARIO;
if(requestedScenario && !ALL_SCENARIOS.some(s=>s===requestedScenario))
  throw new Error("Неизвестный SLIDER_ROUNDING_SCENARIO");
const SCENARIOS=ALL_SCENARIOS.filter(s=>!requestedScenario || s===requestedScenario);
const REQUESTED_TYPES = new Set((process.env.SLIDER_ROUNDING_TYPES ?? "")
  .split(",").map(value => value.trim()).filter(Boolean));
const CHART_TYPES = REQUESTED_TYPES.size === 0
  ? ROUNDING_COLUMN_CHART_TYPES
  : ROUNDING_COLUMN_CHART_TYPES.filter(chart =>
    REQUESTED_TYPES.has(chart.chartType));

for (const chart of CHART_TYPES) {
test(`скругление «${chart.displayName}»: все, один и несколько столбцов`, async () => {
  test.setTimeout(600_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 regression отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const stem = `${chart.chartType}-rounded-selection-${Date.now()}`;
  const presentationPath = path.join(options.artifactRoot, `${stem}.pptx`);
  const manifestPath = path.join(options.artifactRoot, `${stem}.json`);
  await createBlankPresentation(presentationPath);
  const evidence: Array<Record<string, unknown>> = [];
  const failures: Array<{ scenario: string; phase: string; error: string }> = [];
  const expectedBySlide = new Map<number, ReturnType<typeof summarizeGeometry>>();

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    for (const [scenarioIndex, scenario] of SCENARIOS.entries()) {
      if (scenarioIndex > 0) {
        expect(await slider.addBlankSlide()).toBe(scenarioIndex + 1);
      }
      const record: Record<string, unknown> = {
        chartType: chart.chartType,
        chartName: chart.displayName,
        roundingTarget: chart.roundingTarget,
        scenario,
        status: "running"
      };
      evidence.push(record);
      try {
        await createColumnChart(slider, chart.chartType);
        await setData(slider, chart.chartType);
        record.userValues = (await slider.readDataState()).values;
        const initialGeometry = await slider.readBarRoundedGeometry();
        const columnKeys = availableColumnKeys(initialGeometry);
        expect(columnKeys.length).toBeGreaterThanOrEqual(3);
        const maxByColumn = maxPossibleRadiusByColumn(
          initialGeometry,
          chart.roundingTarget
        );
        const activeColumnKeys = [...maxByColumn.keys()];
        expect(activeColumnKeys.length).toBeGreaterThanOrEqual(2);
        const sortedByMax = activeColumnKeys.sort((left, right) =>
          maxByColumn.get(left)! - maxByColumn.get(right)!
        );
        const smallest = sortedByMax[0]!;
        const subsetSmall = sortedByMax.length > 2 ? sortedByMax[1]! : smallest;
        const largest = sortedByMax.at(-1)!;
        const selected = scenario === "all"
          ? columnKeys
          : scenario === "single"
            ? [largest]
            : [subsetSmall, largest];

        if (scenario === "subset") {
          expect(new Set(selected).size, "fixture subset выбирает два разных столбца").toBe(2);
          expect(selected.length).toBeLessThan(columnKeys.length);
        }
        await slider.selectBarColumnsForRounding(columnKeys);
        const initialControl = await slider.readBarRoundedControlForSelection();
        expectRoundingControlRange(initialControl);
        await setNativeRoundedBoundary(session!,slider,0);
        const zeroGeometry = await slider.readBarRoundedGeometry();
        const selection = await slider.selectBarColumnsForRounding(selected);
        const controlBefore = await slider.readBarRoundedControlForSelection();
        expectRoundingControlRange(controlBefore);
        expect(controlBefore.value).toBeCloseTo(0, 4);
        await setNativeRoundedBoundary(session!,slider,100);
        const appliedControl = await slider.readBarRoundedControlForSelection();
        expectRoundingControlRange(appliedControl);
        expect(appliedControl.value).toBeGreaterThan(controlBefore.value);
        const geometry = await slider.readBarRoundedGeometry();
        const runtime = await slider.readBarRoundedRuntimeState();
        const summary = summarizeGeometry(geometry);
        const shape = (await slider.readChartShapeFingerprint()).fingerprint;
        const expectedGeometry = expectedRoundingGeometry({
          geometry: zeroGeometry,
          target: chart.roundingTarget,
          selectedColumnKeys: selected,
          allColumnKeys: columnKeys,
          percent: appliedControl.value
        });
        expectedBySlide.set(scenarioIndex + 1, summary);
        Object.assign(record, {
          selection,
          initialControl,
          appliedControl,
          selected,
          maxPossibleRadiusByColumn: Object.fromEntries(maxByColumn),
          zeroGeometry,
          expectedGeometry: Object.fromEntries(expectedGeometry),
          geometry: summary,
          shape,
          runtime
        });
        record.serializedBeforeSave=await session!.cdp.evaluate(`(() => {
          const frame=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
          const data=frame.contentWindow.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;
          const model=JSON.parse(data.serialize());
          return{version:model.version,style:model.contexts?.style,roundedBar:model.datasets?.map(d=>d.options?.roundedBar),
            resize:frame.contentWindow.Asc?.plugin?.info?.resize,
            objectIdPresent:frame.contentWindow.Asc?.plugin?.info?.objectId != null};
        })()`);
        expectCornerGeometry(geometry, expectedGeometry, chart.roundingTarget);

        Object.assign(record, {
          status: "passed-runtime",
        });
      } catch (error) {
        failures.push({ scenario, phase: "runtime", error: String(error) });
        record.status = "failed-runtime";
        record.error = String(error);
      } finally {
        try {
          await slider.saveChart();
          record.hostAfterSave=await session!.cdp.evaluate(`(() => {
            const win=document.querySelector('iframe[name="frameEditor"]').contentWindow;
            const api=win.Asc?.editor??win.editor,logic=api.WordControl.m_oLogicDocument;
            const slide=logic.Slides[logic.CurPage??0];
            return{page:logic.CurPage,objects:(slide?.cSld?.spTree??[]).map(o=>{let model;try{model=JSON.parse(o.m_sData);}catch{}return{ole:!!o.isOleObject?.(),hasData:typeof o.m_sData==='string',style:model?.contexts?.style,roundedBar:model?.datasets?.map(d=>d.options?.roundedBar)};})};
          })()`);
        } catch (error) {
          failures.push({ scenario, phase: "save-chart", error: String(error) });
        }
      }
      await writeManifest(manifestPath, evidence, failures);
    }

    expect(new Set(evidence.map(record => record.shape)).size,
      "все, один и несколько столбцов должны давать различимую форму")
      .toBe(SCENARIOS.length);

    if(process.env.SLIDER_ROUNDING_SAVE==='keyboard') {
      if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP keyboard отсутствует');
      const point=await session.cdp.evaluate<{x:number;y:number}>(`(() => {
        const outer=document.querySelector('iframe[name="frameEditor"]');
        const canvas=outer.contentDocument.querySelector('#id_main');
        const a=outer.getBoundingClientRect(),r=canvas.getBoundingClientRect();
        return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};
      })()`);
      await session.cdp.dispatchMouseClick(point.x,point.y);
      await session.cdp.call('Input.dispatchKeyEvent',{type:'keyDown',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});
      await session.cdp.call('Input.dispatchKeyEvent',{type:'keyUp',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});
    } else await slider.savePresentation();
    await waitForSavedOleCount(presentationPath, SCENARIOS.length);
    const savedShapes = (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole");
    const savedOleModels = savedShapes.map(shape => {
      const model = shape.model as {
        version?: number;
        contexts?: { style?: unknown };
        datasets?: Array<{ options?: { roundedBar?: unknown } }>;
      } | undefined;
      return {
        version: model?.version,
        style: model?.contexts?.style,
        roundedBar: model?.datasets?.map(dataset => dataset.options?.roundedBar)
      };
    });
    evidence.forEach((record, index) => {
      record.savedOle = savedOleModels[index];
    });
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(presentationPath);
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    for (const [scenarioIndex, scenario] of SCENARIOS.entries()) {
      try {
        await slider.goToSlide(scenarioIndex + 1);
        await slider.openExistingChart({ allowModelMigration: chart.chartType.startsWith("composite") });
        expect((await slider.readDataState()).values, "пользовательские данные после restart").toEqual(evidence[scenarioIndex]!.userValues);
        const reopened = summarizeGeometry(await slider.readBarRoundedGeometry());
        assertPersistedGeometry(reopened.rows, chart.roundingTarget);
        const reopenedRuntime = await slider.readBarRoundedRuntimeState();
        const reopenedShape = (await slider.readChartShapeFingerprint()).fingerprint;
        const expected = expectedBySlide.get(scenarioIndex + 1);
        const record = evidence[scenarioIndex]!;
        const drift = expected
          ? normalizedRadiusDrift(reopened, expected, chart.roundingTarget)
          : null;
        record.persistence = {
          status: "observed",
          geometry: reopened,
          normalizedRadiusDrift: drift,
          runtime: reopenedRuntime,
          shape: reopenedShape
        };
        const selected = record.selected as string[] | undefined;
        if (selected) {
          await slider.selectBarColumnsForRounding(selected);
          const firstControl = await slider.readBarRoundedControlForSelection();
          (record.persistence as Record<string, unknown>).firstControl =
            firstControl;
          expect(firstControl.value, scenario + ": выбранный процент после restart")
            .toBeCloseTo((record.appliedControl as {value:number}).value,1);
          const persistedRuntime=await slider.readBarRoundedRuntimeState();
          (record.persistence as Record<string, unknown>).persistedRuntime=persistedRuntime;
          expect(persistedRuntime,scenario + ": индивидуальное оформление после restart")
            .toEqual(record.runtime);

          await slider.closeChartEditorWithoutSaving();
          await slider.openExistingChart({ allowModelMigration: chart.chartType.startsWith("composite") });
          await slider.selectBarColumnsForRounding(selected);
          const secondControl = await slider.readBarRoundedControlForSelection();
          const secondRuntime = await slider.readBarRoundedRuntimeState();
          expect(Math.abs(secondControl.value - firstControl.value),
            `${scenario}: дрейф UI-процента при повторном открытии`)
            .toBeLessThanOrEqual(0.05);
          (record.persistence as Record<string, unknown>).secondOpen = {
            control: secondControl,
            runtime: secondRuntime
          };
        }
        (record.persistence as Record<string, unknown>).status = "passed";
        if (record.status === "passed-runtime") record.status = "passed";
      } catch (error) {
        failures.push({ scenario, phase: "reopen", error: String(error) });
        evidence[scenarioIndex]!.persistence = {
          status: "failed",
          error: String(error)
        };
      } finally {
        try {
          await slider.closeChartEditorWithoutSaving();
        } catch (error) {
          failures.push({ scenario, phase: "reopen-close", error: String(error) });
        }
      }
    }
    await writeManifest(manifestPath, evidence, failures);
    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  } catch (error) {
    failures.push({ scenario: "whole-test", phase: "overall", error: String(error) });
    await writeManifest(manifestPath, evidence, failures);
    throw error;
  } finally {
    await session?.close({ save: false });
  }
});
}

async function createColumnChart(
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

async function setData(slider: SliderDiagramDriver, chartType: string): Promise<void> {
  const fixture = DATA.map(row => [...row]);
  // Мекко 100% использует первую строку значений как служебные ширины.
  // Не задаём ей пользовательское имя серии, которое adapter не хранит.
  if (chartType === "mekko") fixture[1]![0] = "100%=";
  try {
    await slider.setData(fixture);
  } catch (error) {
    const actual = await slider.readDataState();
    const expected = fixture.map(row => [...row]);
    expected[0]![0] = null;
    expected[1]![0] = "100%=";
    if (JSON.stringify(actual.values) !== JSON.stringify(expected)) throw error;
  }
}

function availableColumnKeys(geometry: BarRoundedElementGeometry[]): string[] {
  return [...new Set(geometry.filter(item =>
    !item.isSystem && item.columnKey
  ).map(item => item.columnKey!))].sort();
}

function maxPossibleRadiusByColumn(
  geometry: BarRoundedElementGeometry[],
  target: RoundingTarget
): Map<string, number> {
  return new Map([...resolveRoundingColumnLimits(geometry, target)]
    .map(([columnKey, limit]) => [columnKey, limit.independentMaxRadius]));
}

function summarizeGeometry(geometry: BarRoundedElementGeometry[]): {
  radiusByColumn: Record<string, number>;
  rows: BarRoundedElementGeometry[];
} {
  const radiusByColumn: Record<string, number> = {};
  for (const item of geometry) {
    if (item.isSystem || !item.columnKey) continue;
    radiusByColumn[item.columnKey] = Math.max(
      radiusByColumn[item.columnKey] ?? 0,
      item.radius
    );
  }
  return { radiusByColumn, rows: geometry };
}

function assertPersistedGeometry(
  geometry: BarRoundedElementGeometry[],
  target: RoundingTarget
): void {
  for (const element of geometry.filter(item => !item.isSystem)) {
    const actual = effectiveObservedCornerRadii(element, target);
    const maximum = Math.min(Math.abs(element.width), Math.abs(element.height)) / 2;
    for (const corner of ROUNDING_CORNERS) {
      expect(actual[corner], `${element.columnKey}/${corner}: отрицательный радиус`)
        .toBeGreaterThanOrEqual(0);
      expect(actual[corner], `${element.columnKey}/${corner}: радиус вне диапазона`)
        .toBeLessThanOrEqual(maximum + 0.001);
    }
  }
}

function expectRoundingControlRange(control: {
  min: number;
  max: number;
  value: number;
}): void {
  expect(control.min).toBe(0);
  expect(control.max).toBe(100);
  expect(control.value).toBeGreaterThanOrEqual(control.min);
  expect(control.value).toBeLessThanOrEqual(control.max);
}

function expectCornerGeometry(
  geometry: BarRoundedElementGeometry[],
  expected: Map<string, Record<typeof ROUNDING_CORNERS[number], number>>,
  target: RoundingTarget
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

function normalizedRadiusDrift(
  actual: ReturnType<typeof summarizeGeometry>,
  expected: ReturnType<typeof summarizeGeometry>,
  target: RoundingTarget
): Record<string, number> {
  const actualMax = maxPossibleRadiusByColumn(actual.rows, target);
  const expectedMax = maxPossibleRadiusByColumn(expected.rows, target);
  const result: Record<string, number> = {};
  for (const [columnKey, radius] of Object.entries(expected.radiusByColumn)) {
    const expectedRatio = radius / (expectedMax.get(columnKey) ?? 1);
    const actualRatio = (actual.radiusByColumn[columnKey] ?? 0) /
      (actualMax.get(columnKey) ?? 1);
    result[columnKey] = actualRatio - expectedRatio;
  }
  return result;
}

async function writeManifest(
  filePath: string,
  evidence: Array<Record<string, unknown>>,
  failures: Array<{ scenario: string; phase: string; error: string }>
): Promise<void> {
  await writeFile(filePath, `${JSON.stringify({
    buildUnderTest: BUILD_UNDER_TEST,
    requirement: PRODUCT_OWNER_REQUIREMENT,
    status: failures.length === 0 ? "passed" : "failed",
    evidence,
    failures
  }, null, 2)}\n`, "utf8");
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

async function waitForSavedOleCount(
  filePath: string,
  expectedCount: number
): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const shapes = await inspectSliderShapes(filePath);
      if (shapes.filter(shape => shape.storage === "ole").length === expectedCount) {
        return;
      }
    } catch {
      // Р-7 может удерживать файл между операциями сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Р7 не сохранил ${expectedCount} OLE скругления`);
}

async function setNativeRoundedBoundary(session:R7Session,slider:SliderDiagramDriver,value:0|100):Promise<void>{
  if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP keyboard отсутствует");
  const point=await session.cdp.evaluate<{x:number;y:number}>(`(() => {
    const outer=document.querySelector('iframe[name="frameEditor"]');
    const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
    const doc=frame.contentDocument;
    const list=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList');
    const item=[...(list?.children??[])].find(e=>/закруг|скруг|round/i.test(e.textContent??''));
    const input=item?.querySelector('input[type=range]');
    const r=input?.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    if(!r?.width||!r.height)throw new Error("Ползунок скругления не виден");
    return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};
  })()`);
  await session.cdp.dispatchMouseClick(point.x,point.y);
  const key=value===0?'Home':'End',code=value===0?36:35;
  await session.cdp.call('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code});
  await session.cdp.call('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
  await expect.poll(async()=> (await slider.readBarRoundedControlForSelection()).value).toBe(value);
}
