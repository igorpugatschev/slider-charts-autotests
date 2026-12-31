import { expect, test } from "@playwright/test";

import {
  FAMILY_RUNTIME_REPRESENTATIVES,
  OFFICE_RUNTIME_CHECKPOINTS,
  createOfficeRuntimeCase
} from "../../../../../src/contracts/office-runtime-contract.js";
import {
  REUSABLE_EDITOR_TRANSITION,
  validateCompactSheetContract
} from "../../../../../src/contracts/chart-editor-contract.js";
import {
  CHART_CAPABILITY_MANIFESTS,
  requireRunnableManifest,
  validateCapabilityManifest
} from "../../../../../src/scenarios/charts/capability-manifest.js";
import {
  FAMILY_ADAPTERS,
  validateFamilyAdapters
} from "../../../../../src/scenarios/charts/family-adapters.js";
import { USER_CHART_TYPE_CATALOG } from "../../../../../src/scenarios/charts/chart-type-catalog.js";

test("office-runtime contract покрывает lifecycle и обе роли", () => {
  const entry = USER_CHART_TYPE_CATALOG.find(item => item.chartType === "bar")!;
  expect(createOfficeRuntimeCase(entry)).toEqual(expect.objectContaining({
    chartType: "bar",
    roles: ["FREE", "ENTERPRISE"],
    checkpoints: OFFICE_RUNTIME_CHECKPOINTS,
    hydration: expect.objectContaining({ chartType: "bar", oleStorage: "ole" })
  }));
});

test("для runtime smoke выбран представитель каждого семейства", () => {
  const catalogTypes = new Set<string>(USER_CHART_TYPE_CATALOG.map(item => item.chartType));
  expect(Object.keys(FAMILY_RUNTIME_REPRESENTATIVES)).toHaveLength(6);
  for (const chartType of Object.values(FAMILY_RUNTIME_REPRESENTATIVES)) {
    expect(catalogTypes.has(chartType)).toBe(true);
  }
});

test("editor contract фиксирует полный reusable transition", () => {
  expect(REUSABLE_EDITOR_TRANSITION).toEqual([
    "default", "value-a", "value-b", "reset", "undo", "redo", "save", "reopen", "restart"
  ]);
});

test("compact sheet запрещает пустой chart-specific oracle", () => {
  expect(validateCompactSheetContract({
    fixtureId: "percent-basic",
    cellCoordinates: ["A1", "B2"],
    mappingOracleId: "",
    formulaOracleId: "formula-bar-readback",
    formatOracleId: "cell-display-readback",
    linkOracleId: "linked-cell-readback",
    serializedReadbackId: "ole-json-readback"
  })).toContain("mappingOracleId не может быть пустым.");
});

test("все шесть family adapters имеют полный structural contract", () => {
  expect(validateFamilyAdapters()).toEqual([]);
  expect(Object.keys(FAMILY_ADAPTERS)).toHaveLength(6);
});

test("создан manifest для каждого пользовательского типа", () => {
  expect(CHART_CAPABILITY_MANIFESTS).toHaveLength(20);
  expect(new Set(CHART_CAPABILITY_MANIFESTS.map(item => item.chartType)).size).toBe(20);
  for (const manifest of CHART_CAPABILITY_MANIFESTS) expect(validateCapabilityManifest(manifest)).toEqual([]);
});

test("applicable capability требует fixture, transition и oracle", () => {
  const bar = CHART_CAPABILITY_MANIFESTS.find(item => item.chartType === "bar")!;
  const broken = {
    ...bar,
    obligations: bar.obligations.map(item => item.capability === "axes" ? { capability: item.capability, status: item.status } : item)
  };
  expect(validateCapabilityManifest(broken)).toContain(
    "bar.axes: applicable capability требует fixture, transition и oracle."
  );
});

test("UNKNOWN не получает ложный oracle", () => {
  const pie = CHART_CAPABILITY_MANIFESTS.find(item => item.chartType === "pie")!;
  expect(pie.obligations.find(item => item.capability === "annotations")).toEqual({
    capability: "annotations",
    status: "UNKNOWN"
  });
});

test("неисследованный тип fail-closed запрещён к runtime запуску", () => {
  const percent = CHART_CAPABILITY_MANIFESTS.find(item => item.chartType === "100percent")!;
  expect(() => requireRunnableManifest(percent)).toThrow(/research gate не закрыт/);
});

test("закрытый pilot bar остаётся runnable и не теряет прежний denominator", () => {
  const bar = CHART_CAPABILITY_MANIFESTS.find(item => item.chartType === "bar")!;
  expect(() => requireRunnableManifest(bar)).not.toThrow();
  expect(bar.obligations.every(item => item.status === "CONFIRMED")).toBe(true);
});
