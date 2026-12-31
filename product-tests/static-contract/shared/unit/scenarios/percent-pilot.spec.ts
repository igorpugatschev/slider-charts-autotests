import { expect,test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { PERCENT_ALGORITHM_RULES } from "../../../../../src/scenarios/percent/percent-algorithm-inventory.js";

export function register013() {
test("подтверждения каждого правила найдены в актуальных исходниках", async () => {
  const root = path.resolve("..", "slider-charts-core");
  for (const evidence of PERCENT_ALGORITHM_RULES.flatMap(rule => rule.sourceEvidence)) {
    expect(await fs.readFile(path.join(root, evidence.file), "utf8"), `${evidence.file}#${evidence.symbol}`).toContain(evidence.symbol);
  }
});
}
