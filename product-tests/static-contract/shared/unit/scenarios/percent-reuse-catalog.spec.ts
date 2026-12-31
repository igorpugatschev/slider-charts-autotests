import { expect,test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {
PERCENT_REUSE_ASSESSMENTS
} from "../../../../../src/scenarios/percent/percent-reuse-catalog.js";

export function register054() {
test("каждая классификация подтверждена существующим файлом и символом исходников", async () => {
  const root = path.resolve("..", "slider-charts-core");
  for (const assessment of PERCENT_REUSE_ASSESSMENTS) {
    expect(assessment.percentSourceEvidence.length, assessment.sourceRuleId).toBeGreaterThan(0);
    for (const evidence of assessment.percentSourceEvidence) {
      const content = await fs.readFile(path.join(root, evidence.file), "utf8");
      expect(content, `${assessment.sourceRuleId}: ${evidence.file}#${evidence.symbol}`)
        .toContain(evidence.symbol);
    }
  }
});
}
