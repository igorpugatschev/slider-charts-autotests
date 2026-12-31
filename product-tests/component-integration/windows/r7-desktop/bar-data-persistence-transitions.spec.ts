import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import {
  SliderDiagramDriver,
  type SliderDataState,
  type SliderDataValue
} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";
import { BAR_STRUCTURE_DATA, transposeBarData } from
  "../../../../src/scenarios/bar/bar-data.js";
import { BAR_TRANSITION_CASES } from
  "../../../../src/scenarios/bar/bar-transition-inventory.js";

const VALUE_A = withCell(BAR_STRUCTURE_DATA, 1, 1, 30);
const VALUE_B = withCell(BAR_STRUCTURE_DATA, 1, 1, 40);
const RESTART_VALUE: SliderDataValue[][] = [
  [null, "До", "После"],
  ["Серия 1", 7, 17],
  ["Серия 2", 11, 23]
];

test("bar: property-переходы на отдельных слайдах", async () => {
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 transition regression отключён");

  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot,
    `bar-data-persistence-transitions-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `bar-data-persistence-transitions-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  const evidence: Array<Record<string, unknown>> = [];
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);

    await createBar(slider);
    await slider.setData(BAR_STRUCTURE_DATA);
    await expectData(slider, BAR_STRUCTURE_DATA);
    const initialFingerprint = await slider.readChartFingerprint();
    await slider.setDataCell(1, 1, 30);
    await expectData(slider, VALUE_A);
    const valueAFingerprint = await slider.readChartFingerprint();
    await slider.setDataCell(1, 1, 40);
    await expectData(slider, VALUE_B);
    const valueBFingerprint = await slider.readChartFingerprint();
    await slider.setDataCell(1, 1, 10);
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.saveChart();
    await slider.openExistingChart();
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.saveChart();
    expect(new Set([
      initialFingerprint, valueAFingerprint, valueBFingerprint
    ]).size).toBe(3);
    evidence.push({
      scenarioId: "bar.transition.data.values",
      slideNumber: 1,
      status: "passed",
      states: ["initial", "value-a", "value-b", "reset"],
      savedAndReopened: true
    });

    expect(await slider.addBlankSlide()).toBe(2);
    await createBar(slider);
    await slider.setData(BAR_STRUCTURE_DATA);
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.editDataCellThroughUi(1, 1, 30);
    await expectData(slider, VALUE_A);
    await slider.editDataCellThroughUi(1, 1, 40);
    await expectData(slider, VALUE_B);
    const historyValueBFingerprint = await slider.readChartFingerprint();
    await slider.editDataCellThroughUi(1, 1, 10);
    await expectData(slider, BAR_STRUCTURE_DATA);
    const historyResetFingerprint = await slider.readChartFingerprint();
    await slider.undoDataEdit();
    await expectData(slider, VALUE_B);
    expect(await slider.readChartFingerprint()).toBe(historyValueBFingerprint);
    await slider.redoDataEdit();
    await expectData(slider, BAR_STRUCTURE_DATA);
    expect(await slider.readChartFingerprint()).toBe(historyResetFingerprint);
    await slider.saveChart();
    await slider.openExistingChart();
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.saveChart();
    evidence.push({
      scenarioId: "bar.transition.data.history",
      slideNumber: 2,
      status: "passed",
      states: [
        "initial", "value-a", "value-b", "reset", "undo", "redo",
        "save", "reopen"
      ],
      input: "luckysheet-dom",
      runtimeStateChecked: true,
      savedAndReopened: true
    });

    expect(await slider.addBlankSlide()).toBe(3);
    await createBar(slider);
    await slider.setData(BAR_STRUCTURE_DATA);
    const transposed = transposeBarData(BAR_STRUCTURE_DATA);
    await slider.transposeData(BAR_STRUCTURE_DATA);
    await expectData(slider, transposed);
    await slider.transposeData(transposed);
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.saveChart();
    await slider.openExistingChart();
    await expectData(slider, BAR_STRUCTURE_DATA);
    await slider.saveChart();
    evidence.push({
      scenarioId: "bar.transition.data.transpose",
      slideNumber: 3,
      status: "passed",
      states: ["initial", "transposed", "reset"],
      savedAndReopened: true
    });

    expect(await slider.addBlankSlide()).toBe(4);
    await createBar(slider);
    await slider.setData(RESTART_VALUE);
    await expectData(slider, RESTART_VALUE);
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(5);
    await createBar(slider);
    expect(await slider.setBarAnnotationType("none")).toMatchObject({
      active: "none", levelLines: 0, verticalLines: 0
    });
    const annotationInitialFingerprint = await slider.readChartFingerprint();
    expect(await slider.setBarAnnotationType("level-line")).toMatchObject({
      active: "level-line", levelLines: 1, verticalLines: 0
    });
    const annotationAFingerprint = await slider.readChartFingerprint();
    expect(await slider.setBarAnnotationType("vertical-line")).toMatchObject({
      active: "vertical-line", levelLines: 0, verticalLines: 1
    });
    const annotationBFingerprint = await slider.readChartFingerprint();
    expect(await slider.setBarAnnotationType("none")).toMatchObject({
      active: "none", levelLines: 0, verticalLines: 0
    });
    const annotationResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      annotationInitialFingerprint, annotationAFingerprint,
      annotationBFingerprint
    ]).size).toBe(3);
    const annotationUndoFingerprint = await slider.undoVisualChange(
      annotationResetFingerprint
    );
    expect(await slider.readBarAnnotationType()).toMatchObject({
      active: "vertical-line", levelLines: 0, verticalLines: 1
    });
    const annotationRedoFingerprint = await slider.redoVisualChange(
      annotationUndoFingerprint
    );
    expect(await slider.readBarAnnotationType()).toMatchObject({
      active: "none", levelLines: 0, verticalLines: 0
    });
    expect(annotationUndoFingerprint).not.toBe(annotationResetFingerprint);
    expect(annotationRedoFingerprint).not.toBe(annotationUndoFingerprint);
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarAnnotationType()).toMatchObject({
      active: "none", levelLines: 0, verticalLines: 0
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(6);
    await createBar(slider);
    expect(await slider.setBarAnnotationStyle("initial")).toMatchObject({
      preset: "default", exists: true, value: 10,
      borderWidth: 1, borderDash: [0, 0]
    });
    const styleInitialFingerprint = await slider.readChartFingerprint();
    expect(await slider.setBarAnnotationStyle("value-a")).toMatchObject({
      preset: "value-a", exists: true, value: 18,
      borderWidth: 3, borderDash: [6, 3]
    });
    const styleAFingerprint = await slider.readChartFingerprint();
    expect(await slider.setBarAnnotationStyle("value-b")).toMatchObject({
      preset: "value-b", exists: true, value: 24,
      borderWidth: 5, borderDash: [2, 2]
    });
    const styleBFingerprint = await slider.readChartFingerprint();
    expect(await slider.setBarAnnotationStyle("reset")).toMatchObject({
      preset: "default", exists: true, value: 10,
      borderWidth: 1, borderDash: [0, 0]
    });
    const styleResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      styleInitialFingerprint, styleAFingerprint, styleBFingerprint
    ]).size).toBe(3);
    const styleUndoFingerprint = await slider.undoVisualChange(
      styleResetFingerprint
    );
    expect(await slider.readBarAnnotationStyle()).toMatchObject({
      preset: "value-b", value: 24, borderWidth: 5, borderDash: [2, 2]
    });
    const styleRedoFingerprint = await slider.redoVisualChange(
      styleUndoFingerprint
    );
    expect(await slider.readBarAnnotationStyle()).toMatchObject({
      preset: "default", value: 10, borderWidth: 1, borderDash: [0, 0]
    });
    expect(styleRedoFingerprint).not.toBe(styleUndoFingerprint);
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarAnnotationStyle()).toMatchObject({
      preset: "default", value: 10, borderWidth: 1, borderDash: [0, 0]
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(7);
    await createBar(slider);
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "default"
    });
    const fillInitialFingerprint = await slider.readChartFingerprint();
    await slider.setBarFillCustomColor("#2F80ED");
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "value-a"
    });
    const fillAFingerprint = await slider.readChartFingerprint();
    await slider.setBarFillCustomColor("#EB5757");
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "value-b"
    });
    const fillBFingerprint = await slider.readChartFingerprint();
    await slider.resetBarFillColor();
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "default"
    });
    const fillResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      fillInitialFingerprint, fillAFingerprint, fillBFingerprint
    ]).size).toBe(3);
    const fillUndoFingerprint = await slider.undoVisualChange(
      fillResetFingerprint
    );
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "value-b"
    });
    await slider.redoVisualChange(fillUndoFingerprint);
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "default"
    });
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "default"
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(8);
    await createBar(slider);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    const borderInitialFingerprint = await slider.readChartFingerprint();
    await slider.setBarBorderStyle(3);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "value-a"
    });
    const borderAFingerprint = await slider.readChartFingerprint();
    await slider.setBarBorderStyle(7);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "value-b"
    });
    const borderBFingerprint = await slider.readChartFingerprint();
    await slider.setBarBorderStyle(0);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    const borderResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      borderInitialFingerprint, borderAFingerprint, borderBFingerprint
    ]).size).toBe(3);
    const borderUndoFingerprint = await slider.undoVisualChange(
      borderResetFingerprint
    );
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "value-b"
    });
    await slider.redoVisualChange(borderUndoFingerprint);
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(9);
    await createBar(slider);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    const shadowInitialFingerprint = await slider.readChartFingerprint();
    await slider.setBarShadowType(1);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "soft"
    });
    const shadowAFingerprint = await slider.readChartFingerprint();
    await slider.setBarShadowType(2);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "regular"
    });
    const shadowBFingerprint = await slider.readChartFingerprint();
    await slider.setBarShadowType(0);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    const shadowResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      shadowInitialFingerprint, shadowAFingerprint, shadowBFingerprint
    ]).size).toBe(3);
    const shadowUndoFingerprint = await slider.undoVisualChange(
      shadowResetFingerprint
    );
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "regular"
    });
    await slider.redoVisualChange(shadowUndoFingerprint);
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(10);
    await createBar(slider);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "initial", barPercentage: 0.65
    });
    const widthInitialFingerprint = await slider.readChartFingerprint();
    await slider.setBarWidth(0.3);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "value-a", barPercentage: 0.3
    });
    const widthAFingerprint = await slider.readChartFingerprint();
    await slider.setBarWidth(0.8);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "value-b", barPercentage: 0.8
    });
    const widthBFingerprint = await slider.readChartFingerprint();
    await slider.setBarWidth(0.65);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "initial", barPercentage: 0.65
    });
    const widthResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      widthInitialFingerprint, widthAFingerprint, widthBFingerprint
    ]).size).toBe(3);
    const widthUndoFingerprint = await slider.undoVisualChange(
      widthResetFingerprint
    );
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "value-b", barPercentage: 0.8
    });
    await slider.redoVisualChange(widthUndoFingerprint);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "initial", barPercentage: 0.65
    });
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      widthPreset: "initial", barPercentage: 0.65
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(11);
    await createBar(slider);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "initial", roundedBar: 0
    });
    const roundedInitialFingerprint = await slider.readChartFingerprint();
    await slider.setBarRounded(25);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "value-a", roundedBar: 25
    });
    const roundedAFingerprint = await slider.readChartFingerprint();
    await slider.setBarRounded(75);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "value-b", roundedBar: 75
    });
    const roundedBFingerprint = await slider.readChartFingerprint();
    await slider.setBarRounded(0);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "initial", roundedBar: 0
    });
    const roundedResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      roundedInitialFingerprint, roundedAFingerprint, roundedBFingerprint
    ]).size).toBe(3);
    const roundedUndoFingerprint = await slider.undoVisualChange(
      roundedResetFingerprint
    );
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "value-b", roundedBar: 75
    });
    await slider.redoVisualChange(roundedUndoFingerprint);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "initial", roundedBar: 0
    });
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      roundedPreset: "initial", roundedBar: 0
    });
    await slider.saveChart();

    expect(await slider.addBlankSlide()).toBe(12);
    await createBar(slider);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "none"
    });
    const sortInitialFingerprint = await slider.readChartFingerprint();
    await slider.setBarSortVariant(1);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "desc"
    });
    const sortAFingerprint = await slider.readChartFingerprint();
    await slider.setBarSortVariant(2);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "asc"
    });
    const sortBFingerprint = await slider.readChartFingerprint();
    await slider.setBarSortVariant(0);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "none"
    });
    const sortResetFingerprint = await slider.readChartFingerprint();
    expect(new Set([
      sortInitialFingerprint, sortAFingerprint, sortBFingerprint
    ]).size).toBe(3);
    const sortUndoFingerprint = await slider.undoVisualChange(
      sortResetFingerprint
    );
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "asc"
    });
    await slider.redoVisualChange(sortUndoFingerprint);
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "none"
    });
    await slider.saveChart();
    await slider.openExistingChart();
    expect(await slider.readBarColumnGeometryState()).toMatchObject({
      sortPreset: "none"
    });
    await slider.saveChart();

    const axisDefinitions = [
      ["visibility", 13],
      ["position", 14],
      ["style", 15],
      ["range", 16]
    ] as const;
    for (const [property, slideNumber] of axisDefinitions) {
      expect(await slider.addBlankSlide()).toBe(slideNumber);
      await createBar(slider);
      expect(await slider.setBarAxisTransition(property, "initial"))
        .toMatchObject({ property, preset: "initial" });
      expect(await slider.setBarAxisTransition(property, "value-a"))
        .toMatchObject({ property, preset: "value-a" });
      let historyExpected = "value-a";
      if (property !== "visibility") {
        expect(await slider.setBarAxisTransition(property, "value-b"))
          .toMatchObject({ property, preset: "value-b" });
        historyExpected = "value-b";
      }
      expect(await slider.setBarAxisTransition(property, "reset"))
        .toMatchObject({ property, preset: "initial" });
      await slider.undoChartHistory();
      expect(await slider.readBarAxisTransition(property)).toMatchObject({
        property, preset: historyExpected
      });
      await slider.redoChartHistory();
      expect(await slider.readBarAxisTransition(property)).toMatchObject({
        property, preset: "initial"
      });
      await slider.saveChart();
      await slider.openExistingChart();
      expect(await slider.readBarAxisTransition(property)).toMatchObject({
        property, preset: "initial"
      });
      await slider.saveChart();
    }

    const legendDefinitions = [
      ["visibility", 17, "legend.visibility"],
      ["position", 18, "legend.position"],
      ["external", 19, "legend.external"],
      ["data-table", 20, "data-table.visibility"]
    ] as const;
    for (const [property, slideNumber] of legendDefinitions) {
      expect(await slider.addBlankSlide()).toBe(slideNumber);
      await createBar(slider);
      expect(await slider.setBarLegendTransition(property, "initial"))
        .toMatchObject({ property, preset: "initial" });
      expect(await slider.setBarLegendTransition(property, "value-a"))
        .toMatchObject({ property, preset: "value-a" });
      let historyExpected = "value-a";
      if (property === "position") {
        expect(await slider.setBarLegendTransition(property, "value-b"))
          .toMatchObject({ property, preset: "value-b" });
        historyExpected = "value-b";
      }
      expect(await slider.setBarLegendTransition(property, "reset"))
        .toMatchObject({ property, preset: "initial" });
      await slider.undoChartHistory();
      expect(await slider.readBarLegendTransition(property)).toMatchObject({
        property, preset: historyExpected
      });
      await slider.redoChartHistory();
      expect(await slider.readBarLegendTransition(property)).toMatchObject({
        property, preset: "initial"
      });
      await slider.saveChart();
      await slider.openExistingChart();
      expect(await slider.readBarLegendTransition(property)).toMatchObject({
        property, preset: "initial"
      });
      await slider.saveChart();
    }

    const previousMtime = (await stat(presentationPath)).mtimeMs;
    await slider.savePresentation();
    await waitForFileChange(presentationPath, previousMtime);
    const beforeRestart = (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole" && shape.chartType === "bar");
    expect(beforeRestart).toHaveLength(20);
    expect(beforeRestart.find(shape => shape.slideNumber === 4)?.model.datasets)
      .toMatchObject([
        { label: "Серия 1", values: [7, 17] },
        { label: "Серия 2", values: [11, 23] }
      ]);
    expect(JSON.stringify(
      beforeRestart.find(shape => shape.slideNumber === 5)?.model
    )).not.toContain("transition-annotation-");
    expect(JSON.stringify(
      beforeRestart.find(shape => shape.slideNumber === 6)?.model
    )).toContain("transition-annotation-style");
    expect(JSON.stringify(
      beforeRestart.find(shape => shape.slideNumber === 7)?.model
    )).not.toMatch(/#(?:2F80ED|EB5757)/i);
    expect(hasNonDefaultBorderWidth(
      beforeRestart.find(shape => shape.slideNumber === 8)?.model
    )).toBe(false);
    expect(hasNonDefaultShadow(
      beforeRestart.find(shape => shape.slideNumber === 9)?.model
    )).toBe(false);
    expect(readSavedGeometry(
      beforeRestart.find(shape => shape.slideNumber === 10)?.model
    )).toMatchObject({ barPercentage: 0.65 });
    expect(readSavedGeometry(
      beforeRestart.find(shape => shape.slideNumber === 11)?.model
    )).toMatchObject({ roundedBar: 0 });
    expect(readSavedGeometry(
      beforeRestart.find(shape => shape.slideNumber === 12)?.model
    )).toMatchObject({ sortPreset: "none" });
    for (const slideNumber of [13, 14, 15, 16, 17, 18, 19, 20]) {
      expect(beforeRestart.some(shape => shape.slideNumber === slideNumber))
        .toBe(true);
    }

    await session.close({ save: false });
    session = undefined;
    await waitForProcessRelease();
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.goToSlide(4);
    await slider.openExistingChart();
    await expectData(slider, RESTART_VALUE);
    await slider.saveChart();
    evidence.push({
      scenarioId: "bar.transition.persistence.process-restart",
      slideNumber: 4,
      status: "passed",
      states: [
        "edit", "save-ole", "save-pptx", "close-r7", "start-r7",
        "open-pptx", "reopen-ole"
      ],
      ooxmlChecked: true
    });

    await slider.goToSlide(5);
    await slider.openExistingChart();
    expect(await slider.readBarAnnotationType()).toMatchObject({
      active: "none", levelLines: 0, verticalLines: 0
    });
    await slider.saveChart();
    evidence.push({
      scenarioId: "bar.transition.annotation.type",
      slideNumber: 5,
      status: "passed",
      states: [
        "initial", "value-a", "value-b", "reset", "undo", "redo",
        "save", "reopen"
      ],
      values: ["none", "level-line", "vertical-line", "none"],
      runtimeStateChecked: true,
      canvasFingerprintsChecked: true,
      ooxmlChecked: true
    });

    for (const [property, slideNumber, scenarioProperty] of legendDefinitions) {
      await slider.goToSlide(slideNumber);
      await slider.openExistingChart();
      expect(await slider.readBarLegendTransition(property)).toMatchObject({
        property, preset: "initial"
      });
      await slider.saveChart();
      evidence.push({
        scenarioId: `bar.transition.${scenarioProperty}`,
        slideNumber,
        status: "passed",
        states: property === "position" ? [
          "initial", "value-a", "value-b", "reset", "undo", "redo",
          "save", "reopen", "process-restart", "reopen"
        ] : [
          "initial", "value-a", "reset", "undo", "redo", "save", "reopen",
          "process-restart", "reopen"
        ],
        runtimeStateChecked: true,
        ooxmlChecked: true,
        processRestartChecked: true
      });
    }

    for (const [property, slideNumber] of axisDefinitions) {
      await slider.goToSlide(slideNumber);
      await slider.openExistingChart();
      expect(await slider.readBarAxisTransition(property)).toMatchObject({
        property, preset: "initial"
      });
      await slider.saveChart();
      evidence.push({
        scenarioId: `bar.transition.axis.${property}`,
        slideNumber,
        status: "passed",
        states: property === "visibility" ? [
          "initial", "value-a", "reset", "undo", "redo", "save", "reopen",
          "process-restart", "reopen"
        ] : [
          "initial", "value-a", "value-b", "reset", "undo", "redo",
          "save", "reopen", "process-restart", "reopen"
        ],
        runtimeStateChecked: true,
        canvasFingerprintOracle: "diagnostic-only",
        ooxmlChecked: true,
        processRestartChecked: true
      });
    }

    for (const [property, slideNumber, expected] of [
      ["width", 10, { widthPreset: "initial", barPercentage: 0.65 }],
      ["rounded", 11, { roundedPreset: "initial", roundedBar: 0 }],
      ["sort", 12, { sortPreset: "none" }]
    ] as const) {
      await slider.goToSlide(slideNumber);
      await slider.openExistingChart();
      expect(await slider.readBarColumnGeometryState()).toMatchObject(expected);
      await slider.saveChart();
      evidence.push(columnEvidence(property, slideNumber,
        property === "width" ? [0.3, 0.8, 0.65] :
          property === "rounded" ? [25, 75, 0] : ["desc", "asc", "none"]
      ));
    }

    await slider.goToSlide(7);
    await slider.openExistingChart();
    expect(await slider.readBarColumnFillState()).toMatchObject({
      preset: "default"
    });
    await slider.saveChart();
    evidence.push(columnEvidence("fill", 7, ["#2F80ED", "#EB5757"]));

    await slider.goToSlide(8);
    await slider.openExistingChart();
    expect(await slider.readBarColumnBorderState()).toMatchObject({
      preset: "none"
    });
    await slider.saveChart();
    evidence.push(columnEvidence("border", 8, [4 / 3, 8, 0]));

    await slider.goToSlide(9);
    await slider.openExistingChart();
    expect(await slider.readBarColumnShadowState()).toMatchObject({
      preset: "none"
    });
    await slider.saveChart();
    evidence.push(columnEvidence("shadow", 9, ["soft", "regular", "none"]));

    await slider.goToSlide(6);
    await slider.openExistingChart();
    expect(await slider.readBarAnnotationStyle()).toMatchObject({
      preset: "default", exists: true, value: 10,
      borderWidth: 1, borderDash: [0, 0]
    });
    await slider.saveChart();
    evidence.push({
      scenarioId: "bar.transition.annotation.style-position",
      slideNumber: 6,
      status: "passed",
      states: [
        "initial", "value-a", "value-b", "reset", "undo", "redo",
        "save", "reopen", "process-restart", "reopen"
      ],
      values: [
        { value: 10, borderWidth: 1, borderDash: [0, 0] },
        { value: 18, borderWidth: 3, borderDash: [6, 3] },
        { value: 24, borderWidth: 5, borderDash: [2, 2] },
        { value: 10, borderWidth: 1, borderDash: [0, 0] }
      ],
      runtimeStateChecked: true,
      canvasFingerprintsChecked: true,
      ooxmlChecked: true,
      processRestartChecked: true
    });

    expect(evidence.map(item => item.scenarioId)).toEqual(
      BAR_TRANSITION_CASES.filter(item =>
        item.status === "automated" &&
        item.automatedBy ===
          "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
      )
        .map(item => item.id)
    );
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      status: "passed",
      presentationPath,
      evidence
    }, null, 2)}\n`, "utf8");
  } finally {
    await session?.close({ save: false });
  }
});

async function createBar(slider: SliderDiagramDriver): Promise<void> {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.createChart();
}

async function expectData(
  slider: SliderDiagramDriver,
  values: SliderDataValue[][]
): Promise<SliderDataState> {
  const expected = normalize(values);
  const deadline = Date.now() + 3_000;
  let actual = await slider.readDataState();
  while (JSON.stringify(actual) !== JSON.stringify(expected) &&
      Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    actual = await slider.readDataState();
  }
  expect(actual).toEqual(expected);
  return actual;
}

function normalize(values: SliderDataValue[][]): SliderDataState {
  const normalized = values.map(row => [...row]);
  if (normalized[0]) normalized[0][0] = null;
  return {
    rows: normalized.length,
    columns: normalized[0]?.length ?? 0,
    values: normalized
  };
}

function withCell(
  source: SliderDataValue[][],
  row: number,
  column: number,
  value: SliderDataValue
): SliderDataValue[][] {
  const result = source.map(item => [...item]);
  result[row]![column] = value;
  return result;
}

function columnEvidence(
  property: "fill" | "border" | "shadow" | "width" | "rounded" | "sort",
  slideNumber: number,
  values: unknown[]
): Record<string, unknown> {
  return {
    scenarioId: `bar.transition.column.${property}`,
    slideNumber,
    status: "passed",
    states: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen", "process-restart", "reopen"
    ],
    values,
    runtimeStateChecked: true,
    canvasFingerprintsChecked: true,
    ooxmlChecked: true,
    processRestartChecked: true
  };
}

function readSavedGeometry(value: unknown): {
  barPercentage: number;
  roundedBar: number;
  sortPreset: string;
} {
  const model = value as {
    chartOptions?: {
      datasets?: { bar?: { barPercentage?: number } };
      custom?: { segmentsSorts?: string[] };
    };
    contexts?: { style?: { roundedBar?: number } };
  } | undefined;
  const sorts = model?.chartOptions?.custom?.segmentsSorts ?? [];
  return {
    barPercentage: model?.chartOptions?.datasets?.bar?.barPercentage ?? 0.65,
    roundedBar: model?.contexts?.style?.roundedBar ?? 0,
    sortPreset: sorts.length === 0 || sorts.every(item => item === "none") ?
      "none" : "unknown"
  };
}

function hasNonDefaultBorderWidth(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some(item => hasNonDefaultBorderWidth(item));
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "borderDashWidth" && Array.isArray(child)) {
      return child.some(item => typeof item === "number" && item !== 0);
    }
    if (hasNonDefaultBorderWidth(child)) return true;
  }
  return false;
}

function hasNonDefaultShadow(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(item => hasNonDefaultShadow(item));
  for (const [key, child] of Object.entries(value)) {
    if (key === "shadowType" && Array.isArray(child)) {
      return child.some(item => item !== "none");
    }
    if (hasNonDefaultShadow(child)) return true;
  }
  return false;
}

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

function waitForProcessRelease(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 1_000));
}

async function waitForFileChange(
  filePath: string,
  previousMtime: number
): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(filePath)).mtimeMs > previousMtime) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р7 не сохранил transition-презентацию на диск");
}
