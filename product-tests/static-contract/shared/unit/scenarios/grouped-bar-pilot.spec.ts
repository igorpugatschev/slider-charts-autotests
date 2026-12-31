import { expect,test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {
GROUPED_BAR_ALGORITHM_RULES
} from "../../../../../src/scenarios/grouped-bar/grouped-bar-algorithm-inventory.js";

export function register007() {
test("каждое правило первой волны подтверждено актуальным символом исходников", async () => {
  const sourceRoot = path.resolve("..", "slider-charts-core");
  for (const rule of GROUPED_BAR_ALGORITHM_RULES) {
    for (const evidence of rule.sourceEvidence) {
      const source = await fs.readFile(path.join(sourceRoot, evidence.file), "utf8");
      expect(source, `${rule.id}: ${evidence.file}#${evidence.symbol}`)
        .toContain(evidence.symbol);
    }
  }
});
}
