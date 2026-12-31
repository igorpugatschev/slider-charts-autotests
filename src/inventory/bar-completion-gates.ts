import type {
  BarAlgorithmInventoryV3,
  BarAlgorithmObligation
} from "../scenarios/bar/bar-algorithm-inventory.js";

export type BarCompletionGateKind =
  | "historical-payload"
  | "authentic-time-bound-license"
  | "isolated-license-activation"
  | "enterprise-runtime-visual-review"
  | "native-ui-review";

export interface BarCompletionGate {
  id: string;
  kind: BarCompletionGateKind;
  obligationIds: string[];
  requiredExternalAction: string;
  executableCommand: string;
  evidenceContract: string;
}

export const BAR_COMPLETION_GATES: BarCompletionGate[] = [{
  id: "formula-hint-native-review",
  kind: "native-ui-review",
  obligationIds: ["BAR-A112:decision", "BAR-A112:runtime"],
  requiredExternalAction: "Квалифицировать native ввод префикса и помощь аргументов; пустой probe не доказывает баг продукта.",
  executableCommand: "npm run test:r7:formulas",
  evidenceContract: "Точный payload/host, focus и caret, ввод =СУ до скобки, видимый список; отдельно =СУММ( и помощь аргументов. Старый completed-formula oracle исключён."
}];

export interface BarCompletionGateAudit {
  unresolved: string[];
  mapped: string[];
  unmapped: string[];
  staleGateObligations: string[];
  ready100: boolean;
}

export function auditBarCompletionGates(
  inventory: BarAlgorithmInventoryV3
): BarCompletionGateAudit {
  const unresolved = inventory.obligations
    .filter(isUnresolved)
    .map(item => item.id)
    .sort();
  const current = new Set(unresolved);
  const gateIds = BAR_COMPLETION_GATES.flatMap(gate => gate.obligationIds);
  const mapped = [...new Set(gateIds.filter(id => current.has(id)))].sort();
  const mappedSet = new Set(mapped);
  return {
    unresolved,
    mapped,
    unmapped: unresolved.filter(id => !mappedSet.has(id)),
    staleGateObligations: [...new Set(gateIds.filter(id => !current.has(id)))].sort(),
    ready100: unresolved.length === 0
  };
}

function isUnresolved(obligation: BarAlgorithmObligation): boolean {
  return obligation.automationVerdict === "NOT_RUN" ||
    obligation.automationVerdict === "ORACLE_REQUIRED";
}
