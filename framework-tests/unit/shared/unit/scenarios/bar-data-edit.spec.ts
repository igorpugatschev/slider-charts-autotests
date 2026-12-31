import { expect, test } from "@playwright/test";

import {
  BAR_BOUNDARY_DATA,
  BAR_MIXED_DATA,
  BAR_STRUCTURE_DATA,
  applyBarDataEdit,
  barDataForCase,
  transposeBarData,
  type BarDataMatrix
} from "../../../../../src/scenarios/bar/bar-data.js";

test("возвращает именованные матрицы mixed-values и boundaries", () => {
  expect(barDataForCase("mixed-values")).toEqual(BAR_MIXED_DATA);
  expect(barDataForCase("boundaries")).toEqual(BAR_BOUNDARY_DATA);
  expect(() => barDataForCase("unknown")).toThrow(
    "неизвестный набор данных bar"
  );
});

test("mixed-values содержит категории, несколько рядов, positive/negative/zero", () => {
  expect(BAR_MIXED_DATA.length).toBeGreaterThanOrEqual(4);
  expect(BAR_MIXED_DATA[0]!.length).toBeGreaterThanOrEqual(4);
  const numbers = BAR_MIXED_DATA.flat().filter(
    (value): value is number => typeof value === "number"
  );
  expect(numbers.some(value => value > 0)).toBe(true);
  expect(numbers.some(value => value < 0)).toBe(true);
  expect(numbers).toContain(0);
});

test("транспонирует прямоугольную матрицу bar", () => {
  expect(transposeBarData(BAR_STRUCTURE_DATA)).toEqual([
    [null, "План", "Факт"],
    ["A", 10, 12],
    ["B", 20, 18]
  ]);
});

const source: BarDataMatrix = [
  [null, "A", "B"],
  ["План", 10, 20],
  ["Факт", 12, 18]
];

test("добавляет строку данных bar в заданную позицию", () => {
  expect(applyBarDataEdit(source, {
    kind: "add-row",
    index: 2,
    values: ["Прогноз", 11, 19]
  })).toEqual([
    [null, "A", "B"],
    ["План", 10, 20],
    ["Прогноз", 11, 19],
    ["Факт", 12, 18]
  ]);
});

test("удаляет строку данных bar", () => {
  expect(applyBarDataEdit(source, {
    kind: "delete-row",
    index: 1
  })).toEqual([
    [null, "A", "B"],
    ["Факт", 12, 18]
  ]);
});

test("добавляет столбец категорий bar в заданную позицию", () => {
  expect(applyBarDataEdit(source, {
    kind: "add-column",
    index: 2,
    values: ["C", 30, 28]
  })).toEqual([
    [null, "A", "C", "B"],
    ["План", 10, 30, 20],
    ["Факт", 12, 28, 18]
  ]);
});

test("удаляет столбец категорий bar", () => {
  expect(applyBarDataEdit(source, {
    kind: "delete-column",
    index: 1
  })).toEqual([
    [null, "B"],
    ["План", 20],
    ["Факт", 18]
  ]);
});

test("граничный набор содержит длинную подпись, пустую ячейку и крайние числа", () => {
  const flat = BAR_BOUNDARY_DATA.flat();

  expect(flat.some(value =>
    typeof value === "string" && value.length >= 256
  )).toBe(true);
  expect(flat).toContain(null);
  expect(flat).toContain(1_000_000_000);
  expect(flat).toContain(0.000_001);
});
