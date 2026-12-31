import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type BarRoundedElementGeometry,
  type CreateBarOptions,
  type BarStackRuntimeState,
  type PercentAxisRuntimeState,
  type PercentManualBoundsRuntimeState,
  type PercentChartRuntimeState,
  type PercentCreationRuntimeState
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import {
  PERCENT_FIXTURES,
  PERCENT_TWO_CATEGORY_DATA,
  percentSheetData
} from "../../../../src/scenarios/percent/percent-fixtures.js";
import {
  assertEquivalentRenderedGeometry,
  assertRenderedPercentGeometry,
  assertVisiblePercentTicks,
  assertPercentGlyphPixels,
  assertValuesForStatedPercentTotal,
  assertDefaultPercentAndTotalLabels,
  assertPercentDiffArrowLabels,
  assertSignedPercentSegments,
  assertPercentStackOrder,
  assertOnlyNumericCellsFormVisibleSegments
} from "../../../../src/scenarios/percent/percent-oracle.js";
import { PERCENT_AXIS_DECISIONS } from "../../../../src/scenarios/percent/percent-decisions.js";
import {
  applyBarDataEdit,
  transposeBarData
} from "../../../../src/scenarios/bar/bar-data.js";
import {
  effectiveObservedCornerRadii,
  elementIdentity,
  expectedRoundingGeometry,
  ROUNDING_CORNERS,
  ROUNDING_DEPENDENCY_DATA
} from "../../../../src/scenarios/bar/rounding-oracle.js";

