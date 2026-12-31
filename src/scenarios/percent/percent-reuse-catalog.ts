import {
  BAR_ALGORITHM_RULES,
  type AlgorithmCriterion,
  type BarAlgorithmRule,
  type SourceEvidence
} from "../bar/bar-algorithm-inventory.js";
import { PERCENT_ALGORITHM_RULES } from "./percent-algorithm-inventory.js";

export type PercentReuseDecision =
  | "reuse-unchanged"
  | "reuse-parameterized"
  | "new-oracle"
  | "not-applicable"
  | "unknown";

export interface PercentReuseAssessment {
  sourceRuleId: string;
  family: string;
  behavior: string;
  decision: PercentReuseDecision;
  rationale: string;
  requiredCriteria: readonly AlgorithmCriterion[];
  automatedCriteria: readonly AlgorithmCriterion[];
  knownFailureCriteria: readonly AlgorithmCriterion[];
  percentSourceEvidence: readonly SourceEvidence[];
}

const INHERITED_AUTOMATED_CRITERIA: Readonly<
  Partial<Record<string, readonly AlgorithmCriterion[]>>
> = {
  "BAR-A001": ["decision", "runtime", "persistence"],
  "BAR-A002": ["decision", "runtime", "persistence"],
  "BAR-A003": ["runtime", "negative"],
  "BAR-A004": ["runtime", "persistence"],
  "BAR-A010": ["decision", "runtime", "persistence"],
  "BAR-A011": ["decision", "runtime", "negative"],
  "BAR-A013": ["decision", "runtime", "persistence"],
  "BAR-A014": ["decision", "runtime", "persistence"],
  "BAR-A015": ["decision", "runtime", "persistence"],
  "BAR-A016": ["decision", "runtime", "persistence"],
  "BAR-A017": ["decision", "runtime", "persistence"],
  "BAR-A020": ["decision", "runtime", "persistence"],
  "BAR-A021": ["decision", "runtime", "persistence"],
  "BAR-A022": ["decision", "runtime"],
  "BAR-A023": ["decision", "runtime", "persistence"],
  "BAR-A024": ["decision", "runtime", "persistence"],
  "BAR-A025": ["decision", "runtime", "persistence"],
  "BAR-A032": ["decision", "runtime", "persistence"],
  "BAR-A034": ["decision", "runtime", "persistence"],
  "BAR-A035": ["decision", "runtime", "persistence"],
  "BAR-A036": ["decision", "runtime", "persistence"],
  "BAR-A037": ["decision", "runtime", "persistence"],
  "BAR-A038": ["decision", "runtime", "persistence"],
  "BAR-A039": ["decision", "runtime", "persistence", "visual"],
  "BAR-A040": ["decision", "runtime", "persistence"],
  "BAR-A041": ["decision", "runtime", "persistence"],
  "BAR-A050": ["decision", "runtime", "persistence"],
  "BAR-A051": ["decision", "runtime", "visual"],
  "BAR-A052": ["decision", "runtime", "visual"],
  "BAR-A053": ["decision", "runtime", "persistence"],
  "BAR-A054": ["decision", "runtime", "persistence"],
  "BAR-A055": ["decision", "runtime", "persistence", "restart"],
  "BAR-A056": ["decision", "runtime", "persistence"],
  "BAR-A060": ["decision", "runtime", "persistence"],
  "BAR-A061": ["decision", "runtime", "persistence"],
  "BAR-A062": ["decision", "runtime", "persistence"],
  "BAR-A063": ["decision", "runtime", "persistence"],
  "BAR-A064": ["runtime", "visual", "negative"],
  "BAR-A065": ["decision", "runtime", "persistence"],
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
  "BAR-A092": ["decision", "runtime", "persistence"],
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
  "BAR-A114": ["persistence", "restart"],
  "BAR-A115": ["runtime", "persistence", "restart"],
  "BAR-A116": ["decision", "runtime", "persistence", "restart"],
  "BAR-A117": ["persistence", "restart"],
  "BAR-A120": ["decision", "runtime", "persistence"],
  "BAR-A121": ["runtime", "negative", "persistence"],
  "BAR-A122": ["decision", "runtime", "persistence"],
  "BAR-A123": ["runtime", "restart", "negative", "persistence"],
  "BAR-A130": ["runtime", "role", "visual", "persistence"],
  "BAR-A136": ["decision", "runtime", "negative", "persistence", "restart", "role"],
  "BAR-A140": ["runtime", "visual", "restart"],
  "BAR-A141": ["runtime", "visual", "negative", "restart"],
  "BAR-A142": ["runtime", "visual", "restart"],
  "BAR-A146": ["decision", "runtime", "persistence", "restart", "visual"]
};

