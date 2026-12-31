import { REUSABLE_EDITOR_TRANSITION } from "../../contracts/chart-editor-contract.js";
import { FAMILY_ADAPTERS } from "./family-adapters.js";
import { USER_CHART_TYPE_CATALOG, type ChartCapability, type ChartTypeCatalogEntry } from "./chart-type-catalog.js";

export type CapabilityObligation = Readonly<{
  capability: ChartCapability;
  status: ChartTypeCatalogEntry["capabilities"][ChartCapability];
  fixtureId?: string;
  transitions?: readonly string[];
  oracleId?: string;
}>;

export type ChartCapabilityManifest = Readonly<{
  chartType: string;
  family: ChartTypeCatalogEntry["family"];
  runnable: boolean;
  researchStatus: ChartTypeCatalogEntry["researchStatus"];
  obligations: readonly CapabilityObligation[];
}>;

export function buildCapabilityManifest(entry: ChartTypeCatalogEntry): ChartCapabilityManifest {
  const adapter = FAMILY_ADAPTERS[entry.family];
  const obligations = (Object.entries(entry.capabilities) as Array<[ChartCapability, CapabilityObligation["status"]]>).map(([capability, status]) => ({
    capability,
    status,
    ...(status === "CONFIRMED" ? {
      fixtureId: `${entry.chartType}:${adapter.fixtureSchema}`,
      transitions: REUSABLE_EDITOR_TRANSITION,
      oracleId: `${entry.chartType}:${capability}:${adapter.mappingOracleId}`
    } : {})
  }));
  return {
    chartType: entry.chartType,
    family: entry.family,
    runnable: entry.researchStatus === "PILOT_COMPLETE",
    researchStatus: entry.researchStatus,
    obligations
  };
}

export const CHART_CAPABILITY_MANIFESTS = USER_CHART_TYPE_CATALOG.map(buildCapabilityManifest);

export function validateCapabilityManifest(manifest: ChartCapabilityManifest): string[] {
  const errors: string[] = [];
  for (const item of manifest.obligations) {
    if (item.status === "CONFIRMED" && (!item.fixtureId || !item.oracleId || !item.transitions?.length)) {
      errors.push(`${manifest.chartType}.${item.capability}: applicable capability требует fixture, transition и oracle.`);
    }
    if (item.status !== "CONFIRMED" && (item.fixtureId || item.oracleId || item.transitions)) {
      errors.push(`${manifest.chartType}.${item.capability}: ${item.status} нельзя объявлять покрытым contract-ом.`);
    }
  }
  if (manifest.runnable && manifest.obligations.some(item => item.status === "UNKNOWN")) {
    errors.push(`${manifest.chartType}: runnable manifest не может содержать UNKNOWN.`);
  }
  return errors;
}

export function requireRunnableManifest(manifest: ChartCapabilityManifest): void {
  const errors = validateCapabilityManifest(manifest);
  if (errors.length > 0) throw new Error(errors.join("\n"));
  if (!manifest.runnable) throw new Error(`${manifest.chartType}: research gate не закрыт; запуск запрещён.`);
}