// Playwright требует object destructuring даже для desktop-теста без browser fixtures.
// eslint-disable-next-line no-empty-pattern
test("100% гистограмма с накоплением: процентные пункты и строка 100%=", async ({}, testInfo) => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 percent core отключён");
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(options.artifactRoot, `percent-core-${runId}.pptx`);
  const manifestPath = path.join(options.artifactRoot, `percent-core-${runId}.json`);
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();

    await createPercentChart(slider, percentSheetData(PERCENT_FIXTURES.percentPoints));
    const systemStack = await slider.readBarStackRuntimeState();
    assertSystemStackIsNotPercentSeries(
      systemStack,
      ["Серия 1", "Серия 2", "Серия 3"]
    );
    const percentPoints = await readSettledPercentState(slider, 3);
    const labels = await slider.readPercentLabelRuntimeState();
    assertDefaultPercentAndTotalLabels(labels);
    const percentPointValues = orderedValues(percentPoints);
    assertValuesForStatedPercentTotal(
      percentPointValues, PERCENT_FIXTURES.percentPoints, 100
    );
    const percentPointLengths = orderedLengths(percentPoints);
    assertRenderedPercentGeometry(percentPointLengths, PERCENT_FIXTURES.percentPoints);

    await slider.setData(percentSheetData(PERCENT_FIXTURES.scaleInvariant));
    const scaled = await readSettledPercentState(slider, 3);
    assertValuesForStatedPercentTotal(
      orderedValues(scaled), PERCENT_FIXTURES.scaleInvariant, 100
    );
    const scaledLengths = orderedLengths(scaled);
    assertRenderedPercentGeometry(scaledLengths, PERCENT_FIXTURES.scaleInvariant);
    assertEquivalentRenderedGeometry(percentPointLengths, scaledLengths);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(2);
    await createPercentChart(slider, percentSheetData(PERCENT_FIXTURES.percentPoints));
    await slider.setTotalRow(true);
    const enabled = await readSettledPercentState(slider, 3);
    expect(enabled.useTotalDataRow).toBe(true);
    expect(enabled.totalRow?.[0]).toBe("100%=");
    expect(enabled.stacksSum[0]).toBe(100);
    const enabledLengths = orderedLengths(enabled);
    const enabledValues = orderedValues(enabled);
    assertValuesForStatedPercentTotal(enabledValues, PERCENT_FIXTURES.percentPoints, 100);

    await slider.editDataCellThroughUi(1, 1, PERCENT_FIXTURES.statedTotal);
    const changed = await readSettledPercentState(slider, 3, PERCENT_FIXTURES.statedTotal);
    expect(changed.totalRow?.slice(0, 2)).toEqual(["100%=", PERCENT_FIXTURES.statedTotal]);
    expect(changed.stacksSum[0]).toBe(PERCENT_FIXTURES.statedTotal);
    const changedLengths = orderedLengths(changed);
    const changedValues = orderedValues(changed);
    assertValuesForStatedPercentTotal(
      changedValues,
      PERCENT_FIXTURES.percentPoints,
      PERCENT_FIXTURES.statedTotal
    );
    assertEquivalentRenderedGeometry(enabledLengths, changedLengths);
    await slider.saveChart();
    await slider.openExistingChart();
    const reopened = await readSettledPercentState(slider, 3, 80);
    const labelsAfterReopen = await slider.readPercentLabelRuntimeState();
    assertDefaultPercentAndTotalLabels(labelsAfterReopen);
    expect(reopened.totalRow?.slice(0, 2)).toEqual(["100%=", 80]);
    expect(reopened.stacksSum[0]).toBe(80);
    await slider.saveChart();
    await slider.savePresentation();

    const persisted = await waitForPersistedPercentShape(presentationPath, 2);
    expect((persisted?.model as { stacksSum?: number[] }).stacksSum?.[0]).toBe(80);
    expect((persisted?.model as { contexts?: { data?: { useTotalDataRow?: boolean } } })
      .contexts?.data?.useTotalDataRow).toBe(true);

    await session.close({ save: false });
    session = undefined;
    await new Promise(resolve => setTimeout(resolve, 1_500));
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(2);
    await slider.openExistingChart();
    const restarted = await readSettledPercentState(slider, 3, 80);
    const labelsAfterRestart = await slider.readPercentLabelRuntimeState();
    assertDefaultPercentAndTotalLabels(labelsAfterRestart);
    expect(restarted.totalRow?.slice(0, 2)).toEqual(["100%=", 80]);
    expect(restarted.stacksSum[0]).toBe(80);
    await slider.saveChart();

    const axisStates: PercentAxisRuntimeState[] = [];
    for (const decision of PERCENT_AXIS_DECISIONS) {
      const slideNumber = await slider.addBlankSlide();
      await createPercentChart(
        slider,
        percentSheetData(PERCENT_FIXTURES.percentPoints),
        decision.direction
      );
      const axisState = await slider.readPercentAxisRuntimeState();
      expect(axisState.chartType).toBe("100percent");
      expect(axisState.direction).toBe(decision.direction);
      expect(axisState.indexAxis).toBe(decision.indexAxis);
      expect(axisState.valueAxis).toBe(decision.valueAxis);
      expect(axisState.valueAxisReversed).toBe(decision.expectedReverse);
      assertVisiblePercentTicks(axisState.renderedTicks);
      assertPercentGlyphPixels(axisState.percentGlyphProbes);
      expect(axisState.resolvedTemplate).toEqual([{ before: "", after: "%" }]);
      axisStates.push(axisState);
      await slider.saveChart();
      expect(slideNumber).toBe(axisStates.length + 2);
    }
    const annotationSlide = await slider.addBlankSlide();
    await createPercentChart(slider, PERCENT_TWO_CATEGORY_DATA.map(row => [...row]));
    const annotationChange = await slider.setBarAnnotationSettings("arrows-lines");
    expect(annotationChange.checks).toMatchObject({
      horizontalDiff: true,
      verticalDiff: true
    });
    const diffArrows = await slider.readPercentDiffArrowRuntimeState();
    assertPercentDiffArrowLabels(diffArrows);
    await slider.saveChart();
    expect(annotationSlide).toBe(7);

    await slider.openExistingChart();
    const diffArrowsAfterReopen = await slider.readPercentDiffArrowRuntimeState();
    assertPercentDiffArrowLabels(diffArrowsAfterReopen);
    await slider.saveChart();

    const creationOptions: CreateBarOptions = {
      direction: "up",
      rounded: true,
      gradient: true,
      axes: false,
      embedTheme: true
    };
    const creationOptionsSlide = await slider.addBlankSlide();
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.setCreationOptions(creationOptions);
    expect(await slider.readCreationOptions()).toEqual(creationOptions);
    await slider.createChart();
    await slider.setTotalRow(false);
    await setPercentDataAndWait(
      slider,
      percentSheetData(PERCENT_FIXTURES.percentPoints)
    );
    const creationState = await slider.readPercentCreationRuntimeState();
    assertPercentCreationState(creationState, creationOptions);
    await slider.saveChart();
    await slider.openExistingChart();
    const creationStateAfterReopen = await slider.readPercentCreationRuntimeState();
    assertPercentCreationState(creationStateAfterReopen, creationOptions);
    await slider.saveChart();
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    const restoredCreationOptions = await slider.readCreationOptions();
    expect(restoredCreationOptions).toEqual(creationOptions);
    await slider.cancelCreation();
    expect(creationOptionsSlide).toBe(8);

    const cancelledCreationSlide = await slider.addBlankSlide();
    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("100percent");
    await slider.setCreationOptions({
      direction: "right",
      rounded: false,
      gradient: false,
      axes: true,
      embedTheme: false
    });
    await slider.cancelCreation();
    expect(cancelledCreationSlide).toBe(9);
    await slider.savePresentation();
    for (let slideNumber = 3; slideNumber <= 6; slideNumber += 1) {
      await waitForPersistedPercentShape(presentationPath, slideNumber);
    }
    const shapesAfterCancel = await inspectSliderShapes(presentationPath);
    expect(shapesAfterCancel.some(shape =>
      shape.storage === "ole" && shape.slideNumber === cancelledCreationSlide
    )).toBe(false);

    const signedValuesSlide = await slider.addBlankSlide();
    await createPercentChart(slider, percentSheetData(PERCENT_FIXTURES.signedValues));
    const signedValues = await readSettledPercentState(slider, 4);
    assertSignedPercentSegments(signedValues.signedSegments, PERCENT_FIXTURES.signedValues);
    assertPercentStackOrder(signedValues.signedSegments, PERCENT_FIXTURES.signedValues);
    expect(orderedSourceDatasetIndexes(signedValues)).toEqual([0, 1, 3, 4]);
    await slider.saveChart();
    await slider.openExistingChart();
    const signedValuesAfterReopen = await readSettledPercentState(slider, 4);
    assertSignedPercentSegments(
      signedValuesAfterReopen.signedSegments,
      PERCENT_FIXTURES.signedValues
    );
    assertPercentStackOrder(
      signedValuesAfterReopen.signedSegments,
      PERCENT_FIXTURES.signedValues
    );
    expect(orderedSourceDatasetIndexes(signedValuesAfterReopen)).toEqual([0, 1, 3, 4]);
    await slider.saveChart();
    expect(signedValuesSlide).toBe(10);

    const ignoredCellsSlide = await slider.addBlankSlide();
    const ignoredCellsData = percentSheetData(PERCENT_FIXTURES.ignoredCells);
    await createPercentChart(slider, ignoredCellsData);
    const ignoredCellsState = await readSettledPercentState(slider, 1);
    const ignoredCellsReadback = await slider.readDataState();
    expect(ignoredCellsReadback.values).toEqual(ignoredCellsData);
    assertOnlyNumericCellsFormVisibleSegments(
      orderedSourceDatasetIndexes(ignoredCellsState),
      PERCENT_FIXTURES.ignoredCells
    );
    await slider.saveChart();
    expect(ignoredCellsSlide).toBe(11);

    const rowEditSlide = await slider.addBlankSlide();
    const rowEditBase = percentSheetData([25, 75]);
    const rowAdded = applyBarDataEdit(rowEditBase, {
      kind: "add-row",
      index: 3,
      values: ["Серия 3", 10]
    });
    const rowRestored = applyBarDataEdit(rowAdded, { kind: "delete-row", index: 3 });
    expect(rowRestored).toEqual(rowEditBase);
    await createPercentChart(slider, rowEditBase);
    await setPercentDataAndWait(slider, rowAdded);
    const rowAddedState = await readSettledPercentState(slider, 3);
    expect(orderedValues(rowAddedState)).toEqual([25, 75, 10]);
    expect(orderedSourceDatasetIndexes(rowAddedState)).toEqual([0, 1, 2]);
    await slider.saveChart();
    await slider.openExistingChart();
    const rowAddedAfterReopen = await readSettledPercentState(slider, 3);
    expect(orderedValues(rowAddedAfterReopen)).toEqual([25, 75, 10]);
    expect(orderedSourceDatasetIndexes(rowAddedAfterReopen)).toEqual([0, 1, 2]);
    await setPercentDataAndWait(slider, rowRestored);
    const rowDeletedState = await readSettledPercentState(slider, 2);
    expect(orderedValues(rowDeletedState)).toEqual([25, 75]);
    expect(orderedSourceDatasetIndexes(rowDeletedState)).toEqual([0, 1]);
    await slider.saveChart();
    expect(rowEditSlide).toBe(12);

    const columnEditSlide = await slider.addBlankSlide();
    const columnEditBase = PERCENT_TWO_CATEGORY_DATA.map(row => [...row]);
    const columnAdded = applyBarDataEdit(columnEditBase, {
      kind: "add-column",
      index: 3,
      values: ["Категория C", 10, 90]
    });
    const columnRestored = applyBarDataEdit(columnAdded, {
      kind: "delete-column",
      index: 3
    });
    expect(columnRestored).toEqual(columnEditBase);
    await createPercentChart(slider, columnEditBase);
    await setPercentDataAndWait(slider, columnAdded);
    const columnAddedState = await readSettledPercentState(slider, 6);
    const columnAddedReadback = await slider.readDataState();
    expect(columnAddedReadback.values).toEqual(columnAdded);
    expect(valuesByCategory(columnAddedState)).toEqual([
      { pointIndex: 0, values: [25, 75], sourceDatasetIndexes: [0, 1] },
      { pointIndex: 1, values: [40, 60], sourceDatasetIndexes: [0, 1] },
      { pointIndex: 2, values: [10, 90], sourceDatasetIndexes: [0, 1] }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    const columnAddedAfterReopen = await readSettledPercentState(slider, 6);
    expect(valuesByCategory(columnAddedAfterReopen)).toEqual(
      valuesByCategory(columnAddedState)
    );
    await setPercentDataAndWait(slider, columnRestored);
    const columnDeletedState = await readSettledPercentState(slider, 4);
    expect(valuesByCategory(columnDeletedState)).toEqual([
      { pointIndex: 0, values: [25, 75], sourceDatasetIndexes: [0, 1] },
      { pointIndex: 1, values: [40, 60], sourceDatasetIndexes: [0, 1] }
    ]);
    await slider.saveChart();
    expect(columnEditSlide).toBe(13);

    const transposeSlide = await slider.addBlankSlide();
    const transposeBase = [
      [null, "Категория A", "Категория B", "Категория C"],
      ["Серия 1", 25, 40, 10],
      ["Серия 2", 75, 60, 90]
    ];
    const transposedSheet = transposeBarData(transposeBase);
    await createPercentChart(slider, transposeBase);
    const chartBeforeTableTranspose = await readSettledPercentState(slider, 6);
    await slider.transposeData(transposeBase);
    const sheetAfterTableTranspose = await slider.readDataState();
    const chartAfterTableTranspose = await readSettledPercentState(slider, 6);
    expect(sheetAfterTableTranspose.values).toEqual(transposedSheet);
    expect(valuesByCategory(chartAfterTableTranspose)).toEqual(
      valuesByCategory(chartBeforeTableTranspose)
    );
    await slider.transposeChart(transposedSheet);
    const sheetAfterChartTranspose = await slider.readDataState();
    const chartAfterChartTranspose = await readSettledPercentState(slider, 6);
    expect(sheetAfterChartTranspose.values).toEqual(transposedSheet);
    expect(valuesByCategory(chartAfterChartTranspose)).toEqual([
      { pointIndex: 0, values: [25, 40, 10], sourceDatasetIndexes: [0, 1, 2] },
      { pointIndex: 1, values: [75, 60, 90], sourceDatasetIndexes: [0, 1, 2] }
    ]);
    await slider.saveChart();
    await slider.openExistingChart();
    const sheetAfterTransposeReopen = await slider.readDataState();
    const chartAfterTransposeReopen = await readSettledPercentState(slider, 6);
    expect(sheetAfterTransposeReopen.values).toEqual(transposedSheet);
    expect(valuesByCategory(chartAfterTransposeReopen)).toEqual(
      valuesByCategory(chartAfterChartTranspose)
    );
    await slider.saveChart();
    expect(transposeSlide).toBe(14);

    const totalRowTransitionSlide = await slider.addBlankSlide();
    await createPercentChart(slider, percentSheetData(PERCENT_FIXTURES.percentPoints));
    const totalRowInitiallyDisabled = await readSettledPercentState(slider, 3);
    expect(totalRowInitiallyDisabled.useTotalDataRow).toBe(false);
    expect(totalRowInitiallyDisabled.totalRow).toBeNull();
    expect(orderedValues(totalRowInitiallyDisabled)).toEqual(
      PERCENT_FIXTURES.percentPoints
    );
    await slider.setTotalRow(true);
    await slider.editDataCellThroughUi(1, 1, PERCENT_FIXTURES.statedTotal);
    const totalRowEnabled = await readSettledPercentState(
      slider, 3, PERCENT_FIXTURES.statedTotal
    );
    expect(totalRowEnabled.useTotalDataRow).toBe(true);
    expect(totalRowEnabled.totalRow?.slice(0, 2)).toEqual([
      "100%=", PERCENT_FIXTURES.statedTotal
    ]);
    expect(orderedValues(totalRowEnabled)).toEqual([0.8, 0.8, 1.6]);
    await slider.setTotalRow(false);
    const totalRowDisabledAgain = await readSettledPercentState(slider, 3);
    expect(totalRowDisabledAgain.useTotalDataRow).toBe(false);
    expect(totalRowDisabledAgain.totalRow).toBeNull();
    expect(orderedValues(totalRowDisabledAgain)).toEqual(
      PERCENT_FIXTURES.percentPoints
    );
    await slider.saveChart();
    await slider.openExistingChart();
    const totalRowDisabledAfterReopen = await readSettledPercentState(slider, 3);
    expect(totalRowDisabledAfterReopen.useTotalDataRow).toBe(false);
    expect(totalRowDisabledAfterReopen.totalRow).toBeNull();
    expect(orderedValues(totalRowDisabledAfterReopen)).toEqual(
      PERCENT_FIXTURES.percentPoints
    );
    await slider.saveChart();
    expect(totalRowTransitionSlide).toBe(15);

    const hiddenRowSlide = await slider.addBlankSlide();
    await createPercentChart(slider, [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 15, 25]
    ]);
    const hiddenRow = await slider.setBarSheetHidden("row", 2, true);
    assertHiddenPercentRow(hiddenRow, 2, ["План"]);
    await slider.saveChart();
    await slider.openExistingChart();
    const hiddenRowAfterReopen = await slider.readBarStackRuntimeState();
    assertHiddenPercentRow(hiddenRowAfterReopen, 2, ["План"]);
    await slider.saveChart();

    const hiddenColumnSlide = await slider.addBlankSlide();
    await createPercentChart(slider, [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 15, 25]
    ]);
    const hiddenColumn = await slider.setBarSheetHidden("column", 2, true);
    assertHiddenPercentColumn(hiddenColumn, 2, ["A"]);
    await slider.saveChart();
    await slider.openExistingChart();
    const hiddenColumnAfterReopen = await slider.readBarStackRuntimeState();
    assertHiddenPercentColumn(hiddenColumnAfterReopen, 2, ["A"]);
    await slider.saveChart();

    expect(hiddenRowSlide).toBe(16);
    expect(hiddenColumnSlide).toBe(17);

    const manualBoundsSlide = await slider.addBlankSlide();
    await createPercentChart(slider, percentSheetData([10, 20, 30]));
    const manualBounds = await slider.setPercentManualBounds(10, 30);
    assertPercentManualBounds(manualBounds, 10, 30);
    await slider.saveChart();
    await slider.openExistingChart();
    const manualBoundsAfterReopen = await slider.readPercentManualBounds();
    assertPercentManualBounds(manualBoundsAfterReopen, 10, 30);
    await slider.saveChart();

    expect(manualBoundsSlide).toBe(18);

    const segmentSortSlide = await slider.addBlankSlide();
    const segmentSortData = percentSheetData([10, 30, 20]);
    await createPercentChart(slider, segmentSortData);
    const segmentSortSheet = await slider.readDataState();
    expect(segmentSortSheet.values).toEqual(segmentSortData);
    const segmentSortInitial = await readSettledPercentState(slider, 3);
    assertSortedSegmentLinks(segmentSortInitial, segmentSortData, [20, 30, 10]);
    await slider.setBarSortVariant(1);
    const segmentSortDescending = await readSettledPercentState(slider, 3);
    assertSortedSegmentLinks(segmentSortDescending, segmentSortData, [10, 20, 30]);
    await slider.setBarSortVariant(2);
    const segmentSortAscending = await readSettledPercentState(slider, 3);
    assertSortedSegmentLinks(segmentSortAscending, segmentSortData, [30, 20, 10]);
    await slider.setBarSortVariant(3);
    const segmentSortReversed = await readSettledPercentState(slider, 3);
    assertSortedSegmentLinks(segmentSortReversed, segmentSortData, [10, 30, 20]);
    await slider.setBarSortVariant(1);
    const segmentSortBeforeSave = await readSettledPercentState(slider, 3);
    assertSortedSegmentLinks(segmentSortBeforeSave, segmentSortData, [10, 20, 30]);
    expect((await slider.readDataState()).values).toEqual(segmentSortData);
    await slider.saveChart();
    await slider.openExistingChart();
    const segmentSortAfterReopen = await readSettledPercentState(slider, 3);
    assertSortedSegmentLinks(segmentSortAfterReopen, segmentSortData, [10, 20, 30]);
    expect((await slider.readDataState()).values).toEqual(segmentSortData);
    await slider.saveChart();

    expect(segmentSortSlide).toBe(19);

    const categorySortSlide = await slider.addBlankSlide();
    const categorySortData = [
      [null, "Категория A", "Категория B", "Категория C"],
      ["Серия 1", 10, 30, 20],
      ["Серия 2", 20, 40, 30]
    ];
    await createPercentChart(slider, categorySortData);
    const categorySortSheet = await slider.readDataState();
    expect(categorySortSheet.values).toEqual(categorySortData);
    const categorySortInitial = await readCategorySortState(slider);
    assertSortedCategoryLinks(
      categorySortInitial, categorySortData,
      ["Категория A", "Категория B", "Категория C"]
    );
    expect(await slider.setBarCategorySortVariant("desc")).toBe("desc");
    const categorySortDescending = await readCategorySortState(slider);
    assertSortedCategoryLinks(
      categorySortDescending, categorySortData,
      ["Категория B", "Категория C", "Категория A"]
    );
    expect(await slider.setBarCategorySortVariant("asc")).toBe("asc");
    const categorySortAscending = await readCategorySortState(slider);
    assertSortedCategoryLinks(
      categorySortAscending, categorySortData,
      ["Категория A", "Категория C", "Категория B"]
    );
    expect(await slider.setBarCategorySortVariant("reverse")).toBe("reverse");
    const categorySortReversed = await readCategorySortState(slider);
    assertSortedCategoryLinks(
      categorySortReversed, categorySortData,
      ["Категория C", "Категория B", "Категория A"]
    );
    expect(await slider.setBarCategorySortVariant("desc")).toBe("desc");
    const categorySortBeforeSave = await readCategorySortState(slider);
    assertSortedCategoryLinks(
      categorySortBeforeSave, categorySortData,
      ["Категория B", "Категория C", "Категория A"]
    );
    expect((await slider.readDataState()).values).toEqual(categorySortData);
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarCategorySortVariant()).toBe("desc");
    const categorySortAfterReopen = await readCategorySortState(slider);
    assertSortedCategoryLinks(
      categorySortAfterReopen, categorySortData,
      ["Категория B", "Категория C", "Категория A"]
    );
    expect((await slider.readDataState()).values).toEqual(categorySortData);
    await slider.saveChart();

    expect(categorySortSlide).toBe(20);

    const roundingDirections = ["up", "right", "down"] as const;
    const roundingStates: Array<Record<string, unknown>> = [];
    for (const [index, direction] of roundingDirections.entries()) {
      const slideNumber = await slider.addBlankSlide();
      await createPercentChart(
        slider,
        ROUNDING_DEPENDENCY_DATA.map(row => [...row]),
        direction
      );
      const initialGeometry = await slider.readBarRoundedGeometry();
      const columnKeys = availableRoundingColumnKeys(initialGeometry);
      expect(columnKeys.length).toBeGreaterThanOrEqual(3);
      await slider.selectBarColumnsForRounding(columnKeys);
      await slider.setBarRoundedForSelection(0);
      const zeroGeometry = await slider.readBarRoundedGeometry();
      await slider.selectBarColumnsForRounding(columnKeys);
      await slider.setBarRoundedForSelection(100);
      const appliedGeometry = await slider.readBarRoundedGeometry();
      const expectedGeometry = expectedRoundingGeometry({
        geometry: zeroGeometry,
        target: "stack",
        selectedColumnKeys: columnKeys,
        allColumnKeys: columnKeys,
        percent: 100
      });
      assertPercentStackCornerMask(appliedGeometry, expectedGeometry);
      await slider.saveChart();
      await slider.openExistingChart();
      const reopenedGeometry = await slider.readBarRoundedGeometry();
      const reopenedKeys = availableRoundingColumnKeys(reopenedGeometry);
      const expectedAfterReopen = expectedRoundingGeometry({
        geometry: reopenedGeometry,
        target: "stack",
        selectedColumnKeys: reopenedKeys,
        allColumnKeys: reopenedKeys,
        percent: 100
      });
      assertPercentStackCornerMask(reopenedGeometry, expectedAfterReopen);
      await slider.saveChart();
      expect(slideNumber).toBe(21 + index);
      roundingStates.push({
        slideNumber,
        direction,
        columnKeys,
        zeroGeometry,
        appliedGeometry,
        reopenedGeometry
      });
    }
    await slider.savePresentation();
    await waitForPersistedPercentShape(presentationPath, signedValuesSlide);

    await session.close({ save: false });
    session = undefined;
    await new Promise(resolve => setTimeout(resolve, 1_500));
    session = await new R7Application(options).openPresentation(presentationPath);
    await new Promise(resolve => setTimeout(resolve, 5_000));
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    const axisStatesAfterRestart: PercentAxisRuntimeState[] = [];
    for (const [index, decision] of PERCENT_AXIS_DECISIONS.entries()) {
      await slider.goToSlide(index + 3);
      await slider.openExistingChart();
      const state = await slider.readPercentAxisRuntimeState();
      expect(state.direction).toBe(decision.direction);
      expect(state.indexAxis).toBe(decision.indexAxis);
      expect(state.valueAxis).toBe(decision.valueAxis);
      expect(state.valueAxisReversed).toBe(decision.expectedReverse);
      expect(state.resolvedTemplate).toEqual([{ before: "", after: "%" }]);
      assertVisiblePercentTicks(state.renderedTicks);
      assertPercentGlyphPixels(state.percentGlyphProbes);
      axisStatesAfterRestart.push(state);
      await slider.saveChart();
    }

    await slider.goToSlide(annotationSlide);
    await slider.openExistingChart();
    const diffArrowsAfterRestart = await slider.readPercentDiffArrowRuntimeState();
    assertPercentDiffArrowLabels(diffArrowsAfterRestart);
    await slider.saveChart();

    await slider.goToSlide(creationOptionsSlide);
    await slider.openExistingChart();
    const creationStateAfterRestart = await slider.readPercentCreationRuntimeState();
    assertPercentCreationState(creationStateAfterRestart, creationOptions);
    await slider.saveChart();

    await slider.goToSlide(signedValuesSlide);
    await slider.openExistingChart();
    const signedValuesAfterRestart = await readSettledPercentState(slider, 4);
    assertSignedPercentSegments(
      signedValuesAfterRestart.signedSegments,
      PERCENT_FIXTURES.signedValues
    );
    assertPercentStackOrder(
      signedValuesAfterRestart.signedSegments,
      PERCENT_FIXTURES.signedValues
    );
    expect(orderedSourceDatasetIndexes(signedValuesAfterRestart)).toEqual([0, 1, 3, 4]);
    await slider.saveChart();

    const evidence = {
      chartType: "100percent",
      role: "FREE",
      obligations: [
        "PERCENT-A001/runtime", "PERCENT-A001/visual", "PERCENT-A002/runtime",
        "PERCENT-A002/persistence", "PERCENT-A002/restart",
        "PERCENT-A003/runtime", "PERCENT-A003/persistence", "PERCENT-A003/visual"
        , "PERCENT-A004/runtime", "PERCENT-A004/visual",
        "PERCENT-A005/runtime", "PERCENT-A005/visual",
        "PERCENT-A005/persistence", "PERCENT-A005/restart",
        "PERCENT-A006/runtime", "PERCENT-A006/visual",
        "PERCENT-A006/persistence", "PERCENT-A006/restart",
        "BAR-A001/decision", "BAR-A001/runtime", "BAR-A001/persistence",
        "BAR-A002/decision", "BAR-A002/runtime", "BAR-A002/persistence",
        "BAR-A003/runtime", "BAR-A003/negative",
        "BAR-A004/runtime", "BAR-A004/persistence",
        "BAR-A010/decision", "BAR-A010/runtime", "BAR-A010/persistence",
        "BAR-A011/decision", "BAR-A011/runtime", "BAR-A011/negative",
        "BAR-A013/decision", "BAR-A013/runtime", "BAR-A013/persistence",
        "BAR-A014/decision", "BAR-A014/runtime", "BAR-A014/persistence",
        "BAR-A015/decision", "BAR-A015/runtime", "BAR-A015/persistence",
        "BAR-A016/decision", "BAR-A016/runtime", "BAR-A016/persistence",
        "BAR-A017/decision", "BAR-A017/runtime", "BAR-A017/persistence",
        "BAR-A020/decision", "BAR-A020/runtime", "BAR-A020/persistence",
        "BAR-A021/decision", "BAR-A021/runtime", "BAR-A021/persistence",
        "BAR-A022/decision", "BAR-A022/runtime",
        "BAR-A023/decision", "BAR-A023/runtime", "BAR-A023/persistence",
        "BAR-A024/decision", "BAR-A024/runtime", "BAR-A024/persistence",
        "BAR-A025/decision", "BAR-A025/runtime", "BAR-A025/persistence"
        , "BAR-A032/decision", "BAR-A032/runtime", "BAR-A032/persistence",
        "BAR-A034/decision", "BAR-A034/runtime", "BAR-A034/persistence",
        "BAR-A035/decision", "BAR-A035/runtime", "BAR-A035/persistence"
      ],
      slides: [
        {
          slideNumber: 1,
          percentPoints,
          scaled,
          percentPointValues,
          systemStack,
          percentPointLengths,
          scaledLengths,
          labels
        },
        {
          slideNumber: 2,
          enabled,
          changed,
          reopened,
          restarted,
          labelsAfterReopen,
          labelsAfterRestart,
          persistedOle: true
        },
        ...axisStates.map((state, index) => ({
          slideNumber: index + 3,
          direction: PERCENT_AXIS_DECISIONS[index]!.direction,
          axis: state,
          axisAfterRestart: axisStatesAfterRestart[index]
        })),
        {
          slideNumber: annotationSlide,
          annotationChange,
          diffArrows,
          diffArrowsAfterReopen,
          diffArrowsAfterRestart
        },
        {
          slideNumber: creationOptionsSlide,
          creationOptions,
          restoredCreationOptions,
          creationState,
          creationStateAfterReopen,
          creationStateAfterRestart
        },
        {
          slideNumber: cancelledCreationSlide,
          creationCancelled: true,
          persistedOleAbsent: true
        },
        {
          slideNumber: signedValuesSlide,
          input: PERCENT_FIXTURES.signedValues,
          signedValues,
          signedValuesAfterReopen,
          signedValuesAfterRestart,
          persistedOle: true
        },
        {
          slideNumber: ignoredCellsSlide,
          input: PERCENT_FIXTURES.ignoredCells,
          sheetReadback: ignoredCellsReadback.values,
          ignoredCellsState,
          visibleSourceIndexes: orderedSourceDatasetIndexes(ignoredCellsState)
        },
        {
          slideNumber: rowEditSlide,
          base: rowEditBase,
          added: rowAdded,
          rowAddedState,
          rowAddedAfterReopen,
          restored: rowRestored,
          rowDeletedState
        },
        {
          slideNumber: columnEditSlide,
          base: columnEditBase,
          added: columnAdded,
          sheetReadback: columnAddedReadback.values,
          addedCategories: valuesByCategory(columnAddedState),
          addedCategoriesAfterReopen: valuesByCategory(columnAddedAfterReopen),
          restored: columnRestored,
          restoredCategories: valuesByCategory(columnDeletedState)
        },
        {
          slideNumber: transposeSlide,
          base: transposeBase,
          sheetAfterTableTranspose: sheetAfterTableTranspose.values,
          chartBeforeTableTranspose: valuesByCategory(chartBeforeTableTranspose),
          chartAfterTableTranspose: valuesByCategory(chartAfterTableTranspose),
          sheetAfterChartTranspose: sheetAfterChartTranspose.values,
          chartAfterChartTranspose: valuesByCategory(chartAfterChartTranspose),
          sheetAfterReopen: sheetAfterTransposeReopen.values,
          chartAfterReopen: valuesByCategory(chartAfterTransposeReopen)
        },
        {
          slideNumber: totalRowTransitionSlide,
          initiallyDisabled: totalRowInitiallyDisabled,
          enabledWithStatedTotal: totalRowEnabled,
          disabledAgain: totalRowDisabledAgain,
          disabledAfterReopen: totalRowDisabledAfterReopen
        },
        {
          slideNumber: hiddenRowSlide,
          hiddenRow,
          hiddenRowAfterReopen
        },
        {
          slideNumber: hiddenColumnSlide,
          hiddenColumn,
          hiddenColumnAfterReopen
        },
        {
          slideNumber: manualBoundsSlide,
          input: [10, 20, 30],
          requestedBounds: [10, 30],
          manualBounds,
          manualBoundsAfterReopen
        },
        {
          slideNumber: segmentSortSlide,
          input: segmentSortData,
          sheetReadback: segmentSortSheet.values,
          initial: visibleSortedSegments(segmentSortInitial),
          descending: visibleSortedSegments(segmentSortDescending),
          ascending: visibleSortedSegments(segmentSortAscending),
          reversed: visibleSortedSegments(segmentSortReversed),
          beforeSave: visibleSortedSegments(segmentSortBeforeSave),
          afterReopen: visibleSortedSegments(segmentSortAfterReopen)
        },
        {
          slideNumber: categorySortSlide,
          input: categorySortData,
          sheetReadback: categorySortSheet.values,
          initial: categorySortInitial,
          descending: categorySortDescending,
          ascending: categorySortAscending,
          reversed: categorySortReversed,
          beforeSave: categorySortBeforeSave,
          afterReopen: categorySortAfterReopen
        },
        ...roundingStates
      ],
      independentOracles: [
        "видимые значения равны введённым процентным пунктам при 100%=100",
        "видимая строка 100%= в компактном табличном редакторе",
        "видимые подписи шкалы значений заканчиваются знаком % в обеих ориентациях",
        "арифметика строки 100%= и неизменность пропорциональной геометрии",
        "положительные значения расположены выше нуля, отрицательные ниже нуля, а нулевые не имеют видимой высоты",
        "пустая и текстовая ячейки остаются в компактном листе, но не создают видимых сегментов",
        "в обычной раскладке новая строка добавляет серию, сохраняет связь с исходной строкой и удаляется с возвратом исходных данных",
        "в обычной раскладке новый столбец добавляет категорию; значения каждой серии остаются связаны со своей исходной ячейкой после сохранения и удаления категории",
        "разворот таблицы меняет вид компактного листа без изменения диаграммы, а разворот диаграммы оставляет лист неизменным и меняет роли серий и категорий",
        "включение строки 100%= применяет заданный итог, а отключение возвращает автоматический расчёт и сохраняется после повторного открытия",
        "скрытая строка исключает соответствующую серию, а скрытый столбец — соответствующую категорию; исходные значения не удаляются и скрытие сохраняется после повторного открытия",
        "положительные части непрерывно накапливаются над нулём, отрицательные — под нулём, а нулевая часть остаётся на границе без видимой высоты",
        "ручные границы шкалы определяют видимый диапазон делений и сохраняются после повторного открытия; части стека за пределами диапазона не расширяют его",
        "сортировка меняет видимый порядок сегментов по выбранному правилу, но значения остаются связаны с исходными строками компактного листа и сохраняются после повторного открытия",
        "сортировка категорий использует суммы столбцов, не переставляет компактный лист и сохраняет связь каждой видимой категории со всеми ячейками исходного столбца после повторного открытия",
        "у процентной диаграммы скругляются только внешние края стека; вертикальная, горизонтальная и обратная ориентации меняют физическую маску углов, которая сохраняется после повторного открытия"
      ],
      presentationPath
    };
    await writeFile(manifestPath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    await testInfo.attach("percent-core-evidence", { path: manifestPath, contentType: "application/json" });
    await testInfo.attach("percent-core-presentation", {
      path: presentationPath,
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
  } finally {
    await session?.close({ save: false });
  }
});

