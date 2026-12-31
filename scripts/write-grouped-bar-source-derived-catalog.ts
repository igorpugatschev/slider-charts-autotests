import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  GROUPED_BAR_ALGORITHM_RULES,
  groupedBarCoverageSnapshot
} from "../src/scenarios/grouped-bar/grouped-bar-algorithm-inventory.js";
import {
  GROUPED_BAR_REUSE_ASSESSMENTS,
  groupedBarFullCoverageSnapshot
} from "../src/scenarios/grouped-bar/grouped-bar-reuse-catalog.js";

const output = path.resolve("docs", "qa", "grouped-bar-source-derived-catalog.json");
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify({
  schemaVersion: 1,
  chartType: "groupedBar",
  userChartName: "Гистограмма с группировкой",
  purpose: "Актуализируемый каталог алгоритмических правил и проверяемых условий",
  snapshot: groupedBarCoverageSnapshot(),
  rules: GROUPED_BAR_ALGORITHM_RULES
}, null, 2)}\n`, "utf8");
console.log(`Каталог Гистограммы с группировкой записан: ${output}`);

const reuseOutput = path.resolve("docs", "qa", "grouped-bar-reuse-catalog.json");
await writeFile(reuseOutput, `${JSON.stringify({
  schemaVersion: 1,
  chartType: "groupedBar",
  userChartName: "Гистограмма с группировкой",
  purpose: "Сопоставление правил Гистограммы с накоплением и отдельного groupedBar oracle",
  snapshot: groupedBarFullCoverageSnapshot(),
  assessments: GROUPED_BAR_REUSE_ASSESSMENTS
}, null, 2)}\n`, "utf8");
console.log(`Каталог переиспользования записан: ${reuseOutput}`);
