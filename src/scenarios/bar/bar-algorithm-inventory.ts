import { readScenarioSource } from "../../config/scenario-source.js";

export type AlgorithmRuleStatus =
  | "covered"
  | "partial"
  | "planned"
  | "blocked-by-bug"
  | "oracle-required";

export type AlgorithmCriterion =
  | "decision"
  | "runtime"
  | "persistence"
  | "restart"
  | "negative"
  | "role"
  | "visual"
  | "migration";

export type AlgorithmObligationVerdict =
  | "PASS"
  | "EXPECTED_FAILURE"
  | "NOT_RUN"
  | "ORACLE_REQUIRED";

export interface SourceEvidence {
  file: string;
  symbol: string;
}

export interface BarSourceScopeItem extends SourceEvidence {
  id: string;
  role: string;
}

export interface BarTestClaim {
  id: string;
  testPath: string;
  marker: string;
  criteria: AlgorithmCriterion[];
  verification:
    | "verified"
    | "known-failure"
    | "pending-retest"
    | "human-review-required";
}

export interface BarAlgorithmRule {
  id: string;
  family: string;
  behavior: string;
  inputClasses: string[];
  expectedResult: string;
  expectedBasis:
    | "accepted-product-rule"
    | "external-format-contract"
    | "user-visible-invariant"
    | "source-characterization";
  requiredCriteria: AlgorithmCriterion[];
  requiredOracles: string[];
  roles: Array<"FREE" | "ENTERPRISE">;
  sourceEvidence: SourceEvidence[];
  testClaims: string[];
}

export interface EvaluatedTestClaim extends BarTestClaim {
  active: boolean;
  missingReason?: string;
}

export interface EvaluatedBarAlgorithmRule extends BarAlgorithmRule {
  coveredCriteria: AlgorithmCriterion[];
  missingCriteria: AlgorithmCriterion[];
  activeTestClaims: string[];
  status: AlgorithmRuleStatus;
}

export interface BarAlgorithmObligation {
  id: string;
  ruleId: string;
  criterion: AlgorithmCriterion;
  testClaims: string[];
  automationVerdict: AlgorithmObligationVerdict;
  productVerdict: AlgorithmObligationVerdict;
}

export interface BarCoverageMetrics {
  obligationTotal: number;
  obligationAutomated: number;
  obligationPassed: number;
  expectedFailureCount: number;
  notRunCount: number;
  oracleRequiredCount: number;
  automationCoverage: number;
  ruleCoverage: number;
  productPassRate: number;
  unmappedSourceRuleCount: number;
  staleClaimCount: number;
}

export interface BarAlgorithmInventoryV3 {
  schemaVersion: 3;
  scope: {
    chartType: "stacked-bar";
    product: "SliderDiagram";
    officeHost: "R7-Presentations";
    platform: "Windows";
    roles: ["FREE", "ENTERPRISE"];
    excludedBacklog: string[];
    completenessDefinition: string;
  };
  sourceBaseline: {
    sliderChartsCoreCommit: string;
    sliderChartsMsOfficeCommit: string;
    pluginVersionIsReleaseOracle: false;
  };
  sourceScope: BarSourceScopeItem[];
  testClaims: EvaluatedTestClaim[];
  rules: EvaluatedBarAlgorithmRule[];
  obligations: BarAlgorithmObligation[];
  coverageMetrics: BarCoverageMetrics;
  summary: Record<AlgorithmRuleStatus | "total", number>;
}

export const BAR_SOURCE_SCOPE: BarSourceScopeItem[] = [
  { id: "stack-geometry", file: "src/utils/chartjs/barChartUtils.ts", symbol: "getStackParts", role: "Состав стека, геометрия, скругление, границы и заливка" },
  { id: "stack-ranges", file: "src/utils/chartjs/barChartUtils.ts", symbol: "getStack(", role: "Диапазоны bottom/top и служебный stack bar" },
  { id: "stack-order", file: "src/utils/chartjs/barChartUtils.ts", symbol: "getDefaultBarModifier", role: "Порядок положительных, нулевых и отрицательных частей" },
  { id: "rounding-utils", file: "src/utils/chartjs/barChartUtils.ts", symbol: "useRoundedBars", role: "Element/Stack/Edge и маска применимых углов" },
  { id: "gradient-utils", file: "src/utils/chartjs/barChartUtils.ts", symbol: "useGradientBars", role: "Границы gradient по шкалам" },
  { id: "gradient-canvas", file: "src/utils/canvasUtils.ts", symbol: "toGradientCanvasColor", role: "Вектор linear gradient внутри bounds сегмента" },
  { id: "pattern-canvas", file: "src/utils/canvasUtils.ts", symbol: "createHatchingPattern", role: "Повторяемая diagonallyUp/diagonallyDown штриховка" },
  { id: "border-utils", file: "src/utils/chartjs/barChartUtils.ts", symbol: "getBorderOptions", role: "Обводка и theme fallback" },
  { id: "data-pipeline", file: "src/charts/chartjs/base/bar/barChartDataServiceBase.ts", symbol: "BarChartDataServiceBase", role: "Преобразование таблицы в datasets Гистограммы" },
  { id: "sorting", file: "src/chartjs/services/sortedServices.ts", symbol: "sortedSegments", role: "Сортировка сегментов и столбцов" },
  { id: "hidden-data", file: "src/utils/chartjs/hideColsAndRowsService.ts", symbol: "HideColsAndRowsService", role: "Скрытые строки и столбцы" },
  { id: "datasets", file: "src/utils/chartjs/datasetUtils.ts", symbol: "applyDatasetValuesFormat", role: "Форматы, цвета и dataset-атрибуты" },
  { id: "controller", file: "src/controllers/chart/base/barChartControllerBase.ts", symbol: "BarChartControllerBase", role: "Жизненный цикл и композиция элементов Гистограммы" },
  { id: "menu", file: "src/menus/barContextMenu.ts", symbol: "BarContextMenu", role: "Доступность и ветвление действий меню" },
  { id: "sheet", file: "src/controllers/spreadsheet/chartSpreadsheetController.ts", symbol: "ChartSpreadsheetController", role: "Компактный Excel-подобный редактор данных" },
  { id: "link-rules", file: "src/utils/chartDataUtils.ts", symbol: "getMainDataLinkStatus", role: "Статусы, hash и обновление привязок" },
  { id: "link-hash", file: "src/utils/chartDataUtils.ts", symbol: "getDataHash", role: "Hash значений, форматов и цветов источника" },
  { id: "link-update", file: "src/utils/chartDataUtils.ts", symbol: "updateChartDataFromLink", role: "Перенос данных источника в модель диаграммы" },
  { id: "link-controller", file: "src/controllers/dataLinks/chartDataLinksController.ts", symbol: "ChartDataLinksController", role: "Операции менеджера привязок" },
  { id: "link-path", file: "src/controllers/dataLinks/SpreadsheetLinkController.ts", symbol: "SpreadsheetLinkController", role: "Создание и смена источника" },
  { id: "link-service", file: "src/services/spreadsheetLinkService.ts", symbol: "SpreadsheetLinkService", role: "Координация ссылок таблицы" },
  { id: "xlsx", file: "src/controllers/dataLinks/XLSXController.ts", symbol: "XLSXController", role: "Чтение локальных XLSX" },
  { id: "spreadsheet-values", file: "src/utils/spreadsheetUtils.ts", symbol: "getCellValueWithFormat", role: "Значения, формулы и форматы ячеек" },
  { id: "labels", file: "src/services/label/labelFormatService.ts", symbol: "LabelFormatService", role: "Числовые и текстовые форматы подписей" },
  { id: "label-layout", file: "src/chartjs/chartjs-plugin-datalabels/src/layout/labelsCollisionScope.ts", symbol: "LabelsCollisionScope", role: "Коллизии и размещение подписей" },
  { id: "scales", file: "src/chartjs/utils/scaleUtils.ts", symbol: "getScale", role: "Ориентация и геометрия шкал" },
  { id: "category-scale-layout", file: "src/chartjs/scales/customCategoryScale.ts", symbol: "CustomCategoryScale", role: "Перенос category labels по доступной ширине, числу ticks и углу" },
  { id: "scale-rotation-layout", file: "src/chartjs/scales/scaleRotationPatch.js", symbol: "_computeLabelItemsToFixRotation", role: "Геометрия, rotation и bounds подписей оси" },
  { id: "tick-skip", file: "src/controllers/chart/base/chartJSChartControllerBase.ts", symbol: "index % this.options.ticks.skip", role: "Детерминированный ручной skip без autoSkip" },
  { id: "scale-break", file: "src/controllers/annotations/scaleBreaksController.ts", symbol: "scaleBreaksController", role: "Разрыв шкалы" },
  { id: "annotations", file: "src/services/annotationsService.ts", symbol: "AnnotationsService", role: "Аннотации и их зависимости" },
  { id: "model", file: "src/chartsData/base/chartDataBase.ts", symbol: "ChartDataBase", role: "Resolve, restore и связанные диапазоны" },
  { id: "serializer", file: "src/chartsData/serializers/barChartDataSerializer.ts", symbol: "BarChartDataSerializer", role: "Сериализация модели Гистограммы" },
  { id: "export", file: "src/controllers/chart/base/chartJSChartControllerBase.ts", symbol: "exportWithWatermark", role: "Экспорт изображения и watermark" },
  { id: "license", file: "src/r7-specific/userInfo.ts", symbol: "isAbleToUsePlugin", role: "Валидность роли и срока лицензии" },
  { id: "license-storage", file: "src/r7-specific/services/loginServiceBase.ts", symbol: "setSavedUserInfo", role: "Сохранение userInfo, credentials и типа авторизации между сессиями" },
  { id: "license-key-login", file: "src/r7-specific/services/serverKeyLoginService.ts", symbol: "getUserInfo", role: "Активация ключом и восстановление сохранённой ENTERPRISE-роли" },
  { id: "license-demo-login", file: "src/r7-specific/services/demoLoginService.ts", symbol: "getUserInfo", role: "Выбор key/token login и fallback в FREE при отсутствии сохранённой лицензии" }
];