function assertHiddenPercentRow(
  state: BarStackRuntimeState,
  index: number,
  expectedSeries: string[]
): void {
  expect(state.hidden.contextRows).toContain(index);
  expect(state.hidden.sheetRows).toContain(index);
  expect(state.datasets.filter(dataset => !dataset.isSystem)
    .map(dataset => dataset.label)).toEqual(expectedSeries);
  expect(state.legendLabels).toEqual(expectedSeries);
}

function assertSystemStackIsNotPercentSeries(
  state: BarStackRuntimeState,
  expectedSeries: string[]
): void {
  const userDatasets = state.datasets.filter(dataset => !dataset.isSystem);
  const systemDatasets = state.datasets.filter(dataset => dataset.isSystem);
  expect(userDatasets.map(dataset => dataset.label)).toEqual(expectedSeries);
  expect(state.legendLabels).toEqual(expectedSeries);
  expect(systemDatasets).toHaveLength(1);
  expect(systemDatasets[0]!.points.every(point => point.isEmpty)).toBe(true);
}

function assertPercentManualBounds(
  state: PercentManualBoundsRuntimeState,
  expectedMin: number,
  expectedMax: number
): void {
  expect(state.configuredMin).toBe(expectedMin);
  expect(state.configuredMax).toBe(expectedMax);
  expect(state.scaleMin).toBe(expectedMin);
  expect(state.scaleMax).toBe(expectedMax);
  expect(Math.min(...state.tickValues)).toBeGreaterThanOrEqual(expectedMin);
  expect(Math.max(...state.tickValues)).toBeLessThanOrEqual(expectedMax);
  expect(state.stackBounds).not.toHaveLength(0);
  for (const bounds of state.stackBounds) {
    expect(bounds.bottom).toBeGreaterThanOrEqual(expectedMin);
    expect(bounds.top).toBeLessThanOrEqual(expectedMax);
  }
}

