import { readScenarioSource } from "../../../../../src/config/scenario-source.js";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("процентное истечение использует отдельный fixture и один ключ", async () => {
  const [runner, spec, cleanup] = await Promise.all([
    readScenarioSource(path.resolve(
      "scripts/run-r7-percent-license-expiry-session.ts"), "utf8"),
    readScenarioSource(path.resolve(
      "tests/r7-desktop/bar-license-expiry.spec.ts"), "utf8"),
    readScenarioSource(path.resolve(
      "tests/r7-desktop/bar-license-session-cleanup.spec.ts"), "utf8")
  ]);
  expect(runner).toContain("bar-license-session-activation.spec.ts");
  expect(runner).toContain("percent-visual-baseline.spec.ts");
  expect(runner).toContain("bar-license-expiry.spec.ts");
  expect(runner).toContain('SLIDER_R7_CHART_TYPE: "100percent"');
  expect(runner).toContain("if (!armed && activated)");
  expect(runner).not.toContain("EnterpriseKeyPool");
  expect(spec).toContain("`${CHART_TYPE}-license-expiry.pptx`");
  expect(spec).toContain("shape.chartType === CHART_TYPE");
  expect(spec).toContain("chartType: CHART_TYPE");
  expect(cleanup.match(/openPresentation\(presentationPath\)/g)).toHaveLength(2);
});
