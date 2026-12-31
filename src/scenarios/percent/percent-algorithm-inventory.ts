export type PercentCriterion = "decision" | "runtime" | "persistence" | "restart" | "visual";
export type PercentAlgorithmRule = Readonly<{
  id: string; behavior: string; inputClasses: readonly string[]; expectedResult: string;
  expectedBasis: "accepted-chart-semantics" | "user-visible-editor-contract";
  sourceEvidence: readonly Readonly<{ file: string; symbol: string }>[];
  requiredCriteria: readonly PercentCriterion[]; automatedCriteria: readonly PercentCriterion[];
  oracleIds: readonly string[]; status: "designed" | "covered" | "expected-failure";
}>;

export const PERCENT_ALGORITHM_RULES: readonly PercentAlgorithmRule[] = [
  {
    id: "PERCENT-A001",
    behavior: "числа трактуются как процентные пункты, а пропорциональное изменение всех чисел сохраняет относительную геометрию при автоматическом масштабе",
    inputClasses: ["сумма меньше 100", "сумма 100", "пропорционально увеличенный стек"],
    expectedResult: "При стандартном 100%=100 видимые значения равны введённым процентным пунктам; общий множитель сохраняет относительные размеры сегментов.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [{ file: "src/charts/chartjs/bar/hundredPercentBarChartDataService.ts", symbol: "HundredPercentBarChartDataService" }],
    requiredCriteria: ["decision", "runtime", "visual"], automatedCriteria: ["decision", "runtime", "visual"],
    oracleIds: ["percent-point-readback", "scale-invariance", "stable-stack-geometry"], status: "covered"
  },
  {
    id: "PERCENT-A002",
    behavior: "переключение строки 100%= добавляет пользовательские totals и сохраняет их как stacksSum",
    inputClasses: ["строка выключена", "строка включена", "изменён total", "save/reopen/restart"],
    expectedResult: "Лист показывает строку 100%=; totals читаются после сохранения и повторного открытия.",
    expectedBasis: "user-visible-editor-contract",
    sourceEvidence: [
      { file: "src/controllers/spreadsheet/chartSpreadsheetController.ts", symbol: "toggle100percent" },
      { file: "src/chartsData/adapters/hundredPercentChartSpreadsheetAdapter.ts", symbol: "HundredPercentChartSpreadsheetAdapter" }
    ],
    requiredCriteria: ["decision", "runtime", "persistence", "restart"], automatedCriteria: ["decision", "runtime", "persistence", "restart"],
    oracleIds: ["compact-sheet-visible-row", "cell-value-readback", "serialized-stacksSum"], status: "covered"
  },
  {
    id: "PERCENT-A003",
    behavior: "value axis 100% гистограммы использует процентный suffix по умолчанию",
    inputClasses: ["вертикальная", "горизонтальная", "после reset", "после reopen"],
    expectedResult: "Пользователь видит % у значений шкалы; reset возвращает percent template.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [{ file: "src/charts/chartjs/hundredPercentChartScalesService.ts", symbol: "HundredPercentChartScalesService" }],
    requiredCriteria: ["decision", "runtime", "persistence", "visual"], automatedCriteria: ["decision", "runtime", "persistence", "visual"],
    oracleIds: ["visible-axis-tick-text", "serialized-scale-template", "percent-glyph-pixels"], status: "covered"
  },
  {
    id: "PERCENT-A004",
    behavior: "строка 100%= задаёт стоимость одного процентного пункта, не меняя пропорции сегментов",
    inputClasses: ["100%=100", "100%=80", "пропорциональная геометрия до и после изменения"],
    expectedResult: "При 100%=80 каждый процентный пункт равен 0,8 единицы; относительные размеры сегментов не меняются.",
    expectedBasis: "user-visible-editor-contract",
    sourceEvidence: [{ file: "src/charts/chartjs/bar/hundredPercentBarChartDataService.ts", symbol: "getStackInfo" }],
    requiredCriteria: ["decision", "runtime", "visual"], automatedCriteria: ["decision", "runtime", "visual"],
    oracleIds: ["100-percent-row-arithmetic", "visible-segment-values", "stable-proportional-geometry"], status: "covered"
  },
  {
    id: "PERCENT-A005",
    behavior: "по умолчанию сегменты подписаны процентами, а итог стека — абсолютным значением",
    inputClasses: ["сегмент", "итог стека", "до сохранения", "после повторного открытия", "после перезапуска"],
    expectedResult: "Видимые подписи сегментов содержат %, итоговая подпись показывает абсолютное значение без %.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [
      { file: "src/charts/chartjs/bar/hundredPercentBarChartDataService.ts", symbol: "getDefaultLabelType" },
      { file: "src/controllers/chart/base/hundredPercentBarChartControllerBase.ts", symbol: "defaultLabelTypeId" }
    ],
    requiredCriteria: ["decision", "runtime", "visual", "persistence", "restart"],
    automatedCriteria: ["decision", "runtime", "visual", "persistence", "restart"],
    oracleIds: ["visible-segment-percent-text", "visible-total-absolute-text", "resolved-label-type"], status: "covered"
  },
  {
    id: "PERCENT-A006",
    behavior: "горизонтальная и вертикальная стрелки сравнения показывают процентное изменение",
    inputClasses: ["горизонтальная стрелка", "вертикальная стрелка", "до сохранения", "после повторного открытия", "после перезапуска"],
    expectedResult: "Обе стрелки видимы, а их подписи содержат знак %.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [
      { file: "src/controllers/chart/base/hundredPercentBarChartControllerBase.ts", symbol: "getBarDiffArrow" },
      { file: "src/menus/hundredPercentBarContextMenu.ts", symbol: "tempDiffArrowLabelId" }
    ],
    requiredCriteria: ["decision", "runtime", "visual", "persistence", "restart"],
    automatedCriteria: ["decision", "runtime", "visual", "persistence", "restart"],
    oracleIds: ["visible-diff-arrow-content", "percent-sign", "rendered-label-area"], status: "covered"
  }
];

export function percentCoverageSnapshot() {
  const obligations = PERCENT_ALGORITHM_RULES.reduce((sum, rule) => sum + rule.requiredCriteria.length, 0);
  const automated = PERCENT_ALGORITHM_RULES.reduce((sum, rule) => sum + rule.automatedCriteria.length, 0);
  return { rules: PERCENT_ALGORITHM_RULES.length, obligations, automated, remaining: obligations - automated };
}
