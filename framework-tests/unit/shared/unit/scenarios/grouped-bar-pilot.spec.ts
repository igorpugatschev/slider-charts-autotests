import { expect,test } from "@playwright/test";
import {
GROUPED_BAR_ALGORITHM_RULES,
groupedBarCoverageSnapshot
} from "../../../../../src/scenarios/grouped-bar/grouped-bar-algorithm-inventory.js";
import {
expectedGroupedBars,
expectedGroupedCategoryOrder,
expectedGroupedElementRadius,
expectedGroupedSeriesOrder,
groupedCategoryRange
} from "../../../../../src/scenarios/grouped-bar/grouped-bar-oracle.js";

export function register001() {
test("GROUPED-A001 не складывает соседние серии", () => {
  const elements = expectedGroupedBars([[20, 5], [30, -7]]);
  expect(elements.filter(item => item.categoryIndex === 0)).toEqual([
    { seriesIndex: 0, categoryIndex: 0, value: 20, start: 0, end: 20 },
    { seriesIndex: 1, categoryIndex: 0, value: 30, start: 0, end: 30 }
  ]);
  expect(groupedCategoryRange(elements, 0)).toEqual({ min: 0, max: 30 });
  expect(groupedCategoryRange(elements, 1)).toEqual({ min: -7, max: 5 });
});
}

export function register002() {
test("GROUPED-A002 сохраняет адрес числовой ячейки и исключает пустое", () => {
  expect(expectedGroupedBars([[10, null, "текст"], [-4, 0, undefined]])).toEqual([
    { seriesIndex: 0, categoryIndex: 0, value: 10, start: 0, end: 10 },
    { seriesIndex: 1, categoryIndex: 0, value: -4, start: -4, end: 0 },
    { seriesIndex: 1, categoryIndex: 1, value: 0, start: 0, end: 0 }
  ]);
});
}

export function register003() {
test("GROUPED-A003 ограничивает скругление геометрией каждого столбца", () => {
  expect(expectedGroupedElementRadius(0, 20, 100)).toBe(0);
  expect(expectedGroupedElementRadius(50, 20, 100)).toBe(5);
  expect(expectedGroupedElementRadius(100, 20, 100)).toBe(10);
  expect(expectedGroupedElementRadius(100, 80, 12)).toBe(6);
  expect(expectedGroupedElementRadius(150, 20, 100)).toBe(10);
});
}

export function register004() {
test("GROUPED-A004 сортирует столбцы и сохраняет исходные номера серий", () => {
  expect(expectedGroupedSeriesOrder([20, 5, 30], "none")).toEqual([0, 1, 2]);
  expect(expectedGroupedSeriesOrder([20, 5, 30], "asc")).toEqual([1, 0, 2]);
  expect(expectedGroupedSeriesOrder([20, 5, 30], "desc")).toEqual([2, 0, 1]);
  expect(expectedGroupedSeriesOrder([20, 5, 30], "reverse")).toEqual([2, 1, 0]);
});
}

export function register005() {
test("GROUPED-A005 сортирует категории по сумме независимых серий", () => {
  const series = [[10, 40, 5], [20, -5, 10]];
  expect(expectedGroupedCategoryOrder(series, "none")).toEqual([0, 1, 2]);
  expect(expectedGroupedCategoryOrder(series, "asc")).toEqual([2, 0, 1]);
  expect(expectedGroupedCategoryOrder(series, "desc")).toEqual([1, 0, 2]);
  expect(expectedGroupedCategoryOrder(series, "reverse")).toEqual([2, 1, 0]);
});
}

export function register006() {
test("первая волна не выдаёт статические проверки за прохождение Р-7", () => {
  expect(groupedBarCoverageSnapshot()).toEqual({
    rules: 6,
    obligations: 29,
    automated: 29,
    remaining: 0,
    researchStatus: "IN_PROGRESS"
  });
  expect(GROUPED_BAR_ALGORITHM_RULES.map(rule => rule.status)).toEqual([
    "designed", "designed", "expected-failure", "designed", "designed", "designed"
  ]);
});
}
