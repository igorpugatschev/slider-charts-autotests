import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("процентная ENTERPRISE-сессия использует один ключ и возвращает FREE", async () => {
  const source = await readFile(path.resolve(
    "scripts/run-r7-percent-enterprise-session.ts"
  ), "utf8");
  expect(source).toContain("bar-license-session-activation.spec.ts");
  expect(source).toContain("percent-visual-baseline.spec.ts");
  expect(source).toContain("percent-license-deactivation.spec.ts");
  expect(source).toContain("bar-license-session-cleanup.spec.ts");
  expect(source).toContain("bar-license-deactivation.spec.ts");
  expect(source).toContain("SLIDER_R7_ROLE: \"ENTERPRISE\"");
  expect(source).toContain("withResourceLifecycle");
  expect(source).toContain("const cleanup = await run");
  expect(source).toContain("const transition = await run");
  expect(source).toContain("deactivated = transition === 0");
  expect(source).not.toContain("EnterpriseKeyPool");
});
