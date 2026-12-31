import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("expiry session использует один key, intentional arm и guaranteed cleanup", async () => {
  const source = await readFile(path.resolve(
    "scripts/run-r7-license-expiry-session.ts"
  ), "utf8");

  expect(source).toContain("bar-license-session-activation.spec.ts");
  expect(source).toContain("bar-regression-smoke.spec.ts");
  expect(source).toContain("bar-visual-baseline.spec.ts");
  expect(source).toContain("bar-crash-recovery.spec.ts");
  expect(source).toContain("bar-license-expiry.spec.ts");
  expect(source).toContain("bar-license-session-cleanup.spec.ts");
  expect(source).toContain("if (!armed)");
  expect(source).toContain("SLIDER_R7_ALLOW_EXPIRY_ARM");
  expect(source).toContain("SLIDER_R7_LICENSE_EXPIRY_PHASE");
  expect(source).not.toContain("EnterpriseKeyPool");

  const activation = source.indexOf("bar-license-session-activation.spec.ts");
  const armRegression = source.indexOf("failure = await runArmRegression()");
  const functional = source.indexOf("bar-regression-smoke.spec.ts");
  const visual = source.indexOf("bar-visual-baseline.spec.ts");
  const crash = source.indexOf("bar-crash-recovery.spec.ts");
  const expiry = source.indexOf("runExpiry(\"arm\")");
  expect(activation).toBeLessThan(armRegression);
  expect(armRegression).toBeLessThan(expiry);
  expect(functional).toBeLessThan(visual);
  expect(visual).toBeLessThan(crash);
});

test("enterprise candidates ограничены тремя core visual сценариями", async () => {
  const source = await readFile(
    path.resolve("scripts/run-r7-enterprise-session.ts"), "utf8"
  );
  expect(source).toContain('--visual-candidates');
  expect(source).toContain("канонический visual|visual baseline граничных|");
  expect(source).toContain("--update-snapshots=missing");
  expect(source).toContain("withResourceLifecycle");
  expect(source).toContain('runSpec("deactivation"');
});