const PERCENT_KNOWN_FAILURE_CRITERIA: Readonly<
  Partial<Record<string, readonly AlgorithmCriterion[]>>
> = {
  "BAR-A055": ["decision", "runtime", "persistence", "restart"],
  "BAR-A061": ["decision", "runtime", "persistence"],
  "BAR-A103": ["persistence"],
  "BAR-A105": ["persistence"],
  "BAR-A106": ["restart"],
  "BAR-A107": ["runtime", "persistence"],
  "BAR-A108": ["runtime", "persistence"],
  "BAR-A111": ["runtime"],
  "BAR-A112": ["runtime"],
  "BAR-A113": ["persistence", "restart"],
  "BAR-A114": ["restart"],
  "BAR-A115": ["runtime", "persistence", "restart"],
  "BAR-A116": ["runtime"],
  "BAR-A117": ["restart"],
  "BAR-A146": ["decision", "runtime", "persistence", "restart", "visual"]
};

const PERCENT_EVIDENCE: Record<string, readonly SourceEvidence[]> = {
  creation: [
    { file: "src/views/svelte/chartSelectionScreen/chartVariants.ts", symbol: "100percent" },
    { file: "src/controllers/chart/bar/hundredPercentBarChartController.ts", symbol: "HundredPercentBarChartController" }
  ],
  data: [
    { file: "src/charts/chartjs/bar/hundredPercentBarChartDataService.ts", symbol: "getStackInfo" },
    { file: "src/chartsData/adapters/hundredPercentChartSpreadsheetAdapter.ts", symbol: "HundredPercentChartSpreadsheetAdapter" }
  ],
  stack: [
    { file: "src/charts/chartjs/bar/hundredPercentBarChartDataService.ts", symbol: "getStackInfo" },
    { file: "src/utils/chartjs/barChartUtils.ts", symbol: "getDefaultBarModifier" },
    { file: "src/charts/chartjs/base/bar/barChartDataServiceBase.ts", symbol: "BarChartDataServiceBase" }
  ],
  rounding: [
    { file: "src/charts/chartjs/base/bar/barChartDataServiceBase.ts", symbol: "barChartUtils.resolveBorderRadiusTarget" },
    { file: "src/utils/chartjs/barChartUtils.ts", symbol: "BorderRadiusTarget.Stack" }
  ],
  columns: [
    { file: "src/controllers/chart/bar/hundredPercentBarChartController.ts", symbol: "HundredPercentBarContextMenu" }
  ],
  labels: [
    { file: "src/controllers/chart/base/hundredPercentBarChartControllerBase.ts", symbol: "defaultLabelTypeId" },
    { file: "src/charts/chartjs/bar/hundredPercentBarChartDataService.ts", symbol: "getDefaultLabelType" }
  ],
  axes: [
    { file: "src/charts/chartjs/hundredPercentChartScalesService.ts", symbol: "HundredPercentChartScalesService" }
  ],
  legend: [
    { file: "src/controllers/chart/bar/hundredPercentBarChartController.ts", symbol: "DataTableMenu" }
  ],
  annotations: [
    { file: "src/menus/hundredPercentBarContextMenu.ts", symbol: "HundredPercentBarContextMenu" },
    { file: "src/menus/hundredPercentChartCustomAnnotationsMenus.ts", symbol: "HundredPercentChartCustomAnnotationsMenus" }
  ],
  links: [
    { file: "src/chartsData/adapters/hundredPercentChartSpreadsheetAdapter.ts", symbol: "HundredPercentChartSpreadsheetAdapter" }
  ],
  workflow: [
    { file: "src/chartsData/base/chartJSChartDataBase.ts", symbol: "useTotalDataRow" }
  ],
  license: [
    { file: "src/controllers/chart/bar/hundredPercentBarChartController.ts", symbol: "HundredPercentBarChartController" }
  ],
  visual: [
    { file: "src/controllers/chart/bar/hundredPercentBarChartController.ts", symbol: "HundredPercentBarChartController" }
  ]
};

const REUSE_UNCHANGED = new Set(["BAR-A003"]);
const NOT_APPLICABLE = new Set(["BAR-A030", "BAR-A031", "BAR-A033"]);
const NEW_ORACLE_FAMILIES = new Set(["data", "stack", "labels", "annotations", "links", "visual"]);

