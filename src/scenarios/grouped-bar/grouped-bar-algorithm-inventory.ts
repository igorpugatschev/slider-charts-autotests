export type GroupedBarCriterion =
  | "decision" | "runtime" | "persistence" | "restart"
  | "negative" | "role" | "visual" | "migration";

export type GroupedBarRule = Readonly<{
  id: string;
  behavior: string;
  inputClasses: readonly string[];
  expectedResult: string;
  expectedBasis: "accepted-chart-semantics" | "user-visible-editor-contract";
  sourceEvidence: readonly Readonly<{ file: string; symbol: string }>[];
  requiredCriteria: readonly GroupedBarCriterion[];
  automatedCriteria: readonly GroupedBarCriterion[];
  oracleIds: readonly string[];
  status: "designed" | "covered" | "expected-failure";
}>;

export const GROUPED_BAR_ALGORITHM_RULES: readonly GroupedBarRule[] = [
  {
    id: "GROUPED-A001",
    behavior: "значения серий одной категории образуют независимые столбцы от нулевой линии, а не накопленный итог",
    inputClasses: ["две положительные серии", "положительное и отрицательное значения", "разные суммы при одинаковом максимуме"],
    expectedResult: "В каждой категории виден отдельный столбец для каждой числовой ячейки; диапазон категории определяется минимумом и максимумом, а не суммой серий.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [
      { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "GroupedBarChartDataService" },
      { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "indexScale.stacked = false" }
    ],
    requiredCriteria: ["decision", "runtime", "persistence", "restart", "visual"],
    automatedCriteria: ["decision", "runtime", "persistence", "restart", "visual"],
    oracleIds: ["grouped-zero-baseline", "grouped-category-min-max", "visible-side-by-side-bars"],
    status: "designed"
  },
  {
    id: "GROUPED-A002",
    behavior: "пустые и нечисловые ячейки не создают пользовательский столбец, а числовой элемент сохраняет связь с исходной серией и категорией",
    inputClasses: ["число", "пустая ячейка", "строка", "скрытая серия", "скрытая категория"],
    expectedResult: "На диаграмме остаются только числовые и видимые элементы; действие над столбцом относится к той же исходной ячейке компактного листа.",
    expectedBasis: "user-visible-editor-contract",
    sourceEvidence: [
      { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "origin" },
      { file: "src/utils/chartjs/hideColsAndRowsService.ts", symbol: "HideColsAndRowsService" },
      { file: "src/menus/groupedChart/groupedBarContextMenu.ts", symbol: "getPointMeta" }
    ],
    requiredCriteria: ["decision", "runtime", "negative", "persistence", "restart"],
    automatedCriteria: ["decision", "runtime", "negative", "persistence", "restart"],
    oracleIds: ["compact-sheet-cell-readback", "grouped-origin-readback", "visible-element-count"],
    status: "designed"
  },
  {
    id: "GROUPED-A003",
    behavior: "скругление применяется к каждому отдельному столбцу и ограничивается его собственной шириной и высотой",
    inputClasses: ["0%", "промежуточное значение", "100%", "узкий высокий столбец", "широкий низкий столбец", "четыре направления"],
    expectedResult: "У каждого столбца скругляются все четыре угла; радиус плавно меняется по шкале 0–100% и не превышает половины меньшей стороны конкретного столбца.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [
      { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "borderRadius" },
      { file: "src/charts/chartjs/base/bar/barChartDataServiceBase.ts", symbol: "BorderRadiusTarget.Element" },
      { file: "src/utils/chartjs/barChartUtils.ts", symbol: "useRoundedBars" }
    ],
    requiredCriteria: ["decision", "runtime", "persistence", "restart", "visual"],
    automatedCriteria: ["decision", "runtime", "persistence", "restart", "visual"],
    oracleIds: ["grouped-element-radius-limit", "all-corners-mask", "canvas-shape-readback"],
    status: "expected-failure"
  },
  {
    id: "GROUPED-A004",
    behavior: "сортировка столбцов внутри категории меняет только видимый порядок и сохраняет связь с исходной серией",
    inputClasses: ["без сортировки", "по возрастанию", "по убыванию", "обратный порядок", "равные значения"],
    expectedResult: "Столбцы располагаются в выбранном порядке значений, но каждый видимый столбец продолжает указывать на исходную серию и ячейку компактного листа.",
    expectedBasis: "user-visible-editor-contract",
    sourceEvidence: [
      { file: "src/chartjs/services/sortedServices.ts", symbol: "sortedSegments" },
      { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "segmentsOrder" },
      { file: "src/menus/groupedChart/groupedBarContextMenu.ts", symbol: "origin" }
    ],
    requiredCriteria: ["decision", "runtime", "persistence", "restart"],
    automatedCriteria: ["decision", "runtime", "persistence", "restart"],
    oracleIds: ["grouped-series-value-order", "grouped-origin-readback", "compact-sheet-unchanged"],
    status: "designed"
  },
  {
    id: "GROUPED-A005",
    behavior: "сортировка категорий использует сумму независимых серий и перемещает категорию целиком",
    inputClasses: ["без сортировки", "по возрастанию суммы", "по убыванию суммы", "обратный порядок", "равные суммы"],
    expectedResult: "Название категории и все относящиеся к ней столбцы перемещаются вместе; исходный компактный лист не переставляется.",
    expectedBasis: "accepted-chart-semantics",
    sourceEvidence: [
      { file: "src/chartjs/services/sortedServices.ts", symbol: "sortedDatasets" },
      { file: "src/charts/chartjs/bar/groupedBarChartDataService.ts", symbol: "stacksOrder" }
    ],
    requiredCriteria: ["decision", "runtime", "persistence", "restart"],
    automatedCriteria: ["decision", "runtime", "persistence", "restart"],
    oracleIds: ["grouped-category-sum-order", "grouped-category-origin", "compact-sheet-unchanged"],
    status: "designed"
  },
  {
    id: "GROUPED-A006",
    behavior: "линии и стрелки привязаны к конкретным сериям группированной шкалы, а автоматические соединители столбцов отсутствуют",
    inputClasses: ["стрелка между категориями одной серии", "стрелка между разными сериями", "линия тренда", "автоматический соединитель"],
    expectedResult: "Стрелки и линия тренда соединяют выбранные исходные точки; соединительная линия между столбцами не создаётся автоматически и не предлагается как применимое действие этого типа.",
    expectedBasis: "user-visible-editor-contract",
    sourceEvidence: [
      { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "getBarDiffArrows" },
      { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "getTrendLines" },
      { file: "src/controllers/chart/bar/groupedBarChartController.ts", symbol: "getBarConnectors" },
      { file: "src/chartjs/scales/groupCategoryScale.js", symbol: "GroupCategoryScale" }
    ],
    requiredCriteria: ["decision", "runtime", "negative", "persistence", "restart", "visual"],
    automatedCriteria: ["decision", "runtime", "negative", "persistence", "restart", "visual"],
    oracleIds: ["grouped-annotation-endpoints", "visible-line-length", "automatic-connector-absent"],
    status: "designed"
  }
];

export function groupedBarCoverageSnapshot() {
  const obligations = GROUPED_BAR_ALGORITHM_RULES.reduce((sum, rule) => sum + rule.requiredCriteria.length, 0);
  const automated = GROUPED_BAR_ALGORITHM_RULES.reduce((sum, rule) => sum + rule.automatedCriteria.length, 0);
  return {
    rules: GROUPED_BAR_ALGORITHM_RULES.length,
    obligations,
    automated,
    remaining: obligations - automated,
    researchStatus: "IN_PROGRESS" as const
  };
}