export const BAR_TEST_CLAIMS: BarTestClaim[] = [
  { id: "regression-deck", testPath: "tests/r7-desktop/bar-regression-smoke.spec.ts", marker: "многослайдовый bar regression deck", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "creation-cancel", testPath: "tests/r7-desktop/bar-regression-smoke.spec.ts", marker: "bar.creation.right-cancel", criteria: ["negative"], verification: "verified" },
  { id: "stack-runtime", testPath: "tests/r7-desktop/bar-stack-algorithm-rules.spec.ts", marker: "bar.algorithm.system-stack", criteria: ["decision", "runtime"], verification: "verified" },
  { id: "hidden-rows-columns", testPath: "tests/r7-desktop/bar-stack-algorithm-rules.spec.ts", marker: "bar.algorithm.hidden-row-restore", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "label-collision", testPath: "tests/r7-desktop/bar-label-collision.spec.ts", marker: "bar.labels.collision-runtime", criteria: ["runtime", "negative", "restart"], verification: "verified" },
  { id: "data-transitions", testPath: "tests/r7-desktop/bar-data-persistence-transitions.spec.ts", marker: "property-переходы", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "lifecycle", testPath: "tests/r7-desktop/bar-lifecycle.spec.ts", marker: "undo/redo", criteria: ["runtime", "persistence"], verification: "verified" },
  { id: "crash-recovery", testPath: "tests/r7-desktop/bar-crash-recovery.spec.ts", marker: "восстановление после аварийного", criteria: ["runtime", "restart", "negative"], verification: "verified" },
  { id: "crash-persistence", testPath: "tests/r7-desktop/bar-crash-recovery.spec.ts", marker: "saved-state-restored", criteria: ["persistence"], verification: "verified" },
  { id: "axes", testPath: "tests/r7-desktop/bar-axes-smoke.spec.ts", marker: "четыре сценария осей", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "legend", testPath: "tests/r7-desktop/bar-legend-smoke.spec.ts", marker: "легенду и таблицу данных", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "annotations", testPath: "tests/r7-desktop/bar-annotations-smoke.spec.ts", marker: "три сценария аннотаций", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "scale-break-decision", testPath: "tests/r7-desktop/bar-scale-break-decision.spec.ts", marker: "bar.annotations.scale-break-decision", criteria: ["decision", "runtime", "negative", "persistence"], verification: "verified" },
  { id: "links", testPath: "tests/r7-desktop/bar-data-links-smoke.spec.ts", marker: "два сценария data links", criteria: ["decision", "runtime", "persistence", "negative"], verification: "verified" },
  { id: "opened-r7-workbook", testPath: "tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts", marker: "уже открытой таблицы Р-7", criteria: ["decision", "runtime", "negative"], verification: "verified" },
  { id: "opened-microsoft-excel", testPath: "tests/r7-desktop/bar-opened-microsoft-excel-workbook-link.spec.ts", marker: "открытой книги Microsoft Excel", criteria: ["runtime", "persistence", "restart"], verification: "verified" },
  { id: "xlsx-formats", testPath: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts", marker: "числовые форматы реальной XLSX", criteria: ["decision", "runtime", "persistence", "restart"], verification: "verified" },
  { id: "missing-source-restart", testPath: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts", marker: "processRestartChecked: true", criteria: ["restart"], verification: "verified" },
  { id: "xlsx-matrix", testPath: "tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts", marker: "матрицу форматов Excel", criteria: ["decision", "runtime", "persistence", "restart"], verification: "verified" },
  { id: "xlsx-boundaries", testPath: "tests/r7-desktop/bar-xlsx-number-format-boundaries.spec.ts", marker: "граничные Excel formats", criteria: ["decision", "runtime", "persistence", "restart", "negative"], verification: "verified" },
  { id: "xlsx-conditional", testPath: "tests/r7-desktop/bar-xlsx-conditional-formatting.spec.ts", marker: "conditional formatting не применён", criteria: ["decision", "runtime", "persistence", "restart"], verification: "known-failure" },
  { id: "formulas", testPath: "tests/r7-desktop/bar-formulas-regression.spec.ts", marker: "формулы вычисляются и сохраняются", criteria: ["decision", "runtime", "persistence", "negative"], verification: "verified" },
  { id: "formula-hint", testPath: "tests/r7-desktop/bar-formulas-regression.spec.ts", marker: "hintProbe:", criteria: ["decision", "runtime"], verification: "human-review-required" },
  { id: "invalid-formula-persistence", testPath: "tests/r7-desktop/bar-formulas-regression.spec.ts", marker: "invalid-formula-not-persisted", criteria: ["negative", "persistence", "restart"], verification: "known-failure" },
  { id: "formula-result-visual", testPath: "tests/r7-desktop/bar-formulas-regression.spec.ts", marker: "formula-result-display-stale", criteria: ["decision", "runtime", "persistence", "restart", "visual"], verification: "known-failure" },
  { id: "empty-range-selection", testPath: "tests/r7-desktop/bar-xlsx-number-formats.spec.ts", marker: "toBe(\"Z999:Z1000\")", criteria: ["runtime", "negative"], verification: "verified" },
  { id: "xlsx-integer-format-persistence", testPath: "src/scenarios/bar/number-format-traceability.ts", marker: "caseId: 'integer'", criteria: ["persistence", "restart"], verification: "verified" },
  { id: "xlsx-decimal-format-persistence-defect", testPath: "src/scenarios/bar/number-format-traceability.ts", marker: "caseId: 'decimal-2'", criteria: ["persistence", "restart"], verification: "known-failure" },
  { id: "xlsx-percent-raw-value", testPath: "src/scenarios/bar/number-format-traceability.ts", marker: "value: 0.12345", criteria: ["runtime", "persistence", "restart"], verification: "known-failure" },
  { id: "xlsx-color-hash-decision", testPath: "tests/r7-desktop/bar-xlsx-color-hash.spec.ts", marker: "bar.links.color-hash-update", criteria: ["decision"], verification: "verified" },
  { id: "xlsx-color-hash-runtime", testPath: "tests/r7-desktop/bar-xlsx-color-hash.spec.ts", marker: "color-only-background-not-applied", criteria: ["runtime"], verification: "known-failure" },
  { id: "xlsx-color-hash-persistence", testPath: "tests/r7-desktop/bar-xlsx-color-hash.spec.ts", marker: "persistedCells", criteria: ["persistence", "restart"], verification: "verified" },
  { id: "xlsx-formulas", testPath: "tests/r7-desktop/bar-xlsx-formulas.spec.ts", marker: "формулы из XLSX импортируются", criteria: ["decision", "runtime", "persistence"], verification: "verified" },
  { id: "xlsx-unsupported-formula", testPath: "tests/r7-desktop/bar-xlsx-formulas.spec.ts", marker: "unsupported formula должна быть cached-значением", criteria: ["negative"], verification: "verified" },
  { id: "rounding-percent", testPath: "tests/r7-desktop/bar-rounded-percent-regression.spec.ts", marker: "0–100 преобразуются с учётом геометрии", criteria: ["decision", "runtime", "persistence", "visual"], verification: "verified" },
  { id: "rounding-migration-runtime", testPath: "tests/r7-desktop/bar-rounded-percent-regression.spec.ts", marker: "старая диаграмма визуально не меняется после миграции", criteria: ["runtime", "visual"], verification: "verified" },
  { id: "rounding-migration-persistence", testPath: "tests/r7-desktop/bar-rounded-percent-regression.spec.ts", marker: "OLE-модель должна мигрировать в v16", criteria: ["persistence", "migration"], verification: "known-failure" },
  { id: "rounding-selection", testPath: "tests/r7-desktop/bar-rounded-selection-regression.spec.ts", marker: "все, один и несколько столбцов", criteria: ["decision", "runtime", "persistence", "visual"], verification: "verified" },
  { id: "visual-canonical", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual canonical FREE/ENTERPRISE", criteria: ["visual", "runtime", "restart"], verification: "verified" },
  { id: "visual-data-boundaries", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual boundaries FREE/ENTERPRISE", criteria: ["visual", "runtime", "negative", "restart"], verification: "verified" },
  { id: "visual-axes-legend-table", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual axes legend table FREE/ENTERPRISE", criteria: ["visual", "runtime", "restart"], verification: "verified" },
  { id: "visual-enterprise-canonical-runtime", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual canonical FREE/ENTERPRISE", criteria: ["runtime", "restart", "role"], verification: "verified" },
  { id: "visual-enterprise-canonical", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual canonical FREE/ENTERPRISE", criteria: ["visual"], verification: "verified" },
  { id: "visual-enterprise-data-boundaries-runtime", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual boundaries FREE/ENTERPRISE", criteria: ["runtime", "negative", "restart", "role"], verification: "verified" },
  { id: "visual-enterprise-data-boundaries", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual boundaries FREE/ENTERPRISE", criteria: ["visual"], verification: "verified" },
  { id: "visual-enterprise-axes-legend-table-runtime", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual axes legend table FREE/ENTERPRISE", criteria: ["runtime", "restart", "role"], verification: "verified" },
  { id: "visual-enterprise-axes-legend-table", testPath: "tests/r7-desktop/bar-visual-baseline.spec.ts", marker: "claim: visual axes legend table FREE/ENTERPRISE", criteria: ["visual"], verification: "verified" },
  { id: "fill", testPath: "tests/r7-desktop/bar-fill-persistence-regression.spec.ts", marker: "пользовательская заливка сохраняется", criteria: ["runtime", "persistence", "restart", "visual"], verification: "verified" },
  { id: "license-transition", testPath: "tests/r7-desktop/bar-license-transitions.spec.ts", marker: "FREE → ENTERPRISE → FREE", criteria: ["runtime", "persistence", "role", "visual"], verification: "verified" },
  { id: "license-deactivation", testPath: "tests/r7-desktop/bar-license-deactivation.spec.ts", marker: "ENTERPRISE → FREE", criteria: ["runtime", "restart", "role", "visual"], verification: "verified" },
  { id: "license-deactivation-negative", testPath: "tests/r7-desktop/bar-license-deactivation.spec.ts", marker: "deactivate", criteria: ["negative"], verification: "verified" },
  { id: "close-without-save", testPath: "tests/r7-desktop/bar-regression-smoke.spec.ts", marker: "closeWithoutSaveChecked: true", criteria: ["negative"], verification: "verified" },
  { id: "enterprise", testPath: "tests/r7-desktop/bar-enterprise.spec.ts", marker: "ENTERPRISE без watermark", criteria: ["runtime", "role", "visual"], verification: "verified" },
  { id: "license-normalization", testPath: "tests/unit/r7/slider-diagram-driver.spec.ts", marker: "нормализует raw Business в роль ENTERPRISE", criteria: ["decision"], verification: "verified" },
  { id: "license-expiry-contract", testPath: "tests/unit/scenarios/license-expiry-contract.spec.ts", marker: "границы срока для ENTERPRISE и FREE", criteria: ["decision", "negative", "role"], verification: "verified" },
  { id: "license-expiry-runtime", testPath: "tests/r7-desktop/bar-license-expiry.spec.ts", marker: "claim: authentic license expiry runtime/restart", criteria: ["runtime", "restart"], verification: "verified" },
  { id: "license-activation-persistence", testPath: "tests/r7-desktop/bar-license-session-activation.spec.ts", marker: "claim: accepted ENTERPRISE persists through process restart", criteria: ["runtime", "persistence", "restart", "role"], verification: "verified" },
  { id: "license-invalid-key-rejection", testPath: "tests/r7-desktop/bar-license-invalid-key.spec.ts", marker: "claim: invalid key rejection remains FREE through process restart", criteria: ["decision", "runtime", "negative", "persistence", "restart", "role"], verification: "verified" },
  { id: "axis-label-layout", testPath: "tests/r7-desktop/bar-axis-label-layout.spec.ts", marker: "bar.axes.label-layout", criteria: ["decision", "runtime", "visual", "restart"], verification: "verified" },
  { id: "fill-pixel-oracle", testPath: "tests/r7-desktop/bar-fill-pixel-oracle.spec.ts", marker: "bar.columns.fill-pixel-oracle", criteria: ["decision", "runtime", "visual", "restart"], verification: "verified" }
];

const E = (id: string): SourceEvidence => {
  const item = BAR_SOURCE_SCOPE.find(candidate => candidate.id === id);
  if (!item) throw new Error(`Unknown source scope item: ${id}`);
  return { file: item.file, symbol: item.symbol };
};

function rule(
  id: string,
  family: string,
  behavior: string,
  sources: string[],
  claims: string[],
  options: Partial<Pick<BarAlgorithmRule, "inputClasses" | "expectedResult" | "expectedBasis" | "requiredCriteria" | "requiredOracles" | "roles">> = {}
): BarAlgorithmRule {
  return {
    id,
    family,
    behavior,
    inputClasses: options.inputClasses ?? ["обычное значение", "граничное значение", "недопустимое/пустое значение"],
    expectedResult: options.expectedResult ?? `Наблюдаемое состояние соответствует правилу «${behavior}» и сохраняется в применимых переходах.`,
    expectedBasis: options.expectedBasis ?? "source-characterization",
    requiredCriteria: options.requiredCriteria ?? ["decision", "runtime", "persistence"],
    requiredOracles: options.requiredOracles ?? ["runtime-readback", "serialized-model"],
    roles: options.roles ?? ["FREE", "ENTERPRISE"],
    sourceEvidence: sources.map(E),
    testClaims: claims
  };
}

export const BAR_ALGORITHM_RULES: BarAlgorithmRule[] = [
  rule("BAR-A001", "creation", "направление задаёт indexAxis и порядок шкалы", ["scales", "controller"], ["regression-deck"]),
  rule("BAR-A002", "creation", "параметры rounded, gradient, axes и theme переходят из диалога в модель", ["controller", "model"], ["regression-deck"]),
  rule("BAR-A003", "creation", "отмена создания не добавляет OLE", ["controller"], ["regression-deck", "creation-cancel"], { requiredCriteria: ["runtime", "negative"], requiredOracles: ["slide-shape-count"] }),
  rule("BAR-A004", "creation", "повторное открытие восстанавливает параметры создания", ["serializer", "model"], ["regression-deck"], { requiredCriteria: ["runtime", "persistence"] }),

  rule("BAR-A010", "data", "числовые positive, negative и zero классифицируются отдельно", ["stack-geometry", "data-pipeline"], ["data-transitions", "regression-deck"]),
  rule("BAR-A011", "data", "пустые и нечисловые ячейки не образуют числовой сегмент", ["stack-geometry", "spreadsheet-values"], ["regression-deck", "xlsx-boundaries"], { requiredCriteria: ["decision", "runtime", "negative"] }),
  rule("BAR-A013", "data", "в стандартной раскладке добавление и удаление строк изменяет серии без потери связи с исходной строкой", ["sheet", "data-pipeline"], ["data-transitions"]),
  rule("BAR-A014", "data", "в стандартной раскладке добавление и удаление столбцов изменяет категории без потери связи с исходной ячейкой", ["sheet", "data-pipeline"], ["data-transitions"]),
  rule("BAR-A015", "data", "transpose table и transpose chart являются независимыми переходами", ["sheet", "model"], ["data-transitions"]),
  rule("BAR-A016", "data", "total row включается и исключается из расчёта по контексту", ["sheet", "data-pipeline"], ["data-transitions"]),
  rule("BAR-A017", "data", "скрытые строки и столбцы исключаются из отображаемых datasets", ["hidden-data", "data-pipeline"], ["hidden-rows-columns"], { requiredCriteria: ["decision", "runtime", "persistence"] }),

  rule("BAR-A020", "stack", "stack bottom/top вычисляются из упорядоченных частей", ["stack-ranges"], ["regression-deck"]),
  rule("BAR-A021", "stack", "положительные, нулевые и отрицательные части имеют определённый порядок", ["stack-order"], ["regression-deck"]),
  rule("BAR-A022", "stack", "system stack bar используется как служебная геометрия, а не пользовательская серия", ["stack-ranges", "data-pipeline"], ["stack-runtime"], { requiredCriteria: ["decision", "runtime"] }),
  rule("BAR-A023", "stack", "manual axis bounds обрезают stackData на границах шкалы", ["data-pipeline", "scales"], ["axes"], { inputClasses: ["auto", "min внутри стека", "max внутри стека", "оба ограничения"] }),
  rule("BAR-A024", "stack", "сортировка сегментов сохраняет связь с исходными ячейками", ["sorting", "data-pipeline"], ["regression-deck"]),
  rule("BAR-A025", "stack", "сортировка столбцов меняет порядок категорий, но не значения", ["sorting", "data-pipeline"], ["regression-deck"]),

  rule("BAR-A030", "rounding", "target None отключает применимые скруглённые углы", ["rounding-utils"], ["rounding-percent"], { expectedBasis: "accepted-product-rule", requiredOracles: ["Element/Stack/Edge mask", "canvas-shape"] }),
  rule("BAR-A031", "rounding", "target Element скругляет каждый выбранный сегмент", ["rounding-utils", "menu"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["Element/Stack/Edge mask", "canvas-shape"] }),
  rule("BAR-A032", "rounding", "target Stack ограничивает углы внешними краями стека", ["rounding-utils"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["Element/Stack/Edge mask", "canvas-shape"] }),
  rule("BAR-A033", "rounding", "target Edge учитывает первую/последнюю категорию и направление", ["rounding-utils", "scales"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["Element/Stack/Edge mask", "canvas-shape"] }),
  rule("BAR-A034", "rounding", "горизонтальная и вертикальная ориентации меняют маску углов", ["rounding-utils", "scales"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["corner-mask", "canvas-shape"] }),
  rule("BAR-A035", "rounding", "reversePixels меняет верхний и нижний применимый край", ["rounding-utils", "scales"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["corner-mask", "canvas-shape"] }),
  rule("BAR-A036", "rounding", "0–100% преобразуются в пиксели с учётом геометрии сегмента", ["rounding-utils", "menu"], ["rounding-percent"], { expectedBasis: "accepted-product-rule", inputClasses: ["0", "между 0 и пределом", "40", "100", "узкий/низкий сегмент"], requiredOracles: ["geometry-derived expected radius", "canvas-shape"] }),
  rule("BAR-A037", "rounding", "при выборе всех столбцов общий максимум равен минимальному геометрическому пределу", ["rounding-utils", "menu"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["selection geometry limits", "canvas-shape"] }),
  rule("BAR-A038", "rounding", "при частичном выборе максимум равен максимальному пределу выбранных столбцов", ["rounding-utils", "menu"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredOracles: ["selection geometry limits", "canvas-shape"] }),
  rule("BAR-A039", "rounding", "индивидуальное скругление столбцов сохраняет разные значения", ["rounding-utils", "serializer"], ["rounding-selection"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime", "persistence", "visual"] }),
  rule("BAR-A040", "rounding", "верхний сегмент независимо влияет на доступный радиус", ["rounding-utils"], ["rounding-percent"], { expectedBasis: "accepted-product-rule", inputClasses: ["меняется только верхний сегмент", "нижние и total фиксированы"], requiredOracles: ["geometry-derived expected radius", "canvas-shape"] }),
  rule("BAR-A041", "rounding", "изменение нижних сегментов при фиксированном верхнем отличает stack и element geometry", ["rounding-utils"], ["rounding-percent"], { expectedBasis: "accepted-product-rule", inputClasses: ["верхний фиксирован", "нижние варьируются", "total варьируется"] }),
  rule("BAR-A042", "rounding", "legacy pixel value мигрирует в процент без изменения изображения", ["rounding-utils", "serializer", "model"], ["rounding-percent", "rounding-migration-runtime", "rounding-migration-persistence"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime", "migration", "visual", "persistence"] }),

  rule("BAR-A050", "columns", "theme/custom/transparent fill разрешаются по selection context", ["menu", "datasets"], ["regression-deck", "fill"]),
  rule("BAR-A051", "columns", "gradient bounds вычисляются из index/value scales для вертикальной и горизонтальной ориентации", ["gradient-utils", "gradient-canvas", "scales"], ["regression-deck", "fill-pixel-oracle"], { inputClasses: ["vertical + 0°", "horizontal + 90°", "до save", "после restart"], requiredCriteria: ["decision", "runtime", "visual"], requiredOracles: ["directional pixel distance", "cross-axis invariance", "serialized fill"] }),
  rule("BAR-A052", "columns", "diagonallyUp/diagonallyDown pattern обрабатывается как повторяемая штриховка отдельно от linear gradient", ["gradient-utils", "pattern-canvas", "datasets"], ["regression-deck", "fill-pixel-oracle"], { inputClasses: ["diagonallyUp", "diagonallyDown", "vertical", "horizontal", "до save", "после restart"], requiredCriteria: ["decision", "runtime", "visual"], requiredOracles: ["periodic pixel similarity", "pixel transitions", "serialized pattern"] }),
  rule("BAR-A053", "columns", "border применяет цвет, толщину и стиль с fallback темы", ["border-utils", "datasets"], ["regression-deck"]),
  rule("BAR-A054", "columns", "shadow разрешается по типу и selection", ["stack-geometry", "menu"], ["regression-deck"]),
  rule("BAR-A055", "columns", "условные цвета ячеек импортируются и сохраняют приоритет data pipeline после restart", ["data-pipeline", "datasets"], ["xlsx-conditional"], { expectedBasis: "external-format-contract", requiredCriteria: ["decision", "runtime", "persistence", "restart"] }),
  rule("BAR-A056", "columns", "bar width меняет геометрию, не значения", ["menu", "controller"], ["regression-deck"], { requiredOracles: ["model-readback", "canvas-shape"] }),

  rule("BAR-A060", "labels", "segment и total labels выбираются по положению в стеке", ["data-pipeline", "labels"], ["regression-deck"]),
  rule("BAR-A061", "labels", "формат number/currency/percent следует шаблону и precision", ["labels", "datasets"], ["regression-deck", "xlsx-formats"], { expectedBasis: "external-format-contract", requiredOracles: ["data-editor cell result", "formula-bar/formatted readback"] }),
  rule("BAR-A062", "labels", "multiplier, negative style, separator и postfix образуют итоговый текст", ["labels"], ["regression-deck"]),
  rule("BAR-A063", "labels", "ручное перемещение и reset восстанавливают вычисляемое положение", ["label-layout", "controller"], ["regression-deck"]),
  rule("BAR-A064", "labels", "коллизии подписей разрешаются без перекрытия или потери данных", ["label-layout"], ["visual-data-boundaries", "label-collision"], { requiredCriteria: ["runtime", "visual", "negative"], requiredOracles: ["approved pixel baseline", "label bounding boxes"] }),
  rule("BAR-A065", "labels", "скрытие и восстановление групп не удаляет исходные значения", ["menu", "data-pipeline"], ["regression-deck"]),

  rule("BAR-A070", "axes", "category/value visibility и opposite меняют только представление шкалы", ["scales", "controller"], ["axes"]),
  rule("BAR-A071", "axes", "manual min/max/step применяются к value scale и обратимы к auto", ["scales", "controller"], ["axes"]),
  rule("BAR-A072", "axes", "перенос и геометрия category labels зависят от доступного места и rotation, а ручной skip показывает детерминированное подмножество", ["category-scale-layout", "scale-rotation-layout", "tick-skip", "controller"], ["axes", "axis-label-layout"], { inputClasses: ["широкое место", "узкое место", "rotation 0", "rotation 45", "skip 1", "skip 2"], requiredCriteria: ["decision", "runtime", "visual"], requiredOracles: ["видимый текст", "canvas bounds", "polygon intersection"] }),
  rule("BAR-A073", "axes", "horizontal/vertical grid независимы и сохраняются", ["scales", "controller"], ["axes"]),
  rule("BAR-A074", "axes", "scale break создаётся только для валидного диапазона", ["scale-break", "scales"], ["annotations", "scale-break-decision"], { requiredCriteria: ["decision", "runtime", "negative", "persistence"] }),

  rule("BAR-A080", "legend", "visibility, position, align и font сохраняются", ["controller", "menu"], ["legend"]),
  rule("BAR-A081", "legend", "удаление и восстановление item меняет visibility, не данные", ["menu", "data-pipeline"], ["legend"]),
  rule("BAR-A082", "legend", "external legend сохраняет зависимости от chart и series", ["controller", "model"], ["legend"]),
  rule("BAR-A083", "legend", "data table отражает текущие серии и форматы", ["controller", "labels"], ["legend"]),

  rule("BAR-A090", "annotations", "diff arrows разрешают горизонтальную и вертикальную геометрию", ["annotations", "controller"], ["annotations"]),
  rule("BAR-A091", "annotations", "level/vertical/trend lines привязаны к шкалам и данным", ["annotations", "scales"], ["annotations"]),
  rule("BAR-A092", "annotations", "gap и connector вычисляются из выбранных элементов", ["annotations", "controller"], ["annotations"]),
  rule("BAR-A093", "annotations", "edit/move/style сохраняют идентичность аннотации", ["annotations", "model"], ["annotations"]),
  rule("BAR-A094", "annotations", "delete через menu/key и undo/redo восстанавливает сериализуемое состояние", ["annotations", "model"], ["annotations", "lifecycle"]),

  rule("BAR-A100", "links", "локальный XLSX создаёт link и импортирует выбранный range", ["xlsx", "link-controller", "link-path"], ["links", "xlsx-formats"], { expectedBasis: "external-format-contract" }),
  rule("BAR-A101", "links", "открытая таблица Р-7 является отдельным входным каналом", ["link-path", "link-service"], ["opened-r7-workbook"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime", "negative"] }),
  rule("BAR-A147", "links", "открытая книга Microsoft Excel передаёт выбранный диапазон и формат ячеек", ["link-path", "link-service", "spreadsheet-values", "serializer"], ["opened-microsoft-excel"], { expectedBasis: "external-format-contract", inputClasses: ["открытая Microsoft Excel-книга", "General", "#,##0.00", "A1:D4", "OLE reopen", "process restart"], requiredCriteria: ["runtime", "persistence", "restart"], requiredOracles: ["выбранный диапазон Excel", "data editor value/display/format", "persisted data link"] }),
  rule("BAR-A102", "links", "update сравнивает hash значений и форматов", ["link-hash", "link-update", "link-controller"], ["links"]),
  rule("BAR-A103", "links", "смена пути сохраняет диапазон либо откатывается при ошибке", ["link-path", "link-controller"], ["links"], { requiredCriteria: ["decision", "runtime", "persistence", "negative"] }),
  rule("BAR-A104", "links", "missing file/sheet/corrupted source получают приоритетный status и допускают recovery", ["link-rules", "link-controller"], ["links", "missing-source-restart"], { requiredCriteria: ["decision", "runtime", "negative", "persistence", "restart"] }),
  rule("BAR-A105", "links", "break удаляет зависимость, restore создаёт новую проверяемую связь", ["link-controller", "model"], ["links"]),
  rule("BAR-A106", "links", "числовые форматы Excel видны в редакторе данных после restart", ["xlsx", "spreadsheet-values", "datasets"], ["xlsx-formats", "xlsx-matrix", "xlsx-boundaries"], { expectedBasis: "external-format-contract", requiredCriteria: ["decision", "runtime", "persistence", "restart", "negative"], requiredOracles: ["cell result", "format metadata", "formula bar"] }),
  rule("BAR-A107", "links", "формула показывается результатом в ячейке и выражением в formula bar", ["spreadsheet-values", "sheet"], ["formulas", "xlsx-formulas"], { expectedBasis: "accepted-product-rule", requiredOracles: ["cell result", "selected-cell formula bar"] }),
  rule("BAR-A108", "links", "поддерживаемая импортированная формула сохраняется как формула", ["xlsx", "spreadsheet-values", "serializer"], ["xlsx-formulas"], { expectedBasis: "accepted-product-rule" }),
  rule("BAR-A109", "links", "неподдерживаемая импортированная формула заменяется вычисленным значением", ["xlsx", "spreadsheet-values"], ["xlsx-formulas", "xlsx-unsupported-formula"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime", "negative", "persistence"] }),
  rule("BAR-A110", "links", "ручная неизвестная формула отображает #NAME? до сохранения", ["spreadsheet-values", "sheet"], ["formulas"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime", "negative"] }),
  rule("BAR-A111", "links", "пустой выбранный диапазон сохраняется и допускает восстановление непустого", ["link-rules", "link-update", "link-controller"], ["empty-range-selection"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["runtime", "negative"], requiredOracles: ["выбранный пустой диапазон в привязке", "восстановленные значения непустого диапазона"] }),
  rule("BAR-A112", "links", "при вводе поддерживаемой функции видна подсказка с описанием и аргументами", ["sheet"], ["formula-hint"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime"], requiredOracles: ["visible function suggestion", "function name and arguments"] }),
  rule("BAR-A113", "links", "ручная неизвестная формула сохраняет исходное выражение после reopen и restart", ["spreadsheet-values", "sheet", "serializer"], ["invalid-formula-persistence"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["negative", "persistence", "restart"], requiredOracles: ["selected-cell formula bar", "cell error result"] }),
  rule("BAR-A114", "links", "integer Excel format #,##0 сохраняется после reopen и restart", ["xlsx", "spreadsheet-values", "serializer"], ["xlsx-integer-format-persistence"], { expectedBasis: "external-format-contract", inputClasses: ["#,##0", "OLE reopen", "process restart"], requiredCriteria: ["persistence", "restart"], requiredOracles: ["data editor display", "format metadata", "OOXML model"] }),
  rule("BAR-A115", "links", "импорт процента применяет утверждённый контракт точности raw value", ["xlsx", "spreadsheet-values"], ["xlsx-percent-raw-value"], { expectedBasis: "source-characterization", inputClasses: ["0.12345 + 0.00%", "OLE reopen", "process restart"], requiredCriteria: ["runtime", "persistence", "restart"], requiredOracles: ["product-owner precision decision", "source XLSX raw value", "data editor raw value", "formula bar"] }),
  rule("BAR-A116", "links", "изменение фона ячейки входит в hash и инициирует update привязки", ["link-hash", "link-update", "link-controller"], ["xlsx-color-hash-decision", "xlsx-color-hash-runtime", "xlsx-color-hash-persistence"], { expectedBasis: "user-visible-invariant", inputClasses: ["без изменений", "те же значения + новый фон", "тот же фон + новые значения", "save + restart"], requiredCriteria: ["decision", "runtime", "persistence", "restart"], requiredOracles: ["link update decision", "data editor cell backgrounds", "persisted link hash"] }),
  rule("BAR-A117", "links", "decimal Excel format #,##0.00 сохраняется после reopen и restart", ["xlsx", "spreadsheet-values", "serializer"], ["xlsx-decimal-format-persistence-defect"], { expectedBasis: "external-format-contract", inputClasses: ["#,##0.00", "OLE reopen", "process restart"], requiredCriteria: ["persistence", "restart"], requiredOracles: ["data editor display", "format metadata", "OOXML model"] }),

  rule("BAR-A120", "workflow", "save сериализует модель, reopen выполняет restore/resolve", ["serializer", "model"], ["regression-deck", "lifecycle"]),
  rule("BAR-A121", "workflow", "close without save не переносит неподтверждённое изменение", ["model", "controller"], ["regression-deck", "close-without-save"], { requiredCriteria: ["runtime", "negative", "persistence"] }),
  rule("BAR-A122", "workflow", "undo/redo восстанавливает наблюдаемое состояние и таблицу", ["model", "sheet", "controller"], ["lifecycle", "data-transitions"]),
  rule("BAR-A123", "workflow", "аварийное завершение процесса не выдаёт неподтверждённое состояние за сохранённое", ["serializer", "model"], ["crash-recovery", "crash-persistence"], { requiredCriteria: ["runtime", "restart", "negative", "persistence"] }),
  rule("BAR-A124", "workflow", "legacy rounding мигрирует без visual drift", ["serializer", "model", "stack-geometry"], ["rounding-percent", "rounding-migration-runtime", "rounding-migration-persistence"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["migration", "runtime", "persistence", "visual"] }),

  rule("BAR-A130", "license", "FREE экспорт содержит watermark", ["export", "license"], ["enterprise", "license-transition"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["runtime", "role", "visual", "persistence"], requiredOracles: ["exported image", "OOXML preview"] }),
  rule("BAR-A131", "license", "BUSINESS нормализуется в ENTERPRISE", ["license"], ["enterprise", "license-normalization"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["decision", "runtime", "role"] }),
  rule("BAR-A132", "license", "ENTERPRISE экспорт не содержит FREE watermark", ["export", "license"], ["enterprise", "license-deactivation"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["runtime", "role", "visual", "restart"] }),
  rule("BAR-A133", "license", "деактивация переводит ENTERPRISE в FREE в открытой и новой сессии", ["license", "export"], ["license-transition", "license-deactivation", "license-deactivation-negative"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["runtime", "role", "visual", "restart", "negative"] }),
  rule("BAR-A134", "license", "истёкшая лицензия запрещает ENTERPRISE состояние", ["license"], ["license-expiry-contract", "license-expiry-runtime"], { expectedBasis: "accepted-product-rule", inputClasses: ["валидная дата", "сегодня", "истекла", "невалидная дата"], requiredCriteria: ["decision", "runtime", "role", "negative", "restart"] }),
  rule("BAR-A135", "license", "успешно активированная однодневная ENTERPRISE-лицензия сохраняется после полного перезапуска Р-7 до истечения срока", ["license", "license-storage", "license-key-login", "license-demo-login"], ["license-activation-persistence"], { expectedBasis: "accepted-product-rule", inputClasses: ["доказанный FREE до активации", "ENTERPRISE сразу после успешной активации", "полный restart в тот же день"], requiredCriteria: ["runtime", "persistence", "restart", "role"], requiredOracles: ["visible FREE precondition", "visible account role", "watermark policy", "new process restart", "same-day validity"] }),
  rule("BAR-A136", "license", "отклонённый невалидный ключ не создаёт частичное ENTERPRISE-состояние и после полного перезапуска сохраняет FREE", ["license", "license-storage", "license-key-login", "license-demo-login"], ["license-invalid-key-rejection"], { expectedBasis: "user-visible-invariant", inputClasses: ["FREE до ввода", "невалидный ключ", "отказ сервера", "полный restart"], requiredCriteria: ["decision", "runtime", "negative", "persistence", "restart", "role"], requiredOracles: ["visible rejection", "visible FREE role", "FREE watermark policy", "new process restart"] }),

  rule("BAR-A140", "visual", "каноническая FREE диаграмма совпадает с утверждённым pixel baseline", ["controller", "export"], ["visual-canonical"], { expectedBasis: "user-visible-invariant", requiredCriteria: ["runtime", "visual", "restart"], requiredOracles: ["human-reviewed PNG baseline", "pixel diff"] }),
  rule("BAR-A141", "visual", "negative/zero/long labels не обрезаются и не перекрываются", ["label-layout", "controller"], ["visual-data-boundaries", "label-collision"], { expectedBasis: "user-visible-invariant", requiredCriteria: ["runtime", "visual", "negative", "restart"], requiredOracles: ["human-reviewed PNG baseline", "pixel diff"] }),
  rule("BAR-A142", "visual", "axes/legend/table composition стабильна после restart", ["controller", "scales", "labels"], ["visual-axes-legend-table"], { expectedBasis: "user-visible-invariant", requiredCriteria: ["runtime", "visual", "restart"], requiredOracles: ["human-reviewed PNG baseline", "pixel diff"] }),
  rule("BAR-A143", "visual", "каноническая ENTERPRISE диаграмма совпадает с утверждённым pixel baseline без FREE watermark", ["controller", "export", "license"], ["visual-enterprise-canonical-runtime", "visual-enterprise-canonical"], { expectedBasis: "accepted-product-rule", requiredCriteria: ["runtime", "visual", "restart", "role"], requiredOracles: ["human-reviewed PNG baseline", "pixel diff", "watermark policy"] }),
  rule("BAR-A144", "visual", "ENTERPRISE negative/zero/long labels сохраняют пользовательскую геометрию после restart", ["label-layout", "controller", "license"], ["visual-enterprise-data-boundaries-runtime", "visual-enterprise-data-boundaries"], { expectedBasis: "user-visible-invariant", requiredCriteria: ["runtime", "visual", "negative", "restart", "role"], requiredOracles: ["human-reviewed PNG baseline", "pixel diff", "label bounding boxes"] }),
  rule("BAR-A145", "visual", "ENTERPRISE axes/legend/table composition стабильна после restart", ["controller", "scales", "labels", "license"], ["visual-enterprise-axes-legend-table-runtime", "visual-enterprise-axes-legend-table"], { expectedBasis: "user-visible-invariant", requiredCriteria: ["runtime", "visual", "restart", "role"], requiredOracles: ["human-reviewed PNG baseline", "pixel diff", "watermark policy"] }),
  rule("BAR-A146", "links", "после ручного ввода поддерживаемой формулы ячейка перерисовывается вычисленным результатом", ["spreadsheet-values", "sheet"], ["formula-result-visual"], { expectedBasis: "accepted-product-rule", inputClasses: ["арифметическое выражение", "локализованная поддерживаемая функция", "OLE reopen и process restart"], requiredCriteria: ["decision", "runtime", "persistence", "restart", "visual"], requiredOracles: ["pixel-equivalence формульной ячейки и литерала результата", "selected-cell formula bar", "calculated value"] })
];

async function evaluateClaim(root: string, claim: BarTestClaim): Promise<EvaluatedTestClaim> {
  try {
    const content = await readScenarioSource(claim.testPath, "utf8", root);
    if (!content.includes(claim.marker)) {
      return { ...claim, active: false, missingReason: `marker not found: ${claim.marker}` };
    }
    return { ...claim, active: true };
  } catch {
    return { ...claim, active: false, missingReason: "test file not found" };
  }
}

function evaluateRule(ruleValue: BarAlgorithmRule, claims: EvaluatedTestClaim[]): EvaluatedBarAlgorithmRule {
  const linked = claims.filter(claim => ruleValue.testClaims.includes(claim.id) && claim.active);
  const verified = linked.filter(claim => claim.verification === "verified");
  const coveredCriteria = [...new Set(verified.flatMap(claim => claim.criteria))]
    .filter(criterion => ruleValue.requiredCriteria.includes(criterion));
  const missingCriteria = ruleValue.requiredCriteria.filter(criterion => !coveredCriteria.includes(criterion));
  const hasKnownFailure = linked.some(claim => claim.verification === "known-failure");
  const sourceOnly = ruleValue.expectedBasis === "source-characterization" && verified.length === 0;
  let status: AlgorithmRuleStatus;
  if (hasKnownFailure && verified.length === 0) status = "blocked-by-bug";
  else if (missingCriteria.length === 0) status = "covered";
  else if (verified.length > 0) status = "partial";
  else if (sourceOnly) status = "oracle-required";
  else status = "planned";
  return {
    ...ruleValue,
    coveredCriteria,
    missingCriteria,
    activeTestClaims: linked.map(claim => claim.id),
    status
  };
}

function obligationVerdict(
  claims: EvaluatedTestClaim[],
  criterion: AlgorithmCriterion,
  sourceOnly: boolean
): AlgorithmObligationVerdict {
  const applicable = claims.filter(claim => claim.criteria.includes(criterion));
  if (applicable.some(claim => claim.verification === "known-failure")) {
    return "EXPECTED_FAILURE";
  }
  if (applicable.some(claim => claim.verification === "verified")) return "PASS";
  if (sourceOnly) return "ORACLE_REQUIRED";
  return "NOT_RUN";
}

function buildObligations(
  rules: EvaluatedBarAlgorithmRule[],
  claims: EvaluatedTestClaim[]
): BarAlgorithmObligation[] {
  return rules.flatMap(ruleValue => {
    const linked = claims.filter(claim =>
      ruleValue.testClaims.includes(claim.id) && claim.active
    );
    return ruleValue.requiredCriteria.map(criterion => {
      const sourceOnly = ruleValue.expectedBasis === "source-characterization";
      const verdict = obligationVerdict(linked, criterion, sourceOnly);
      return {
        id: `${ruleValue.id}:${criterion}`,
        ruleId: ruleValue.id,
        criterion,
        testClaims: linked
          .filter(claim => claim.criteria.includes(criterion))
          .map(claim => claim.id),
        automationVerdict: verdict,
        productVerdict: verdict
      };
    });
  });
}

function percentage(numerator: number, denominator: number): number {
  return denominator === 0 ? 100 : Number((numerator / denominator * 100).toFixed(2));
}

function buildCoverageMetrics(
  rules: EvaluatedBarAlgorithmRule[],
  claims: EvaluatedTestClaim[],
  obligations: BarAlgorithmObligation[]
): BarCoverageMetrics {
  const automated = obligations.filter(item =>
    item.automationVerdict === "PASS" ||
    item.automationVerdict === "EXPECTED_FAILURE"
  );
  const passed = obligations.filter(item => item.productVerdict === "PASS");
  const fullyAutomatedRules = rules.filter(ruleValue =>
    ruleValue.requiredCriteria.every(criterion => automated.some(item =>
      item.ruleId === ruleValue.id && item.criterion === criterion
    ))
  );
  return {
    obligationTotal: obligations.length,
    obligationAutomated: automated.length,
    obligationPassed: passed.length,
    expectedFailureCount: obligations.filter(item =>
      item.productVerdict === "EXPECTED_FAILURE"
    ).length,
    notRunCount: obligations.filter(item =>
      item.productVerdict === "NOT_RUN"
    ).length,
    oracleRequiredCount: obligations.filter(item =>
      item.productVerdict === "ORACLE_REQUIRED"
    ).length,
    automationCoverage: percentage(automated.length, obligations.length),
    ruleCoverage: percentage(fullyAutomatedRules.length, rules.length),
    productPassRate: percentage(passed.length, obligations.length),
    unmappedSourceRuleCount: rules.filter(ruleValue =>
      ruleValue.activeTestClaims.length === 0
    ).length,
    staleClaimCount: claims.filter(claim => !claim.active).length
  };
}

export async function buildBarAlgorithmInventoryV3(root = process.cwd()): Promise<BarAlgorithmInventoryV3> {
  const testClaims = await Promise.all(BAR_TEST_CLAIMS.map(claim => evaluateClaim(root, claim)));
  const rules = BAR_ALGORITHM_RULES.map(ruleValue => evaluateRule(ruleValue, testClaims));
  const obligations = buildObligations(rules, testClaims);
  const coverageMetrics = buildCoverageMetrics(rules, testClaims, obligations);
  const statuses: AlgorithmRuleStatus[] = ["covered", "partial", "planned", "blocked-by-bug", "oracle-required"];
  return {
    schemaVersion: 3,
    scope: {
      chartType: "stacked-bar",
      product: "SliderDiagram",
      officeHost: "R7-Presentations",
      platform: "Windows",
      roles: ["FREE", "ENTERPRISE"],
      excludedBacklog: ["другие типы диаграмм", "Microsoft PowerPoint", "macOS", "Бабочка"],
      completenessDefinition: "Каждое source-derived правило имеет входные классы, независимый oracle и доказанный claim для каждого обязательного критерия."
    },
    sourceBaseline: {
      sliderChartsCoreCommit: "efcc782178fbb90de094c9acf5e1edd657532248",
      sliderChartsMsOfficeCommit: "228b928bb246e0c6cfc38ef7d5fdda87ccc3e8bc",
      pluginVersionIsReleaseOracle: false
    },
    sourceScope: BAR_SOURCE_SCOPE,
    testClaims,
    rules,
    obligations,
    coverageMetrics,
    summary: Object.fromEntries([
      ["total", rules.length],
      ...statuses.map(status => [status, rules.filter(ruleValue => ruleValue.status === status).length])
    ]) as BarAlgorithmInventoryV3["summary"]
  };
}
