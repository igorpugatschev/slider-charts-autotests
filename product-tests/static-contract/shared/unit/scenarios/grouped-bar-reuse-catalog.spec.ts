import { expect,test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {
GROUPED_BAR_REUSE_ASSESSMENTS
} from "../../../../../src/scenarios/grouped-bar/grouped-bar-reuse-catalog.js";

export function register021() {
test("каждая применимая строка содержит существующее source evidence", async () => {
  const sourceRoot = path.resolve("..", "slider-charts-core");
  for (const item of GROUPED_BAR_REUSE_ASSESSMENTS.filter(candidate => candidate.decision !== "not-applicable")) {
    expect(item.groupedBarSourceEvidence.length, item.sourceRuleId).toBeGreaterThan(0);
    for (const evidence of item.groupedBarSourceEvidence) {
      const source = await fs.readFile(path.join(sourceRoot, evidence.file), "utf8");
      expect(source, `${item.sourceRuleId}: ${evidence.file}#${evidence.symbol}`)
        .toContain(evidence.symbol);
    }
  }
});
}
