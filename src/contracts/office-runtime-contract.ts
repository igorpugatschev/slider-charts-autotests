import type { ChartFamily, ChartTypeCatalogEntry } from "../scenarios/charts/chart-type-catalog.js";

export type ProductRole = "FREE" | "ENTERPRISE";
export type RuntimeCheckpoint =
  | "create"
  | "save-chart"
  | "save-presentation"
  | "reopen-ole"
  | "process-restart"
  | "reopen-presentation"
  | "cleanup";

export type HydrationSignature = Readonly<{
  chartType: string;
  oleStorage: "ole";
  requiredReadbacks: readonly ["serialized-chart-type", "canvas-fingerprint", "slide-preview-fingerprint"];
}>;

export type OfficeRuntimeCase = Readonly<{
  chartType: string;
  family: ChartFamily;
  roles: readonly ProductRole[];
  checkpoints: readonly RuntimeCheckpoint[];
  hydration: HydrationSignature;
}>;

export const OFFICE_RUNTIME_CHECKPOINTS = [
  "create", "save-chart", "save-presentation", "reopen-ole",
  "process-restart", "reopen-presentation", "cleanup"
] as const satisfies readonly RuntimeCheckpoint[];

export const FAMILY_RUNTIME_REPRESENTATIVES: Readonly<Record<ChartFamily, string>> = {
  "bar-like": "100percent",
  "line-area": "line",
  xy: "scatter",
  circular: "pie",
  radar: "radar",
  gantt: "gantt"
};

export function createOfficeRuntimeCase(entry: ChartTypeCatalogEntry): OfficeRuntimeCase {
  return {
    chartType: entry.chartType,
    family: entry.family,
    roles: ["FREE", "ENTERPRISE"],
    checkpoints: OFFICE_RUNTIME_CHECKPOINTS,
    hydration: {
      chartType: entry.chartType,
      oleStorage: "ole",
      requiredReadbacks: ["serialized-chart-type", "canvas-fingerprint", "slide-preview-fingerprint"]
    }
  };
}
