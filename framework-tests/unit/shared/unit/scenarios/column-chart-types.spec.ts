import { expect, test } from "@playwright/test";

import {
  DEFERRED_ROUNDING_COLUMN_CHART_TYPES,
  ROUNDING_COLUMN_CHART_TYPES
} from "../../../../../src/scenarios/bar/column-chart-types.js";

test("скругление покрывает девять типов и исключает только Бабочку", () => {
  expect(ROUNDING_COLUMN_CHART_TYPES).toHaveLength(9);
  expect(new Set(ROUNDING_COLUMN_CHART_TYPES.map(item => item.chartType)).size)
    .toBe(9);
  expect(ROUNDING_COLUMN_CHART_TYPES.filter(item =>
    item.roundingTarget === "element").map(item => item.chartType)).toEqual([
    "groupedBar", "compositeGroupedBar"
  ]);
  expect(ROUNDING_COLUMN_CHART_TYPES.filter(item =>
    item.roundingTarget === "edge").map(item => item.chartType)).toEqual([
    "mekko", "mekkoNonPercent"
  ]);
  expect(DEFERRED_ROUNDING_COLUMN_CHART_TYPES).toEqual([
    expect.objectContaining({
      chartType: "butterflyBar",
      displayName: "Диаграмма «Бабочка»"
    })
  ]);
});