function visibleSortedSegments(state: PercentChartRuntimeState): Array<{
  value: number;
  sourceDatasetIndex: number;
  distanceFromZero: number;
}> {
  return state.signedSegments
    .filter(segment => segment.pointIndex === 0 && segment.value !== null &&
      segment.sourceDatasetIndex !== null && segment.pixelStart !== null &&
      segment.pixelEnd !== null && segment.zeroPixel !== null)
    .map(segment => ({
      value: segment.value!,
      sourceDatasetIndex: segment.sourceDatasetIndex!,
      distanceFromZero: Math.min(
        Math.abs(segment.pixelStart! - segment.zeroPixel!),
        Math.abs(segment.pixelEnd! - segment.zeroPixel!)
      )
    }))
    .sort((left, right) => left.distanceFromZero - right.distanceFromZero);
}

function assertSortedSegmentLinks(
  state: PercentChartRuntimeState,
  sheet: Array<Array<string | number | null>>,
  expectedVisibleValues: number[]
): void {
  const visible = visibleSortedSegments(state);
  expect(visible.map(segment => segment.value)).toEqual(expectedVisibleValues);
  expect(new Set(visible.map(segment => segment.sourceDatasetIndex)).size)
    .toBe(expectedVisibleValues.length);
  for (const segment of visible) {
    expect(sheet[segment.sourceDatasetIndex + 1]?.[1]).toBe(segment.value);
  }
}

