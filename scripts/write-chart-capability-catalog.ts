import fs from "node:fs";
import path from "node:path";

import {
  INTERNAL_CHART_TYPES,
  USER_CHART_TYPE_CATALOG,
  validateChartTypeCatalog
} from "../src/scenarios/charts/chart-type-catalog.js";

const errors = validateChartTypeCatalog();
if (errors.length > 0) throw new Error(errors.join("\n"));

const outputPath = path.resolve("docs/qa/chart-capability-catalog.json");
const payload = {
  schemaVersion: 1,
  denominator: "SliderDiagram/R7-Presentations/Windows/user-chart-types",
  chartTypeCount: USER_CHART_TYPE_CATALOG.length,
  excludedInternalTypes: INTERNAL_CHART_TYPES,
  chartTypes: USER_CHART_TYPE_CATALOG
};

fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Каталог записан: ${outputPath}`);
