import { expect, test } from "@playwright/test";

import {
  BAR_TRANSITION_CASES,
  BAR_TRANSITION_PHASES,
  barTransitionCoverage
} from "../../../../../src/scenarios/bar/bar-transition-inventory.js";

test("transition-инвентарь имеет уникальные id и отдельный слайд на кейс", () => {
  expect(new Set(BAR_TRANSITION_CASES.map(item => item.id)).size).toBe(
    BAR_TRANSITION_CASES.length
  );
  for (const item of BAR_TRANSITION_CASES) {
    expect(item.slideMode).toBe("new-blank-slide");
    expect(item.transitions.length).toBeGreaterThan(1);
    expect(item.oracles.length).toBeGreaterThan(0);
  }
});

test("автоматизированные property-переходы имеют исполняемый spec", () => {
  const automated = BAR_TRANSITION_CASES.filter(item =>
    item.status === "automated"
  );
  expect(automated).toHaveLength(44);
  for (const item of automated) {
    expect(item.automatedBy).toMatch(/^tests\/r7-desktop\/.*\.spec\.ts$/);
  }
  expect(barTransitionCoverage()).toEqual({
    automated: 44, blocked: 0, total: 44
  });
  expect(automated.filter(item => item.blocker)).toHaveLength(4);
});

test("data.values закрывает A/B/reset и persistence без ложного history", () => {
  const values = BAR_TRANSITION_CASES.find(item =>
    item.property === "data.values"
  );
  expect(values?.transitions).toEqual([
    "initial", "value-a", "value-b", "reset", "save", "reopen"
  ]);
  expect(values?.oracles).toEqual(expect.arrayContaining([
    "runtime-state", "canvas-fingerprint", "pptx-ooxml"
  ]));
});

test("data.history использует полный DOM history-переход", () => {
  const history = BAR_TRANSITION_CASES.find(item =>
    item.property === "data.history"
  );
  expect(history).toMatchObject({
    status: "automated",
    transitions: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen"
    ]
  });
  expect(history?.oracles).toEqual(expect.arrayContaining([
    "runtime-state", "canvas-fingerprint", "pptx-ooxml"
  ]));
  expect(BAR_TRANSITION_PHASES).toContain("undo");
});

test("annotation.type закрывает смену типа, сброс и history", () => {
  const annotation = BAR_TRANSITION_CASES.find(item =>
    item.property === "annotation.type"
  );
  expect(annotation).toMatchObject({
    status: "automated",
    transitions: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen"
    ]
  });
  expect(annotation?.oracles).toEqual(expect.arrayContaining([
    "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml"
  ]));
});

test("аварийное закрытие разделено на FREE и ENTERPRISE", () => {
  const recovery = BAR_TRANSITION_CASES.find(item =>
    item.property === "persistence.crash-recovery.free"
  );
  expect(recovery).toMatchObject({
    status: "automated",
    transitions: [
      "saved", "unsaved-edit", "forced-process-termination", "restart",
      "saved-state-restored", "new-edit", "save", "second-restart",
      "new-edit-restored"
    ],
    automatedBy: "tests/r7-desktop/bar-crash-recovery.spec.ts"
  });
  expect(recovery?.oracles).toEqual([
    "runtime-state", "ole-model", "pptx-ooxml", "process-restart"
  ]);
  expect(BAR_TRANSITION_CASES.find(item =>
    item.property === "persistence.crash-recovery.enterprise"
  )).toMatchObject({
    status: "automated",
    roles: ["ENTERPRISE"],
    automatedBy: "tests/r7-desktop/bar-crash-recovery.spec.ts"
  });
});

