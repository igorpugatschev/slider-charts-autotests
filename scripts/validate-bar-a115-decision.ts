import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  validatePercentPrecisionDecision
} from "../src/contracts/percent-precision-decision.js";

const decisionPath = path.join(
  process.cwd(), "docs", "qa", "decisions", "bar-a115-percent-precision.json"
);
try {
  const decision = validatePercentPrecisionDecision(
    JSON.parse(await readFile(decisionPath, "utf8")) as unknown
  );
  console.log(JSON.stringify({
    status: "PASS",
    ruleId: decision.ruleId,
    contract: decision.contract,
    expectedRawValue: decision.expectedRawValue
  }, null, 2));
} catch (error) {
  console.error(JSON.stringify({
    status: "ORACLE_REQUIRED",
    ruleId: "BAR-A115",
    reason: error instanceof Error ? error.message : String(error)
  }, null, 2));
  process.exitCode = 2;
}
