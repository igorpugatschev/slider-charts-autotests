import { expect } from "@playwright/test";

import { r7Test } from "../../../../src/fixtures/r7-fixtures.js";
import {
  BAR_BOUNDARY_DATA,
  applyBarDataEdit
} from "../../../../src/scenarios/bar/bar-data.js";

r7Test("создаёт bar с pairwise параметрами", async ({ slider }) => {
  await slider.openSliderTab();
  await slider.openCreateChart();
  await slider.selectChartType("bar");
  await slider.setCreationOptions({
    direction: "left",
    rounded: false,
    gradient: true,
    axes: false,
    embedTheme: true
  });
  await slider.createChart();
  const inputValues = [
    ["Категория", "План", "Факт"],
    ["A", 10, 12],
    ["B", -5, 0],
    ["C", 25, 21]
  ];
  const values = [
    [null, "План", "Факт"],
    ["A", 10, 12],
    ["B", -5, 0],
    ["C", 25, 21]
  ];
  await slider.setData(inputValues);

  const state = await slider.readEditorState();
  expect(state.editorOpen).toBe(true);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 4,
    columns: 3,
    values
  });
  await slider.transposeData(values);
  const transposedValues = [
    [null, "A", "B", "C"],
    ["План", 10, -5, 25],
    ["Факт", 12, 0, 21]
  ];
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 3,
    columns: 4,
    values: transposedValues
  });
  await slider.transposeChart(transposedValues);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 3,
    columns: 4,
    values: transposedValues
  });
  await slider.setTotalRow(true);
  const withTotalRow = await slider.readDataState();
  expect(withTotalRow.rows).toBe(4);
  expect(withTotalRow.columns).toBe(4);
  expect(withTotalRow.values[1]?.[0]).toBe("100%=");
  await slider.setTotalRow(false);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 3,
    columns: 4,
    values: transposedValues
  });

  const withAddedRow = applyBarDataEdit(transposedValues, {
    kind: "add-row",
    index: 2,
    values: ["Прогноз", 11, 1, 23]
  });
  await slider.setData(withAddedRow);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 4,
    columns: 4,
    values: withAddedRow
  });

  const withoutAddedRow = applyBarDataEdit(withAddedRow, {
    kind: "delete-row",
    index: 2
  });
  await slider.setData(withoutAddedRow);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 3,
    columns: 4,
    values: withoutAddedRow
  });

  const withAddedColumn = applyBarDataEdit(withoutAddedRow, {
    kind: "add-column",
    index: 4,
    values: ["D", 40, 39]
  });
  await slider.setData(withAddedColumn);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 3,
    columns: 5,
    values: withAddedColumn
  });

  const withoutAddedColumn = applyBarDataEdit(withAddedColumn, {
    kind: "delete-column",
    index: 4
  });
  await slider.setData(withoutAddedColumn);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 3,
    columns: 4,
    values: withoutAddedColumn
  });

  await slider.setData(BAR_BOUNDARY_DATA);
  await expect(slider.readDataState()).resolves.toEqual({
    rows: 2,
    columns: 5,
    values: BAR_BOUNDARY_DATA
  });
  const boundaryFingerprint = await slider.readChartFingerprint();

  const changedBoundaryData = BAR_BOUNDARY_DATA.map(row => [...row]);
  changedBoundaryData[1]![1] = 43;
  await slider.setData(changedBoundaryData);
  const changedFingerprint = await slider.readChartFingerprint();
  expect(changedFingerprint).not.toBe(boundaryFingerprint);

  await slider.undo(boundaryFingerprint);
  await slider.redo(changedFingerprint);
  await slider.saveChart();
});
