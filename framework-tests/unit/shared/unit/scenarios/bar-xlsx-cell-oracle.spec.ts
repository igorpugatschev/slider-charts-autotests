import { expect, test } from "@playwright/test";

import {
  inspectBarXlsxCells,
  type BarXlsxExpectedCell
} from "../../../../../src/scenarios/bar/bar-xlsx-cell-oracle.js";

const EXPECTED: BarXlsxExpectedCell[] = [
  {
    row: 2,
    column: 2,
    value: 0.12345,
    display: ["12.35%", "12,35%"],
    format: "0.00%",
    type: "n"
  },
  {
    row: 2,
    column: 3,
    value: 46247,
    display: /2026[-./]08[-./]13/,
    format: "yyyy-mm-dd",
    type: "n"
  }
];

test("принимает только полный value/display/format/type read-back", () => {
  const result = inspectBarXlsxCells([
    {
      row: 2, column: 2, value: 0.12345,
      display: "12.35%", format: "0.00%", type: "n"
    },
    {
      row: 2, column: 3, value: 46247,
      display: "2026-08-13", format: "yyyy-mm-dd", type: "n"
    }
  ], EXPECTED);

  expect(result).toMatchObject({
    supported: true,
    countMatches: true,
    valueMatches: true,
    displayMatches: true,
    formatMatches: true,
    typeMatches: true
  });
});

test("отклоняет совпадающий display при неверном raw value", () => {
  const result = inspectBarXlsxCells([
    {
      row: 2, column: 2, value: 0.12,
      display: "12.35%", format: "0.00%", type: "n"
    },
    {
      row: 2, column: 3, value: 46247,
      display: "2026-08-13", format: "yyyy-mm-dd", type: "n"
    }
  ], EXPECTED);

  expect(result.supported).toBe(false);
  expect(result.valueMatches).toBe(false);
});

test("отклоняет неверный cell type и потерянную ячейку", () => {
  const result = inspectBarXlsxCells([{
    row: 2, column: 2, value: 0.12345,
    display: "12,35%", format: "0.00%", type: "s"
  }], EXPECTED);

  expect(result).toMatchObject({
    supported: false,
    countMatches: false,
    typeMatches: false
  });
  expect(result.checks[1]).toMatchObject({ exists: false });
});

test("сравнивает floating-point значения с узким допуском", () => {
  const result = inspectBarXlsxCells([{
    row: 2, column: 2, value: 0.5242592593000001,
    display: "12:34:56", format: "hh:mm:ss", type: "n"
  }], [{
    row: 2, column: 2, value: 0.5242592593,
    display: "12:34:56", format: "hh:mm:ss", type: "n"
  }]);

  expect(result.supported).toBe(true);
});

test("принимает пользовательски эквивалентные format и type aliases", () => {
  const actual = [{
    row: 2, column: 2, value: 46247, display: "2026-08-13",
    format: "yyyy-MM-d", type: "d"
  }];
  const result = inspectBarXlsxCells(actual, [{
    row: 2, column: 2, value: 46247, display: /2026-08-13/,
    format: ["yyyy-mm-dd", "yyyy-MM-d"], type: ["n", "d"]
  }]);

  expect(result).toMatchObject({
    supported: true,
    valueMatches: true,
    displayMatches: true,
    formatMatches: true,
    typeMatches: true
  });
});
