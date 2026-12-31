import { readFile } from "node:fs/promises";
import { readScenarioSource } from "../../../../../src/config/scenario-source.js";
import path from "node:path";

import { expect, test } from "@playwright/test";

test("процентная миграция требует отдельный legacy-fixture", async () => {
  const [spec, runner, validator] = await Promise.all([
    readScenarioSource(path.resolve(
      "tests/r7-desktop/bar-rounded-percent-regression.spec.ts"), "utf8"),
    readFile(path.resolve("scripts/run-r7-rounding.ts"), "utf8"),
    readFile(path.resolve("scripts/validate-r7-rounding-fixture.ts"), "utf8")
  ]);
  expect(spec).toContain("SLIDER_ROUNDING_LEGACY_CHART_TYPE");
  expect(spec).toContain("100percent-rounding-legacy");
  expect(spec).toContain("slider.selectChartType(LEGACY_CHART_TYPE)");
  expect(runner).toContain("SLIDER_ROUNDING_LEGACY_CHART_TYPE: legacyChartType");
  expect(validator).toContain('process.argv.includes("--chart-type=100percent")');
  expect(validator).toContain("100percent-rounding-legacy");
});
