import { readScenarioSource } from "../../../../../src/config/scenario-source.js";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("activation расходует только успешный или подтверждённо invalid однодневный ключ", async () => {
  const source = await readScenarioSource(path.resolve(
    "tests/r7-desktop/bar-license-session-activation.spec.ts"
  ), "utf8");

  expect(source).toContain('error.diagnostic.rejection === "invalid-key"');
  expect(source).toContain('consumptionReason = "invalid-one-day-key"');
  expect(source).toContain('consumptionReason = "activated"');
  expect(source.indexOf("poolAfter = await keyPool.markUsed(attemptedLease)"))
    .toBeLessThan(source.indexOf('license: "ENTERPRISE"'));
  expect(source).toContain("activationDiagnostic");
  expect(source).toContain("roleAfterActivation");
  expect(source).toContain("roleAfterRestart");
  expect(source).toContain("supportingStorage");
  expect(source).toContain('"license-not-persisted-after-restart"');
  expect(source.match(/keyPool\.markUsed\(attemptedLease\)/g)).toHaveLength(2);
  expect(source).toContain("activationSessionIsolation = session.isolation");
  expect(source).toContain("restartedSessionIsolation = session.isolation");
  expect(source).toContain("activationSession: activationSessionIsolation");
  expect(source).toContain("restartedSession: restartedSessionIsolation");
});
