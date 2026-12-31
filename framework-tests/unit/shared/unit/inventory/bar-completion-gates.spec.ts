import { expect, test } from "@playwright/test";

import {
  BAR_COMPLETION_GATES,
  auditBarCompletionGates
} from "../../../../../src/inventory/bar-completion-gates.js";
import {
  buildBarAlgorithmInventoryV3
} from "../../../../../src/scenarios/bar/bar-algorithm-inventory.js";

test("каждый NOT_RUN/ORACLE_REQUIRED obligation имеет один внешний gate", async () => {
  const inventory = await buildBarAlgorithmInventoryV3();
  const audit = auditBarCompletionGates(inventory);
  expect(audit).toMatchObject({
    ready100: false,
    unmapped: [],
    staleGateObligations: []
  });
  expect(audit.unresolved).toEqual(["BAR-A112:decision", "BAR-A112:runtime"]);
  expect(audit.mapped).toEqual(audit.unresolved);
  const all = BAR_COMPLETION_GATES.flatMap(gate => gate.obligationIds);
  expect(new Set(all).size).toBe(all.length);
});

test("каждый внешний gate содержит действие, команду и evidence contract", () => {
  for (const gate of BAR_COMPLETION_GATES) {
    expect(gate.requiredExternalAction).not.toBe("");
    expect(gate.executableCommand).toMatch(/^npm run /);
    expect(gate.evidenceContract).not.toBe("");
  }
});