interface CategorySortState {
  variant: string;
  labels: string[];
  chart: PercentChartRuntimeState;
}

async function readCategorySortState(
  slider: SliderDiagramDriver
): Promise<CategorySortState> {
  const [variant, stack, chart] = await Promise.all([
    slider.readBarCategorySortVariant(),
    slider.readBarStackRuntimeState(),
    readSettledPercentState(slider, 6)
  ]);
  return { variant, labels: stack.chartLabels, chart };
}

function assertSortedCategoryLinks(
  state: CategorySortState,
  sheet: Array<Array<string | number | null>>,
  expectedLabels: string[]
): void {
  expect(state.labels).toEqual(expectedLabels);
  for (const [displayIndex, label] of state.labels.entries()) {
    const segments = state.chart.segments.filter(segment =>
      segment.dataIndex === displayIndex && segment.pointIndex !== null &&
      segment.sourceDatasetIndex !== null
    );
    expect(segments).toHaveLength(sheet.length - 1);
    const sourcePointIndexes = [...new Set(segments.map(segment => segment.pointIndex!))];
    expect(sourcePointIndexes).toHaveLength(1);
    const sourcePointIndex = sourcePointIndexes[0]!;
    expect(sheet[0]?.[sourcePointIndex + 1]).toBe(label);
    for (const segment of segments) {
      expect(sheet[segment.sourceDatasetIndex! + 1]?.[sourcePointIndex + 1])
        .toBe(segment.value);
    }
  }
}

