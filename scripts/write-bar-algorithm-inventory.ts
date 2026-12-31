import { writeFile } from "node:fs/promises";
import path from "node:path";

import { buildBarAlgorithmInventoryV3 } from
  "../src/scenarios/bar/bar-algorithm-inventory.js";

const output = path.resolve("docs/qa/bar-algorithm-inventory-v3.json");
const inventory = await buildBarAlgorithmInventoryV3();
await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");
console.log(
  `Algorithm inventory v3: ${inventory.summary.total} rules -> ${output}`
);