test("FREE и ENTERPRISE visual baseline утверждены", () => {
  const free = BAR_TRANSITION_CASES.find(item =>
    item.property === "visual.free-canonical"
  );
  expect(free).toMatchObject({
    status: "automated",
    roles: ["FREE"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  });
  expect(free?.oracles).toContain("pixel-baseline");
  expect(free?.blocker).toBeUndefined();

  const enterprise = BAR_TRANSITION_CASES.find(item =>
    item.property === "visual.enterprise-canonical"
  );
  expect(enterprise).toMatchObject({
    status: "automated",
    roles: ["ENTERPRISE"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  });
  expect(enterprise?.blocker).toBeUndefined();

  const boundaries = BAR_TRANSITION_CASES.find(item =>
    item.property === "visual.free-data-boundaries"
  );
  expect(boundaries).toMatchObject({
    status: "automated",
    roles: ["FREE"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  });
  expect(boundaries?.transitions).toEqual(expect.arrayContaining([
    "zero-negative-decimal-long-label-data", "process-restart",
    "runtime-data", "pixel-capture"
  ]));
  expect(boundaries?.oracles).toEqual(expect.arrayContaining([
    "runtime-state", "pixel-baseline", "pptx-ooxml"
  ]));

  const axesLegend = BAR_TRANSITION_CASES.find(item =>
    item.property === "visual.free-axes-legend-table"
  );
  expect(axesLegend).toMatchObject({
    status: "automated",
    roles: ["FREE"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  });
  expect(axesLegend?.transitions).toEqual(expect.arrayContaining([
    "axis-style-range", "legend-position-font", "data-table-style",
    "process-restart", "pixel-capture"
  ]));

  const styling = BAR_TRANSITION_CASES.find(item =>
    item.property === "visual.free-column-styling"
  );
  expect(styling).toMatchObject({
    status: "automated",
    roles: ["FREE"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  });
  expect(styling?.transitions).toEqual(expect.arrayContaining([
    "custom-fill", "transparency", "gradient", "pattern", "border-style",
    "border-color", "shadow", "process-restart", "pixel-capture"
  ]));

  const annotations = BAR_TRANSITION_CASES.find(item =>
    item.property === "visual.free-annotations"
  );
  expect(annotations).toMatchObject({
    status: "automated",
    roles: ["FREE"],
    automatedBy: "tests/r7-desktop/bar-visual-baseline.spec.ts"
  });
  expect(annotations?.transitions).toEqual(expect.arrayContaining([
    "difference-arrows", "level-line", "vertical-line", "trend-line",
    "scale-break", "gap", "connector", "process-restart", "pixel-capture"
  ]));
});

test("license lifecycle закрыт authentic expiry и изолированным role cycle", () => {
  const expiry = BAR_TRANSITION_CASES.find(item =>
    item.property === "license.authentic-expiry"
  );
  expect(expiry).toMatchObject({
    status: "automated",
    roles: ["ENTERPRISE", "FREE"],
    transitions: [
      "ENTERPRISE", "arm", "natural-expiry", "FREE", "process-restart",
      "FREE"
    ],
    automatedBy: "tests/r7-desktop/bar-license-expiry.spec.ts"
  });
  expect(expiry?.oracles).toEqual(expect.arrayContaining([
    "runtime-license-state", "canvas-fingerprint", "ole-model",
    "pptx-ooxml", "process-restart"
  ]));
  expect(expiry?.blocker).toBeUndefined();

  const deactivation = BAR_TRANSITION_CASES.find(item =>
    item.property === "license.enterprise-free"
  );
  expect(deactivation).toMatchObject({
    status: "automated",
    automatedBy: "tests/r7-desktop/bar-license-deactivation.spec.ts"
  });
  expect(deactivation?.blocker).toBeUndefined();

  const license = BAR_TRANSITION_CASES.find(item =>
    item.property === "license.free-enterprise-free"
  );
  expect(license).toMatchObject({
    status: "automated",
    transitions: [
      "FREE", "activate", "ENTERPRISE", "process-restart", "ENTERPRISE",
      "deactivate", "FREE", "process-restart", "FREE"
    ],
    automatedBy: "tests/r7-desktop/bar-license-transitions.spec.ts"
  });
  expect(license?.oracles).toEqual(expect.arrayContaining([
      "runtime-license-state", "canvas-fingerprint",
    "pptx-ooxml", "process-restart"
  ]));
  expect(license?.blocker).toBeUndefined();
  expect(BAR_TRANSITION_CASES.find(item =>
    item.property === "license.invalid-key-rejection"
  )).toMatchObject({
    status: "automated",
    transitions: [
      "FREE", "invalid-key-submit", "rejected", "FREE",
      "process-restart", "FREE", "create-bar", "save"
    ],
    automatedBy: "tests/r7-desktop/bar-license-invalid-key.spec.ts"
  });
});

test("легенда разделена на internal, external и data table transitions", () => {
  for (const property of [
    "legend.visibility", "legend.position", "legend.external",
    "data-table.visibility"
  ]) {
    const item = BAR_TRANSITION_CASES.find(candidate =>
      candidate.property === property
    );
    expect(item).toMatchObject({ status: "automated", coverage: "legend" });
    expect(item?.oracles).toContain("process-restart");
  }
});

test("оси разделены на visibility, position, style и range", () => {
  for (const property of [
    "axis.visibility", "axis.position", "axis.style", "axis.range"
  ]) {
    const item = BAR_TRANSITION_CASES.find(candidate =>
      candidate.property === property
    );
    expect(item).toMatchObject({
      status: "automated",
      automatedBy:
        "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
    });
    expect(item?.oracles).toContain("process-restart");
  }
  expect(BAR_TRANSITION_CASES.find(item =>
    item.property === "axis.visibility"
  )?.transitions).not.toContain("value-b");
});

test("геометрия столбцов разделена на width, rounded и sort", () => {
  for (const property of ["column.width", "column.rounded", "column.sort"]) {
    const item = BAR_TRANSITION_CASES.find(candidate =>
      candidate.property === property
    );
    expect(item).toMatchObject({
      status: "automated",
      transitions: [
        "initial", "value-a", "value-b", "reset", "undo", "redo",
        "save", "reopen", "process-restart", "reopen"
      ]
    });
  }
});

test("скругление имеет отдельные selection, shared/individual persistence и migration строки", () => {
  const selection = BAR_TRANSITION_CASES.find(item =>
    item.property === "column.rounded-selection-modes"
  );
  const persistence = BAR_TRANSITION_CASES.find(item =>
    item.property === "column.rounded-individual-persistence"
  );
  const sharedPersistence = BAR_TRANSITION_CASES.find(item =>
    item.property === "column.rounded-shared-persistence"
  );
  const migration = BAR_TRANSITION_CASES.find(item =>
    item.property === "column.rounded-legacy-migration"
  );
  expect(selection).toMatchObject({ status: "automated" });
  expect(selection?.oracles).toContain("geometry-dependent-radius");
  expect(persistence).toMatchObject({ status: "automated" });
  expect(persistence?.oracles).toContain("process-restart");
  expect(sharedPersistence).toMatchObject({ status: "automated" });
  expect(sharedPersistence?.oracles).toContain("corner-mask");
  expect(migration).toMatchObject({
    status: "automated",
    blocker: expect.stringContaining("BUG-R7-BAR-012")
  });
  expect(migration?.oracles).toContain("pixel-baseline");
});

test("оформление столбцов разделено на независимые transition-кейсы", () => {
  const properties = ["column.fill", "column.border", "column.shadow"];
  for (const property of properties) {
    const item = BAR_TRANSITION_CASES.find(candidate =>
      candidate.property === property
    );
    expect(item).toMatchObject({
      status: "automated",
      transitions: [
        "initial", "value-a", "value-b", "reset", "undo", "redo",
        "save", "reopen", "process-restart", "reopen"
      ]
    });
  }
});

test("annotation.style-position закрывает стиль, позицию, history и restart", () => {
  const annotation = BAR_TRANSITION_CASES.find(item =>
    item.property === "annotation.style-position"
  );
  expect(annotation).toMatchObject({
    status: "automated",
    transitions: [
      "initial", "value-a", "value-b", "reset", "undo", "redo",
      "save", "reopen", "process-restart", "reopen"
    ],
    automatedBy:
      "tests/r7-desktop/bar-data-persistence-transitions.spec.ts"
  });
  expect(annotation?.oracles).toEqual(expect.arrayContaining([
    "runtime-state", "canvas-fingerprint", "ole-model", "pptx-ooxml",
    "process-restart"
  ]));
});

test("реальная XLSX-привязка сохраняет display и number format", () => {
  const xlsx = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.number-formats"
  );
  expect(xlsx).toMatchObject({
    status: "automated",
    transitions: [
      "xlsx-source", "import", "value-update", "format-update", "save",
      "reopen", "process-restart", "reopen"
    ],
    automatedBy: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts"
  });
  expect(xlsx?.oracles).toEqual(expect.arrayContaining([
    "runtime-state", "ole-model", "pptx-ooxml", "process-restart"
  ]));
});

test("XLSX-привязка сохраняет поддерживаемые формулы и fallback", () => {
  const formulas = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.formulas"
  );
  expect(formulas).toMatchObject({
    status: "automated",
    transitions: [
      "xlsx-source", "import", "supported-formula", "unsupported-fallback",
      "save", "reopen", "process-restart", "reopen"
    ],
    automatedBy: "tests/r7-desktop/bar-xlsx-formulas.spec.ts"
  });
  expect(formulas?.oracles).toEqual(expect.arrayContaining([
    "formula-bar", "runtime-state", "process-restart"
  ]));
});

test("XLSX lifecycle закрывает смену пути, потерю и возврат файла", () => {
  const lifecycle = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.lifecycle"
  );
  expect(lifecycle).toMatchObject({
    status: "automated",
    transitions: [
      "change-path", "missing-file", "process-restart", "restore-file",
      "save", "reopen"
    ],
    automatedBy: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts"
  });
  expect(lifecycle?.blocker).toBeUndefined();
});

test("XLSX negative закрывает неверные sheet/range и повреждённый файл", () => {
  const negative = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.invalid-source"
  );
  expect(negative).toMatchObject({
    status: "automated",
    transitions: [
      "valid", "invalid-sheet", "invalid-range", "corrupted-file",
      "restore-valid", "save", "reopen"
    ]
  });
  expect(negative?.blocker).toContain("BUG-R7-BAR-007");
});

test("conditional formatting проверяется на трёх отдельных слайдах", () => {
  const conditional = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.conditional-formatting"
  );
  expect(conditional).toMatchObject({
    status: "automated",
    transitions: [
      "excel-threshold-rules", "excel-color-scale", "r7-color-scale",
      "save", "pptx-ooxml"
    ],
    automatedBy:
      "tests/r7-desktop/bar-xlsx-conditional-formatting.spec.ts"
  });
});