function availableRoundingColumnKeys(
  geometry: BarRoundedElementGeometry[]
): string[] {
  return [...new Set(geometry.filter(item => !item.isSystem && item.columnKey)
    .map(item => item.columnKey!))].sort();
}

function assertPercentStackCornerMask(
  geometry: BarRoundedElementGeometry[],
  expected: Map<string, Record<typeof ROUNDING_CORNERS[number], number>>
): void {
  for (const element of geometry.filter(item => !item.isSystem)) {
    const key = elementIdentity(element);
    const expectedCorners = expected.get(key);
    expect(expectedCorners, `нет ожидаемой маски для ${key}`).toBeDefined();
    const actualCorners = effectiveObservedCornerRadii(element, "stack");
    for (const corner of ROUNDING_CORNERS) {
      if (expectedCorners![corner] === 0) {
        expect(actualCorners[corner], `${key}/${corner}`).toBeCloseTo(0, 6);
      } else {
        expect(actualCorners[corner], `${key}/${corner}`).toBeGreaterThan(0);
      }
    }
  }
}

function assertHiddenPercentColumn(
  state: BarStackRuntimeState,
  index: number,
  expectedCategories: string[]
): void {
  expect(state.hidden.contextColumns).toContain(index);
  expect(state.hidden.sheetColumns).toContain(index);
  expect(state.chartLabels).toEqual(expectedCategories);
  expect(state.datasets.every(dataset => dataset.points.length === 1)).toBe(true);
}

