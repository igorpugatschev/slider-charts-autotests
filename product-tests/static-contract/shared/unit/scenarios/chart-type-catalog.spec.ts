import { expect,test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { USER_CHART_TYPE_CATALOG } from "../../../../../src/scenarios/charts/chart-type-catalog.js";

export function register006() {
test("каждый source evidence path и symbol существует в актуальных исходниках", async () => {
  const sourceRoot = path.resolve("..", "slider-charts-core");
  const evidence = new Map(USER_CHART_TYPE_CATALOG.flatMap(item => item.evidence)
    .map(item => [`${item.path}#${item.symbol}`, item]));
  for (const item of evidence.values()) {
    const sourcePath = path.join(sourceRoot, item.path);
    expect(await fs.access(sourcePath).then(() => true, () => false), `${item.path} должен существовать`).toBe(true);
    expect(await fs.readFile(sourcePath, "utf8"), `${item.symbol} должен быть найден в ${item.path}`)
      .toContain(item.symbol);
  }
});
}
