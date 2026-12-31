import type {
  BarAction,
  BarCoverage,
  BarScenario
} from "./bar-scenario.js";

const defaults = {
  direction: "up",
  rounded: true,
  gradient: true,
  axes: false,
  embedTheme: false
} as const;

function action(kind: BarAction["kind"], caseName: string): BarAction {
  return { kind, case: caseName };
}

function scenario(
  id: string,
  coverage: BarCoverage[],
  features: string[],
  actions: BarAction[],
  creation: BarScenario["creation"] = defaults
): BarScenario {
  return {
    id,
    title: id,
    chartType: "bar",
    roles: ["FREE", "ENTERPRISE"],
    slideMode: "new-blank-slide",
    coverage,
    features,
    creation,
    actions
  };
}

export const BAR_SCENARIOS: BarScenario[] = [
  scenario("bar.creation.up-rounded", ["creation"], [
    "creation.direction.up", "creation.rounded.on", "creation.gradient.on",
    "creation.axes.off", "creation.embed-theme.off"
  ], [action("set-creation", "up-rounded")]),
  scenario("bar.creation.down-plain", ["creation"], [
    "creation.direction.down", "creation.rounded.off", "creation.gradient.off",
    "creation.axes.on", "creation.embed-theme.on"
  ], [action("set-creation", "down-plain")], {
    direction: "down", rounded: false, gradient: false, axes: true, embedTheme: true
  }),
  scenario("bar.creation.left-mixed", ["creation"], [
    "creation.direction.left", "creation.rounded.on", "creation.gradient.off",
    "creation.axes.on", "creation.embed-theme.off", "creation.persist-options"
  ], [action("set-creation", "left-mixed"), action("reopen", "creation-options")], {
    direction: "left", rounded: true, gradient: false, axes: true, embedTheme: false
  }),
  scenario("bar.creation.right-cancel", ["creation"], [
    "creation.direction.right", "creation.rounded.off", "creation.gradient.on",
    "creation.axes.off", "creation.embed-theme.on", "creation.cancel"
  ], [action("cancel-creation", "right")], {
    direction: "right", rounded: false, gradient: true, axes: false, embedTheme: true
  }),
  scenario("bar.data.values", ["data"], [
    "data.category-text", "data.positive", "data.negative", "data.zero",
    "data.multi-series", "data.multi-category"
  ], [action("set-data", "mixed-values")]),
  scenario("bar.data.structure", ["data"], [
    "data.row.add", "data.row.delete", "data.column.add", "data.column.delete"
  ], [action("edit-data-structure", "rows-columns")]),
  scenario("bar.data.transpose", ["data"], [
    "data.transpose-table", "data.transpose-chart"
  ], [action("transpose-data", "table"), action("transpose-chart", "chart")]),
  scenario("bar.data.total-row", ["data"], [
    "data.total-row.add", "data.total-row.delete"
  ], [action("toggle-total-row", "add-delete")]),
  scenario("bar.data.boundaries", ["data"], [
    "data.long-label", "data.empty-cell", "data.boundary-number"
  ], [action("set-data", "boundaries")]),
  scenario("bar.workflow.type-theme", ["workflow"], [
    "workflow.change-type-return-bar", "workflow.theme.light",
    "workflow.theme.dark"
  ], [action("change-chart-type", "return-bar"), action("set-editor-theme", "all")]),
  scenario("bar.workflow.history-save", ["workflow", "persistence"], [
    "workflow.undo-redo", "workflow.save", "workflow.reopen-model"
  ], [action("undo", "meaningful"), action("redo", "meaningful"),
    action("save", "model"), action("reopen", "model")]),
  scenario("bar.workflow.close-reedit", ["workflow", "persistence"], [
    "workflow.close-without-save", "workflow.edit-existing", "workflow.thumbnail"
  ], [action("close-without-save", "dialog"), action("edit-existing", "bar"),
    action("assert-thumbnail", "updated")]),
  scenario("bar.columns.fill", ["columns"], [
    "columns.fill.theme", "columns.fill.custom", "columns.fill.transparency",
    "columns.fill.gradient", "columns.fill.pattern"
  ], [action("set-fill", "all-variants")]),
  scenario("bar.columns.border-shadow", ["columns"], [
    "columns.border", "columns.shadow"
  ], [action("set-border", "color-width-style"), action("set-shadow", "all-types")]),
  scenario("bar.columns.geometry-sort", ["columns"], [
    "columns.bar-width", "columns.category-width", "columns.rounded", "columns.sort"
  ], [action("set-bar-width", "range"), action("set-category-width", "range"),
    action("set-rounded", "range"), action("set-sort", "supported")]),
  scenario("bar.columns.visibility", ["columns", "legend"], [
    "columns.segment-labels", "columns.total-labels", "columns.legend-hide-item"
  ], [action("set-label", "segment-total-visibility"), action("set-legend", "hide-item")]),
  scenario("bar.labels.typography", ["labels"], [
    "labels.font", "labels.type"
  ], [action("set-label", "typography-type")]),
  scenario("bar.labels.formats", ["labels"], [
    "labels.number-format", "labels.currency-format", "labels.percent-format",
    "labels.precision", "labels.multiplier", "labels.negative-style"
  ], [action("set-label", "formats")]),
  scenario("bar.labels.template", ["labels"], [
    "labels.template", "labels.separator-postfix", "labels.template-reset"
  ], [action("set-label", "template")]),
  scenario("bar.labels.layout", ["labels"], [
    "labels.background", "labels.move-reset", "labels.groups-visibility"
  ], [action("set-label", "layout-visibility")]),
  scenario("bar.axes.visibility", ["axes"], [
    "axes.category-visibility", "axes.value-visibility", "axes.opposite"
  ], [action("set-axis", "visibility-position")]),
  scenario("bar.axes.style-range", ["axes"], [
    "axes.line-style", "axes.label-style", "axes.min-max", "axes.step"
  ], [action("set-axis", "style-range")]),
  scenario("bar.axes.labels-sort", ["axes"], [
    "axes.label-rotation-skip", "axes.sort", "axes.scale-values"
  ], [action("set-axis", "labels-sort")]),
  scenario("bar.axes.grid", ["axes"], [
    "axes.grid-horizontal", "axes.grid-vertical"
  ], [action("set-grid", "horizontal-vertical")]),
  scenario("bar.legend.basic", ["legend"], [
    "legend.visibility", "legend.position-align", "legend.font",
    "legend.item-remove-restore"
  ], [action("set-legend", "basic")]),
  scenario("bar.legend.external", ["legend"], [
    "legend.external"
  ], [action("set-legend", "external")]),
  scenario("bar.legend.data-table", ["legend"], [
    "legend.data-table"
  ], [action("set-data-table", "all-options")]),
  scenario("bar.annotations.arrows-lines", ["annotations"], [
    "annotations.diff-horizontal", "annotations.diff-vertical",
    "annotations.level-line", "annotations.vertical-line",
    "annotations.trend-line"
  ], [action("add-annotation", "arrows-lines")]),
  scenario("bar.annotations.break-gap-connector", ["annotations"], [
    "annotations.scale-break", "annotations.gap", "annotations.connector"
  ], [action("add-annotation", "break-gap-connector")]),
  scenario("bar.annotations.edit-delete", ["annotations"], [
    "annotations.edit-style-position", "annotations.delete-menu-key",
    "annotations.undo-redo-delete"
  ], [action("edit-annotation", "style-position"),
    action("delete-annotation", "menu-key"), action("undo", "delete"),
    action("redo", "delete")]),
  scenario("bar.links.create-update", ["links"], [
    "links.manager", "links.create-file", "links.update", "links.change-path"
  ], [action("set-data-link", "create-update-path")]),
  scenario("bar.links.errors-status", ["links"], [
    "links.missing-file", "links.missing-sheet-range", "links.status",
    "links.break-restore"
  ], [action("set-data-link", "errors-status-restore")]),
  scenario("bar.license.watermark", ["license"], [
    "license.free-watermark", "license.enterprise-no-watermark"
  ], [action("assert-watermark", "role-specific")])
];

export const BAR_R7_EXCLUDED_FEATURES = [
  {
    feature: "workflow.theme.slide-background",
    reason:
      "R7 integration не передаёт slideColor; UI предлагает только light/dark"
  }
] as const;
