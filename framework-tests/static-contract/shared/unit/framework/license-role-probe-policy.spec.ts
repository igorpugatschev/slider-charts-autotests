import { readScenarioSource } from "../../../../../src/config/scenario-source.js";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("role probe сериализован и не изменяет лицензию", async () => {
  const runner = await readScenarioSource(
    path.resolve("scripts/run-r7-license-role-probe.ts"), "utf8"
  );
  const spec = await readScenarioSource(
    path.resolve("tests/r7-desktop/bar-license-role-probe.spec.ts"), "utf8"
  );
  expect(runner).toContain("withLicenseRunLock");
  expect(runner).toContain("--workers=1");
  expect(spec).toContain("readStoredLicense");
  expect(spec).toContain("activationAttempted: false");
  expect(spec).toContain("deactivationAttempted: false");
  expect(spec).not.toContain("EnterpriseKeyPool");
  expect(spec).not.toContain("activateEnterpriseKey");
  expect(spec).not.toContain("deactivateEnterpriseLicense");
});
