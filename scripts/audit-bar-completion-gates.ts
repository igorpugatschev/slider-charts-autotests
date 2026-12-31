import {
  BAR_COMPLETION_GATES,
  auditBarCompletionGates
} from "../src/inventory/bar-completion-gates.js";
import {
  buildBarAlgorithmInventoryV3
} from "../src/scenarios/bar/bar-algorithm-inventory.js";

const inventory = await buildBarAlgorithmInventoryV3();
const audit = auditBarCompletionGates(inventory);
if (audit.unmapped.length > 0 || audit.staleGateObligations.length > 0) {
  throw new Error(`BAR_COMPLETION_GATE_DRIFT: ${JSON.stringify(audit)}`);
}
console.log(JSON.stringify({
  status: audit.ready100
    ? "STACKED_BAR_SOURCE_DERIVED_READY_100"
    : "STACKED_BAR_EXTERNAL_GATES_REMAIN",
  coverageMetrics: inventory.coverageMetrics,
  audit,
  gates: BAR_COMPLETION_GATES
}, null, 2));