async function createPercentChart(
  slider: SliderDiagramDriver,
  data: Array<Array<string | number | null>>,
  direction?: CreateBarOptions["direction"]
): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("100percent");
  if (direction) {
    await slider.setCreationOptions({
      direction,
      rounded: false,
      gradient: false,
      axes: true,
      embedTheme: false
    });
  }
  await slider.createChart();
  await slider.setTotalRow(false);
  await setPercentDataAndWait(slider, data);
}

async function setPercentDataAndWait(
  slider: SliderDiagramDriver,
  data: Array<Array<string | number | null>>
): Promise<void> {
  let actual = await slider.readDataState();
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await slider.setData(data);
    await new Promise(resolve => setTimeout(resolve, 350));
    actual = await slider.readDataState();
    if (JSON.stringify(actual.values) === JSON.stringify(data)) return;
  }
  throw new Error(
    "данные процентной диаграммы не стабилизировались после трёх попыток: " +
    JSON.stringify(actual.values)
  );
}

async function readSettledPercentState(
  slider: SliderDiagramDriver,
  expectedSegments: number,
  expectedTotal?: number
): Promise<PercentChartRuntimeState> {
  const deadline = Date.now() + 5_000;
  let state = await slider.readPercentChartRuntimeState();
  while (Date.now() < deadline) {
    if (state.segments.length === expectedSegments &&
      (expectedTotal === undefined || state.stacksSum[0] === expectedTotal)) return state;
    await new Promise(resolve => setTimeout(resolve, 100));
    state = await slider.readPercentChartRuntimeState();
  }
  throw new Error(`runtime 100% диаграммы не стабилизировался: ${JSON.stringify(state)}`);
}

