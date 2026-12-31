import type { CreateBarOptions } from "../../r7/slider/slider-diagram-driver.js";

export type BarRole = "FREE" | "ENTERPRISE";

export type BarCoverage =
  | "creation"
  | "data"
  | "workflow"
  | "columns"
  | "labels"
  | "axes"
  | "legend"
  | "annotations"
  | "links"
  | "persistence"
  | "license";

export type BarActionKind =
  | "set-creation"
  | "cancel-creation"
  | "set-data"
  | "edit-data-structure"
  | "transpose-data"
  | "transpose-chart"
  | "toggle-total-row"
  | "change-chart-type"
  | "set-editor-theme"
  | "set-fill"
  | "set-border"
  | "set-shadow"
  | "set-bar-width"
  | "set-category-width"
  | "set-rounded"
  | "set-sort"
  | "set-label"
  | "set-axis"
  | "set-grid"
  | "set-legend"
  | "set-data-table"
  | "add-annotation"
  | "edit-annotation"
  | "delete-annotation"
  | "set-data-link"
  | "undo"
  | "redo"
  | "save"
  | "close-without-save"
  | "reopen"
  | "edit-existing"
  | "assert-thumbnail"
  | "assert-watermark";

export interface BarAction {
  kind: BarActionKind;
  case: string;
}

export interface BarScenario {
  id: string;
  title: string;
  chartType: "bar";
  roles: readonly ["FREE", "ENTERPRISE"];
  slideMode: "new-blank-slide";
  coverage: BarCoverage[];
  features: string[];
  creation: CreateBarOptions;
  actions: BarAction[];
}