const PARAMETERIZED_REASONS: Record<string, string> = {
  creation: "Общий сценарий создания сохраняется, но тип диаграммы и восстановленная модель должны быть параметризованы.",
  rounding: "Общий механизм скругления используется с целью Stack; ветви Element и Edge для этого типа неприменимы.",
  columns: "Действия оформления общие, но подтверждение выполняется на геометрии нормализованного стека.",
  axes: "Управление шкалами общее, но шкала значений имеет процентный шаблон и отдельное визуальное ожидание.",
  legend: "Меню легенды и таблицы данных зарегистрированы, но значения и подписи проверяются на процентной модели.",
  workflow: "Жизненный цикл общий, но чтение сохранённого состояния должно подтверждать тип 100percent и его специальные поля.",
  license: "Ролевая логика общая, но изображение и сохранённая диаграмма требуют отдельного эталона этого типа."
};

function decisionFor(rule: BarAlgorithmRule): PercentReuseDecision {
  if (REUSE_UNCHANGED.has(rule.id)) return "reuse-unchanged";
  if (NOT_APPLICABLE.has(rule.id)) return "not-applicable";
  if (NEW_ORACLE_FAMILIES.has(rule.family)) return "new-oracle";
  if (rule.family in PARAMETERIZED_REASONS) return "reuse-parameterized";
  return "unknown";
}

function rationaleFor(rule: BarAlgorithmRule, decision: PercentReuseDecision): string {
  if (decision === "reuse-unchanged") {
    return "Отмена создания не должна добавлять OLE независимо от выбранного типа диаграммы.";
  }
  if (decision === "not-applicable") {
    if (rule.id === "BAR-A030") {
      return "100% гистограмма с накоплением всегда вызывает механизм скругления с целью Stack; ветвь None для этого типа недостижима.";
    }
    return rule.id === "BAR-A031"
      ? "100% гистограмма с накоплением использует скругление внешних краёв стека, а не каждого сегмента."
      : "Цель Edge включается для диаграмм Мекко; для 100% гистограммы с накоплением используется Stack.";
  }
  if (decision === "new-oracle") {
    return `Общий пользовательский поток можно переиспользовать, но семейство «${rule.family}» меняет данные, подписи или геометрию; требуется отдельный ожидаемый результат.`;
  }
  return PARAMETERIZED_REASONS[rule.family] ?? "Применимость пока не подтверждена исходниками и проверкой в работающем приложении.";
}

export const PERCENT_REUSE_ASSESSMENTS: readonly PercentReuseAssessment[] =
  BAR_ALGORITHM_RULES.map(rule => {
    const decision = decisionFor(rule);
    return {
      sourceRuleId: rule.id,
      family: rule.family,
      behavior: rule.behavior,
      decision,
      rationale: rationaleFor(rule, decision),
      requiredCriteria: decision === "not-applicable" ? [] : rule.requiredCriteria,
      automatedCriteria: decision === "not-applicable" ? [] :
        (INHERITED_AUTOMATED_CRITERIA[rule.id] ?? []),
      knownFailureCriteria: decision === "not-applicable" ? [] :
        (PERCENT_KNOWN_FAILURE_CRITERIA[rule.id] ?? []),
      percentSourceEvidence: PERCENT_EVIDENCE[rule.family] ?? []
    };
  });

export function percentSourceDerivedSnapshot() {
  const applicable = PERCENT_REUSE_ASSESSMENTS.filter(item => item.decision !== "not-applicable");
  const inheritedObligations = applicable.reduce((sum, item) => sum + item.requiredCriteria.length, 0);
  const specialObligations = PERCENT_ALGORITHM_RULES.reduce((sum, item) => sum + item.requiredCriteria.length, 0);
  return {
    specialRules: PERCENT_ALGORITHM_RULES.length,
    inheritedRules: PERCENT_REUSE_ASSESSMENTS.length,
    applicableInheritedRules: applicable.length,
    excludedInheritedRules: PERCENT_REUSE_ASSESSMENTS.length - applicable.length,
    inheritedObligations,
    specialObligations,
    totalObligations: inheritedObligations + specialObligations,
    automatedObligations:
      PERCENT_ALGORITHM_RULES.reduce((sum, item) => sum + item.automatedCriteria.length, 0) +
      applicable.reduce((sum, item) => sum + item.automatedCriteria.length, 0),
    unknownRules: PERCENT_REUSE_ASSESSMENTS.filter(item => item.decision === "unknown").length
  };
}
