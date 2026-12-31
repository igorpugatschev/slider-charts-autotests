export type BarTransitionStatus = "automated" | "planned" | "blocked";

export type BarTransitionOracle =
  | "source-parser"
  | "formula-bar"
  | "runtime-state"
  | "corner-mask"
  | "effective-radius"
  | "geometry-dependent-radius"
  | "runtime-license-state"
  | "canvas-fingerprint"
  | "pixel-baseline"
  | "ole-model"
  | "pptx-ooxml"
  | "process-restart";

export interface BarTransitionCase {
  id: string;
  property: string;
  coverage: "data" | "persistence" | "annotations" | "styling" |
    "axes" | "legend" | "links" | "license" | "visual";
  roles?: Array<"FREE" | "ENTERPRISE">;
  status: BarTransitionStatus;
  slideMode: "new-blank-slide";
  transitions: string[];
  oracles: BarTransitionOracle[];
  automatedBy?: string;
  blocker?: string;
}

export const BAR_TRANSITION_PHASES = [
  "initial",
  "value-a",
  "value-b",
  "reset",
  "undo",
  "redo",
  "save",
  "reopen"
] as const;

export const BAR_TRANSITION_CASES: BarTransitionCase[] = [
  {
    id: "bar.transition.data.values",
    property: "data.values",
    coverage: "data",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: ["initial", "value-a", "value-b", "reset", "save", "reopen"],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  },
  {
    id: "bar.transition.data.history",
    property: "data.history",
    coverage: "data",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen"
    ],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  },
  {
    id: "bar.transition.data.transpose",
    property: "data.transpose",
    coverage: "data",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "initial", "transposed", "reset", "save", "reopen"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml"],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  },
  {
    id: "bar.transition.persistence.process-restart",
    property: "persistence.process-restart",
    coverage: "persistence",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "edit", "save-ole", "save-pptx", "close-r7", "start-r7",
      "open-pptx", "reopen-ole"
    ],
    oracles: ["ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  },
  {
    id: "bar.transition.persistence.crash-recovery.free",
    property: "persistence.crash-recovery.free",
    coverage: "persistence",
    roles: ["FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "saved", "unsaved-edit", "forced-process-termination", "restart",
      "saved-state-restored", "new-edit", "save", "second-restart",
      "new-edit-restored"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-crash-recovery.spec.ts"
  },
  {
    id: "bar.transition.persistence.crash-recovery.enterprise",
    property: "persistence.crash-recovery.enterprise",
    coverage: "persistence",
    roles: ["ENTERPRISE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "saved", "unsaved-edit", "forced-process-termination", "restart",
      "saved-state-restored", "new-edit", "save", "second-restart",
      "new-edit-restored"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-crash-recovery.spec.ts"
  },
  {
    id: "bar.transition.annotation.type",
    property: "annotation.type",
    coverage: "annotations",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen"
    ],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  },
  {
    id: "bar.transition.data-link.number-formats",
    property: "data-link.number-formats",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "xlsx-source", "import", "value-update", "format-update", "save",
      "reopen", "process-restart", "reopen"
    ],
    oracles: [
      "runtime-state", "ole-model", "pptx-ooxml", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts"
  },
  {
    id: "bar.transition.data-link.formulas",
    property: "data-link.formulas",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "xlsx-source", "import", "supported-formula", "unsupported-fallback",
      "save", "reopen", "process-restart", "reopen"
    ],
    oracles: ["formula-bar", "runtime-state", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-xlsx-formulas.spec.ts"
  },
  {
    id: "bar.transition.data-link.lifecycle",
    property: "data-link.lifecycle",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "change-path", "missing-file", "process-restart", "restore-file",
      "save", "reopen"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts"
  },
  {
    id: "bar.transition.data-link.invalid-source",
    property: "data-link.invalid-source",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "valid", "invalid-sheet", "invalid-range", "corrupted-file",
      "restore-valid", "save", "reopen"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml"],
    automatedBy: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts",
    blocker: "Expected failure BUG-R7-BAR-007: пустой диапазон очищает последние валидные данные"
  },
  {
    id: "bar.transition.data-link.conditional-formatting",
    property: "data-link.conditional-formatting",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "excel-threshold-rules", "excel-color-scale", "r7-color-scale",
      "save", "pptx-ooxml"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml"],
    automatedBy: "tests/r7-desktop/bar-xlsx-conditional-formatting.spec.ts",
    blocker: "Expected failure до поддержки вычисленных цветов XLSX"
  },
  {
    id: "bar.transition.data-link.number-format-matrix",
    property: "data-link.number-format-matrix",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "twelve-excel-formats", "import", "save", "process-restart",
      "reopen-all", "pptx-ooxml"
    ],
    oracles: ["runtime-state", "process-restart"],
    automatedBy:
      "tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts",
    blocker: "Expected failures BUG-R7-BAR-002 и BUG-R7-BAR-011: persistence и точность XLSX-форматов"
  },
  {
    id: "bar.transition.data-link.number-format-boundaries",
    property: "data-link.number-format-boundaries",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "six-boundary-format-classes", "import", "save", "process-restart",
      "reopen-all", "pptx-ooxml"
    ],
    oracles: ["runtime-state", "process-restart"],
    automatedBy:
      "tests/r7-desktop/bar-xlsx-number-format-boundaries.spec.ts"
  },
  {
    id: "bar.transition.data-link.opened-excel-workbook",
    property: "data-link.opened-excel-workbook",
    coverage: "links",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "open-xlsx-in-spreadsheet", "select-range", "request-opened-file",
      "import", "save", "reopen"
    ],
    oracles: ["runtime-state", "process-restart"],
    automatedBy:
      "tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts"
  },
  {
    id: "bar.transition.visual.free-canonical",
    property: "visual.free-canonical",
    coverage: "visual",
    roles: ["FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "create", "canonical-data", "canonical-fill", "pixel-capture",
      "save", "process-restart", "reopen", "pixel-capture"
    ],
    oracles: ["pixel-baseline", "ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  },
  {
    id: "bar.transition.visual.enterprise-canonical",
    property: "visual.enterprise-canonical",
    coverage: "visual",
    roles: ["ENTERPRISE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "ENTERPRISE", "create", "canonical-data", "canonical-fill",
      "pixel-capture", "save", "process-restart", "reopen", "pixel-capture"
    ],
    oracles: ["pixel-baseline", "ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  },
  {
    id: "bar.transition.visual.free-data-boundaries",
    property: "visual.free-data-boundaries",
    coverage: "visual",
    roles: ["FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "create", "zero-negative-decimal-long-label-data", "pixel-capture",
      "save", "process-restart", "reopen", "runtime-data", "pixel-capture"
    ],
    oracles: [
      "runtime-state", "pixel-baseline", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  },
  {
    id: "bar.transition.visual.free-axes-legend-table",
    property: "visual.free-axes-legend-table",
    coverage: "visual",
    roles: ["FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "create", "axis-style-range", "legend-position-font",
      "data-table-style", "pixel-capture", "save", "process-restart",
      "reopen", "pixel-capture"
    ],
    oracles: [
      "runtime-state", "pixel-baseline", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  },
  {
    id: "bar.transition.visual.free-column-styling",
    property: "visual.free-column-styling",
    coverage: "visual",
    roles: ["FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "create", "custom-fill", "transparency", "gradient", "pattern",
      "border-style", "border-color", "shadow", "pixel-capture", "save",
      "process-restart", "reopen", "pixel-capture"
    ],
    oracles: [
      "runtime-state", "canvas-fingerprint", "pixel-baseline", "ole-model",
      "pptx-ooxml", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  },
  {
    id: "bar.transition.visual.free-annotations",
    property: "visual.free-annotations",
    coverage: "visual",
    roles: ["FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "create", "difference-arrows", "level-line", "vertical-line",
      "trend-line", "scale-break", "gap", "connector", "pixel-capture",
      "save", "process-restart", "reopen", "pixel-capture"
    ],
    oracles: [
      "runtime-state", "canvas-fingerprint", "pixel-baseline", "ole-model",
      "pptx-ooxml", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  },
  {
    id: "bar.transition.license.authentic-expiry",
    property: "license.authentic-expiry",
    coverage: "license",
    roles: ["ENTERPRISE", "FREE"],
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "ENTERPRISE", "arm", "natural-expiry", "FREE", "process-restart",
      "FREE"
    ],
    oracles: [
      "runtime-license-state", "canvas-fingerprint", "ole-model",
      "pptx-ooxml", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-license-expiry.spec.ts"
  },
  {
    id: "bar.transition.license.enterprise-free",
    property: "license.enterprise-free",
    coverage: "license",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "ENTERPRISE", "process-restart", "ENTERPRISE", "deactivate",
      "FREE", "process-restart", "FREE"
    ],
    oracles: [
      "runtime-license-state", "canvas-fingerprint",
      "ole-model", "pptx-ooxml", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-license-deactivation.spec.ts"
  },
  {
    id: "bar.transition.license.free-enterprise-free",
    property: "license.free-enterprise-free",
    coverage: "license",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "FREE", "activate", "ENTERPRISE", "process-restart", "ENTERPRISE",
      "deactivate", "FREE", "process-restart", "FREE"
    ],
    oracles: [
      "runtime-license-state", "canvas-fingerprint",
      "ole-model", "pptx-ooxml", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-license-transitions.spec.ts"
  },
  {
    id: "bar.transition.license.invalid-key-rejection",
    property: "license.invalid-key-rejection",
    coverage: "license",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "FREE", "invalid-key-submit", "rejected", "FREE",
      "process-restart", "FREE", "create-bar", "save"
    ],
    oracles: [
      "runtime-license-state", "canvas-fingerprint",
      "ole-model", "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-license-invalid-key.spec.ts"
  },
  ...[
    "legend.visibility",
    "legend.position",
    "legend.external",
    "data-table.visibility"
  ].map((property): BarTransitionCase => ({
    id: `bar.transition.${property}`,
    property,
    coverage: "legend",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: property === "legend.position" ? [
      ...BAR_TRANSITION_PHASES, "process-restart", "reopen"
    ] : [
      "initial", "value-a", "reset", "undo", "redo", "save", "reopen",
      "process-restart", "reopen"
    ],
    oracles: ["runtime-state", "ole-model", "pptx-ooxml", "process-restart"],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  })),
  ...[
    "axis.visibility",
    "axis.position",
    "axis.style",
    "axis.range"
  ].map((property): BarTransitionCase => ({
    id: `bar.transition.${property}`,
    property,
    coverage: "axes",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: property === "axis.visibility" ? [
      "initial", "value-a", "reset", "undo", "redo", "save", "reopen",
      "process-restart", "reopen"
    ] : [...BAR_TRANSITION_PHASES, "process-restart", "reopen"],
    oracles: [
      "runtime-state", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  })),
  ...[
    "column.width",
    "column.rounded",
    "column.sort"
  ].map((property): BarTransitionCase => ({
    id: `bar.transition.${property}`,
    property,
    coverage: "styling",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [...BAR_TRANSITION_PHASES, "process-restart", "reopen"],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  })),
  {
    id: "bar.transition.column.rounded-selection-modes",
    property: "column.rounded-selection-modes",
    coverage: "styling",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "all-selected", "all-100", "single-selected", "single-100",
      "subset-selected", "subset-100"
    ],
    oracles: [
      "runtime-state", "corner-mask", "geometry-dependent-radius", "ole-model"
    ],
    automatedBy:
      "tests/r7-desktop/bar-rounded-selection-regression.spec.ts"
  },
  {
    id: "bar.transition.column.rounded-shared-persistence",
    property: "column.rounded-shared-persistence",
    coverage: "styling",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "all-selected", "all-100", "save", "reopen", "process-restart",
      "reopen"
    ],
    oracles: [
      "runtime-state", "corner-mask", "effective-radius", "ole-model",
      "process-restart"
    ],
    automatedBy:
      "tests/r7-desktop/bar-rounded-selection-regression.spec.ts"
  },
  {
    id: "bar.transition.column.rounded-individual-persistence",
    property: "column.rounded-individual-persistence",
    coverage: "styling",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "shared-zero", "single-selected", "single-100", "save", "reopen",
      "process-restart", "reopen"
    ],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy:
      "tests/r7-desktop/bar-rounded-selection-regression.spec.ts"
  },
  {
    id: "bar.transition.column.rounded-legacy-migration",
    property: "column.rounded-legacy-migration",
    coverage: "styling",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "legacy-v15", "open-current", "migrate-v16", "save", "reopen",
      "process-restart", "reopen"
    ],
    oracles: [
      "runtime-state", "pixel-baseline", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-rounded-percent-regression.spec.ts",
    blocker:
      "BUG-R7-BAR-012: runtime migration сохраняет геометрию, но не записывается в OLE после save/restart"
  },
  ...[
    "column.fill",
    "column.border",
    "column.shadow"
  ].map((property): BarTransitionCase => ({
    id: `bar.transition.${property}`,
    property,
    coverage: "styling",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [...BAR_TRANSITION_PHASES, "process-restart", "reopen"],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  })),
  {
    id: "bar.transition.annotation.style-position",
    property: "annotation.style-position",
    coverage: "annotations",
    status: "automated",
    slideMode: "new-blank-slide",
    transitions: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen", "process-restart", "reopen"
    ],
    oracles: [
      "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml",
      "process-restart"
    ],
    automatedBy: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  }
];

export function barTransitionCoverage(): {
  automated: number;
  blocked: number;
  total: number;
} {
  return {
    automated: BAR_TRANSITION_CASES.filter(item =>
      item.status === "automated"
    ).length,
    blocked: BAR_TRANSITION_CASES.filter(item =>
      item.status === "blocked"
    ).length,
    total: BAR_TRANSITION_CASES.length
  };
}
