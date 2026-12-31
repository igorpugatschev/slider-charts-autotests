import { expect,test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getWorkspacePaths } from "../../../../../src/config/paths.js";
import {
BAR_SOURCE_SCOPE
} from "../../../../../src/scenarios/bar/bar-algorithm-inventory.js";

export function register004() {
test("source evidence существует в read-only SliderDiagram checkout", async () => {
  const sourceRoot = getWorkspacePaths().sliderChartsCore;
  for (const item of BAR_SOURCE_SCOPE) {
    const content = await readFile(path.join(sourceRoot, item.file), "utf8");
    expect(content, `${item.file}::${item.symbol}`).toContain(item.symbol);
  }
});
}
