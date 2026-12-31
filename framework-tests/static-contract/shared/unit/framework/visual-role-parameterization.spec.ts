import { readScenarioSource } from "../../../../../src/config/scenario-source.js";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("visual regression применяет роль сессии к setup, snapshots и evidence", async () => {
  const source = await readScenarioSource(path.resolve(
    "tests/r7-desktop/bar-visual-baseline.spec.ts"
  ), "utf8");

  expect(source).toContain("license: expectedRole");
  expect(source).toContain("expectedRole === \"FREE\"");
  expect(source).toContain("`bar-${roleSlug}-canonical-before-save.png`");
  expect(source).not.toMatch(/attachCapture\([\s\S]{0,120}"bar-free-/);
});

test("ENTERPRISE session не ломается о hard-coded FREE crash oracle", async () => {
  const source = await readScenarioSource(path.resolve(
    "tests/r7-desktop/bar-crash-recovery.spec.ts"
  ), "utf8");

  expect(source).toContain("license: expectedRole");
  expect(source).toContain("exportWithWatermark: expectedRole === \"FREE\"");
  expect(source).toContain("crash-recovery.${roleSlug}");
  expect(source).not.toContain("assertFree");
});
