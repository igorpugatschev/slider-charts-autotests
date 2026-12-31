import { expect,test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { INTERNAL_CHART_TYPES,USER_CHART_TYPE_CATALOG,validateChartTypeCatalog } from "../../../../../src/scenarios/charts/chart-type-catalog.js";

export function register001() {
test("каталог фиксирует 20 пользовательских типов с evidence", () => {
  expect(validateChartTypeCatalog()).toEqual([]);
  expect(USER_CHART_TYPE_CATALOG).toHaveLength(20);
  expect(new Set(USER_CHART_TYPE_CATALOG.map(item => item.chartType)).size).toBe(20);
});
}

export function register002() {
test("внутренние типы исключены из denominator", () => {
  const publicTypes = new Set<string>(USER_CHART_TYPE_CATALOG.map(item => item.chartType));
  for (const type of INTERNAL_CHART_TYPES) expect(publicTypes.has(type)).toBe(false);
});
}

export function register003() {
test("неподтверждённое остаётся UNKNOWN, отложенное — DEFERRED", () => {
  expect(USER_CHART_TYPE_CATALOG.find(item => item.chartType === "pie")?.capabilities.annotations).toBe("UNKNOWN");
  expect(USER_CHART_TYPE_CATALOG.find(item => item.chartType === "butterflyBar")?.capabilities.rounding).toBe("DEFERRED");
});
}

export function register004() {
test("каталог содержит все шесть семейств", () => {
  expect(new Set(USER_CHART_TYPE_CATALOG.map(item => item.family))).toEqual(new Set(["bar-like", "line-area", "xy", "circular", "radar", "gantt"]));
});
}

export function register005() {
test("machine-readable каталог синхронен с TypeScript source of truth", async () => {
  const file = JSON.parse(await fs.readFile(path.resolve("docs/qa/chart-capability-catalog.json"), "utf8")) as {
    chartTypeCount: number;
    excludedInternalTypes: string[];
    chartTypes: unknown[];
  };
  expect(file.chartTypeCount).toBe(20);
  expect(file.excludedInternalTypes).toEqual([...INTERNAL_CHART_TYPES]);
  expect(file.chartTypes).toEqual(USER_CHART_TYPE_CATALOG);
});
}
