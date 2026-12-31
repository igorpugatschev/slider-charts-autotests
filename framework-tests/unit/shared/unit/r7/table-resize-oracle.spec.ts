import { expect, test } from "@playwright/test";

import {
  TABLE_DEFAULT_CELL_SIZE,
  TABLE_RESIZE_MIN_SIZE,
  expectedRowHeight,
  minimumTableSize,
  neighbourRedistribution,
  preservesVisibleTable
} from "../../../../../src/scenarios/table/table-resize-oracle.js";

test("размер строки и столбца не уменьшается ниже 20 пикселей", () => {
  expect(TABLE_RESIZE_MIN_SIZE).toBe(20);
  expect(minimumTableSize(0)).toBe(20);
  expect(minimumTableSize(19.9)).toBe(20);
  expect(minimumTableSize(42)).toBe(42);
  expect(preservesVisibleTable([20, 200], [20, 50])).toBe(true);
  expect(preservesVisibleTable([0, 200], [20, 50])).toBe(false);
});

test("при уменьшении одной колонки соседняя остаётся видимой", () => {
  expect(neighbourRedistribution(200, 200, -500)).toEqual({ self: 20, neighbour: 380 });
  expect(neighbourRedistribution(200, 20, 100)).toEqual({ self: 200, neighbour: 20 });
});

test("высота строки учитывает текст и базовый размер", () => {
  expect(TABLE_DEFAULT_CELL_SIZE.height).toBe(50);
  expect(expectedRowHeight(30, 44)).toBe(50);
  expect(expectedRowHeight(30, 74)).toBe(74);
  expect(expectedRowHeight(80, 74)).toBe(80);
});
