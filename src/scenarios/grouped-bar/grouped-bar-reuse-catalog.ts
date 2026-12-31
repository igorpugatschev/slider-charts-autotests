import {
  BAR_ALGORITHM_RULES,
  type AlgorithmCriterion,
  type BarAlgorithmRule,
  type SourceEvidence
} from "../bar/bar-algorithm-inventory.js";
import { GROUPED_BAR_ALGORITHM_RULES } from "./grouped-bar-algorithm-inventory.js";

export type GroupedBarReuseDecision =
  | "reuse-unchanged"
  | "reuse-parameterized"
  | "new-oracle"
  | "not-applicable";

export interface GroupedBarReuseAssessment {
  sourceRuleId: string;
  family: string;
  behavior: string;
  decision: GroupedBarReuseDecision;
  rationale: string;
  requiredCriteria: readonly AlgorithmCriterion[];
  automatedCriteria: readonly AlgorithmCriterion[];
  knownFailureCriteria: readonly AlgorithmCriterion[];
  groupedBarSourceEvidence: readonly SourceEvidence[];
}

const NOT_APPLICABLE = new Set([
  "BAR-A020", "BAR-A021", "BAR-A022", "BAR-A023",
  "BAR-A030", "BAR-A032", "BAR-A033", "BAR-A034", "BAR-A035",
  "BAR-A040", "BAR-A041", "BAR-A060", "BAR-A092"
]);

const NEW_ORACLE_FAMILIES = new Set([
  "data", "stack", "rounding", "columns", "labels", "annotations", "links", "visual"
]);

const AUTOMATED: Readonly<Partial<Record<string, readonly AlgorithmCriterion[]>>> = {
  "BAR-A001": ["decision", "runtime", "persistence"],
  "BAR-A002": ["decision", "runtime", "persistence"],
  "BAR-A003": ["runtime", "negative"],
  "BAR-A004": ["runtime", "persistence"],
  "BAR-A013": ["decision", "runtime", "persistence"],
  "BAR-A014": ["decision", "runtime", "persistence"],
  "BAR-A015": ["decision", "runtime", "persistence"],
  "BAR-A016": ["decision", "runtime", "persistence"],
  "BAR-A017": ["decision", "runtime", "persistence"],
  "BAR-A038": ["decision", "runtime", "persistence"],
  "BAR-A050": ["decision", "runtime", "persistence"],
  "BAR-A051": ["decision", "runtime", "visual"],
  "BAR-A052": ["decision", "runtime", "visual"],
  "BAR-A053": ["decision", "runtime", "persistence"],
  "BAR-A054": ["decision", "runtime", "persistence"],
  "BAR-A055": ["decision", "runtime", "persistence", "restart"],
  "BAR-A056": ["decision", "runtime", "persistence"],
  "BAR-A062": ["decision", "runtime", "persistence"],
  "BAR-A063": ["decision", "runtime", "persistence"],
  "BAR-A064": ["runtime", "visual", "negative"],
  "BAR-A065": ["decision", "runtime", "persistence"],
  "BAR-A010": ["decision", "runtime", "persistence"],
  "BAR-A011": ["decision", "runtime", "negative"],
  "BAR-A024": ["decision", "runtime", "persistence"],
  "BAR-A025": ["decision", "runtime", "persistence"],
  "BAR-A031": ["decision", "runtime", "persistence"],
  "BAR-A036": ["decision", "runtime", "persistence"],
  "BAR-A037": ["decision", "runtime", "persistence"],
  "BAR-A039": ["decision", "runtime", "persistence", "visual"],
  "BAR-A061": ["decision", "runtime", "persistence"],
  "BAR-A070": ["decision", "runtime", "persistence"],
  "BAR-A071": ["decision", "runtime", "persistence"],
  "BAR-A072": ["decision", "runtime", "visual"],
  "BAR-A073": ["decision", "runtime", "persistence"],
  "BAR-A074": ["decision", "runtime", "negative", "persistence"],
  "BAR-A080": ["decision", "runtime", "persistence"],
  "BAR-A081": ["decision", "runtime", "persistence"],
  "BAR-A082": ["decision", "runtime", "persistence"],
  "BAR-A083": ["decision", "runtime", "persistence"],
  "BAR-A090": ["decision", "runtime", "persistence"],
  "BAR-A091": ["decision", "runtime", "persistence"],
  "BAR-A093": ["decision", "runtime", "persistence"],
  "BAR-A094": ["decision", "runtime", "persistence"],
  "BAR-A100": ["decision", "runtime", "persistence"],
  "BAR-A101": ["decision", "runtime", "negative"],
  "BAR-A102": ["decision", "runtime", "persistence"],
  "BAR-A103": ["decision", "runtime", "persistence", "negative"],
  "BAR-A104": ["decision", "runtime", "negative", "persistence", "restart"],
  "BAR-A105": ["decision", "runtime", "persistence"],
  "BAR-A106": ["decision", "runtime", "persistence", "restart", "negative"],
  "BAR-A107": ["decision", "runtime", "persistence"],
  "BAR-A108": ["decision", "runtime", "persistence"],
  "BAR-A109": ["decision", "runtime", "negative", "persistence"],
  "BAR-A110": ["decision", "runtime", "negative"],
  "BAR-A111": ["runtime", "negative"],
  "BAR-A112": ["decision", "runtime"],
  "BAR-A113": ["negative", "persistence", "restart"],
  "BAR-A140": ["runtime", "visual", "restart"]
};

