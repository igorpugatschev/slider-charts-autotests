import type { ChartCapability, ChartFamily } from "./chart-type-catalog.js";

export type FamilyAdapter = Readonly<{
  family: ChartFamily;
  fixtureSchema: string;
  mappingOracleId: string;
  selectionTargets: readonly string[];
  menuSeams: readonly string[];
  elementIdentity: string;
  geometryReadback: string;
  applicability: Readonly<Record<ChartCapability, "family" | "chart-specific" | "not-applicable">>;
  serializedAssertions: readonly string[];
  visualStableRegions: readonly string[];
  visualDynamicMasks: readonly string[];
}>;

const applicability = (
  axes: "family" | "chart-specific" | "not-applicable",
  labels: "family" | "chart-specific" | "not-applicable",
  legend: "family" | "chart-specific" | "not-applicable",
  annotations: "family" | "chart-specific" | "not-applicable",
  dataTable: "family" | "chart-specific" | "not-applicable",
  rounding: "family" | "chart-specific" | "not-applicable"
): FamilyAdapter["applicability"] => ({ axes, labels, legend, annotations, dataTable, rounding });

export const FAMILY_ADAPTERS: Readonly<Record<ChartFamily, FamilyAdapter>> = {
  "bar-like": { family: "bar-like", fixtureSchema: "category-series-matrix", mappingOracleId: "bar-like-sheet-mapping", selectionTargets: ["stack", "element", "edge", "label", "scale", "legend", "annotation"], menuSeams: ["style", "label", "axis", "legend", "annotation"], elementIdentity: "dataset-index+data-index+stack", geometryReadback: "bar-element-rect+corner-mask", applicability: applicability("family", "family", "family", "chart-specific", "chart-specific", "chart-specific"), serializedAssertions: ["chartType", "data.datasets", "options.scales", "contexts"], visualStableRegions: ["chart-canvas", "labels", "legend"], visualDynamicMasks: ["caret", "selection-outline"] },
  "line-area": { family: "line-area", fixtureSchema: "category-series-matrix", mappingOracleId: "line-area-sheet-mapping", selectionTargets: ["point", "line", "area", "label", "scale", "legend", "annotation"], menuSeams: ["style", "label", "axis", "legend", "annotation"], elementIdentity: "dataset-index+point-index", geometryReadback: "point-position+line-path+fill-boundary", applicability: applicability("family", "family", "family", "chart-specific", "not-applicable", "not-applicable"), serializedAssertions: ["chartType", "data.datasets", "options.scales"], visualStableRegions: ["plot-area", "points", "labels", "legend"], visualDynamicMasks: ["caret", "selection-outline"] },
  xy: { family: "xy", fixtureSchema: "x-y-size-tuples", mappingOracleId: "xy-sheet-mapping", selectionTargets: ["point", "bubble", "label", "scale", "legend"], menuSeams: ["style", "label", "axis", "legend"], elementIdentity: "dataset-index+point-index+x+y", geometryReadback: "center-x+center-y+radius", applicability: applicability("family", "family", "family", "not-applicable", "not-applicable", "not-applicable"), serializedAssertions: ["chartType", "data.datasets[].data", "options.scales"], visualStableRegions: ["plot-area", "points", "labels"], visualDynamicMasks: ["caret", "selection-outline"] },
  circular: { family: "circular", fixtureSchema: "category-value-shares", mappingOracleId: "circular-sheet-mapping", selectionTargets: ["arc", "label", "legend"], menuSeams: ["style", "label", "legend", "segment"], elementIdentity: "dataset-index+arc-index", geometryReadback: "start-angle+end-angle+inner-radius+outer-radius", applicability: applicability("not-applicable", "family", "family", "chart-specific", "not-applicable", "not-applicable"), serializedAssertions: ["chartType", "data.datasets", "options.rotation"], visualStableRegions: ["arcs", "labels", "legend"], visualDynamicMasks: ["caret", "selection-outline"] },
  radar: { family: "radar", fixtureSchema: "radial-category-series", mappingOracleId: "radar-sheet-mapping", selectionTargets: ["point", "line", "area", "radial-scale", "label", "legend"], menuSeams: ["style", "label", "axis", "legend"], elementIdentity: "dataset-index+radial-point-index", geometryReadback: "angle+distance-from-center", applicability: applicability("family", "family", "family", "not-applicable", "not-applicable", "not-applicable"), serializedAssertions: ["chartType", "data.datasets", "options.scales.r"], visualStableRegions: ["radial-grid", "polygon", "points", "labels"], visualDynamicMasks: ["caret", "selection-outline"] },
  gantt: { family: "gantt", fixtureSchema: "tasks-milestones-dependencies", mappingOracleId: "gantt-sheet-mapping", selectionTargets: ["task", "milestone", "dependency", "row", "timeline", "bracket"], menuSeams: ["task", "milestone", "dependency", "row", "timeline", "bracket", "notes"], elementIdentity: "entity-id+entity-type", geometryReadback: "time-range+row-index+dependency-anchors", applicability: applicability("chart-specific", "chart-specific", "not-applicable", "chart-specific", "not-applicable", "not-applicable"), serializedAssertions: ["chartType", "tasks", "milestones", "dependencies", "contexts"], visualStableRegions: ["timeline", "rows", "entities", "labels"], visualDynamicMasks: ["current-date", "caret", "selection-outline"] }
};

export function validateFamilyAdapters(adapters: Readonly<Record<ChartFamily, FamilyAdapter>> = FAMILY_ADAPTERS): string[] {
  const errors: string[] = [];
  for (const [family, adapter] of Object.entries(adapters)) {
    const required = [adapter.fixtureSchema, adapter.mappingOracleId, adapter.elementIdentity, adapter.geometryReadback];
    if (required.some(value => !value)) errors.push(`${family}: отсутствует обязательный adapter contract.`);
    if (adapter.selectionTargets.length === 0 || adapter.menuSeams.length === 0) errors.push(`${family}: отсутствуют selection/menu seams.`);
    if (adapter.serializedAssertions.length === 0 || adapter.visualStableRegions.length === 0) errors.push(`${family}: отсутствуют persistence/visual contracts.`);
  }
  return errors;
}
