import { expect,test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
writeBarRegressionManifest
} from "../../../../../src/scenarios/bar/bar-regression-runner.js";

export function register004() {
test("сохраняет русскоязычный JSON-манифест как runtime artifact", async () => {
  const filePath = test.info().outputPath("bar-manifest.json");
  const manifest = {
    chartType: "bar" as const,
    role: "FREE" as const,
    status: "passed" as const,
    entries: []
  };

  await writeBarRegressionManifest(filePath, manifest);

  expect(JSON.parse(await readFile(filePath, "utf8"))).toEqual(manifest);
});
}