const KNOWN_FAILURES: Readonly<Partial<Record<string, readonly AlgorithmCriterion[]>>> = {
  "BAR-A031": ["persistence"],
  "BAR-A036": ["persistence"],
  "BAR-A037": ["persistence"],
  "BAR-A055": ["decision", "runtime", "persistence", "restart"],
  "BAR-A062": ["decision", "runtime", "persistence"],
  "BAR-A065": ["decision", "runtime", "persistence"],
  "BAR-A061": ["runtime", "persistence"],
  "BAR-A103": ["persistence"],
  "BAR-A105": ["persistence"],
  "BAR-A106": ["persistence", "restart"],
  "BAR-A107": ["runtime", "persistence"],
  "BAR-A108": ["decision", "runtime", "persistence"],
  "BAR-A111": ["runtime", "negative"],
  "BAR-A112": ["decision", "runtime"],
  "BAR-A113": ["persistence", "restart"]
};

const EVIDENCE: Record<string, readonly SourceEvidence[]> = {
  creation: [
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "GroupedBarChartController" }
  ],
  data: [
    { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "GroupedBarChartDataService" },
    { file: "src/menus/groupedChart/groupedBarContextMenu.ts", symbol: "origin" }
  ],
  stack: [
    { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "sortedDatasets" }
  ],
  rounding: [
    { file: "src/charts/chartjs/base/bar/barChartDataServiceBase.ts", symbol: "BorderRadiusTarget.Element" }
  ],
  columns: [
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "GroupedBarContextMenu" }
  ],
  labels: [
    { file: "src/menus/barContextMenu.ts", symbol: "isGrouped" },
    { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "labelOptions" }
  ],
  axes: [
    { file: "src/chartjs/scales/groupCategoryScale.js", symbol: "GroupCategoryScale" }
  ],
  legend: [
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "DataTableMenu" }
  ],
  annotations: [
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "getBarDiffArrows" },
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "getTrendLines" }
  ],
  links: [
    { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "origin" }
  ],
  workflow: [
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "GroupedBarChartController" }
  ],
  license: [
    { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "GroupedBarChartController" }
  ],
  visual: [
    { file: "src/chartjs/scales/groupCategoryScale.js", symbol: "groupcategory" }
  ]
};

function decisionFor(rule: BarAlgorithmRule): GroupedBarReuseDecision {
  if (rule.id === "BAR-A003") return "reuse-unchanged";
  if (NOT_APPLICABLE.has(rule.id)) return "not-applicable";
  if (NEW_ORACLE_FAMILIES.has(rule.family)) return "new-oracle";
  return "reuse-parameterized";
}

function rationaleFor(rule: BarAlgorithmRule, decision: GroupedBarReuseDecision): string {
  if (decision === "reuse-unchanged") {
    return "Отмена создания не должна добавлять объект диаграммы независимо от выбранного типа.";
  }
  if (decision === "not-applicable") {
    if (["BAR-A020", "BAR-A021", "BAR-A022", "BAR-A023", "BAR-A040", "BAR-A041", "BAR-A060"].includes(rule.id)) {
      return "Гистограмма с группировкой показывает независимые столбцы и не использует положение части внутри накопленного столбца.";
    }
    if (rule.id === "BAR-A092") {
      return "Контроллер намеренно возвращает пустой набор соединителей; объединённое правило разрыва и соединителя неприменимо.";
    }
    return "Для groupedBar применяется цель Element со всеми углами отдельного столбца; ветви None, Stack, Edge и их направленные маски недостижимы.";
  }
  if (decision === "new-oracle") {
    return "Технический путь частично общий, но независимые столбцы, их исходные ячейки или групповая шкала меняют пользовательский результат; нужен отдельный oracle.";
  }
  return "Пользовательское правило сохраняется, но запуск, модель и визуальное подтверждение должны быть параметризованы типом groupedBar.";
}

export const GROUPED_BAR_REUSE_ASSESSMENTS: readonly GroupedBarReuseAssessment[] =
  BAR_ALGORITHM_RULES.map(rule => {
    const decision = decisionFor(rule);
    return {
      sourceRuleId: rule.id,
      family: rule.family,
      behavior: rule.behavior,
      decision,
      rationale: rationaleFor(rule, decision),
      requiredCriteria: decision === "not-applicable" ? [] : rule.requiredCriteria,
      automatedCriteria: decision === "not-applicable" ? [] : (AUTOMATED[rule.id] ?? []),
      knownFailureCriteria: decision === "not-applicable" ? [] : (KNOWN_FAILURES[rule.id] ?? []),
      groupedBarSourceEvidence: EVIDENCE[rule.family] ?? []
    };
  });

export function groupedBarFullCoverageSnapshot() {
  const applicable = GROUPED_BAR_REUSE_ASSESSMENTS.filter(item => item.decision !== "not-applicable");
  const inheritedObligations = applicable.reduce((sum, item) => sum + item.requiredCriteria.length, 0);
  const specialObligations = GROUPED_BAR_ALGORITHM_RULES.reduce(
    (sum, item) => sum + item.requiredCriteria.length, 0
  );
  const automatedInherited = applicable.reduce((sum, item) => sum + item.automatedCriteria.length, 0);
  const automatedSpecial = GROUPED_BAR_ALGORITHM_RULES.reduce(
    (sum, item) => sum + item.automatedCriteria.length, 0
  );
  return {
    inheritedRules: GROUPED_BAR_REUSE_ASSESSMENTS.length,
    applicableInheritedRules: applicable.length,
    excludedInheritedRules: GROUPED_BAR_REUSE_ASSESSMENTS.length - applicable.length,
    specialRules: GROUPED_BAR_ALGORITHM_RULES.length,
    inheritedObligations,
    specialObligations,
    totalObligations: inheritedObligations + specialObligations,
    automatedObligations: automatedInherited + automatedSpecial,
    remainingObligations: inheritedObligations + specialObligations - automatedInherited - automatedSpecial
  };
}