test("матрица XLSX-форматов сохраняется после restart и reopen", () => {
  const matrix = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.number-format-matrix"
  );
  expect(matrix).toMatchObject({
    status: "automated",
    transitions: [
      "twelve-excel-formats", "import", "save", "process-restart",
      "reopen-all", "pptx-ooxml"
    ],
    automatedBy:
      "tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts"
  });
  expect(matrix?.oracles).toEqual([
    "runtime-state", "process-restart"
  ]);
  expect(matrix?.blocker).toContain("BUG-R7-BAR-011");
});

test("граничные XLSX-форматы имеют отдельный persistence regression", () => {
  const boundaries = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.number-format-boundaries"
  );
  expect(boundaries).toMatchObject({
    status: "automated",
    transitions: [
      "six-boundary-format-classes", "import", "save", "process-restart",
      "reopen-all", "pptx-ooxml"
    ],
    automatedBy:
      "tests/r7-desktop/bar-xlsx-number-format-boundaries.spec.ts"
  });
  expect(boundaries?.oracles).toEqual([
    "runtime-state", "process-restart"
  ]);
  expect(boundaries?.blocker).toBeUndefined();
});

test("привязка из открытой Excel-книги зарегистрирована отдельно от импорта файла", () => {
  const openedWorkbook = BAR_TRANSITION_CASES.find(item =>
    item.property === "data-link.opened-excel-workbook"
  );
  expect(openedWorkbook).toMatchObject({
    status: "automated",
    transitions: [
      "open-xlsx-in-spreadsheet", "select-range", "request-opened-file",
      "import", "save", "reopen"
    ]
  });
  expect(openedWorkbook?.automatedBy).toBe(
    "tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts"
  );
  expect(openedWorkbook?.blocker).toBeUndefined();
});
