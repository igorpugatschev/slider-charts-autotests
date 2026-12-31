import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { getWorkspacePaths } from "../../../../../src/config/paths.js";

test("BAR-A115 source branch пересчитывает raw percent из display value", async () => {
  const sourcePath = path.join(
    getWorkspacePaths().sliderChartsCore,
    "src", "utils", "spreadsheetUtils.ts"
  );
  const source = await readFile(sourcePath, "utf8");
  expect(source).toContain("isPercentCellFormat(numberFormat)");
  expect(source).toContain("value = utils.parseFloatSafe(displayValue) || 0");
  expect(source).toContain("value /= 100");
});