function orderedLengths(state: PercentChartRuntimeState): number[] {
  expect(state.chartType).toBe("100percent");
  return state.segments
    .filter(segment => segment.dataIndex === 0 && segment.sourceDatasetIndex !== null)
    .sort((left, right) => (left.sourceDatasetIndex ?? 0) - (right.sourceDatasetIndex ?? 0))
    .map(segment => segment.pixelLength);
}

function orderedValues(state: PercentChartRuntimeState): number[] {
  expect(state.chartType).toBe("100percent");
  return state.segments
    .filter(segment => segment.dataIndex === 0 && segment.sourceDatasetIndex !== null)
    .sort((left, right) => (left.sourceDatasetIndex ?? 0) - (right.sourceDatasetIndex ?? 0))
    .map(segment => {
      expect(segment.value).not.toBeNull();
      return segment.value!;
    });
}

function orderedSourceDatasetIndexes(state: PercentChartRuntimeState): number[] {
  return state.segments
    .filter(segment => segment.dataIndex === 0 && segment.sourceDatasetIndex !== null)
    .map(segment => segment.sourceDatasetIndex!)
    .sort((left, right) => left - right);
}

function valuesByCategory(state: PercentChartRuntimeState): Array<{
  pointIndex: number;
  values: number[];
  sourceDatasetIndexes: number[];
}> {
  const pointIndexes = [...new Set(state.segments
    .map(segment => segment.pointIndex)
    .filter((index): index is number => index !== null))]
    .sort((left, right) => left - right);
  return pointIndexes.map(pointIndex => {
    const segments = state.segments
      .filter(segment => segment.pointIndex === pointIndex &&
        segment.sourceDatasetIndex !== null)
      .sort((left, right) =>
        left.sourceDatasetIndex! - right.sourceDatasetIndex!
      );
    return {
      pointIndex,
      values: segments.map(segment => {
        expect(segment.value).not.toBeNull();
        return segment.value!;
      }),
      sourceDatasetIndexes: segments.map(segment => segment.sourceDatasetIndex!)
    };
  });
}

function assertPercentCreationState(
  state: PercentCreationRuntimeState,
  expected: CreateBarOptions
): void {
  expect(state.direction).toBe(expected.direction);
  expect(state.useRoundedCorners).toBe(expected.rounded);
  expect(state.useGradient).toBe(expected.gradient);
  expect(state.axesVisible).toEqual({ x: expected.axes, y: expected.axes });
  expect(state.hasEmbeddedTheme).toBe(expected.embedTheme);
  if (expected.rounded) expect(state.visibleRoundedSegments).toBeGreaterThan(0);
}

async function waitForPersistedPercentShape(presentationPath: string, slideNumber: number) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const shapes = await inspectSliderShapes(presentationPath);
      const shape = shapes.find(candidate =>
        candidate.storage === "ole" && candidate.slideNumber === slideNumber &&
        candidate.chartType === "100percent"
      );
      if (shape) return shape;
    } catch {
      // Р-7 может атомарно заменять PPTX во время сохранения.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`OLE 100percent на слайде ${slideNumber} не сохранён за 30 секунд`);
}
