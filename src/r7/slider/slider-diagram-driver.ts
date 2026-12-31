import { sliderSelectors } from "./selectors.js";
import {probeHintKeyboard,type HintKeyboardEvidence} from './hint-keyboard-probe.js';

export interface SliderCdp {
  nativeDocumentSave?(): Promise<void>;
  evaluate<T>(expression: string): Promise<T>;
  dispatchMouseMove(x: number, y: number, modifiers?: number): Promise<void>;
  dispatchMouseDown(x: number, y: number): Promise<void>;
  dispatchMouseUp(x: number, y: number): Promise<void>;
  dispatchMouseClick(x: number, y: number, modifiers?: number): Promise<void>;
  dispatchMouseContextClick(x: number, y: number): Promise<void>;
  dispatchMouseDrag?(from: { x: number; y: number }, to: { x: number; y: number }, steps?: number): Promise<void>;
  insertText(text: string): Promise<void>;
  typeText?(text: string): Promise<void>;
  dispatchEnter?(): Promise<void>;
  dispatchPaste?(): Promise<void>;
}

export interface SliderDriverOptions {
  timeoutMs?: number;
  pollIntervalMs?: number;
}

export interface CreateBarOptions {
  direction: "up" | "down" | "left" | "right";
  rounded: boolean;
  gradient: boolean;
  axes: boolean;
  embedTheme: boolean;
}

export interface SliderEditorState {
  chartType?: string;
  editorOpen: boolean;
}

export type SliderDataValue = string | number | null;

export interface SliderDataState {
  rows: number;
  columns: number;
  values: SliderDataValue[][];
}

export type SliderEditorTheme = "slide" | "light" | "dark";

export interface SliderEditorThemeState {
  type: SliderEditorTheme;
  color: string;
}

export interface BarVisualChange {
  beforeFingerprint: string;
  afterFingerprint: string;
}

export type BarContextOption =
  | "segment-label"
  | "total-label"
  | "legend-item";

export interface BarLabelTypographyState {
  sizes: number[];
  family: string;
  styles: number[];
  types: number[];
}

export interface BarLabelFormatsState {
  formats: string[];
  accuracies: number[];
  multipliers: number[];
  negativeStyles: string[];
}

export interface BarLabelTemplateState {
  templateBefore: string;
  templateAfter: string;
  templateReset: boolean;
  separators: string[];
  postfixes: string[];
}

export interface BarLabelLayoutState {
  backgroundVisibility: boolean[];
  backgroundColor: string;
  positionMoved: boolean;
  positionReset: boolean;
  segmentVisibility: boolean[];
  totalVisibility: boolean[];
}

export interface BarAxisState {
  caseName: "visibility-position" | "style-range" |
    "labels-sort" | "horizontal-vertical";
  indexAxis: string;
  valueAxis: string;
  checks: Record<string, boolean | number | string>;
  model: Record<string, unknown>;
}

export interface BarLegendState {
  caseName: "basic" | "external" | "all-options";
  checks: Record<string, boolean | number | string>;
  model: Record<string, unknown>;
}

export interface BarAnnotationState {
  caseName: "arrows-lines" | "break-gap-connector" | "style-position" |
    "menu-key";
  checks: Record<string, boolean | number | string>;
  model: Record<string, unknown>;
  change?: BarVisualChange;
}

export type BarAnnotationType = "none" | "level-line" | "vertical-line";

export interface BarAnnotationTypeState {
  active: BarAnnotationType;
  levelLines: number;
  verticalLines: number;
  model: Record<string, unknown>;
}

export interface BarLegendRuntimeState {
  display: boolean;
  position: string;
  align: string;
  font: { family: string; size: number; style: string; weight: string };
  itemTexts: string[];
  legendBox: { left: number; top: number; width: number; height: number };
  chartArea: { left: number; top: number; right: number; bottom: number };
}

export interface BarLegendItemState {
  datasetIndex: number;
  label: string;
  conditional: string | null;
  visibleLegendTexts: string[];
}

export interface BarExternalLegendState {
  detached: boolean;
  externalId: string | null;
  internalDisplay: boolean;
  dependencies: Array<{ type: string; id: string }>;
}

export interface BarDataTableRuntimeState {
  visible: boolean;
  rows: Array<Array<{
    value: unknown;
    display: string;
    format: string;
  }>>;
  bounds: { left: number; top: number; right: number; bottom: number };
  pixelHash: string;
  foregroundPixels: number;
}

export interface BarGridVisibilityState {
  indexAxis: string;
  valueAxis: string;
  indexGridVisible: boolean;
  valueGridVisible: boolean;
  model: Record<string, unknown>;
}

export interface BarAxisLabelLayoutState {
  indexAxis: string;
  configuredRotation: number;
  runtimeRotation: number;
  configuredSkip: number;
  autoSkip: boolean;
  canvas: { width: number; height: number };
  chartArea: { left: number; top: number; right: number; bottom: number };
  ticks: Array<{
    itemIndex: number;
    text: string;
    lines: string[];
    rect: { x: number; y: number; width: number; height: number };
    insideCanvas: boolean;
  }>;
  intersections: Array<{ first: number; second: number }>;
}

export interface BarScaleBreakDecisionState {
  valueAxis: string;
  validValue: number;
  invalidValue: number;
  validApplicable: boolean;
  invalidApplicable: boolean;
  minimumPartLengthPixels: number;
  validPartLengthPixels: number;
  partsWithoutBreakBefore: number;
  storedIdsBeforeCleanup: string[];
  renderedIdsBeforeCleanup: string[];
  storedIdsAfterCleanup: string[];
  renderedIdsAfterCleanup: string[];
}

export type BarLegendTransitionProperty =
  | "visibility"
  | "position"
  | "external"
  | "data-table";

export interface BarLegendTransitionState {
  property: BarLegendTransitionProperty;
  preset: "initial" | "value-a" | "value-b" | "unknown";
  legendDisplay: boolean;
  legendPosition: string;
  dataTableDisplay: boolean;
  detached: boolean;
  externalId: string | null;
  model: Record<string, unknown>;
}

export type BarAxisTransitionProperty =
  | "visibility"
  | "position"
  | "style"
  | "range";

export type BarAxisTransitionPhase =
  | "initial"
  | "value-a"
  | "value-b"
  | "reset";

export interface BarAxisTransitionState {
  property: BarAxisTransitionProperty;
  preset: "initial" | "value-a" | "value-b" | "unknown";
  indexAxis: string;
  valueAxis: string;
  display: boolean | string | null;
  position: string | null;
  lineWidth: number | null;
  min: number | null;
  model: Record<string, unknown>;
}

export type BarAnnotationStyleTransition =
  | "initial"
  | "value-a"
  | "value-b"
  | "reset";

export type BarAnnotationStylePreset =
  | "default"
  | "value-a"
  | "value-b"
  | "unknown";

export interface BarAnnotationStyleState {
  preset: BarAnnotationStylePreset;
  exists: boolean;
  value: number | null;
  borderWidth: number | null;
  borderDash: number[];
  model: Record<string, unknown>;
}

export interface BarColumnFillState {
  preset: "default" | "value-a" | "value-b" | "unknown";
  colorValues: string[];
  model: Record<string, unknown>;
}

export interface BarFillPixelState {
  orientation: "vertical" | "horizontal";
  bounds: { left: number; top: number; right: number; bottom: number };
  fill: {
    angle: number | null;
    pattern: string | null;
    colors: string[];
  };
  horizontal: {
    start: number[];
    middle: number[];
    end: number[];
    endpointDistance: number;
    transitions: number;
  };
  vertical: {
    start: number[];
    middle: number[];
    end: number[];
    endpointDistance: number;
    transitions: number;
  };
  periodicity: {
    x: { lag: number; similarity: number };
    y: { lag: number; similarity: number };
  };
  model: Record<string, unknown>;
}

export interface BarColumnBorderState {
  preset: "none" | "value-a" | "value-b" | "unknown";
  widths: number[];
  dashes: number[][];
  model: Record<string, unknown>;
}

export interface BarColumnShadowState {
  preset: "none" | "soft" | "regular" | "unknown";
  types: string[];
  model: Record<string, unknown>;
}

export interface BarColumnGeometryState {
  widthPreset: "initial" | "value-a" | "value-b" | "unknown";
  roundedPreset: "initial" | "value-a" | "value-b" | "unknown";
  sortPreset: "none" | "desc" | "asc" | "reverse" | "unknown";
  barPercentage: number;
  roundedBar: number;
  sorts: string[];
  renderedBarWidths: number[];
  model: Record<string, unknown>;
}

export interface BarRoundedControlState {
  min: number;
  max: number;
  value: number;
}

export interface BarRoundedElementGeometry {
  datasetIndex: number;
  elementIndex: number;
  datasetType?: string;
  isSystem?: boolean;
  isRoundingEligible?: boolean;
  width: number;
  height: number;
  radius: number;
  cornerRadii: {
    topLeft: number;
    topRight: number;
    bottomRight: number;
    bottomLeft: number;
  };
  exposedSides: {
    top: boolean;
    right: boolean;
    bottom: boolean;
    left: boolean;
  };
  roundLower?: boolean;
  roundUpper?: boolean;
  horizontal?: boolean;
  reversePixels?: boolean;
  isFirstCategory: boolean;
  isLastCategory: boolean;
  pointIndex?: number;
  sourceDatasetIndex?: number;
  columnKey?: string;
}

export interface BarRoundedSelectionState {
  selectedColumnKeys: string[];
  totalColumnKeys: string[];
  selectedPointIndexes: number[];
  selectedElementCount: number;
  totalPointIndexes: number[];
}

export interface BarRoundedRuntimeState {
  style: {
    roundedBar?: number;
    roundedBarShared?: boolean;
  };
  datasetPercentages: Array<{
    datasetIndex: number;
    roundedBar: Array<number | null>;
  }>;
}

export interface BarStackRuntimeState {
  chartLabels: string[];
  legendLabels: string[];
  hidden: {
    contextRows: number[];
    contextColumns: number[];
    sheetRows: number[];
    sheetColumns: number[];
  };
  datasets: Array<{
    datasetIndex: number;
    label: string | null;
    isSystem: boolean;
    points: Array<{
      elementIndex: number;
      value: number | null;
      bounds: number[] | null;
      isEmpty: boolean;
      sourceDatasetIndex: number | null;
      pointIndex: number | null;
    }>;
  }>;
}

export interface PercentChartRuntimeState {
  chartType: string | null;
  useTotalDataRow: boolean;
  stacksSum: Array<number | null>;
  totalRow: Array<string | number | null> | null;
  segments: Array<{
    datasetIndex: number;
    dataIndex: number;
    sourceDatasetIndex: number | null;
    pointIndex: number | null;
    value: number | null;
    pixelLength: number;
  }>;
  signedSegments: Array<{
    datasetIndex: number;
    dataIndex: number;
    sourceDatasetIndex: number | null;
    pointIndex: number | null;
    value: number | null;
    dataBounds: [number, number] | null;
    pixelStart: number | null;
    pixelEnd: number | null;
    zeroPixel: number | null;
    pixelLength: number;
    isEmpty: boolean;
  }>;
}

export interface PercentAxisRuntimeState {
  chartType: string | null;
  direction: "up" | "down" | "left" | "right" | null;
  indexAxis: "x" | "y";
  valueAxis: "x" | "y";
  valueAxisReversed: boolean;
  renderedTicks: string[];
  scaleTicks: Array<{ value: number | null; label: string }>;
  resolvedTemplate: unknown;
  percentGlyphProbes: Array<{
    label: string;
    rect: { x: number; y: number; width: number; height: number };
    foregroundPixels: number;
    totalPixels: number;
  }>;
}

export interface PercentManualBoundsRuntimeState {
  valueAxis: "x" | "y";
  configuredMin: number | null;
  configuredMax: number | null;
  configuredStep: number | null;
  scaleMin: number | null;
  scaleMax: number | null;
  tickValues: number[];
  stackBounds: Array<{ bottom: number; top: number }>;
}

export interface PercentLabelRuntimeState {
  resolvedLabels: Array<{
    datasetIndex: number;
    dataIndex: number;
    isSystem: boolean;
    typeId: number | null;
    displayLines: string[];
  }>;
  visibleLabels: Array<{
    datasetIndex: number;
    dataIndex: number;
    text: string;
    visible: boolean;
  }>;
}

export interface PercentDiffArrowRuntimeState {
  arrows: Array<{
    id: string | null;
    content: string[];
    visible: boolean;
    labelArea: number;
  }>;
}

export interface PercentLineAnnotationsRuntimeState {
  lines: Array<{
    type: "levelLine" | "verticalLine" | "trendLine";
    id: string | null;
    scaleId: string | null;
    value: number | null;
    from: { index: number; datasetIndex: number } | null;
    to: { index: number; datasetIndex: number } | null;
    visible: boolean;
    length: number;
  }>;
}

export interface PercentGapConnectorRuntimeState {
  gap: {
    id: string | null;
    boundaryIndex: number;
    visible: boolean;
    length: number;
  };
  connector: {
    id: string | null;
    from: { index: number; datasetIndex: number };
    to: { index: number; datasetIndex: number };
    scaleId: string | null;
    visible: boolean;
    length: number;
  };
}

export interface GroupedBarSortRuntimeState {
  chartLabels: string[];
  categorySort: string;
  segmentSorts: string[];
  points: Array<{
    displayDatasetIndex: number;
    displayCategoryIndex: number;
    value: number | null;
    sourceDatasetIndex: number | null;
    sourceCategoryIndex: number | null;
  }>;
}

export interface GroupedBarAnnotationsRuntimeState {
  indexScaleType: string | null;
  annotations: Array<{
    type: string;
    id: string | null;
    from: { index: number; datasetIndex: number } | null;
    to: { index: number; datasetIndex: number } | null;
    visible: boolean;
    length: number;
  }>;
}

export interface PercentEditedAnnotationRuntimeState {
  countWithId: number;
  id: string;
  value: number;
  borderWidth: number;
  borderDash: number[];
  visible: boolean;
  length: number;
}

export interface PercentAnnotationDeleteHistoryState {
  phases: Array<{
    phase: "created" | "menu-delete" | "menu-undo" | "menu-redo" |
      "key-delete" | "key-undo" | "key-redo";
    levelLineIds: string[];
    verticalLineIds: string[];
  }>;
  canUndo: boolean;
  canRedo: boolean;
}

export interface PercentCreationRuntimeState {
  direction: "up" | "down" | "left" | "right" | null;
  orientation: "vertical" | "horizontal" | null;
  useRoundedCorners: boolean;
  useGradient: boolean;
  axesVisible: { x: boolean; y: boolean };
  hasEmbeddedTheme: boolean;
  visibleRoundedSegments: number;
}

export type BarCreationRuntimeState = PercentCreationRuntimeState;

export interface BarLabelCollisionState {
  canvas: {
    width: number;
    height: number;
  };
  labels: Array<{
    datasetIndex: number;
    dataIndex: number;
    sourceDatasetIndex: number | null;
    sourcePointIndex: number | null;
    isSystem: boolean;
    text: string;
    align: string;
    visible: boolean;
    rect: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    insideCanvas: boolean;
  }>;
  intersections: Array<{
    first: { datasetIndex: number; dataIndex: number; text: string };
    second: { datasetIndex: number; dataIndex: number; text: string };
  }>;
}

export interface ChartShapeFingerprint {
  fingerprint: string;
  foregroundPixels: number;
  width: number;
  height: number;
  blockSize: number;
}

export interface ChartPngCapture {
  base64: string;
  width: number;
  height: number;
  sha256: string;
  layers: number;
}

export interface WatermarkExportComparison {
  configuredExportWithWatermark: boolean;
  configured: ChartPngCapture;
  withWatermark: ChartPngCapture;
  withoutWatermark: ChartPngCapture;
  changedPixels: number;
  changedPixelRatio: number;
  changedBounds: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null;
}

export interface PresentationAccessState {
  title: string;
  readOnlyMarkers: string[];
  isLocalFile: boolean | null;
  api: Record<string, boolean | number | string | null>;
  documentInfo: Record<string, boolean | number | string | null>;
}

export interface BarDataLinkState {
  caseName: "create-update-path" | "errors-status-restore";
  checks: Record<string, boolean | number | string>;
  links: Array<Record<string, unknown>>;
}

export interface BarXlsxCellState {
  row: number;
  column: number;
  value: SliderDataValue;
  display: string;
  format: string;
  type: string;
  background?: string;
  formula?: string;
}

export interface BarXlsxLinkState {
  path: string;
  sheet: string;
  range: string;
  linkId: string;
  cells: BarXlsxCellState[];
  links: Array<Record<string, unknown>>;
  model: Record<string, unknown>;
}

export interface BarXlsxRefreshState {
  changed: boolean;
  error?: string;
  mainStatus: string;
  statuses: Array<{ id: string; status: string; hash: string }>;
  links: Array<Record<string, unknown>>;
  cells: BarXlsxCellState[];
  sourceCells: BarXlsxCellState[];
  model: Record<string, unknown>;
}

export interface BarOpenedWorkbookLinkState {
  success: boolean;
  mergeOpened: boolean;
  errorTexts: string[];
  thrownError?: string;
  requests: Array<{
    url: string;
    ok?: boolean;
    status?: number;
    error?: string;
  }>;
  links: Array<Record<string, unknown>>;
  cells: BarXlsxCellState[];
}

export interface BarWatermarkState {
  license: string;
  rawLicense: string;
  exportWithWatermark: boolean;
  watermarkConfigured: boolean;
}

export interface BarXlsxPathChangeState {
  requestedPath: string;
  confirmationShown: boolean;
  errorShown: boolean;
  errorText: string;
}

export interface BarDataLinkRuntimeState {
  links: Array<Record<string, unknown>>;
  cells: BarXlsxCellState[];
  model: Record<string, unknown>;
}

export type EnterpriseActivationRejection =
  | "invalid-key"
  | "device-limit"
  | "save-error"
  | "network-unavailable"
  | "server-error"
  | "authorization-error"
  | "unknown-rejection";

export interface EnterpriseActivationDiagnostic {
  status: "activated" | "rejected" | "pending";
  license: string;
  rejection: EnterpriseActivationRejection | null;
  errorVisible: boolean;
  openDialogs: number;
  requestState: "not-observed" | "pending" | "completed" | "failed";
  responseStatus: number | null;
  requestDurationMs: number | null;
}

export class EnterpriseActivationError extends Error {
  override readonly name = "EnterpriseActivationError";

  constructor(
    readonly diagnostic: EnterpriseActivationDiagnostic,
    cause?: unknown
  ) {
    super(
      `ENTERPRISE activation rejected: reason=${
        diagnostic.rejection ?? "unknown"
      }; license=${diagnostic.license}; errorVisible=${diagnostic.errorVisible}; ` +
      `requestState=${diagnostic.requestState}; ` +
      `responseStatus=${diagnostic.responseStatus ?? "none"}; ` +
      `requestDurationMs=${diagnostic.requestDurationMs ?? "none"}`,
      { cause }
    );
  }
}

export interface BarFormulaCellState extends BarXlsxCellState {
  formula?: string;
  formulaType?: string;
  suggestions: string[];
  hintInputEvidence?: HintKeyboardEvidence;
}

export interface BarFormulaBarState {
  row: number;
  column: number;
  calculatedValue: unknown;
  runtimeDisplay: string;
  formulaBar: string;
}

export interface BarSpreadsheetCellVisualFingerprint {
  row: number;
  column: number;
  fingerprint: string;
  width: number;
  height: number;
  foregroundPixels: number;
  crop: {
    x: number;
    y: number;
    canvasWidth: number;
    canvasHeight: number;
    viewportLeft: number;
    viewportTop: number;
  };
}

export interface MyTemplatesRoleState {
  license: string;
  access: "allowed" | "restricted";
  viewMarker: "templates" | "empty" | "error" | "tariff-restriction";
}

export class SliderDiagramDriver {
  private readonly timeoutMs: number;
  private readonly pollIntervalMs: number;
  private barLabelPoint?: { x: number; y: number };

  constructor(
    private readonly cdp: SliderCdp,
    options: SliderDriverOptions = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.pollIntervalMs = options.pollIntervalMs ?? 100;
  }

  async setBarAxisSettings(
    caseName: BarAxisState["caseName"]
  ): Promise<BarAxisState> {
    return this.cdp.evaluate<BarAxisState>(`(async () => {
      const hostDoc = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument;
      const pluginFrame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(frame => frame.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController()?.currentChart);
      const controller = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для осей не найден");
      }
      const indexAxis = chart.options.indexAxis === "y" ? "y" : "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      const initialIndexPosition = chart.options.scales[indexAxis].position;
      const edit = (axis, prop, value, update = true) =>
        controller.editScale(axis, { mode: "set", prop, value }, update);
      const editTick = (axis, prop, value, update = true) =>
        controller.editScaleTick(
          axis, { mode: "set_all", prop, value }, update
        );
      const checks = {};
      if (${quote(caseName)} === "visibility-position") {
        edit(indexAxis, "display", false);
        checks.indexHidden = chart.options.scales[indexAxis].display === false;
        edit(indexAxis, "display", true);
        checks.indexRestored = chart.options.scales[indexAxis].display === true;
        edit(valueAxis, "display", false);
        checks.valueHidden = chart.options.scales[valueAxis].display === false;
        edit(valueAxis, "display", true);
        checks.valueRestored = chart.options.scales[valueAxis].display === true;
        const opposite = initialIndexPosition === "bottom" ? "top" :
          initialIndexPosition === "top" ? "bottom" :
          initialIndexPosition === "left" ? "right" : "left";
        edit(indexAxis, "position", opposite);
        checks.opposite = chart.options.scales[indexAxis].position === opposite;
        edit(indexAxis, "position", initialIndexPosition);
        checks.positionRestored =
          chart.options.scales[indexAxis].position === initialIndexPosition;
      } else if (${quote(caseName)} === "style-range") {
        edit(valueAxis, "grid.lineWidth", 3);
        editTick(valueAxis, "font", {
          size: 14, family: "Arial", style: "italic", weight: "bold"
        });
        edit(valueAxis, "min", 0);
        edit(valueAxis, "max", 100);
        edit(valueAxis, "ticks.stepSize", 10);
        const scale = chart.options.scales[valueAxis];
        checks.lineWidth = scale.grid.lineWidth;
        checks.min = scale.min;
        checks.max = scale.max;
        checks.step = scale.ticks.stepSize;
        checks.labelStyle = controller.getTicksOption(
          valueAxis, { mode: "get_common", prop: "font" }
        )?.family === "Arial";
      } else if (${quote(caseName)} === "labels-sort") {
        edit(indexAxis, "ticks.textToColumn", false, false);
        edit(indexAxis, "ticks.maxRotation", -45, false);
        edit(indexAxis, "ticks.minRotation", -45);
        edit(indexAxis, "ticks.skip", 2);
        editTick(valueAxis, "multiplier", 1000);
        controller.contextService.updateContext(
          "sorted", { typeSortedAll: "desc" }
        );
        checks.rotation = chart.options.scales[indexAxis].ticks.minRotation;
        checks.skip = chart.options.scales[indexAxis].ticks.skip;
        checks.multiplier = controller.getTicksOption(
          valueAxis, { mode: "get_common", prop: "multiplier" }
        );
        checks.sort = controller.contextService
          .getContext("sorted").typeSortedAll;
      } else {
        edit(indexAxis, "grid.drawOnChartArea", false);
        checks.indexGridHidden =
          chart.options.scales[indexAxis].grid.drawOnChartArea === false;
        edit(indexAxis, "grid.drawOnChartArea", true);
        checks.indexGridRestored =
          chart.options.scales[indexAxis].grid.drawOnChartArea === true;
        edit(valueAxis, "grid.drawOnChartArea", false);
        checks.valueGridHidden =
          chart.options.scales[valueAxis].grid.drawOnChartArea === false;
        edit(valueAxis, "grid.drawOnChartArea", true);
        checks.valueGridRestored =
          chart.options.scales[valueAxis].grid.drawOnChartArea === true;
      }
      await new Promise(resolve => setTimeout(resolve, 150));
      return {
        caseName: ${quote(caseName)}, indexAxis, valueAxis, checks,
        model: {
          index: chart.options.scales[indexAxis],
          value: chart.options.scales[valueAxis],
          sorted: controller.contextService.getContext("sorted")
        }
      };
    })()`);
  }

  async setBarLegendSettings(
    caseName: BarLegendState["caseName"]
  ): Promise<BarLegendState> {
    return this.cdp.evaluate<BarLegendState>(`(async () => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const controller = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для легенды не найден");
      }
      const checks = {};
      const set = (plugin, prop, value) =>
        controller.setPluginProperty(plugin, prop, value, true, true);
      if (${quote(caseName)} === "basic") {
        set("legend", "display", false);
        checks.hidden = chart.options.plugins.legend.display === false;
        set("legend", "display", true);
        checks.restored = chart.options.plugins.legend.display === true;
        set("legend", "position", "bottom");
        set("legend", "align", "end");
        set("legend", "labels.font", {
          family: "Arial", size: 16, style: "italic", weight: "bold"
        });
        const origin = chart.data.datasets[0]?.origin;
        if (!origin) throw new Error("dataset легенды bar не найден");
        controller.setDatasetOption(origin, "conditional", "hide", true);
        checks.itemRemoved =
          controller.getDatasetOption(origin, "conditional") === "hide";
        controller.setDatasetOption(origin, "conditional", undefined, true);
        checks.itemRestored =
          controller.getDatasetOption(origin, "conditional") === undefined;
        const legend = controller.currentChartData.chartOptions.plugins.legend;
        checks.position = legend.position === "bottom";
        checks.align = legend.align === "end";
        checks.font = legend.labels?.font?.family === "Arial" &&
          legend.labels?.font?.size === 16 &&
          legend.labels?.font?.style === "italic" &&
          legend.labels?.font?.weight === "bold";
      } else if (${quote(caseName)} === "external") {
        controller.detachLegend();
        await new Promise(resolve => setTimeout(resolve, 150));
        const context = controller.contextService.getContext("legend");
        const dependency = controller.dependenciesService.getDependencies()
          .find(item => item.type === "legend" && item.id === context.externalId);
        checks.detached = context.detached === true;
        checks.externalId = typeof context.externalId === "string" &&
          context.externalId.length > 0;
        checks.dependency = !!dependency;
        checks.internalHidden =
          controller.currentChartData.chartOptions.plugins.legend.display === false;
      } else {
        set("datatable", "display", true);
        set("datatable", "grid.outline", false);
        set("datatable", "grid.vertical", false);
        set("datatable", "grid.horizontal", true);
        set("datatable", "legend", {
          displayLabels: false, displayMarker: true
        });
        controller.setPluginProperty("datatable", "labels.font", {
          family: "Arial", size: 14, style: "italic", weight: "bold"
        }, true, true, false);
        controller.setPluginProperty("datatable", "labels.color", {
          type: "solid", colors: [{ value: "#2F80ED", alpha: 100 }]
        }, true, true, false);
        const table = controller.currentChartData.chartOptions.plugins.datatable;
        checks.visible = table.display === true;
        checks.outline = table.grid?.outline === false;
        checks.vertical = table.grid?.vertical === false;
        checks.horizontal = table.grid?.horizontal === true;
        checks.labels = table.legend?.displayLabels === false;
        checks.markers = table.legend?.displayMarker === true;
        checks.font = table.labels?.font?.family === "Arial" &&
          table.labels?.font?.size === 14;
        checks.color = table.labels?.color?.colors?.[0]?.value === "#2F80ED";
      }
      return {
        caseName: ${quote(caseName)},
        checks,
        model: {
          legend: controller.currentChartData.chartOptions.plugins.legend,
          datatable: controller.currentChartData.chartOptions.plugins.datatable,
          legendContext: controller.contextService.getContext("legend"),
          dependencies: controller.dependenciesService.getDependencies()
        }
      };
    })()`);
  }

  async setBarAnnotationSettings(
    caseName: BarAnnotationState["caseName"]
  ): Promise<BarAnnotationState> {
    const beforeFingerprint = await this.readChartFingerprint();
    const state = await this.cdp.evaluate<BarAnnotationState>(`(async () => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const controller = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для аннотаций не найден");
      }
      const valueAxis = chart.options.indexAxis === "y" ? "x" : "y";
      const indexAxis = valueAxis === "x" ? "y" : "x";
      const annotations = () => controller.currentChartData.getAnnotations();
      const add = (type, options) => {
        if (!controller.addAnnotation(type, options)) {
          throw new Error("аннотация " + type + " не добавлена");
        }
        controller.update();
      };
      const checks = {};
      if (${quote(caseName)} === "arrows-lines") {
        add("diffArrow", { id: "auto-diff-h", from: { index: 0, datasetIndex: 0 },
          to: { index: 1, datasetIndex: 0 }, isVertical: false,
          [valueAxis + "ScaleID"]: valueAxis, labelFormat: {} });
        add("diffArrow", { id: "auto-diff-v", from: { index: 0, datasetIndex: 0 },
          to: { index: 1, datasetIndex: 1 }, isVertical: true,
          [valueAxis + "ScaleID"]: valueAxis, labelFormat: {} });
        add("levelLine", { id: "auto-level", value: 15,
          [valueAxis + "ScaleID"]: valueAxis, labelFormat: {} });
        add("verticalLine", { id: "auto-vertical", value: 0.5,
          xScaleID: indexAxis, vScaleID: valueAxis, useScaleValue: false,
          labelFormat: { templates: [{ before: "Линия 1", after: "", hideValue: true }] } });
        add("trendLine", { id: "auto-trend", from: { index: 0, datasetIndex: 0 },
          to: { index: 1, datasetIndex: 1 }, [valueAxis + "ScaleID"]: valueAxis,
          labelFormat: {} });
        checks.horizontalDiff = annotations().diffArrow?.some(x => x.isVertical === false);
        checks.verticalDiff = annotations().diffArrow?.some(x => x.isVertical === true);
        checks.levelLine = annotations().levelLine?.some(x => x.id === "auto-level");
        checks.verticalLine = annotations().verticalLine?.some(x => x.id === "auto-vertical");
        checks.trendLine = annotations().trendLine?.some(x => x.id === "auto-trend");
      } else if (${quote(caseName)} === "break-gap-connector") {
        add("scaleBreak", { id: "auto-break", value: 8,
          finishScalePercentage: 0.15, vScaleID: valueAxis });
        add("gap", { id: "auto-gap", value: 1, width: 1,
          widthMultiplier: 1, borderWidth: 1, vScaleID: valueAxis });
        add("barConnector", { id: "auto-connector",
          from: { index: 0, datasetIndex: 0 },
          to: { index: 1, datasetIndex: 0 }, vScaleID: valueAxis,
          isCustom: true });
        checks.scaleBreak = annotations().scaleBreak?.some(x => x.id === "auto-break");
        checks.gap = annotations().gap?.some(x => x.id === "auto-gap");
        checks.connector = annotations().barConnector?.some(x => x.id === "auto-connector");
      } else if (${quote(caseName)} === "style-position") {
        add("levelLine", { id: "auto-edit", value: 10,
          [valueAxis + "ScaleID"]: valueAxis, labelFormat: {} });
        const item = annotations().levelLine.find(x => x.id === "auto-edit");
        controller.editAnnotation("levelLine", item, {
          value: 18, borderWidth: 3, borderDash: [6, 3]
        }, true);
        controller.update();
        const edited = annotations().levelLine.find(x => x.id === "auto-edit");
        checks.style = edited?.borderWidth === 3 &&
          JSON.stringify(edited?.borderDash) === JSON.stringify([6, 3]);
        checks.position = edited?.value === 18;
      } else {
        const item = annotations().levelLine?.find(x => x.id === "auto-edit");
        if (!item || !controller.removeAnnotation("levelLine", item.id)) {
          throw new Error("аннотация не удалена через menu contract");
        }
        controller.update();
        checks.menuDelete = !annotations().levelLine?.some(x => x.id === "auto-edit");
        add("verticalLine", { id: "auto-key", value: 0.5,
          xScaleID: indexAxis, vScaleID: valueAxis, useScaleValue: false,
          labelFormat: { templates: [] } });
        checks.keyboardTargetCreated = annotations().verticalLine?.some(x => x.id === "auto-key");
        controller.removeAnnotation("verticalLine", "auto-key");
        controller.update();
        checks.keyboardDelete = !annotations().verticalLine?.some(x => x.id === "auto-key");
      }
      return { caseName: ${quote(caseName)}, checks, model: annotations() };
    })()`);
    const afterFingerprint = await this.readChartFingerprint();
    if (beforeFingerprint === afterFingerprint) {
      throw new Error(`аннотации ${caseName} не изменили canvas`);
    }
    return { ...state, change: { beforeFingerprint, afterFingerprint } };
  }

  async setBarAnnotationType(
    type: BarAnnotationType
  ): Promise<BarAnnotationTypeState> {
    return this.cdp.evaluate<BarAnnotationTypeState>(`(async () => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const controller = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для transition-аннотации не найден");
      }
      const valueAxis = chart.options.indexAxis === "y" ? "x" : "y";
      const indexAxis = valueAxis === "x" ? "y" : "x";
      const owned = [
        ["levelLine", "transition-annotation-level"],
        ["verticalLine", "transition-annotation-vertical"]
      ];
      for (const [annotationType, id] of owned) {
        if (controller.getAnnotation(annotationType, id)) {
          controller.removeAnnotation(annotationType, id);
        }
      }
      if (${quote(type)} === "level-line") {
        controller.addAnnotation("levelLine", {
          id: "transition-annotation-level", value: 15,
          [valueAxis + "ScaleID"]: valueAxis, labelFormat: {}
        });
      } else if (${quote(type)} === "vertical-line") {
        controller.addAnnotation("verticalLine", {
          id: "transition-annotation-vertical", value: 0.5,
          xScaleID: indexAxis, vScaleID: valueAxis, useScaleValue: false,
          labelFormat: { templates: [] }
        });
      }
      controller.update();
      await new Promise(resolve => setTimeout(resolve, 200));
      const annotations = controller.currentChartData.getAnnotations();
      const levelLines = annotations.levelLine?.filter(
        item => item.id === "transition-annotation-level"
      ).length ?? 0;
      const verticalLines = annotations.verticalLine?.filter(
        item => item.id === "transition-annotation-vertical"
      ).length ?? 0;
      const active = levelLines === 1 ? "level-line" :
        verticalLines === 1 ? "vertical-line" : "none";
      return { active, levelLines, verticalLines, model: annotations };
    })()`);
  }

  readBarAnnotationType(): Promise<BarAnnotationTypeState> {
    return this.cdp.evaluate<BarAnnotationTypeState>(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry
        .getEditorController?.()?.getChartController();
      if (!controller) {
        throw new Error("controller bar для чтения transition-аннотации не найден");
      }
      const annotations = controller.currentChartData.getAnnotations();
      const levelLines = annotations.levelLine?.filter(
        item => item.id === "transition-annotation-level"
      ).length ?? 0;
      const verticalLines = annotations.verticalLine?.filter(
        item => item.id === "transition-annotation-vertical"
      ).length ?? 0;
      const active = levelLines === 1 ? "level-line" :
        verticalLines === 1 ? "vertical-line" : "none";
      return { active, levelLines, verticalLines, model: annotations };
    })()`);
  }

  readBarLegendRuntimeState(): Promise<BarLegendRuntimeState> {
    return this.cdp.evaluate(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      const legend = chart?.legend;
      if (!controller || !chart || !legend) {
        throw new Error("легенда текущей диаграммы не найдена");
      }
      const configured = controller.currentChartData.chartOptions.plugins.legend;
      const font = configured.labels?.font ?? {};
      return {
        display: configured.display !== false,
        position: String(configured.position ?? legend.position),
        align: String(configured.align ?? legend.options.align),
        font: {
          family: String(font.family ?? ""),
          size: Number(font.size ?? 0),
          style: String(font.style ?? ""),
          weight: String(font.weight ?? "")
        },
        itemTexts: (legend.legendItems ?? []).map(item => String(item.text)),
        legendBox: {
          left: Number(legend.left), top: Number(legend.top),
          width: Number(legend.width), height: Number(legend.height)
        },
        chartArea: {
          left: Number(chart.chartArea.left), top: Number(chart.chartArea.top),
          right: Number(chart.chartArea.right), bottom: Number(chart.chartArea.bottom)
        }
      };
    })()`);
  }

  setBarLegendItemHidden(hidden: boolean): Promise<BarLegendItemState> {
    return this.cdp.evaluate(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      const dataset = chart?.data.datasets.find(item => !item.origin?.isSystem);
      if (!controller || !chart || !dataset?.origin) {
        throw new Error("пользовательская серия легенды не найдена");
      }
      controller.setDatasetOption(
        dataset.origin, "conditional", ${hidden ? '"hide"' : "undefined"}, true
      );
      const current = chart.data.datasets.find(item =>
        item.origin?.datasetIndex === dataset.origin.datasetIndex &&
        !item.origin?.isSystem
      );
      return {
        datasetIndex: Number(dataset.origin.datasetIndex),
        label: String(dataset.label ?? ""),
        conditional: current?.conditional == null ? null : String(current.conditional),
        visibleLegendTexts: (chart.legend?.legendItems ?? [])
          .filter(item => item.hidden !== true).map(item => String(item.text))
      };
    })()`);
  }

  readBarLegendItemState(): Promise<BarLegendItemState> {
    return this.cdp.evaluate(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      const dataset = chart?.data.datasets.find(item => !item.origin?.isSystem);
      if (!controller || !chart || !dataset?.origin) {
        throw new Error("пользовательская серия легенды не найдена");
      }
      return {
        datasetIndex: Number(dataset.origin.datasetIndex),
        label: String(dataset.label ?? ""),
        conditional: dataset.conditional == null ? null : String(dataset.conditional),
        visibleLegendTexts: (chart.legend?.legendItems ?? [])
          .filter(item => item.hidden !== true).map(item => String(item.text))
      };
    })()`);
  }

  readBarExternalLegendState(): Promise<BarExternalLegendState> {
    return this.cdp.evaluate(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      if (!controller) throw new Error("диаграмма с внешней легендой не найдена");
      const context = controller.contextService.getContext("legend") ?? {};
      return {
        detached: context.detached === true,
        externalId: typeof context.externalId === "string" ? context.externalId : null,
        internalDisplay:
          controller.currentChartData.chartOptions.plugins.legend.display !== false,
        dependencies: controller.dependenciesService.getDependencies()
          .map(item => ({ type: String(item.type), id: String(item.id) }))
      };
    })()`);
  }

  readBarDataTableRuntimeState(): Promise<BarDataTableRuntimeState> {
    return this.cdp.evaluate<BarDataTableRuntimeState>(`(async () => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      const canvas = chart?.canvas;
      const table = chart?.datatable;
      if (!chart || !canvas || !table?.isVisible?.()) {
        throw new Error("видимая таблица данных диаграммы не найдена");
      }
      const cache = table.cache;
      const bounds = table.getBounds();
      const left = Math.max(0, Math.floor(bounds.left));
      const top = Math.max(0, Math.floor(bounds.top));
      const right = Math.min(canvas.width, Math.ceil(bounds.right));
      const bottom = Math.min(canvas.height, Math.ceil(bounds.bottom));
      const width = Math.max(1, right - left);
      const height = Math.max(1, bottom - top);
      const pixels = canvas.getContext("2d", { willReadFrequently: true })
        ?.getImageData(left, top, width, height).data;
      if (!pixels) throw new Error("пиксели таблицы данных недоступны");
      const digest = await crypto.subtle.digest("SHA-256", pixels);
      const background = [pixels[0], pixels[1], pixels[2], pixels[3]];
      let foregroundPixels = 0;
      for (let offset = 0; offset < pixels.length; offset += 4) {
        const delta = Math.max(
          Math.abs(pixels[offset] - background[0]),
          Math.abs(pixels[offset + 1] - background[1]),
          Math.abs(pixels[offset + 2] - background[2]),
          Math.abs(pixels[offset + 3] - background[3])
        );
        if (delta >= 16) foregroundPixels += 1;
      }
      return {
        visible: true,
        rows: cache.data.map(row => row.map(cell => ({
          value: cell?.v ?? null,
          display: String(cell?.m ?? ""),
          format: String(cell?.ct?.fa ?? "General")
        }))),
        bounds: { left, top, right, bottom },
        pixelHash: [...new Uint8Array(digest)]
          .map(value => value.toString(16).padStart(2, "0")).join(""),
        foregroundPixels
      };
    })()`);
  }

  setBarGridVisibility(
    indexGridVisible: boolean,
    valueGridVisible: boolean
  ): Promise<BarGridVisibilityState> {
    return this.cdp.evaluate<BarGridVisibilityState>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("сетки шкал bar недоступны");
      const indexAxis = chart.options.indexAxis === "y" ? "y" : "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      controller.editScale(indexAxis, {
        mode: "set", prop: "grid.drawOnChartArea", value: ${indexGridVisible}
      }, false);
      controller.editScale(valueAxis, {
        mode: "set", prop: "grid.drawOnChartArea", value: ${valueGridVisible}
      }, true);
      await new Promise(resolve => setTimeout(resolve, 250));
      return {
        indexAxis,
        valueAxis,
        indexGridVisible:
          chart.options.scales[indexAxis].grid.drawOnChartArea !== false,
        valueGridVisible:
          chart.options.scales[valueAxis].grid.drawOnChartArea !== false,
        model: JSON.parse(controller.currentChartData.serialize())
      };
    })()`);
  }

  readBarGridVisibility(): Promise<BarGridVisibilityState> {
    return this.cdp.evaluate<BarGridVisibilityState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("сетки шкал bar недоступны");
      const indexAxis = chart.options.indexAxis === "y" ? "y" : "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      return {
        indexAxis,
        valueAxis,
        indexGridVisible:
          chart.options.scales[indexAxis].grid.drawOnChartArea !== false,
        valueGridVisible:
          chart.options.scales[valueAxis].grid.drawOnChartArea !== false,
        model: JSON.parse(controller.currentChartData.serialize())
      };
    })()`);
  }

  async setBarAxisLabelLayout(
    rotation: 0 | -45,
    skip: 1 | 2
  ): Promise<BarAxisLabelLayoutState> {
    await this.cdp.evaluate<void>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для layout оси не найден");
      }
      const axis = chart.options.indexAxis === "y" ? "y" : "x";
      controller.editScale(axis, {
        mode: "set", prop: "ticks.textToColumn", value: false
      }, false);
      controller.editScale(axis, {
        mode: "set", prop: "ticks.maxRotation", value: ${rotation}
      }, false);
      controller.editScale(axis, {
        mode: "set", prop: "ticks.minRotation", value: ${rotation}
      }, false);
      controller.editScale(axis, {
        mode: "set", prop: "ticks.skip", value: ${skip}
      }, true);
      chart.stop?.();
      chart.update?.("none");
      await new Promise(resolve => setTimeout(resolve, 250));
    })()`);
    return this.readBarAxisLabelLayoutState();
  }

  readBarAxisLabelLayoutState(): Promise<BarAxisLabelLayoutState> {
    return this.cdp.evaluate<BarAxisLabelLayoutState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      const canvas = chart?.canvas;
      if (!chart || !canvas) throw new Error("runtime chart оси не найден");
      const axisId = chart.options.indexAxis === "y" ? "y" : "x";
      const scale = chart.scales?.[axisId];
      const items = (scale?._labelItems ?? []).filter(item =>
        (Array.isArray(item?.label) ? item.label : [item?.label])
          .some(value => value !== undefined && value !== null && String(value).length > 0)
      );
      if (!scale || items.length === 0) {
        throw new Error("отрисованные подписи категориальной оси не найдены");
      }
      const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;
      const rotate = (point, angle, origin) => ({
        x: origin.x + point.x * Math.cos(angle) - point.y * Math.sin(angle),
        y: origin.y + point.x * Math.sin(angle) + point.y * Math.cos(angle)
      });
      const project = (polygon, axis) => {
        const values = polygon.map(point => point.x * axis.x + point.y * axis.y);
        return { min: Math.min(...values), max: Math.max(...values) };
      };
      const intersects = (first, second) => {
        for (const polygon of [first, second]) {
          for (let index = 0; index < polygon.length; index += 1) {
            const start = polygon[index];
            const end = polygon[(index + 1) % polygon.length];
            const axis = { x: -(end.y - start.y), y: end.x - start.x };
            const a = project(first, axis);
            const b = project(second, axis);
            if (a.max <= b.min || b.max <= a.min) return false;
          }
        }
        return true;
      };
      const polygons = [];
      const ticks = items.map((item, itemIndex) => {
        const lines = (Array.isArray(item.label) ? item.label : [item.label])
          .filter(value => value !== undefined && value !== null)
          .map(String);
        const ctx = canvas.getContext("2d");
        if (item.font?.string) ctx.font = item.font.string;
        const width = Math.max(1, ...lines.map(line => ctx.measureText(line).width));
        const lineHeight = Math.max(1, finite(item.font?.lineHeight));
        const height = Math.max(1, lineHeight * Math.max(lines.length, 1));
        const align = item.options?.textAlign ?? "center";
        const left = align === "right" || align === "end" ? -width :
          align === "left" || align === "start" ? 0 : -width / 2;
        const top = finite(item.textOffset) - lineHeight / 2;
        const translation = {
          x: finite(item.options?.translation?.[0]),
          y: finite(item.options?.translation?.[1])
        };
        const angle = finite(item.options?.rotation);
        const polygon = [
          { x: left, y: top },
          { x: left + width, y: top },
          { x: left + width, y: top + height },
          { x: left, y: top + height }
        ].map(point => rotate(point, angle, translation));
        polygons.push(polygon);
        const xs = polygon.map(point => point.x);
        const ys = polygon.map(point => point.y);
        const rect = {
          x: Math.min(...xs), y: Math.min(...ys),
          width: Math.max(...xs) - Math.min(...xs),
          height: Math.max(...ys) - Math.min(...ys)
        };
        return {
          itemIndex,
          text: lines.join(" "),
          lines,
          rect,
          insideCanvas: polygon.every(point => point.x >= 0 && point.y >= 0 &&
            point.x <= canvas.width && point.y <= canvas.height)
        };
      });
      const intersections = [];
      for (let first = 0; first < ticks.length; first += 1) {
        for (let second = first + 1; second < ticks.length; second += 1) {
          if (intersects(polygons[first], polygons[second])) {
            intersections.push({ first, second });
          }
        }
      }
      return {
        indexAxis: axisId,
        configuredRotation: finite(scale.options?.ticks?.minRotation),
        runtimeRotation: finite(scale.labelRotation),
        configuredSkip: finite(scale.options?.ticks?.skip),
        autoSkip: scale.options?.ticks?.autoSkip === true,
        canvas: { width: canvas.width, height: canvas.height },
        chartArea: {
          left: finite(chart.chartArea?.left), top: finite(chart.chartArea?.top),
          right: finite(chart.chartArea?.right), bottom: finite(chart.chartArea?.bottom)
        },
        ticks,
        intersections
      };
    })()`);
  }

  readBarScaleBreakDecision(): Promise<BarScaleBreakDecisionState> {
    return this.cdp.evaluate<BarScaleBreakDecisionState>(`(() => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const controller = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для scale break не найден");
      }
      const valueAxis = chart.options.indexAxis === "y" ? "x" : "y";
      const valueScale = chart.scales[valueAxis];
      const scaleParts = valueScale?.scaleParts ?? [];
      const minimumPartLengthPixels = Number(
        valueScale?.getMinRangeWithBreakHeight?.()
      );
      const partsWithoutBreak = scaleParts.filter(part => !part.break);
      const validPart = partsWithoutBreak.find(part =>
        Number(part.lengthPixels) > minimumPartLengthPixels
      );
      if (!valueScale || partsWithoutBreak.length <= 1 || !validPart) {
        throw new Error("допустимая часть шкалы для разрыва недоступна");
      }
      const validValue = (Number(validPart.start) + Number(validPart.end)) / 2;
      const min = Math.min(...scaleParts.map(part => Number(part.start)));
      const max = Math.max(...scaleParts.map(part => Number(part.end)));
      const invalidValue = max + Math.max(1, max - min) + 1000;
      const validApplicable = valueScale.isPossibleBreakPosition(validValue);
      const invalidApplicable = valueScale.isPossibleBreakPosition(invalidValue);
      const validId = "auto-break-valid";
      const invalidId = "auto-break-outside";
      const add = (id, value) => controller.addAnnotation("scaleBreak", {
        id, value, finishScalePercentage: 0.15, vScaleID: valueAxis
      });
      if (!add(validId, validValue) || !add(invalidId, invalidValue)) {
        throw new Error("scale break decision fixtures не добавлены");
      }
      controller.update();
      const storedIds = () => (controller.currentChartData
        .getAnnotations?.().scaleBreak ?? []).map(item => String(item.id));
      const renderedIds = () => {
        const raw = chart.options.plugins?.annotation?.annotations ?? [];
        const items = Array.isArray(raw) ? raw : Object.values(raw);
        return items.filter(item => item?.type === "scaleBreak")
          .map(item => String(item.id));
      };
      const storedIdsBeforeCleanup = storedIds();
      const renderedIdsBeforeCleanup = renderedIds();
      controller.removeAnnotation("scaleBreak", invalidId);
      controller.update();
      return {
        valueAxis,
        validValue,
        invalidValue,
        validApplicable,
        invalidApplicable,
        minimumPartLengthPixels,
        validPartLengthPixels: Number(validPart.lengthPixels),
        partsWithoutBreakBefore: partsWithoutBreak.length,
        storedIdsBeforeCleanup,
        renderedIdsBeforeCleanup,
        storedIdsAfterCleanup: storedIds(),
        renderedIdsAfterCleanup: renderedIds()
      };
    })()`);
  }

  readBarScaleBreakIds(): Promise<{ stored: string[]; rendered: string[] }> {
    return this.cdp.evaluate(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("диаграмма с разрывом шкалы не найдена");
      const stored = (controller.currentChartData.getAnnotations?.().scaleBreak ?? [])
        .map(item => String(item.id));
      const raw = chart.options.plugins?.annotation?.annotations ?? [];
      const items = Array.isArray(raw) ? raw : Object.values(raw);
      const rendered = items.filter(item => item?.type === "scaleBreak")
        .map(item => String(item.id));
      return { stored, rendered };
    })()`);
  }

  setBarLegendTransition(
    property: BarLegendTransitionProperty,
    phase: BarAxisTransitionPhase
  ): Promise<BarLegendTransitionState> {
    return this.cdp.evaluate<BarLegendTransitionState>(`(async () => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      if (!controller) throw new Error("legend transition bar не найден");
      const data = controller.currentChartData;
      const property = ${quote(property)};
      const phase = ${quote(phase)};
      if (property === "visibility") {
        controller.setPluginProperty(
          "legend", "display", phase === "value-a" ? false : true, true, true
        );
      } else if (property === "position") {
        const value = phase === "value-a" ? "bottom" :
          phase === "value-b" ? "right" : "top";
        controller.setPluginProperty("legend", "position", value, true, true);
      } else if (property === "data-table") {
        controller.setPluginProperty(
          "datatable", "display", phase === "value-a", true, true
        );
      } else if (phase === "value-a") {
        controller.detachLegend();
        data.endChange("legend-transition");
        controller.update();
      } else {
        const context = controller.contextService.getContext("legend");
        context.detached = false;
        context.externalId = undefined;
        const dependencies = controller.dependenciesService.getDependencies();
        for (let index = dependencies.length - 1; index >= 0; index -= 1) {
          if (dependencies[index].type === "legend") dependencies.splice(index, 1);
        }
        data.chartOptions.plugins.legend.display = true;
        data.endChange("legend-transition");
        controller.update();
      }
      await new Promise(resolve => setTimeout(resolve, 150));
      const context = controller.contextService.getContext("legend");
      const legend = data.chartOptions.plugins.legend;
      const table = data.chartOptions.plugins.datatable ?? { display: false };
      const current = property === "visibility" ? legend.display :
        property === "position" ? legend.position :
        property === "data-table" ? table.display : context.detached;
      const preset = property === "position" ?
        current === "bottom" ? "value-a" : current === "right" ? "value-b" :
          current === "top" ? "initial" : "unknown" :
        current === true ? "value-a" : current === false ? "initial" : "unknown";
      const normalizedPreset = property === "visibility" ?
        legend.display === false ? "value-a" : "initial" : preset;
      return {
        property, preset: normalizedPreset,
        legendDisplay: legend.display !== false,
        legendPosition: String(legend.position ?? "top"),
        dataTableDisplay: table.display === true,
        detached: context.detached === true,
        externalId: typeof context.externalId === "string" ? context.externalId : null,
        model: JSON.parse(data.serialize())
      };
    })()`);
  }

  readBarLegendTransition(
    property: BarLegendTransitionProperty
  ): Promise<BarLegendTransitionState> {
    return this.cdp.evaluate<BarLegendTransitionState>(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      if (!controller) throw new Error("legend transition bar не найден");
      const data = controller.currentChartData;
      const property = ${quote(property)};
      const context = controller.contextService.getContext("legend");
      const legend = data.chartOptions.plugins.legend;
      const table = data.chartOptions.plugins.datatable ?? { display: false };
      const preset = property === "position" ?
        legend.position === "bottom" ? "value-a" :
          legend.position === "right" ? "value-b" :
          (legend.position ?? "top") === "top" ? "initial" : "unknown" :
        property === "visibility" ?
          legend.display === false ? "value-a" : "initial" :
        property === "data-table" ?
          table.display === true ? "value-a" : "initial" :
        context.detached === true ? "value-a" : "initial";
      return {
        property, preset,
        legendDisplay: legend.display !== false,
        legendPosition: String(legend.position ?? "top"),
        dataTableDisplay: table.display === true,
        detached: context.detached === true,
        externalId: typeof context.externalId === "string" ? context.externalId : null,
        model: JSON.parse(data.serialize())
      };
    })()`);
  }

  setBarAxisTransition(
    property: BarAxisTransitionProperty,
    phase: BarAxisTransitionPhase
  ): Promise<BarAxisTransitionState> {
    return this.cdp.evaluate<BarAxisTransitionState>(`(async () => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для axis transition не найден");
      }
      const property = ${quote(property)};
      const phase = ${quote(phase)};
      const indexAxis = chart.options.indexAxis === "y" ? "y" : "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      const defaultPosition = indexAxis === "x" ? "bottom" : "left";
      const targets = {
        visibility: { initial: true, "value-a": false, "value-b": "auto", reset: true },
        position: {
          initial: defaultPosition,
          "value-a": indexAxis === "x" ? "top" : "right",
          "value-b": "center",
          reset: defaultPosition
        },
        style: { initial: 1, "value-a": 3, "value-b": 5, reset: 1 },
        range: { initial: undefined, "value-a": 0, "value-b": -20, reset: undefined }
      };
      const target = targets[property][phase];
      const axis = property === "visibility" || property === "position" ?
        indexAxis : valueAxis;
      const prop = property === "visibility" ? "display" :
        property === "position" ? "position" :
        property === "style" ? "grid.lineWidth" : "min";
      controller.editScale(axis, { mode: "set", prop, value: target }, true);
      await new Promise(resolve => setTimeout(resolve, 150));
      const scale = chart.options.scales[axis];
      const current = property === "visibility" ? scale.display :
        property === "position" ? scale.position :
        property === "style" ? scale.grid?.lineWidth : scale.min;
      const expected = targets[property];
      const preset = Object.is(current, expected["value-a"]) ? "value-a" :
        Object.is(current, expected["value-b"]) ? "value-b" :
        Object.is(current, expected.initial) || Object.is(current, expected.reset) ?
          "initial" : "unknown";
      return {
        property, preset, indexAxis, valueAxis,
        display: scale.display ?? null,
        position: typeof scale.position === "string" ? scale.position : null,
        lineWidth: typeof scale.grid?.lineWidth === "number" ?
          scale.grid.lineWidth : null,
        min: typeof scale.min === "number" ? scale.min : null,
        model: JSON.parse(controller.currentChartData.serialize())
      };
    })()`);
  }

  readBarAxisTransition(
    property: BarAxisTransitionProperty
  ): Promise<BarAxisTransitionState> {
    return this.cdp.evaluate<BarAxisTransitionState>(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("axis transition bar не найден");
      const property = ${quote(property)};
      const indexAxis = chart.options.indexAxis === "y" ? "y" : "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      const defaultPosition = indexAxis === "x" ? "bottom" : "left";
      const targets = {
        visibility: { initial: true, "value-a": false, "value-b": "auto" },
        position: {
          initial: defaultPosition,
          "value-a": indexAxis === "x" ? "top" : "right",
          "value-b": "center"
        },
        style: { initial: 1, "value-a": 3, "value-b": 5 },
        range: { initial: undefined, "value-a": 0, "value-b": -20 }
      };
      const axis = property === "visibility" || property === "position" ?
        indexAxis : valueAxis;
      const scale = chart.options.scales[axis];
      const current = property === "visibility" ? scale.display :
        property === "position" ? scale.position :
        property === "style" ? scale.grid?.lineWidth : scale.min;
      const expected = targets[property];
      const preset = Object.is(current, expected["value-a"]) ? "value-a" :
        Object.is(current, expected["value-b"]) ? "value-b" :
        Object.is(current, expected.initial) ? "initial" : "unknown";
      return {
        property, preset, indexAxis, valueAxis,
        display: scale.display ?? null,
        position: typeof scale.position === "string" ? scale.position : null,
        lineWidth: typeof scale.grid?.lineWidth === "number" ?
          scale.grid.lineWidth : null,
        min: typeof scale.min === "number" ? scale.min : null,
        model: JSON.parse(controller.currentChartData.serialize())
      };
    })()`);
  }

  setBarAnnotationStyle(
    transition: BarAnnotationStyleTransition
  ): Promise<BarAnnotationStyleState> {
    return this.cdp.evaluate<BarAnnotationStyleState>(`(async () => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry
        .getEditorController?.()?.getChartController();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("controller bar для style transition не найден");
      }
      const id = "transition-annotation-style";
      const valueAxis = chart.options.indexAxis === "y" ? "x" : "y";
      const states = {
        initial: { value: 10, borderWidth: 1, borderDash: [0, 0] },
        "value-a": { value: 18, borderWidth: 3, borderDash: [6, 3] },
        "value-b": { value: 24, borderWidth: 5, borderDash: [2, 2] },
        reset: { value: 10, borderWidth: 1, borderDash: [0, 0] }
      };
      const target = states[${quote(transition)}];
      let item = controller.getAnnotation("levelLine", id);
      if (${quote(transition)} === "initial") {
        if (item) controller.removeAnnotation("levelLine", id);
        controller.addAnnotation("levelLine", {
          id, ...target, [valueAxis + "ScaleID"]: valueAxis,
          labelFormat: {}
        });
      } else {
        if (!item) throw new Error("style transition annotation не найдена");
        controller.editAnnotation("levelLine", item, target, true);
      }
      controller.update();
      await new Promise(resolve => setTimeout(resolve, 200));
      item = controller.getAnnotation("levelLine", id);
      const dash = Array.isArray(item?.borderDash) ? item.borderDash : [];
      const preset = item?.value === 18 && item?.borderWidth === 3 &&
          JSON.stringify(dash) === JSON.stringify([6, 3]) ? "value-a" :
        item?.value === 24 && item?.borderWidth === 5 &&
          JSON.stringify(dash) === JSON.stringify([2, 2]) ? "value-b" :
        item?.value === 10 && item?.borderWidth === 1 &&
          JSON.stringify(dash) === JSON.stringify([0, 0]) ? "default" :
        "unknown";
      return {
        preset,
        exists: Boolean(item),
        value: typeof item?.value === "number" ? item.value : null,
        borderWidth: typeof item?.borderWidth === "number" ?
          item.borderWidth : null,
        borderDash: dash,
        model: controller.currentChartData.getAnnotations()
      };
    })()`);
  }

  readBarAnnotationStyle(): Promise<BarAnnotationStyleState> {
    return this.cdp.evaluate<BarAnnotationStyleState>(`(() => {
      const controller = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow?.SliderChartEditor?.registry
        .getEditorController?.()?.getChartController();
      if (!controller) {
        throw new Error("controller bar для чтения style transition не найден");
      }
      const item = controller.getAnnotation(
        "levelLine", "transition-annotation-style"
      );
      const dash = Array.isArray(item?.borderDash) ? item.borderDash : [];
      const preset = item?.value === 18 && item?.borderWidth === 3 &&
          JSON.stringify(dash) === JSON.stringify([6, 3]) ? "value-a" :
        item?.value === 24 && item?.borderWidth === 5 &&
          JSON.stringify(dash) === JSON.stringify([2, 2]) ? "value-b" :
        item?.value === 10 && item?.borderWidth === 1 &&
          JSON.stringify(dash) === JSON.stringify([0, 0]) ? "default" :
        "unknown";
      return {
        preset,
        exists: Boolean(item),
        value: typeof item?.value === "number" ? item.value : null,
        borderWidth: typeof item?.borderWidth === "number" ?
          item.borderWidth : null,
        borderDash: dash,
        model: controller.currentChartData.getAnnotations()
      };
    })()`);
  }

  async setBarDataLinkSettings(
    caseName: BarDataLinkState["caseName"]
  ): Promise<BarDataLinkState> {
    return this.cdp.evaluate<BarDataLinkState>(`(() => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const data = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()?.getChartController()
        ?.currentChartData;
      const linksController = data?.linksController;
      if (!data || !linksController) {
        throw new Error("controller data links bar не найден");
      }
      const links = data.getDataLinks();
      links.splice(0, links.length);
      const checks = {};
      const make = (id, path, sheet = "Data", range = "A1:C3") => ({
        id, type: "file", path, sheet, range,
        hash: "autotest-hash", position: { row: 0, column: 0 },
        updatable: true
      });
      if (${quote(caseName)} === "create-update-path") {
        links.push(make("auto-link", "C:\\\\SliderDiagram\\\\data-v1.xlsx"));
        data.endChange("ChartDataLinksController");
        checks.manager = linksController.hasLinks === true;
        checks.fileCreated = links[0]?.type === "file";
        checks.update = linksController.update("auto-link", {
          hash: "autotest-hash-updated"
        }) && links[0]?.hash === "autotest-hash-updated";
        checks.changePath = linksController.update("auto-link", {
          path: "C:\\\\SliderDiagram\\\\data-v2.xlsx"
        }) && links[0]?.path.endsWith("data-v2.xlsx");
      } else {
        links.push(make("missing-file", "C:\\\\missing\\\\no-file.xlsx"));
        links.push(make("missing-sheet", "C:\\\\SliderDiagram\\\\data.xlsx", "Missing"));
        links.push(make("missing-range", "C:\\\\SliderDiagram\\\\data.xlsx", "Data", "ZZ999:ZZ1000"));
        data.endChange("ChartDataLinksController");
        linksController._statuses = [
          { id: "missing-file", status: "error", hash: "" },
          { id: "missing-sheet", status: "error", hash: "" },
          { id: "missing-range", status: "error", hash: "" }
        ];
        linksController.updateMainStatus?.();
        checks.missingFile = links.some(x => x.id === "missing-file");
        checks.missingSheet = links.some(x => x.sheet === "Missing");
        checks.missingRange = links.some(x => x.range === "ZZ999:ZZ1000");
        checks.status = linksController.statuses.every(x => x.status === "error");
        const saved = { ...links[0] };
        checks.break = linksController.remove("missing-file");
        links.push(saved);
        data.endChange("ChartDataLinksController");
        checks.restore = links.some(x => x.id === "missing-file");
      }
      return { caseName: ${quote(caseName)}, checks, links: links.map(x => ({ ...x })) };
    })()`);
  }

  async importBarDataLinkFromXlsx(
    filePath: string,
    sheet: string,
    range: string
  ): Promise<BarXlsxLinkState> {
    return this.cdp.evaluate<BarXlsxLinkState>(`(async () => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const editor = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.();
      const chartData = editor?.getChartController?.()?.currentChartData;
      const xlsxController = editor?.XLSXController;
      const chartSpreadsheet = editor?.chartSpreadsheet;
      if (!editor || !chartData || !xlsxController || !chartSpreadsheet) {
        throw new Error("XLSX/link controller bar не найден");
      }

      const decodeCell = address => {
        const match = /^([A-Z]+)([1-9][0-9]*)$/i.exec(address);
        if (!match) throw new Error("некорректная XLSX-ячейка: " + address);
        let column = 0;
        for (const char of match[1].toUpperCase()) {
          column = column * 26 + char.charCodeAt(0) - 64;
        }
        return { r: Number(match[2]) - 1, c: column - 1 };
      };
      const parts = ${quote(range)}.split(":");
      const numericRange = {
        s: decodeCell(parts[0]),
        e: decodeCell(parts[1] || parts[0])
      };
      const source = await xlsxController.getFileSheetData(
        ${quote(filePath)}, ${quote(sheet)}, numericRange
      );
      if (!source) {
        throw new Error("лист или диапазон XLSX не найден");
      }
      const rows = source.data;
      if (!rows.length || !rows.some(row => row?.length)) {
        throw new Error("диапазон XLSX не содержит данных");
      }
      const cells = [];
      rows.forEach((row, rowIndex) => row?.forEach((cell, columnIndex) => {
        if (!cell) return;
        cells.push({
          row: numericRange.s.r + rowIndex + 1,
          column: numericRange.s.c + columnIndex + 1,
          value: cell.v ?? null,
          display: String(cell.m ?? ""),
          format: String(cell.ct?.fa ?? "General"),
          type: String(cell.ct?.t ?? "g"),
          background: cell.bg,
          formula: typeof cell.f === "string" ? cell.f : undefined
        });
      }));

      const hidden = source.hideConfig;
      const existing = [...chartData.getDataLinks()];
      for (const link of existing) chartData.linksController.remove(link.id);
      const link = {
        type: "file",
        path: ${quote(filePath)},
        sheet: ${quote(sheet)},
        range: ${quote(range)},
        updatable: true
      };
      const position = { row: 0, column: 0 };
      const targetRange = {
        s: { r: position.row, c: position.column },
        e: {
          r: position.row + rows.length - 1,
          c: position.column + Math.max(...rows.map(row => row?.length ?? 0)) - 1
        }
      };
      chartSpreadsheet.addNewRanges([{
        link, range: targetRange, data: rows, hideConfig: hidden
      }]);
      await new Promise(resolve => setTimeout(resolve, 300));
      const applied = await chartSpreadsheet.applyChanges();
      const linkId = chartData.getDataLinks()[0]?.id;
      if (!linkId || applied.some(item => item.status === "rejected")) {
        throw new Error("привязка XLSX не применена к компактному листу");
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      return {
        path: ${quote(filePath)},
        sheet: ${quote(sheet)},
        range: ${quote(range)},
        linkId,
        cells,
        links: chartData.getDataLinks().map(item => ({ ...item })),
        model: JSON.parse(chartData.serialize())
      };
    })()`);
  }

  async readBarSpreadsheetCells(): Promise<BarXlsxCellState[]> {
    return this.cdp.evaluate<BarXlsxCellState[]>(`(() => {
      const frame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const data = frame?.contentWindow?.luckysheet?.getSheetData?.();
      if (!Array.isArray(data)) {
        throw new Error("данные Luckysheet bar не найдены");
      }
      const cells = [];
      data.forEach((row, rowIndex) => row?.forEach((cell, columnIndex) => {
        if (!cell) return;
        cells.push({
          row: rowIndex + 1,
          column: columnIndex + 1,
          value: cell.v ?? null,
          display: String(cell.m ?? ""),
          format: String(cell.ct?.fa ?? "General"),
          type: String(cell.ct?.t ?? "g"),
          background: cell.bg,
          formula: typeof cell.f === "string" ? cell.f : undefined
        });
      }));
      return cells;
    })()`);
  }

  async importBarDataLinkFromOpenedWorkbook():
  Promise<BarOpenedWorkbookLinkState> {
    return this.cdp.evaluate<BarOpenedWorkbookLinkState>(`(async () => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const win = pluginFrame?.contentWindow;
      const doc = pluginFrame?.contentDocument;
      const editor = win?.SliderChartEditor?.registry
        .getEditorController?.();
      const chartData = editor?.getChartController?.()?.currentChartData;
      if (!win || !doc || !editor || !chartData) {
        throw new Error("editor/link controller bar не найден");
      }

      const requests = [];
      const originalFetch = win.fetch.bind(win);
      win.fetch = async (...args) => {
        const url = String(args[0]?.url ?? args[0] ?? "");
        try {
          const response = await originalFetch(...args);
          requests.push({ url, ok: response.ok, status: response.status });
          return response;
        } catch (error) {
          requests.push({
            url,
            error: error instanceof Error ? error.message : String(error)
          });
          throw error;
        }
      };

      let thrownError;
      let mergeOpened = false;
      try {
        await editor.openXLSXSpreadsheetPreview({ path: "file_open" });
        const mergeDeadline = Date.now() + 4000;
        while (!doc.querySelector("#btApplyRangeMerge") &&
          Date.now() < mergeDeadline) {
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        mergeOpened = Boolean(doc.querySelector("#btApplyRangeMerge"));
        if (mergeOpened) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          doc.querySelector("#btApplyRangeMerge")?.click();
          const linkDeadline = Date.now() + 6000;
          while (chartData.getDataLinks().length === 0 &&
            Date.now() < linkDeadline) {
            await new Promise(resolve => setTimeout(resolve, 250));
          }
        }
      } catch (error) {
        thrownError = error instanceof Error ? error.message : String(error);
      } finally {
        win.fetch = originalFetch;
      }

      const errorTexts = [...doc.querySelectorAll(
        '.dialog_window, [role="dialog"], .modal, .alert, .toast'
      )].filter(item => {
        const style = win.getComputedStyle(item);
        return style.display !== "none" && style.visibility !== "hidden";
      }).map(item => item.textContent?.trim() ?? "").filter(Boolean);
      const cells = [];
      const sheetData = win.luckysheet?.getSheetData?.();
      if (Array.isArray(sheetData)) {
        sheetData.forEach((row, rowIndex) => row?.forEach(
          (cell, columnIndex) => {
            if (!cell) return;
            cells.push({
              row: rowIndex + 1,
              column: columnIndex + 1,
              value: cell.v ?? null,
              display: String(cell.m ?? ""),
              format: String(cell.ct?.fa ?? "General"),
              type: String(cell.ct?.t ?? "g"),
              background: cell.bg
            });
          }
        ));
      }
      const links = chartData.getDataLinks().map(item => ({ ...item }));
      return {
        success: mergeOpened && links.length > 0,
        mergeOpened,
        errorTexts,
        thrownError,
        requests,
        links,
        cells
      };
    })()`);
  }

  async refreshBarDataLinkFromXlsx(
    filePath?: string,
    sheet?: string,
    range?: string
  ): Promise<BarXlsxRefreshState> {
    return this.cdp.evaluate<BarXlsxRefreshState>(`(async () => {
      const frame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const win = frame?.contentWindow;
      const editor = win?.SliderChartEditor?.registry
        .getEditorController?.();
      const chartData = editor?.getChartController?.()?.currentChartData;
      if (!editor || !chartData || !win?.luckysheet) {
        throw new Error("XLSX/link controller bar не найден");
      }
      const links = chartData.getDataLinks();
      const link = links[0];
      if (!link) throw new Error("активная XLSX-привязка не найдена");
      const beforeSerialized = chartData.serialize();
      const nextPath = ${quote(filePath ?? "")};
      if (nextPath) {
        chartData.linksController.update(link.id, {
          path: nextPath, updatable: true
        });
      }
      const nextSheet = ${quote(sheet ?? "")};
      const nextRange = ${quote(range ?? "")};
      if (nextSheet || nextRange) {
        chartData.linksController.update(link.id, {
          ...(nextSheet ? { sheet: nextSheet } : {}),
          ...(nextRange ? { range: nextRange } : {}),
          updatable: true
        });
      }

      const decodeCell = address => {
        const match = /^([A-Z]+)([1-9][0-9]*)$/i.exec(address);
        if (!match) throw new Error("некорректная XLSX-ячейка: " + address);
        let column = 0;
        for (const char of match[1].toUpperCase()) {
          column = column * 26 + char.charCodeAt(0) - 64;
        }
        return { r: Number(match[2]) - 1, c: column - 1 };
      };
      const parts = link.range.split(":");
      const numericRange = {
        s: decodeCell(parts[0]), e: decodeCell(parts[1] || parts[0])
      };
      let source;
      let error;
      try {
        source = await editor.XLSXController.getFileSheetData(
          link.path, link.sheet, numericRange
        );
        await chartData.linksController.updateStatus(true);
        if (source?.data) await editor.updateDataLinks();
        await chartData.linksController.updateStatus(true);
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
        try {
          await chartData.linksController.updateStatus(true);
        } catch (statusCause) {
          const statusError = statusCause instanceof Error ?
            statusCause.message : String(statusCause);
          error += "; status: " + statusError;
        }
      }

      const cells = [];
      win.luckysheet.getSheetData().forEach(
        (row, rowIndex) => row?.forEach((cell, columnIndex) => {
          if (!cell) return;
          cells.push({
            row: rowIndex + 1,
            column: columnIndex + 1,
            value: cell.v ?? null,
            display: String(cell.m ?? ""),
            format: String(cell.ct?.fa ?? "General"),
            type: String(cell.ct?.t ?? "g"),
            background: cell.bg
          });
        })
      );
      const sourceCells = [];
      source?.data?.forEach(
        (row, rowIndex) => row?.forEach((cell, columnIndex) => {
          if (!cell) return;
          sourceCells.push({
            row: rowIndex + 1,
            column: columnIndex + 1,
            value: cell.v ?? null,
            display: String(cell.m ?? ""),
            format: String(cell.ct?.fa ?? "General"),
            type: String(cell.ct?.t ?? "g"),
            background: cell.bg
          });
        })
      );
      return {
        changed: beforeSerialized !== chartData.serialize(),
        ...(error ? { error } : {}),
        mainStatus: String(chartData.linksController.mainStatus),
        statuses: chartData.linksController.statuses.map(item => ({
          id: item.id,
          status: String(item.status),
          hash: item.hash
        })),
        links: links.map(item => ({ ...item })),
        cells,
        sourceCells,
        model: JSON.parse(chartData.serialize())
      };
    })()`);
  }

  async readBarWatermarkState(): Promise<BarWatermarkState> {
    return this.cdp.evaluate<BarWatermarkState>(`(() => {
      const hostDoc = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument;
      const pluginFrame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(frame => frame.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.());
      const editor = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.();
      const controller = editor?.getChartController();
      const savedUser = JSON.parse(
        pluginFrame?.contentWindow?.localStorage?.getItem("slider_userInfo") ||
        "{}"
      );
      const rawLicense = savedUser.license ?? "FREE";
      const license = String(rawLicense).toUpperCase() === "BUSINESS"
        ? "ENTERPRISE"
        : String(rawLicense).toUpperCase();
      if (!controller?.config) throw new Error("watermark config не найден");
      return {
        license,
        rawLicense,
        exportWithWatermark: controller.config.exportWithWatermark === true,
        watermarkConfigured: typeof controller.config.watermark?.base64 === "string" &&
          controller.config.watermark.base64.startsWith("data:image/png;base64,")
      };
    })()`);
  }

  async activateEnterpriseKey(
    key: string
  ): Promise<EnterpriseActivationDiagnostic> {
    if (!key) throw new Error("пустой ENTERPRISE key");
    await this.openLicenseDialog();
    const started = await this.cdp.evaluate<boolean>(`(() => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const win = pluginFrame?.contentWindow;
      const doc = pluginFrame?.contentDocument;
      if (!win || !doc) return false;
      if (!win.__sliderTestActivationRequest) {
        win.__sliderTestActivationRequest = {
          state: "not-observed",
          status: null,
          durationMs: null
        };
        const originalFetch = win.fetch.bind(win);
        win.fetch = async (...args) => {
          const request = args[0];
          const url = typeof request === "string" ? request : request?.url || "";
          if (!/\\/api\\/activation_key(?:$|[?#])/i.test(String(url))) {
            return originalFetch(...args);
          }
          const startedAt = win.performance.now();
          win.__sliderTestActivationRequest = {
            state: "pending",
            status: null,
            durationMs: null
          };
          try {
            const response = await originalFetch(...args);
            win.__sliderTestActivationRequest = {
              state: "completed",
              status: Number(response.status),
              durationMs: Math.round(win.performance.now() - startedAt)
            };
            return response;
          } catch (error) {
            win.__sliderTestActivationRequest = {
              state: "failed",
              status: null,
              durationMs: Math.round(win.performance.now() - startedAt)
            };
            throw error;
          }
        };
      }
      const buttons = () => [...doc.querySelectorAll("button")];
      const keyButton = buttons().find(button =>
        /ввести ключ|установить ключ|enter key|set key/i.test(
          button.textContent || ""
        )
      );
      keyButton?.click();
      return !!keyButton;
    })()`);
    if (!started) throw new Error("UI ввода ENTERPRISE key не найден");
    await this.waitFor(
      `Boolean([...(document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelectorAll(${quote(sliderSelectors.pluginEditorFrame)})
        ?? [])].find(frame => frame.contentDocument
          ?.querySelector('.account_info'))?.contentDocument
          ?.querySelector('dialog[open] input'))`,
      "поле ENTERPRISE key не появилось"
    );
    const focused = await this.cdp.evaluate<boolean>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const input = frame?.contentDocument?.querySelector('dialog[open] input');
      if (!input) return false;
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(
        frame.contentWindow.HTMLInputElement.prototype, "value"
      )?.set;
      setter?.call(input, "");
      input.dispatchEvent(new frame.contentWindow.Event("input", { bubbles: true }));
      return true;
    })()`);
    if (!focused) throw new Error("поле ENTERPRISE key не получило фокус");
    await this.cdp.insertText(key);
    const inputReady = await this.cdp.evaluate<boolean>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const input = frame?.contentDocument?.querySelector('dialog[open] input');
      return Boolean(input && input.value.length > 0);
    })()`);
    if (!inputReady) throw new Error("ENTERPRISE key не введён в видимое поле");
    const submitted = await this.cdp.evaluate<boolean>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const buttons = [...(frame?.contentDocument?.querySelectorAll(
        'dialog[open] button'
      ) ?? [])];
      const activate = buttons.find(button =>
        /актив|activate/i.test(button.textContent || "")
      );
      activate?.click();
      return !!activate;
    })()`);
    if (!submitted) throw new Error("UI активации ENTERPRISE key не найден");
    const deadline = Date.now() + this.timeoutMs;
    let diagnostic: EnterpriseActivationDiagnostic;
    do {
      diagnostic = await this.readLicenseDialogDiagnostic();
      if (diagnostic.status === "activated") break;
      if (diagnostic.status === "rejected") {
        throw new EnterpriseActivationError(diagnostic);
      }
      if (this.pollIntervalMs > 0) {
        await new Promise(resolve => setTimeout(resolve, this.pollIntervalMs));
      }
    } while (Date.now() < deadline);
    if (diagnostic.status !== "activated") {
      throw new EnterpriseActivationError(diagnostic, new Error(
        "ENTERPRISE activation did not reach a terminal UI state"
      ));
    }
    // Ручной сценарий показывает обновлённую роль примерно через три секунды.
    // Не закрываем account dialog в тот же event-loop tick, чтобы product
    // handlers успели завершить сохранение роли и обновление plugin frames.
    await new Promise(resolve => setTimeout(resolve, 3_000));
    await this.closeLicenseDialog();
    await new Promise(resolve => setTimeout(resolve, 500));
    return diagnostic;
  }

  async changeBarDataLinkFileFromManager(
    filePath: string
  ): Promise<BarXlsxPathChangeState> {
    return this.cdp.evaluate<BarXlsxPathChangeState>(`(async () => {
      const hostDoc = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument;
      const waitFor = async (read, description, timeout = 15000) => {
        const deadline = Date.now() + timeout;
        while (Date.now() < deadline) {
          const value = read();
          if (value) return value;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error(description);
      };
      const tab = hostDoc?.querySelector(${quote(sliderSelectors.tabLink)});
      if (tab instanceof HTMLElement) tab.click();
      const linksButton = await waitFor(
        () => hostDoc?.querySelector('#btn-links button'),
        "кнопка «Привязки» не найдена"
      );
      linksButton.click();
      const managerFrame = await waitFor(
        () => [...hostDoc.querySelectorAll('iframe')].find(item =>
          item.contentDocument?.querySelector('.main_container')
        ),
        "окно управления привязками не открылось"
      );
      const managerWindow = managerFrame.contentWindow;
      const managerDocument = managerFrame.contentDocument;
      if (!managerWindow || !managerDocument) {
        throw new Error("документ окна управления привязками недоступен");
      }
      managerWindow.AscDesktopEditor.OpenFilenameDialog =
        (_filter, _multiple, callback) => callback(${quote(filePath)});

      const selectButton = await waitFor(
        () => managerDocument.querySelector(
          '.select .select_readonly_input'
        ),
        "переключатель группировки привязок не найден"
      );
      selectButton.click();
      const sourceOption = await waitFor(
        () => [...managerDocument.querySelectorAll('.contextMenu-item')]
          .find(item => /источник|source/i.test(
            item.textContent?.trim() || ''
          ) && !item.classList.contains('select_readonly_input')),
        "вариант группировки по источникам не найден"
      );
      sourceOption.click();

      const changeButton = await waitFor(
        () => [...managerDocument.querySelectorAll('button')].find(button =>
          /измен|смен/i.test(button.textContent?.trim() || '')
        ),
        "действие смены файла не найдено"
      );
      changeButton.click();
      const confirmationButton = await waitFor(
        () => managerDocument.querySelector('.dialog_buttons button'),
        "подтверждение смены файла не появилось"
      );
      confirmationButton.click();

      await new Promise(resolve => setTimeout(resolve, 2500));
      const errorDialog = [...managerDocument.querySelectorAll(
        'dialog.slider-modal[open]'
      )].find(dialog => /ошибка|error/i.test(
        dialog.querySelector('.header')?.textContent || ''
      ));
      const errorText = errorDialog?.textContent?.replace(/\\s+/g, ' ').trim()
        || '';
      const closeError = errorDialog?.querySelector('.button__close');
      if (closeError instanceof HTMLElement) closeError.click();
      await managerWindow.closeWindow?.();
      return {
        requestedPath: ${quote(filePath)},
        confirmationShown: true,
        errorShown: Boolean(errorText),
        errorText
      };
    })()`);
  }

  async readBarDataLinkRuntimeState(): Promise<BarDataLinkRuntimeState> {
    return this.cdp.evaluate<BarDataLinkRuntimeState>(`(() => {
      const frame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const win = frame?.contentWindow;
      const chartData = win?.SliderChartEditor?.registry
        .getEditorController?.()?.getChartController?.()?.currentChartData;
      if (!chartData || !win?.luckysheet) {
        throw new Error("состояние привязок редактора не найдено");
      }
      const cells = [];
      win.luckysheet.getSheetData().forEach(
        (row, rowIndex) => row?.forEach((cell, columnIndex) => {
          if (!cell) return;
          cells.push({
            row: rowIndex + 1,
            column: columnIndex + 1,
            value: cell.v ?? null,
            display: String(cell.m ?? ""),
            format: String(cell.ct?.fa ?? "General"),
            type: String(cell.ct?.t ?? "g"),
            background: cell.bg
          });
        })
      );
      return {
        links: chartData.getDataLinks().map(item => ({ ...item })),
        cells,
        model: JSON.parse(chartData.serialize())
      };
    })()`);
  }

  // Открывает старое окно «Перемещение привязок» штатным путём links.edit,
  // а не прямым вызовом editor.openLinksMergeWindow из спеки.
  async openLinksMoveWindow(): Promise<void> {
    await this.openDataLinksModal();
    await this.waitFor(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      return [...(doc?.querySelectorAll("dialog[open] button") ?? [])].some(
        button => /^(изменить|change)$/i.test(button.textContent?.trim() ?? "")
      );
    })()`, "действие «Изменить» привязки не найдено");
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const button = [...(doc?.querySelectorAll("dialog[open] button") ?? [])].find(
        candidate => /^(изменить|change)$/i.test(candidate.textContent?.trim() ?? "")
      );
      if (!button || button.disabled) return false;
      button.click();
      return true;
    })()`);
    if (!clicked) throw new Error("не удалось открыть окно «Перемещение привязок»");
    await this.waitFor(`Boolean(document.querySelector(${quote(sliderSelectors.editorFrame)})
      ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
      ?.contentDocument?.querySelector("#btApplyRangeMerge"))`,
    "окно «Перемещение привязок» не открылось");
  }

  // Native drag диапазона привязки внутри окна «Перемещение привязок».
  // Сдвиг задаётся в строках/столбцах, координаты берутся из фактического layout.
  async moveLinkedRange(
    rowShift: number,
    columnShift: number
  ): Promise<{ from: { x: number; y: number }; to: { x: number; y: number } }> {
    if (!Number.isInteger(rowShift) || !Number.isInteger(columnShift) ||
        (!rowShift && !columnShift)) {
      throw new Error("Сдвиг привязки: ненулевые целые строки/столбцы");
    }
    await this.waitFor(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow, doc = frame?.contentDocument;
      const sheet = win?.luckysheet, current = sheet?.getSheet?.();
      const files = sheet?.getLuckysheetfile?.();
      const file = files?.find(item => String(item.index) === String(current?.index)) ?? files?.[0];
      const columns = file?.visibledatacolumn, rows = file?.visibledatarow;
      if (!Array.isArray(columns) || !Array.isArray(rows) ||
          columns.length < 2 || rows.length < 2) return false;
      if (![columns[0], columns[1], rows[0], rows[1]].every(Number.isFinite)) return false;
      if (!(columns[1] > columns[0]) || !(rows[1] > rows[0])) return false;
      const visible = [...(doc?.querySelectorAll(".selection-container") ?? [])]
        .filter(item => { const rect = item.getBoundingClientRect(); return rect.width > 0 && rect.height > 0; });
      if (visible.length !== 1) return false;
      const element = visible[0], box = element.getBoundingClientRect();
      if (win.getComputedStyle(element).cursor !== "move") return false;
      const hit = doc.elementFromPoint(
        box.x + Math.min(20, box.width / 2),
        box.y + Math.min(10, box.height / 2)
      );
      return Boolean(hit && element.contains(hit));
    })()`, "таблица «Перемещение привязок» не готова к native drag");
    const geometry = await this.cdp.evaluate<{ x: number; y: number; dx: number; dy: number }>(`(() => {
      const outer = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const frame = outer?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow, doc = frame?.contentDocument;
      const element = [...doc.querySelectorAll(".selection-container")]
        .find(item => item.getBoundingClientRect().width > 0);
      if (!element) throw new Error("диапазон привязки не найден");
      const rect = element.getBoundingClientRect();
      const sheet = win.luckysheet.getLuckysheetfile()
        .find(item => item.index === win.luckysheet.getSheet().index);
      const columns = sheet.visibledatacolumn, rows = sheet.visibledatarow;
      const host = outer.getBoundingClientRect(), plugin = frame.getBoundingClientRect();
      return {
        x: host.x + plugin.x + rect.x + Math.min(20, rect.width / 2),
        y: host.y + plugin.y + rect.y + Math.min(10, rect.height / 2),
        dx: ${columnShift} * (columns[1] - columns[0]),
        dy: ${rowShift} * (rows[1] - rows[0])
      };
    })()`);
    if (![geometry.x, geometry.y, geometry.dx, geometry.dy].every(Number.isFinite)) {
      throw new Error("Геометрия native drag привязки не определена");
    }
    const from = { x: geometry.x, y: geometry.y };
    const to = { x: geometry.x + geometry.dx, y: geometry.y + geometry.dy };
    const drag = this.cdp.dispatchMouseDrag?.bind(this.cdp);
    if (drag) {
      await drag(from, to);
    } else {
      await this.cdp.dispatchMouseDown(from.x, from.y);
      for (let step = 1; step <= 6; step += 1) {
        await this.cdp.dispatchMouseMove(
          from.x + (to.x - from.x) * step / 6,
          from.y + (to.y - from.y) * step / 6
        );
      }
      await this.cdp.dispatchMouseUp(to.x, to.y);
    }
    return { from, to };
  }

  // Кнопка «Удалить данные без привязок» доступна только в окне
  // «Перемещение привязок» (links.edit → openLinksMergeWindow).
  async clearNotLinkedData(): Promise<void> {
    await this.clickNativeElement(
      `doc.querySelector("#btClearDataOutOfRanges")`,
      "кнопка «Удалить данные без привязок» недоступна"
    );
    await this.settleSpreadsheet();
  }

  async applyLinksMoveWindow(): Promise<void> {
    await this.clickNativeElement(
      `doc.querySelector("#btApplyRangeMerge")`,
      "кнопка сохранения окна «Перемещение привязок» недоступна"
    );
    await this.waitFor(`!document.querySelector(${quote(sliderSelectors.editorFrame)})
      ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
      ?.contentDocument?.querySelector("#btApplyRangeMerge")`,
    "окно «Перемещение привязок» не закрылось после сохранения");
  }

  async removeBarDataLinkFromEditor(): Promise<BarDataLinkRuntimeState> {
    await this.openDataLinksModal();
    await this.cdp.evaluate<void>(`(async () => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      if (!doc) throw new Error("редактор диаграммы не найден");
      const deadline = Date.now() + 10000;
      let removeButton;
      while (Date.now() < deadline && !removeButton) {
        removeButton = [...doc.querySelectorAll('dialog[open] button')].find(
          button => /удалить|remove/i.test(button.textContent?.trim() || '')
        );
        if (!removeButton) await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (!removeButton) throw new Error("действие удаления привязки не найдено");
      removeButton.click();
      const modal = doc.querySelector('dialog.slider-modal[open]');
      const closeButton = modal?.querySelector('.button__close');
      if (closeButton instanceof HTMLElement) closeButton.click();
      await new Promise(resolve => setTimeout(resolve, 200));
    })()`);
    return this.readBarDataLinkRuntimeState();
  }

  private async openDataLinksModal(): Promise<void> {
    const opened = await this.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const linksButton = [...(doc?.querySelectorAll("button.wrapper") ?? [])].find(
        button => button.querySelector('svg path[d^="M1.67632"]')
      );
      if (!linksButton || typeof linksButton.click !== "function") return false;
      linksButton.click();
      return true;
    })()`);
    if (!opened) throw new Error("кнопка «Привязки к данным» не найдена");
    await this.waitFor(`Boolean(document.querySelector(${quote(sliderSelectors.editorFrame)})
      ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
      ?.contentDocument?.querySelector("dialog[open]"))`,
    "окно привязок не открылось");
  }

  private async clickNativeElement(elementExpression: string, message: string): Promise<void> {
    await this.waitFor(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      return Boolean(doc && (${elementExpression}));
    })()`, message);
    const point = await this.cdp.evaluate<{ x: number; y: number }>(`(() => {
      const outer = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const frame = outer?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const element = ${elementExpression};
      const rect = element?.getBoundingClientRect();
      if (!rect?.width || !rect.height || element.disabled) throw new Error(${quote(message)});
      const host = outer.getBoundingClientRect(), plugin = frame.getBoundingClientRect();
      return {
        x: host.x + plugin.x + rect.x + rect.width / 2,
        y: host.y + plugin.y + rect.y + rect.height / 2
      };
    })()`);
    await this.cdp.dispatchMouseClick(point.x, point.y);
  }

  private async settleSpreadsheet(): Promise<void> {
    await this.cdp.evaluate<void>(`new Promise(resolve => {
      const win = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow;
      if (!win?.requestAnimationFrame) { resolve(); return; }
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
    })`);
  }

  async readBarFormulaBar(
    row: number,
    column: number
  ): Promise<BarFormulaBarState> {
    return this.cdp.evaluate<BarFormulaBarState>(`(async () => {
      const frame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const sheet = win?.luckysheet;
      if (!win || !doc || !sheet) {
        throw new Error("luckysheet для строки формул не найден");
      }
      sheet.setRangeShow({
        row: [${row}, ${row}],
        column: [${column}, ${column}]
      });
      await new Promise(resolve => setTimeout(resolve, 100));
      const formulaBox = doc.querySelector("#luckysheet-functionbox-cell");
      if (!(formulaBox instanceof win.HTMLElement)) {
        throw new Error("строка формул Luckysheet не найдена");
      }
      const cell = sheet.getSheetData?.()?.[${row}]?.[${column}];
      return {
        row: ${row + 1},
        column: ${column + 1},
        calculatedValue: cell?.v ?? null,
        runtimeDisplay: String(cell?.m ?? ""),
        formulaBar: String(
          formulaBox.innerText ?? formulaBox.textContent ?? ""
        ).trim()
      };
    })()`);
  }

  async readBarSpreadsheetCellVisualFingerprint(
    row: number,
    column: number
  ): Promise<BarSpreadsheetCellVisualFingerprint> {
    return this.cdp.evaluate<BarSpreadsheetCellVisualFingerprint>(`(async () => {
      const frame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const sheet = win?.luckysheet;
      if (!win || !doc || !sheet) {
        throw new Error("luckysheet для visual cell oracle не найден");
      }
      sheet.setRangeShow({
        row: [${row}, ${row}],
        column: [${column}, ${column}]
      });
      await new Promise(resolve => win.setTimeout(resolve, 100));
      const canvas = doc.querySelector("canvas#luckysheetTableContent");
      const main = doc.querySelector("#luckysheet-cell-main");
      const file = sheet.getLuckysheetfile?.()?.find(
        item => item.index === sheet.getSheet?.().index
      ) ?? sheet.getLuckysheetfile?.()?.[0];
      const rows = file?.visibledatarow;
      const columns = file?.visibledatacolumn;
      if (!(canvas instanceof win.HTMLCanvasElement) ||
          !(main instanceof win.HTMLElement) || !rows || !columns) {
        throw new Error("canvas или координаты luckysheet не найдены");
      }
      const scaleX = Math.ceil(win.devicePixelRatio || 1);
      const scaleY = scaleX;
      const left = (${column} === 0 ? 0 : columns[${column - 1}]) + 2;
      const right = columns[${column}] - 2;
      const top = (${row} === 0 ? 0 : rows[${row - 1}]) + 2;
      const bottom = rows[${row}] - 2;
      const canvasRect = canvas.getBoundingClientRect();
      const mainRect = main.getBoundingClientRect();
      const viewportLeft = mainRect.left - canvasRect.left - main.scrollLeft;
      const viewportTop = mainRect.top - canvasRect.top - main.scrollTop;
      const x = Math.max(0, Math.floor((viewportLeft + left) * scaleX));
      const y = Math.max(0, Math.floor((viewportTop + top) * scaleY));
      const width = Math.max(1, Math.floor((right - left) * scaleX));
      const height = Math.max(1, Math.floor((bottom - top) * scaleY));
      const pixels = canvas.getContext("2d", { willReadFrequently: true })
        ?.getImageData(x, y, width, height).data;
      if (!pixels) throw new Error("пиксели ячейки luckysheet недоступны");
      const digest = await crypto.subtle.digest("SHA-256", pixels);
      const background = [pixels[0], pixels[1], pixels[2], pixels[3]];
      let foregroundPixels = 0;
      for (let offset = 0; offset < pixels.length; offset += 4) {
        const delta = Math.max(
          Math.abs(pixels[offset] - background[0]),
          Math.abs(pixels[offset + 1] - background[1]),
          Math.abs(pixels[offset + 2] - background[2]),
          Math.abs(pixels[offset + 3] - background[3])
        );
        if (delta >= 16) foregroundPixels += 1;
      }
      return {
        row: ${row + 1},
        column: ${column + 1},
        fingerprint: [...new Uint8Array(digest)]
          .map(value => value.toString(16).padStart(2, "0"))
          .join(""),
        width,
        height,
        foregroundPixels,
        crop: {
          x,
          y,
          canvasWidth: canvas.width,
          canvasHeight: canvas.height,
          viewportLeft,
          viewportTop
        }
      };
    })()`);
  }

  async deactivateEnterpriseLicense(): Promise<void> {
    await this.openLicenseDialog();
    const started = await this.cdp.evaluate<boolean>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const buttons = [...(frame?.contentDocument?.querySelectorAll(
        'dialog[open] button'
      ) ?? [])];
      const deactivate = buttons.find(button =>
        /деактивировать|deactivate|выйти|log out/i.test(
          button.textContent || ""
        )
      );
      deactivate?.click();
      return !!deactivate;
    })()`);
    if (!started) throw new Error("кнопка деактивации ENTERPRISE не найдена");
    await this.waitFor(
      `Boolean([...(
        [...(document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument?.querySelectorAll(${quote(sliderSelectors.pluginEditorFrame)})
          ?? [])].find(frame => frame.contentDocument
            ?.querySelector('.account_info'))?.contentDocument
          ?.querySelectorAll('dialog[open] button') ?? []
      )].find(button => /^(да|yes)$/i.test((button.textContent || "").trim())))`,
      "подтверждение деактивации ENTERPRISE не появилось"
    );
    const confirmed = await this.cdp.evaluate<boolean>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const yes = [...(frame?.contentDocument?.querySelectorAll(
        'dialog[open] button'
      ) ?? [])].find(button =>
        /^(да|yes)$/i.test((button.textContent || "").trim())
      );
      yes?.click();
      return !!yes;
    })()`);
    if (!confirmed) throw new Error("деактивация ENTERPRISE не подтверждена");
    await this.waitFor(
      `(() => {
        const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument;
        const frame = [...(hostDoc?.querySelectorAll(
          ${quote(sliderSelectors.pluginEditorFrame)}
        ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
        const raw = frame?.contentWindow?.localStorage?.getItem("slider_userInfo");
        const license = raw ? JSON.parse(raw).license : "FREE";
        return String(license).toUpperCase() === "FREE";
      })()`,
      "после деактивации лицензия не перешла в FREE"
    );
    await this.closeLicenseDialog();
  }

  async readStoredLicense(): Promise<{ license: string; rawLicense: string }> {
    return this.cdp.evaluate<{ license: string; rawLicense: string }>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frames = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])];
      const frame = frames.find(item =>
        item.contentDocument?.querySelector('.account_info')
      ) ?? frames.find(item => item.contentWindow?.localStorage
        ?.getItem("slider_userInfo"));
      const raw = frame?.contentWindow?.localStorage?.getItem("slider_userInfo");
      const rawLicense = raw ? JSON.parse(raw).license : "FREE";
      return {
        rawLicense,
        license: String(rawLicense).toUpperCase() === "BUSINESS"
          ? "ENTERPRISE" : String(rawLicense).toUpperCase()
      };
    })()`);
  }

  async readMyTemplatesRoleState(): Promise<MyTemplatesRoleState> {
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const host = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const doc = host?.contentDocument;
      const panel = doc?.querySelector(${quote(sliderSelectors.panel)});
      const candidates = [...(panel?.querySelectorAll(
        'button, a, [role="button"]'
      ) ?? [])];
      const target = candidates.find(element => {
        const marker = [
          element.id, element.textContent, element.getAttribute('title'),
          element.getAttribute('aria-label'), element.getAttribute('data-hint')
        ].filter(Boolean).join(' ');
        return /мои шаблоны|my templates|templates?/i.test(marker);
      });
      target?.click();
      return !!target;
    })()`);
    if (!clicked) {
      throw new Error("кнопка «Мои шаблоны» не найдена в панели SliderDiagram");
    }
    await this.waitFor(
      `(() => {
        const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument;
        const frame = [...(hostDoc?.querySelectorAll(
          ${quote(sliderSelectors.pluginEditorFrame)}
        ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
        return Boolean(frame?.contentDocument?.body?.textContent?.trim());
      })()`,
      "plugin «Мои шаблоны» не загрузил представление"
    );
    const state = await this.cdp.evaluate<MyTemplatesRoleState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const text = (doc?.body?.textContent || "").replace(/\\s+/g, " ").trim();
      const raw = frame?.contentWindow?.localStorage?.getItem("slider_userInfo");
      const rawLicense = raw ? JSON.parse(raw).license : "FREE";
      const license = String(rawLicense).toUpperCase() === "BUSINESS"
        ? "ENTERPRISE" : String(rawLicense).toUpperCase();
      const restricted = /доступны начиная с тарифа|available starting/i.test(text);
      const error = /ошибка|error/i.test(text);
      const empty = /нет доступных шаблонов|no templates/i.test(text);
      return {
        license,
        access: restricted ? "restricted" : "allowed",
        viewMarker: restricted ? "tariff-restriction" :
          error ? "error" : empty ? "empty" : "templates"
      };
    })()`);
    await this.cdp.evaluate(`(() => {
      const win = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow;
      win?.Asc?.plugin?.executeCommand?.("close", "");
      return true;
    })()`);
    await this.waitFor(
      `!document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})`,
      "plugin «Мои шаблоны» не закрылся"
    );
    return state;
  }

  private async openLicenseDialog(): Promise<void> {
    const opened = await this.cdp.evaluate<boolean>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      if (!hostDoc) return false;
      const frames = [...hostDoc.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )];
      if (frames.some(frame => frame.contentDocument
        ?.querySelector('dialog[open] .account_info'))) return true;
      const toolbarInfo = hostDoc.querySelector('#btn-info-slider button');
      const editorInfo = frames.flatMap(frame =>
        [...(frame.contentDocument?.querySelectorAll('button') ?? [])]
      ).find(button => button.querySelector('svg[viewBox="0 0 5 24"]'));
      const info = toolbarInfo || editorInfo;
      info?.click();
      return !!info;
    })()`);
    if (!opened) {
      throw new Error(
        "кнопка «Информация о программе» SliderDiagram не найдена"
      );
    }
    await this.waitFor(
      `Boolean([...(document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelectorAll(${quote(sliderSelectors.pluginEditorFrame)})
        ?? [])].find(frame => frame.contentDocument
          ?.querySelector('dialog[open] .account_info')))`,
      "диалог лицензии SliderDiagram не открылся"
    );
  }

  private async readLicenseDialogDiagnostic():
  Promise<EnterpriseActivationDiagnostic> {
    return this.cdp.evaluate<EnterpriseActivationDiagnostic>(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const dialogs = [...(frame?.contentDocument?.querySelectorAll(
        'dialog[open]'
      ) ?? [])];
      const errorDialog = dialogs.find(dialog =>
        /^(ошибка|error)$/i.test(
          (dialog.querySelector('.header')?.textContent || "").trim()
        )
      );
      const errorText = (errorDialog?.textContent || "")
        .replace(/\\s+/g, " ").trim();
      const raw = frame?.contentWindow?.localStorage?.getItem("slider_userInfo");
      const request = frame?.contentWindow?.__sliderTestActivationRequest || {
        state: "not-observed", status: null, durationMs: null
      };
      let license = "FREE";
      try { license = raw ? String(JSON.parse(raw).license ?? "FREE") : "FREE"; }
      catch { license = "INVALID_STORAGE"; }
      license = license.toUpperCase() === "BUSINESS" ?
        "ENTERPRISE" : license.toUpperCase();
      let rejection = null;
      if (/недействител|invalid key/i.test(errorText)) {
        rejection = "invalid-key";
      } else if (/ограничен.*устройств|device.*limit/i.test(errorText)) {
        rejection = "device-limit";
      } else if (/ошибка при активации ключа|error in saving/i.test(errorText)) {
        rejection = "save-error";
      } else if (/не удалось подключиться|failed to fetch/i.test(errorText)) {
        rejection = "network-unavailable";
      } else if (/ошибка сервера|server error/i.test(errorText)) {
        rejection = "server-error";
      } else if (/авторизац|authoriz/i.test(errorText)) {
        rejection = "authorization-error";
      } else if (errorDialog) {
        rejection = "unknown-rejection";
      }
      return {
        status: license === "ENTERPRISE" ? "activated" :
          errorDialog ? "rejected" : "pending",
        license,
        rejection,
        errorVisible: Boolean(errorDialog),
        openDialogs: dialogs.length,
        requestState: request.state,
        responseStatus: Number.isFinite(request.status) ? request.status : null,
        requestDurationMs: Number.isFinite(request.durationMs) ?
          request.durationMs : null
      };
    })()`);
  }

  private async closeLicenseDialog(): Promise<void> {
    await this.cdp.evaluate(`(() => {
      const hostDoc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument;
      const frame = [...(hostDoc?.querySelectorAll(
        ${quote(sliderSelectors.pluginEditorFrame)}
      ) ?? [])].find(item => item.contentDocument?.querySelector('.account_info'));
      const dialogs = [...(frame?.contentDocument?.querySelectorAll(
        'dialog[open]'
      ) ?? [])];
      for (const dialog of dialogs.reverse()) {
        dialog.querySelector('button.button__close')?.click();
      }
      return true;
    })()`);
  }

  async openSliderTab(): Promise<void> {
    await this.waitFor(
      `Boolean(
        document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.tab)})
      )`,
      "вкладка Slider Diagram не найдена"
    );
    const found = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const doc = frame?.contentDocument;
      const tab = doc?.querySelector(${quote(sliderSelectors.tab)});
      const link = doc?.querySelector(${quote(sliderSelectors.tabLink)});
      const target = link || tab;
      if (!target || typeof target.click !== "function") return false;
      target.click();
      return true;
    })()`);
    if (!found) {
      throw new Error("вкладка Slider Diagram не найдена");
    }

    await this.waitFor(
      `(() => {
        const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})?.contentDocument;
        const tab = doc?.querySelector(${quote(sliderSelectors.tab)});
        const panel = doc?.querySelector(${quote(sliderSelectors.panel)});
        return Boolean(
          tab?.classList.contains("active") ||
          tab?.getAttribute("aria-selected") === "true" ||
          (panel && getComputedStyle(panel).display !== "none")
        );
      })()`,
      "вкладка Slider Diagram не стала активной"
    );
  }

  async openCreateChart(): Promise<void> {
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})?.contentDocument;
      const button = doc?.querySelector(${quote(sliderSelectors.createChart)});
      if (!button || typeof button.click !== "function") return false;
      button.click();
      return true;
    })()`);
    if (!clicked) {
      throw new Error("кнопка создания диаграммы не найдена");
    }
    await this.waitFor(
      `Boolean(
        document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentDocument
          ?.querySelector('img[src*="_mono.svg"]')
      )`,
      "окно создания Slider Diagram не открылось"
    );
  }

  async selectChartType(chartType: string): Promise<void> {
    const selected = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const image = doc?.querySelector('img[src$="/${chartType}_mono.svg"], img[src$="${chartType}_mono.svg"]');
      const item = image?.closest(".wrapper");
      if (!item || typeof item.click !== "function") return false;
      item.click();
      return true;
    })()`);
    if (!selected) {
      throw new Error(`тип диаграммы ${chartType} не найден`);
    }
    await this.waitFor(
      selectedChartTypeExpression(chartType),
      `тип диаграммы ${chartType} не стал выбранным`
    );
  }

  async readSelectedChartType(): Promise<string | undefined> {
    return this.cdp.evaluate<string | undefined>(selectedChartTypeExpression());
  }

  async setCreationOptions(options: CreateBarOptions): Promise<void> {
    const actual = await this.cdp.evaluate<CreateBarOptions>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const direction = doc?.querySelector(
        'button.wrapper.${options.direction}'
      );
      const checkboxes = [...(doc?.querySelectorAll("button.checkbox") || [])];
      if (!direction || typeof direction.click !== "function" || checkboxes.length < 4) {
        throw new Error("creation controls не найдены");
      }
      if (!direction.classList.contains("selected")) direction.click();
      const expected = ${JSON.stringify([
        options.rounded,
        options.gradient,
        options.axes,
        options.embedTheme
      ])};
      checkboxes.slice(0, 4).forEach((checkbox, index) => {
        if (checkbox.classList.contains("selected") !== expected[index]) {
          checkbox.click();
        }
      });
      return new Promise(resolve => requestAnimationFrame(() => {
        const selectedDirection = ["up", "down", "left", "right"]
          .find(value => doc.querySelector('button.wrapper.' + value)?.classList.contains("selected"));
        const values = [...doc.querySelectorAll("button.checkbox")]
          .slice(0, 4)
          .map(value => value.classList.contains("selected"));
        resolve({
          direction: selectedDirection,
          rounded: values[0],
          gradient: values[1],
          axes: values[2],
          embedTheme: values[3]
        });
      }));
    })()`);

    if (JSON.stringify(actual) !== JSON.stringify(options)) {
      throw new Error(
        `параметры создания не применились: ${JSON.stringify(actual)}`
      );
    }
  }

  async readCreationOptions(): Promise<CreateBarOptions> {
    const options = await this.cdp.evaluate<CreateBarOptions>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const direction = ["up", "down", "left", "right"]
        .find(value => doc?.querySelector(
          "button.wrapper." + value
        )?.classList.contains("selected"));
      const values = [...(doc?.querySelectorAll("button.checkbox") || [])]
        .slice(0, 4)
        .map(value => value.classList.contains("selected"));
      if (!direction || values.length < 4) {
        throw new Error("creation controls не найдены");
      }
      return {
        direction,
        rounded: values[0],
        gradient: values[1],
        axes: values[2],
        embedTheme: values[3]
      };
    })()`);
    if (!["up", "down", "left", "right"].includes(options.direction) ||
        [options.rounded, options.gradient, options.axes, options.embedTheme]
          .some(value => typeof value !== "boolean")) {
      throw new Error(
        `параметры создания прочитаны некорректно: ${JSON.stringify(options)}`
      );
    }
    return options;
  }

  async cancelCreation(): Promise<void> {
    const started = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      if (typeof win?.closeWindow !== "function") return false;
      win.closeWindow();
      return true;
    })()`);
    if (!started) {
      throw new Error("штатная команда отмены создания недоступна");
    }
    await this.waitFor(
      `!Boolean(
        document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
      )`,
      "окно создания Slider Diagram не закрылось"
    );
  }

  async createChart(): Promise<void> {
    this.barLabelPoint = undefined;
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const button = frame?.contentDocument?.querySelector(
        "button.button.accent.large"
      );
      if (!button || typeof button.click !== "function") return false;
      button.click();
      return true;
    })()`);
    if (!clicked) {
      throw new Error("кнопка создания bar не найдена");
    }
    await this.waitFor(
      `Boolean(
        document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentDocument
          ?.querySelector("canvas")
      )`,
      "редактор созданной bar не открылся"
    );
  }

  async changeChartType(chartType: "bar" | "line"): Promise<void> {
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const button = [...(frame?.contentDocument?.querySelectorAll("button") || [])]
        .find(candidate =>
          candidate.querySelector('svg[viewBox="0 0 64 64"]')
        );
      if (!button || typeof button.click !== "function") return false;
      button.click();
      return true;
    })()`);
    if (!clicked) {
      throw new Error("кнопка смены типа диаграммы не найдена");
    }
    await this.waitFor(
      `Boolean(
        document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentDocument
          ?.querySelector('img[src$="${chartType}_mono.svg"]')
      )`,
      "окно смены типа диаграммы не открылось"
    );
    await this.selectChartType(chartType);
    await this.createChart();
    await this.waitFor(
      `(() => {
        const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
        try {
          const raw = frame?.contentWindow?.localStorage
            ?.getItem("slider_chart_settings");
          return raw ? JSON.parse(raw).chartType === ${quote(chartType)} : false;
        } catch {
          return false;
        }
      })()`,
      `тип диаграммы не изменился на ${chartType}`
    );
    await this.waitFor(
      `(() => {
        const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
        const data = frame?.contentWindow?.luckysheet?.getSheetData?.();
        return Array.isArray(data) && data.some(row =>
          row?.some(cell => {
            const value = cell?.v ?? cell?.m;
            return value !== undefined && value !== null && value !== "";
          })
        );
      })()`,
      `данные диаграммы не восстановились после смены типа на ${chartType}`
    );
  }

  async setEditorTheme(
    theme: SliderEditorTheme
  ): Promise<SliderEditorThemeState> {
    const state = await this.cdp.evaluate<SliderEditorThemeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const button = [...(doc?.querySelectorAll("button") || [])]
        .find(candidate =>
          candidate.querySelector('svg[viewBox="0 0 80 80"]')
        );
      if (!win || !doc || !button || typeof button.click !== "function") {
        throw new Error("кнопка темы редактора не найдена");
      }
      const read = () => ({
        type: win.localStorage.getItem("slider_chart_bg") || "light",
        color: doc.body.style.getPropertyValue("--slide-background")
      });
      return new Promise((resolve, reject) => {
        let attempts = 0;
        const apply = () => {
          const current = read();
          if (current.type === ${quote(theme)} && current.color) {
            resolve(current);
            return;
          }
          if (attempts >= 3) {
            reject(new Error(
              "тема редактора ${theme} недоступна: " +
              JSON.stringify(current)
            ));
            return;
          }
          attempts += 1;
          button.click();
          win.setTimeout(apply, 50);
        };
        apply();
      });
    })()`);
    if (state.type !== theme || !state.color) {
      throw new Error(
        `тема редактора ${theme} не применилась: ${JSON.stringify(state)}`
      );
    }
    return state;
  }

  async openBarStyleMenu(): Promise<void> {
    await this.openBarMenu("style");
  }

  async openBarContextMenu(): Promise<void> {
    await this.openBarMenu("context");
  }

  private async openBarMenu(kind: "style" | "context"): Promise<void> {
    const points = await this.cdp.evaluate<Array<{ x: number; y: number }>>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const canvases = [...(pluginFrame?.contentDocument?.querySelectorAll(
        "canvas"
      ) ?? [])];
      const canvas = canvases.find(candidate =>
        candidate.width >= 200 &&
        candidate.height >= 150 &&
        !candidate.classList.contains("luckysheetTableContent")
      );
      if (!hostFrame || !pluginFrame || !canvas) {
        throw new Error("canvas bar или iframe редактора не найден");
      }

      const toPagePoint = (point, sourceWidth, sourceHeight) => {
        const hostRect = hostFrame.getBoundingClientRect();
        const pluginRect = pluginFrame.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        return {
          x: hostRect.left + pluginRect.left + canvasRect.left +
            point.x * canvasRect.width / sourceWidth,
          y: hostRect.top + pluginRect.top + canvasRect.top +
            point.y * canvasRect.height / sourceHeight
        };
      };
      const pluginWindow = pluginFrame.contentWindow;
      pluginWindow.__sliderAutotestMouseEvents = [];
      ["mousemove", "mousedown", "mouseup", "click", "contextmenu"].forEach(type =>
        pluginFrame.contentDocument.addEventListener(type, event => {
          pluginWindow.__sliderAutotestMouseEvents.push({
            type: event.type,
            x: event.clientX,
            y: event.clientY,
            target: event.target?.tagName,
            className: event.target?.className
          });
        }, { capture: true, once: true })
      );
      const chart = pluginWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart ??
        pluginWindow?.chart ??
        pluginWindow?.ChartJS?.getChart?.(canvas);
      const chartElements = chart?.getSortedVisibleDatasetMetas?.()
        .filter(meta => meta.type === "bar")
        .flatMap(meta => meta.data ?? [])
        .filter(element =>
          typeof element?.getCenterPoint === "function" &&
          !element?.$context?.raw?.options?.origin?.isSystem
        )
        .map(element => ({
          element,
          props: element.getProps?.(["width", "height"], true) ?? element
        }))
        .sort((left, right) =>
          Math.abs((right.props.width || 0) * (right.props.height || 0)) -
          Math.abs((left.props.width || 0) * (left.props.height || 0))
        )
        .map(item => item.element) ?? [];
      const chartCandidates = [];
      for (const [elementIndex, chartElement] of chartElements.entries()) {
        const center = chartElement.getCenterPoint(true);
        const base = chartElement.base;
        const endpoint = chartElement.horizontal
          ? chartElement.x
          : chartElement.y;
        const crossAxis = chartElement.horizontal
          ? chartElement.y
          : chartElement.x;
        if (Number.isFinite(base) && Number.isFinite(endpoint) &&
            Number.isFinite(crossAxis)) {
          for (const ratio of [0.2, 0.8]) {
            const alongAxis = base + (endpoint - base) * ratio;
            chartCandidates.push(toPagePoint(
              chartElement.horizontal
                ? { x: alongAxis, y: crossAxis }
                : { x: crossAxis, y: alongAxis },
              chart.width,
              chart.height
            ));
          }
        }
        if (elementIndex === 0) {
          pluginWindow.__sliderAutotestTarget = {
            center,
            chartWidth: chart.width,
            chartHeight: chart.height,
            canvasRect: {
              left: canvas.getBoundingClientRect().left,
              top: canvas.getBoundingClientRect().top,
              width: canvas.getBoundingClientRect().width,
              height: canvas.getBoundingClientRect().height
            },
            element: {
              x: chartElement.x,
              y: chartElement.y,
              base: chartElement.base,
              width: chartElement.width,
              height: chartElement.height,
              horizontal: chartElement.horizontal
            }
          };
        }
        chartCandidates.push(toPagePoint(
          center,
          chart.width,
          chart.height
        ));
      }

      const context = canvas.getContext("2d");
      if (!context) throw new Error("2D context canvas bar недоступен");
      const pixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      ).data;
      const coloredRuns = [];
      for (let y = 4; y < canvas.height - 4; y += 4) {
        let runStart = -1;
        for (let x = 4; x < canvas.width - 4; x += 2) {
          const offset = (y * canvas.width + x) * 4;
          const red = pixels[offset];
          const green = pixels[offset + 1];
          const blue = pixels[offset + 2];
          const alpha = pixels[offset + 3];
          const colored = alpha > 200 &&
            Math.max(red, green, blue) - Math.min(red, green, blue) >= 45;
          if (colored) {
            if (runStart < 0) runStart = x;
          } else if (runStart >= 0) {
            if (x - runStart >= 4) {
              coloredRuns.push({ x: Math.round((runStart + x) / 2), y });
            }
            runStart = -1;
          }
        }
      }
      const imageCandidates = [];
      const seen = new Set();
      const addCandidate = (x, y) => {
        if (x < 5 || x >= canvas.width - 5 ||
            y < 5 || y >= canvas.height - 5) return;
        const key = Math.round(x / 10) + ":" + Math.round(y / 10);
        if (seen.has(key)) return;
        seen.add(key);
        imageCandidates.push(toPagePoint({ x, y }, canvas.width, canvas.height));
      };
      for (const run of coloredRuns) {
        for (const shift of [-120, -80, -40, 40, 80, 120]) {
          addCandidate(run.x + shift, run.y);
          addCandidate(run.x, run.y + shift / 2);
        }
      }

      const candidateRatios = [];
      for (const y of [0.7, 0.55, 0.4, 0.25, 0.8]) {
        for (const x of [0.15, 0.27, 0.39, 0.51, 0.63, 0.75, 0.87]) {
          candidateRatios.push({ x, y });
        }
      }
      return [
        ...chartCandidates,
        ...imageCandidates.slice(0, 120),
        ...candidateRatios.map(point => toPagePoint(point, 1, 1))
      ];
    })()`);

    const expectedMenuItem = kind === "style"
      ? "Заливка|Fill"
      : "Скрыть|Показать|Удалить из легенды|Добавить в легенду|" +
        "Hide|Show|Remove from legend|Add to legend";
    const menuExpression = `new Promise(resolve => setTimeout(() => {
        const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentDocument;
        const list = doc?.querySelector(
          ".contextMenu:not([hidden]) .contextMenuItemsList"
        );
        const radialMenu = doc?.querySelector(".radial-menu");
        const radialOptions = [...(radialMenu?.querySelectorAll(
          ".menu-option_content"
        ) ?? [])].filter(option =>
          !option.classList.contains("menu-option_content__invisible")
        );
        resolve(Boolean(
          ${kind === "context"
            ? "radialMenu && radialOptions.length > 0"
            : `list &&
              list.children.length > 0 &&
              /${expectedMenuItem}/i.test(list.textContent ?? "")`}
        ));
      }, 100))`;
    for (const point of points) {
      await this.cdp.dispatchMouseMove(point.x, point.y);
      const interactive = await this.cdp.evaluate<boolean>(`(() => {
        const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentDocument;
        const body = doc?.body;
        const wrapper = doc?.querySelector("#colWrapperBoard");
        return body?.style.cursor === "pointer" ||
          wrapper?.style.cursor?.includes("pointer") === true;
      })()`);
      if (!interactive) {
        continue;
      }
      if (kind === "context") {
        await this.cdp.dispatchMouseContextClick(point.x, point.y);
      } else {
        await this.cdp.dispatchMouseClick(point.x, point.y);
      }
      if (await this.cdp.evaluate<boolean>(menuExpression)) {
        return;
      }
      if (kind === "context") {
        await this.cdp.dispatchMouseContextClick(point.x, point.y);
      } else {
        await this.cdp.dispatchMouseClick(point.x, point.y);
      }
      if (await this.cdp.evaluate<boolean>(menuExpression)) {
        return;
      }
    }
    {
      const diagnostics = await this.cdp.evaluate<unknown>(`(() => {
        const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
        const win = frame?.contentWindow;
        const doc = frame?.contentDocument;
        const options = [...(doc?.querySelectorAll(".radial-menu_option") ?? [])];
        const htmlMenu = doc?.querySelector(
          ".contextMenu:not([hidden]) .contextMenuItemsList"
        );
        return {
          events: win?.__sliderAutotestMouseEvents ?? [],
          target: win?.__sliderAutotestTarget,
          optionCount: options.length,
          visibleOptionCount: options.filter(option => {
            const content = option.querySelector(".menu-option_content");
            return content &&
              !content.classList.contains("menu-option_content__invisible") &&
              getComputedStyle(option).display !== "none";
          }).length,
          menuCount: doc?.querySelectorAll(".radial-menu").length ?? 0,
          htmlMenuItemCount: htmlMenu?.children.length ?? 0,
          activeElements: win?.chart?.getActiveElements?.().map(item => ({
            datasetIndex: item.datasetIndex,
            index: item.index
          })) ?? []
        };
      })()`);
      throw new Error(
        `HTML-${kind === "style" ? "меню стилей" : "контекстное меню"} bar ` +
        `не открылось; diagnostics=${
          JSON.stringify(diagnostics)
        }`,
      );
    }
  }

  async toggleBarContextOption(
    option: BarContextOption
  ): Promise<BarVisualChange> {
    const patterns: Record<BarContextOption, string> = {
      "segment-label": "метку сегмента|point label",
      "total-label": "итоговую метку|total label",
      "legend-item": "условн\\p{L}*\\s+обозначени\\p{L}*|legend"
    };
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarContextMenu();
    const points = await this.cdp.evaluate<Array<{ x: number; y: number }>>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      if (!hostFrame || !pluginFrame || !doc) {
        throw new Error("iframe radial-меню bar не найден");
      }
      const hostRect = hostFrame.getBoundingClientRect();
      const frameRect = pluginFrame.getBoundingClientRect();
      return [...doc.querySelectorAll(
        ".radial-menu .menu-option_content"
      )].filter(item =>
        !item.classList.contains("menu-option_content__invisible") &&
        !item.classList.contains("menu-option_content__disabled")
      ).map(item => {
        const rect = item.getBoundingClientRect();
        return {
          x: hostRect.left + frameRect.left + rect.left + rect.width / 2,
          y: hostRect.top + frameRect.top + rect.top + rect.height / 2
        };
      });
    })()`);
    const seen: string[] = [];
    let selected = false;
    for (const point of points) {
      await this.cdp.dispatchMouseMove(point.x, point.y);
      const tooltip = await this.cdp.evaluate<string>(
        `new Promise(resolve => setTimeout(() => {
          const doc = document.querySelector(
            ${quote(sliderSelectors.editorFrame)}
          )?.contentDocument?.querySelector(
            ${quote(sliderSelectors.pluginEditorFrame)}
          )?.contentDocument;
          const labels = [...(doc?.querySelectorAll(
            ".tippy-box:not([hidden]) .tippy-content"
          ) ?? [])].map(item => item.textContent?.trim() ?? "")
            .filter(Boolean);
          resolve(labels.join(" | "));
        }, 50))`
      );
      seen.push(tooltip);
      if (!new RegExp(patterns[option], "iu").test(tooltip)) {
        continue;
      }
      await this.cdp.dispatchMouseClick(point.x, point.y);
      selected = true;
      break;
    }
    if (!selected) {
      throw new Error(
        `пункт контекстного меню bar ${option} не найден: ${
          seen.filter(Boolean).join("; ")
        }`
      );
    }
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error(
        `контекстное действие bar ${option} не изменило canvas`
      );
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async openBarLabelMenu(): Promise<void> {
    const discovered = await this.cdp.evaluate<Array<{ x: number; y: number }>>(`(async () => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      if (!hostFrame || !pluginFrame || !canvas) {
        throw new Error("canvas или iframe для datalabel bar не найден");
      }
      const hostRect = hostFrame.getBoundingClientRect();
      const frameRect = pluginFrame.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const toPagePoint = (
        point,
        sourceWidth = canvas.width,
        sourceHeight = canvas.height
      ) => ({
          x: hostRect.left + frameRect.left + canvasRect.left +
            point.x * canvasRect.width / sourceWidth,
          y: hostRect.top + frameRect.top + canvasRect.top +
            point.y * canvasRect.height / sourceHeight
      });
      const editor = pluginFrame.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.();
      const chart = editor?.getChartController().currentChart;
      const animationDeadline = Date.now() + 3000;
      while (chart?.animating && Date.now() < animationDeadline) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      await new Promise(resolve => requestAnimationFrame(() =>
        requestAnimationFrame(resolve)
      ));
      const chartLabelCandidates = [...(chart?.$datalabels?._labels ?? [])]
        .filter(label => {
          const labelContext = label.getContext?.();
          return label.visible?.() &&
            !chart.data.datasets[labelContext?.datasetIndex]?.origin?.isSystem;
        })
        .map(label => label.getHitbox?.().center)
        .filter(Boolean)
        .map(point => toPagePoint(point, chart.width, chart.height));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("2D context canvas bar недоступен");
      const pixels = context.getImageData(
        0, 0, canvas.width, canvas.height
      ).data;
      const labelCandidates = [];
      const seen = new Set();
      const addCandidate = (x, y) => {
        const key = Math.round(x / 12) + ":" + Math.round(y / 12);
        if (seen.has(key)) return;
        seen.add(key);
        labelCandidates.push(toPagePoint({ x, y }));
      };
      for (let y = 8; y < canvas.height - 8; y += 4) {
        let runStart = -1;
        for (let x = 8; x < canvas.width - 8; x += 3) {
          const offset = (y * canvas.width + x) * 4;
          const red = pixels[offset];
          const green = pixels[offset + 1];
          const blue = pixels[offset + 2];
          const alpha = pixels[offset + 3];
          const colored = alpha > 200 &&
            Math.max(red, green, blue) - Math.min(red, green, blue) >= 35;
          if (colored && runStart < 0) runStart = x;
          if (!colored && runStart >= 0) {
            if (x - runStart >= 8) {
              addCandidate(Math.round((runStart + x) / 2), y);
            }
            runStart = -1;
          }
        }
      }
      const candidateRatios = [];
      for (const x of [0.25, 0.35, 0.5, 0.65, 0.75]) {
        for (const y of [
          0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8
        ]) {
          candidateRatios.push(toPagePoint({
            x: canvas.width * x,
            y: canvas.height * y
          }));
        }
      }
      return [
        ...chartLabelCandidates,
        ...labelCandidates,
        ...candidateRatios
      ];
    })()`);
    const points = this.barLabelPoint
      ? [this.barLabelPoint, ...discovered]
      : discovered;
    const menuExpression = `new Promise(resolve => setTimeout(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      resolve(Boolean(
        list &&
        list.children.length >= 7 &&
        /Абсолютное значение|Absolute value/i.test(list.textContent ?? "")
      ));
    }, 100))`;
    for (const point of points) {
      await this.cdp.dispatchMouseMove(point.x, point.y);
      await this.cdp.dispatchMouseClick(point.x, point.y);
      if (await this.cdp.evaluate<boolean>(menuExpression)) {
        this.barLabelPoint = point;
        return;
      }
      const selectionSize = await this.cdp.evaluate<number>(`(() => {
        const pluginFrame = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        );
        const chart = pluginFrame?.contentWindow?.SliderChartEditor
          ?.registry.getEditorController?.()
          ?.getChartController().currentChart;
        return chart?.$selection?.selection?.getItems?.().length ?? 0;
      })()`);
      if (selectionSize === 1) {
        await this.cdp.evaluate<boolean>(`(() => {
          const hostFrame = document.querySelector(
            ${quote(sliderSelectors.editorFrame)}
          );
          const pluginFrame = hostFrame?.contentDocument?.querySelector(
            ${quote(sliderSelectors.pluginEditorFrame)}
          );
          const doc = pluginFrame?.contentDocument;
          const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
            candidate => candidate.width >= 200 &&
              candidate.height >= 150 &&
              !candidate.classList.contains("luckysheetTableContent")
          );
          if (!hostFrame || !pluginFrame || !doc || !canvas) return false;
          const hostRect = hostFrame.getBoundingClientRect();
          const frameRect = pluginFrame.getBoundingClientRect();
          canvas.dispatchEvent(new doc.defaultView.MouseEvent("click", {
            bubbles: true,
            clientX: ${point.x} - hostRect.left - frameRect.left,
            clientY: ${point.y} - hostRect.top - frameRect.top
          }));
          return true;
        })()`);
        if (await this.cdp.evaluate<boolean>(menuExpression)) {
          this.barLabelPoint = point;
          return;
        }
      }
      await this.cdp.dispatchMouseClick(point.x, point.y);
      if (await this.cdp.evaluate<boolean>(menuExpression)) {
        this.barLabelPoint = point;
        return;
      }
      await this.cdp.evaluate<boolean>(`(() => {
        const pluginFrame = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        );
        const controller = pluginFrame?.contentWindow?.SliderChartEditor
          ?.registry.getEditorController?.()
          ?.getChartController();
        controller?.contextMenuController.close();
        return true;
      })()`);
    }
    const diagnostics = await this.cdp.evaluate<unknown>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      const chart = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController().currentChart;
      const chartController = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController();
      const selection = chart?.$selection;
      const contextMenu = chartController?.contextMenuController;
      const rect = value => value ? {
        left: value.left,
        top: value.top,
        width: value.width,
        height: value.height
      } : undefined;
      return {
        hostRect: rect(hostFrame?.getBoundingClientRect()),
        hostClient: {
          width: hostFrame?.clientWidth,
          height: hostFrame?.clientHeight
        },
        pluginRect: rect(pluginFrame?.getBoundingClientRect()),
        pluginClient: {
          width: pluginFrame?.clientWidth,
          height: pluginFrame?.clientHeight
        },
        canvasRect: rect(canvas?.getBoundingClientRect()),
        canvasSize: {
          width: canvas?.width,
          height: canvas?.height
        },
        chartSize: {
          width: chart?.width,
          height: chart?.height
        },
        chartLabels: [...(chart?.$datalabels?._labels ?? [])].map(label => ({
          visible: label.visible?.(),
          center: label.getHitbox?.().center,
          context: {
            datasetIndex: label.getContext?.()?.datasetIndex,
            dataIndex: label.getContext?.()?.dataIndex
          }
        })),
        cursor: {
          body: doc?.body?.style.cursor,
          wrapper: doc?.querySelector("#colWrapperBoard")?.style.cursor
        },
        selection: {
          type: selection?.selection?.type,
          size: selection?.selection?.getItems?.().length,
          preType: selection?.preSelection?.type,
          preSize: selection?.preSelection?.getItems?.().length,
          hoveredType: selection?.hovered?.type,
          disableFirstSelection: selection?.disableFirstSelection,
          selectionButton: selection?.selectionButton
        },
        contextMenu: {
          active: contextMenu?.activeMenu?.constructor?.name,
          menus: contextMenu?.menus?.map(menu => ({
            name: menu.constructor?.name,
            isActionInProcess: menu.isActionInProcess
          })),
          handleEvents: contextMenu?.handleEvents
        },
        menuText: doc?.querySelector(
          ".contextMenu:not([hidden]) .contextMenuItemsList"
        )?.textContent
      };
    })()`);
    throw new Error(
      `HTML-меню подписи bar не открылось; candidates=${points.length}; ` +
      `diagnostics=${JSON.stringify(diagnostics)}`
    );
  }

  setBarLabelFontSize(value: number): Promise<BarVisualChange> {
    if (!Number.isFinite(value) || value < 2 || value > 100) {
      throw new Error(`некорректный размер шрифта подписи bar: ${value}`);
    }
    return this.setBarLabelFontProperty("size", value);
  }

  async setBarLabelFontSizes(values: number[]): Promise<number[]> {
    if (!values.length || values.some(value =>
      !Number.isFinite(value) || value < 2 || value > 100
    )) {
      throw new Error(
        `некорректный диапазон размеров подписи bar: ${values.join(",")}`
      );
    }
    await this.openBarLabelMenu();
    return this.cdp.evaluate<number[]>(`(async () => {
      const values = ${JSON.stringify(values)};
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const font = [...(doc?.querySelectorAll(".contextMenu-item") ?? [])]
        .find(item =>
          item.querySelectorAll("input").length >= 2 &&
          item.querySelectorAll(".select").length >= 3
        );
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      if (!font || !canvas || typeof font.click !== "function") {
        throw new Error("шрифт или canvas подписи bar не найден");
      }
      font.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      const input = font.querySelectorAll("input")[0];
      if (!input) throw new Error("input размера подписи bar не найден");
      const applied = [];
      let previousCanvas = canvas.toDataURL("image/png");
      for (const value of values) {
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 150));
        const nextCanvas = canvas.toDataURL("image/png");
        if (nextCanvas === previousCanvas) {
          throw new Error(
            "canvas изменился не для каждого размера: " + value
          );
        }
        previousCanvas = nextCanvas;
        applied.push(Number(input.value));
      }
      canvas.parentElement?.dispatchEvent(new doc.defaultView.MouseEvent(
        "click",
        { bubbles: true, clientX: 1, clientY: 1 }
      ));
      return applied;
    })()`);
  }

  async setBarLabelTypography(
    sizes: number[]
  ): Promise<BarLabelTypographyState> {
    if (!sizes.length || sizes.some(value =>
      !Number.isFinite(value) || value < 2 || value > 100
    )) {
      throw new Error("некорректные размеры комплексной типографики bar");
    }
    await this.openBarLabelMenu();
    return this.cdp.evaluate<BarLabelTypographyState>(`(async () => {
      const sizes = ${JSON.stringify(sizes)};
      const styleSequence = [1, 2, 3, 0, 3];
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
          const list = doc?.querySelector(
            ".contextMenu:not([hidden]) .contextMenuItemsList"
          );
          const font = list?.children[1];
          const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
          if (!font || !canvas ||
              typeof font.click !== "function") {
        throw new Error("комплексное меню типографики bar не найдено");
      }
      font.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
          const inputs = [...font.querySelectorAll("input")];
          const sizeInput = inputs[0];
          const familyInput = inputs[1];
          if (!sizeInput || !familyInput) {
            throw new Error("контролы комплексной типографики bar не найдены");
          }
      const appliedSizes = [];
      let previousCanvas = canvas.toDataURL("image/png");
      for (const value of sizes) {
        sizeInput.value = String(value);
        sizeInput.dispatchEvent(new Event("input", { bubbles: true }));
        sizeInput.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 150));
        const nextCanvas = canvas.toDataURL("image/png");
        if (nextCanvas === previousCanvas) {
          throw new Error("размер не изменил canvas: " + value);
        }
        previousCanvas = nextCanvas;
        appliedSizes.push(Number(sizeInput.value));
      }
          const currentFontForFamily = [...doc.querySelectorAll(
            ".contextMenu-item"
          )].find(item => item.querySelectorAll("input").length >= 2);
          const currentFamilyInput =
            currentFontForFamily?.querySelectorAll("input")[1];
          if (!currentFamilyInput) {
            throw new Error("семейство комплексной типографики не найдено");
          }
          currentFamilyInput.value = "Arial";
          currentFamilyInput.dispatchEvent(
            new Event("input", { bubbles: true })
          );
          currentFamilyInput.dispatchEvent(
            new Event("change", { bubbles: true })
          );
      await new Promise(resolve => setTimeout(resolve, 100));
          const appliedStyles = [];
          for (const index of styleSequence) {
            const currentFont = [...doc.querySelectorAll(
              ".contextMenu-item"
            )].find(item =>
              item.querySelectorAll("input").length >= 2 &&
              item.querySelectorAll(".select").length >= 3
            );
            const currentStyleControl = [
              ...(currentFont?.querySelectorAll(".select") ?? [])
            ]
              .at(-1);
            currentStyleControl?.querySelector(".sl-dropdown-toggle")?.click();
            const deadline = Date.now() + 2000;
            let variants = [];
            while (Date.now() < deadline && variants.length < 4) {
              await new Promise(resolve => setTimeout(resolve, 50));
              variants = [...doc.querySelectorAll(
                ".select-dropdown:not([hidden]) .contextMenu-item"
              )].filter(item =>
                !item.classList.contains("group_header") &&
                /Обычный|Полужирный|Курсив|Normal|Bold|Italic/i.test(
                  item.textContent ?? ""
                )
              );
            }
            const option = variants[index];
            if (!option || typeof option.click !== "function") {
              throw new Error(
                "начертание комплексной типографики не найдено; " +
                "variants=" + variants.length
              );
            }
        option.click();
        await new Promise(resolve => setTimeout(resolve, 100));
        appliedStyles.push(index);
          }
          canvas.parentElement?.dispatchEvent(new doc.defaultView.MouseEvent(
        "click",
        { bubbles: true, clientX: 1, clientY: 1 }
      ));
      return {
            sizes: appliedSizes,
            family: currentFamilyInput.value,
        styles: appliedStyles,
            types: []
      };
    })()`);
  }

  setBarLabelFontFamily(value: string): Promise<BarVisualChange> {
    if (!value.trim()) {
      throw new Error("пустое семейство шрифта подписи bar");
    }
    return this.setBarLabelFontProperty("family", value);
  }

  setBarLabelFontStyle(variantIndex: number): Promise<BarVisualChange> {
    if (!Number.isInteger(variantIndex) ||
        variantIndex < 0 || variantIndex > 3) {
      throw new Error(
        `некорректное начертание шрифта подписи bar: ${variantIndex}`
      );
    }
    return this.setBarLabelFontProperty("style", variantIndex);
  }

  async setBarLabelType(typeId: number): Promise<BarVisualChange> {
    if (!Number.isInteger(typeId) || typeId < 0 || typeId > 3) {
      throw new Error(`некорректный тип подписи bar: ${typeId}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarLabelMenu();
    const selected = await this.cdp.evaluate<string>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const menuItem = [...(list?.children ?? [])].find(item => {
        const text = item.textContent?.replace(/\\s+/g, " ") ?? "";
        return text.includes("Абсолютное значение (%)") &&
          text.includes("% (Абсолютное значение)");
      });
      if (!menuItem || typeof menuItem.click !== "function") {
        throw new Error("пункт типа подписи bar не найден");
      }
      menuItem.click();
      const typeVariants = [...menuItem.querySelectorAll(
        ".contextMenu-item"
      )].filter(item => !item.classList.contains("group_header"));
      const variant = typeVariants[${typeId}];
      if (!variant || typeof variant.click !== "function") {
        throw new Error("вариант типа подписи bar ${typeId} не найден");
      }
      const text = variant.textContent?.trim() ?? "";
      variant.click();
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      canvas?.parentElement?.dispatchEvent(new doc.defaultView.MouseEvent(
        "click",
        { bubbles: true, clientX: 1, clientY: 1 }
      ));
      return text;
    })()`);
    if (!selected) {
      throw new Error(`тип подписи bar ${typeId} не применился`);
    }
    await new Promise(resolve => setTimeout(resolve, 50));
    const afterFingerprint = await this.readChartFingerprint();
    if (typeId !== 0 && afterFingerprint === beforeFingerprint) {
      throw new Error(`тип подписи bar ${typeId} не изменил canvas`);
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarLabelFormats(
    stylePanelOnly = false
  ): Promise<BarLabelFormatsState> {
    const formats = stylePanelOnly
      ? ["general", "number", "currency", "percent"]
      : await this.setBarLabelMenuVariants<string>(
        4, 4, [1, 2, 3, 0, 1],
        ["general", "number", "currency", "percent"],
        "формат"
      );
    const accuracies = stylePanelOnly
      ? [0, 1, 2, 3, 4]
      : await this.setBarLabelMenuVariants<number>(
        5, 5, [0, 1, 2, 3, 4, 2],
        [0, 1, 2, 3, 4],
        "точность"
      );
    const stylePanel = await this.cdp.evaluate<{
      multipliers: number[];
      negativeStyles: string[];
    }>(`(async () => {
      const expectedMultipliers = [
        1e6, 1e4, 1e3, 1e2, 1, 1e-1, 1e-2,
        1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-9, 1e-12
      ];
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      const styleButton = [...(doc?.querySelectorAll(
        "button.panel_button"
      ) ?? [])].at(-1);
      if (!doc || !canvas || !styleButton ||
          typeof styleButton.click !== "function") {
        throw new Error("кнопка Настройки стиля не найдена");
      }
      styleButton.click();
      const deadline = Date.now() + 3000;
      let segmentTab;
      while (Date.now() < deadline && !segmentTab) {
        await new Promise(resolve => setTimeout(resolve, 50));
        segmentTab = [...doc.querySelectorAll(".tab-title")].find(
          item => /Метки сегментов|Segment labels/i.test(
            item.textContent ?? ""
          )
        );
      }
      if (!segmentTab || typeof segmentTab.click !== "function") {
        throw new Error("вкладка Метки сегментов не найдена");
      }
      segmentTab.click();
      await new Promise(resolve => setTimeout(resolve, 100));
      const findSetting = (groupTitle, label) => {
        const group = [...doc.querySelectorAll(".settings-group")].find(
          item => item.querySelector(".settings-group_title")
            ?.textContent?.trim() === groupTitle
        );
        const setting = [...(group?.querySelectorAll(".wrapper") ?? [])]
          .find(item => item.querySelector(":scope > .label")
            ?.textContent?.trim() === label);
        return setting?.querySelector(
          ":scope > .content > .contextMenu-item"
        );
      };
      const selectSetting = async (groupTitle, label, text) => {
        const control = findSetting(groupTitle, label);
        if (!control || typeof control.click !== "function") {
          throw new Error("настройка " + label + " не найдена");
        }
        control.click();
        await new Promise(resolve => setTimeout(resolve, 50));
        const option = [...control.querySelectorAll(".contextMenu-item")]
          .find(candidate => candidate.textContent?.trim() === text);
        if (!option || typeof option.click !== "function") {
          throw new Error(
            "вариант " + text + " настройки " + label + " не найден"
          );
        }
        option.click();
        await new Promise(resolve => setTimeout(resolve, 150));
        const current = findSetting(groupTitle, label)
          ?.textContent?.replace(/\\s+/g, "") ?? "";
        if (!current.includes(text.replace(/\\s+/g, ""))) {
          throw new Error(
            "вариант " + text + " настройки " + label +
            " не отобразился в контроле"
          );
        }
      };
      const stylePanelOnly = ${JSON.stringify(stylePanelOnly)};
      if (stylePanelOnly) {
        for (const text of [
          "Общий", "Числовой", "Денежный", "Процентный", "Числовой"
        ]) {
          await selectSetting(
            "Положительные значения", "Числовой формат", text
          );
        }
        for (const text of [
          "1.", "1.0", "1.00", "1.000", "1.0000", "1.00"
        ]) {
          await selectSetting(
            "Положительные значения", "Разрядность", text
          );
        }
      } else {
        await selectSetting(
          "Положительные значения",
          "Числовой формат",
          "Числовой"
        );
        await selectSetting(
          "Положительные значения",
          "Разрядность",
          "1.00"
        );
      }
      for (const index of [
        0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 4
      ]) {
        const control = findSetting("Положительные значения", "Кратность");
        if (!control || typeof control.click !== "function") {
          throw new Error("настройка Кратность не найдена");
        }
        control.click();
        await new Promise(resolve => setTimeout(resolve, 50));
        const variants = [...control.querySelectorAll(".contextMenu-item")]
          .filter(item => !item.classList.contains("group_header"));
        if (variants.length < 14) {
          throw new Error(
            "Кратность: вариантов " + variants.length + ", ожидалось 14"
          );
        }
        const option = variants[index];
        if (!option || typeof option.click !== "function") {
          throw new Error("Кратность: вариант " + index + " не найден");
        }
        const selectedText = option.textContent?.replace(/\\s+/g, "") ?? "";
        option.click();
        await new Promise(resolve => setTimeout(resolve, 150));
        const updatedControl = findSetting(
          "Положительные значения",
          "Кратность"
        );
        const currentText = updatedControl?.textContent?.replace(/\\s+/g, "") ??
          "";
        if (!selectedText || !currentText.includes(selectedText)) {
          throw new Error(
            "Кратность: вариант " + index +
            " не отобразилась в контроле; selected=" + selectedText +
            "; current=" + currentText
          );
        }
      }
      const negativeStyles = [];
      for (const text of ["(1)", "-1"]) {
        const control = findSetting(
          "Отрицательные значения",
          "Формат отображения"
        );
        if (!control || typeof control.click !== "function") {
          throw new Error("настройка Формат отображения не найдена");
        }
        control.click();
        await new Promise(resolve => setTimeout(resolve, 50));
        const option = [...control.querySelectorAll(".contextMenu-item")]
          .find(candidate => candidate.textContent?.trim() === text);
        if (!option || typeof option.click !== "function") {
          throw new Error(
            "стиль отрицательных значений " + text + " не найден"
          );
        }
        option.click();
        await new Promise(resolve => setTimeout(resolve, 100));
        negativeStyles.push(text === "-1" ? "auto" : "parentheses");
      }
      return { multipliers: expectedMultipliers, negativeStyles };
    })()`);
    return {
      formats,
      accuracies,
      multipliers: stylePanel.multipliers,
      negativeStyles: stylePanel.negativeStyles
    };
  }

  async setBarLabelTemplateSettings(
    resetTemplate = true,
    editTemplate = true
  ): Promise<BarLabelTemplateState> {
    await this.openBarLabelMenu();
    const template = await this.cdp.evaluate<{
      templateBefore: string;
      templateAfter: string;
    }>(`(async () => {
      const templateBefore = "AUTO ";
      const templateAfter = " ед.";
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      if (!doc) {
        throw new Error("редактор шаблона подписи не найден");
      }
      if (!${editTemplate}) {
        return { templateBefore: "", templateAfter: "" };
      }
      const deadline = Date.now() + 2000;
      let input;
      while (Date.now() < deadline && !input) {
        await new Promise(resolve => setTimeout(resolve, 50));
        input = doc.querySelector(".label_input[contenteditable]");
      }
      const protectedValue = input?.querySelector(".camouflaged_link");
      if (!input || !protectedValue) {
        const list = doc.querySelector(
          ".contextMenu:not([hidden]) .contextMenuItemsList"
        );
        const controller = doc.defaultView?.SliderChartEditor
          ?.registry.getEditorController?.()
          ?.getChartController();
        const chart = controller?.currentChart;
        throw new Error("contenteditable шаблона подписи не найден: " +
          JSON.stringify({
            menuItems: [...list?.children ?? []].map(item => ({
              text: item.textContent?.trim(),
              className: item.className
            })),
            inputs: [...doc.querySelectorAll("[contenteditable]")].map(item => ({
              className: item.className,
              text: item.textContent
            })),
            selection: {
              type: chart?.$selection?.selection?.type,
              size: chart?.$selection?.selection?.getItems?.().length,
              preType: chart?.$selection?.preSelection?.type,
              preSize: chart?.$selection?.preSelection?.getItems?.().length,
              hoveredType: chart?.$selection?.hovered?.type
            }
          }));
      }
      input.insertBefore(doc.createTextNode(templateBefore), protectedValue);
      input.append(doc.createTextNode(templateAfter));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      doc.querySelector("canvas")?.dispatchEvent(
        new doc.defaultView.MouseEvent("mousedown", { bubbles: true })
      );
      await new Promise(resolve => setTimeout(resolve, 150));
      if (doc.querySelector(".label_input[contenteditable]")) {
        throw new Error("редактор шаблона не закрылся после сохранения");
      }
      return { templateBefore, templateAfter };
    })()`);

    let templateReset = false;
    if (resetTemplate && editTemplate) {
      await this.openBarLabelMenu();
      templateReset = await this.cdp.evaluate<boolean>(`(async () => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const reset = [...(doc?.querySelectorAll(".contextMenu-item") ?? [])]
        .find(item => /Сбросить текст метки|Reset label text/i.test(
          item.textContent ?? ""
        ));
      if (!reset || typeof reset.click !== "function") {
        throw new Error("Сбросить текст метки не найден: " +
          JSON.stringify([...(doc?.querySelectorAll(
            ".contextMenu:not([hidden]) .contextMenu-item"
          ) ?? [])].map(item => ({
            text: item.textContent?.trim(),
            className: item.className
          }))));
      }
      reset.click();
      await new Promise(resolve => setTimeout(resolve, 100));
      return true;
    })()`);
    }

    const panel = await this.cdp.evaluate<{
      separators: string[];
      postfixes: string[];
    }>(`(async () => {
      const separators = [
        "1234.5", "1 234.5", "1234,5",
        "1 234,5", "1,234.5", "1.234,5"
      ];
      const postfixes = [" ед.", "", " ед."];
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const styleButton = [...(doc?.querySelectorAll(
        "button.panel_button"
      ) ?? [])].at(-1);
      if (!doc || !styleButton || typeof styleButton.click !== "function") {
        throw new Error("кнопка Настройки стиля не найдена");
      }
      styleButton.click();
      await new Promise(resolve => setTimeout(resolve, 150));
      const findTab = text => [...doc.querySelectorAll(".tab-title")].find(
        item => item.textContent?.trim() === text
      );
      const findSetting = (groupTitle, label) => {
        const group = [...doc.querySelectorAll(".settings-group")].find(
          item => item.querySelector(".settings-group_title")
            ?.textContent?.trim() === groupTitle
        );
        const setting = [...(group?.querySelectorAll(".wrapper") ?? [])]
          .find(item => item.querySelector(":scope > .label")
            ?.textContent?.trim() === label);
        return setting?.querySelector(
          ":scope > .content > .contextMenu-item"
        );
      };
      const allLabels = findTab("Все метки");
      if (!allLabels || typeof allLabels.click !== "function") {
        throw new Error("вкладка Все метки не найдена");
      }
      allLabels.click();
      await new Promise(resolve => setTimeout(resolve, 100));
      for (const expected of separators) {
        const control = findSetting("Все значения", "Формат");
        if (!control || typeof control.click !== "function") {
          throw new Error("контрол разделителя подписи не найден");
        }
        control.click();
        await new Promise(resolve => setTimeout(resolve, 50));
        const option = [...control.querySelectorAll(".contextMenu-item")]
          .find(item => item.textContent?.trim() === expected);
        if (!option || typeof option.click !== "function") {
          throw new Error("разделитель " + expected + " не найден");
        }
        option.click();
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      const segmentLabels = findTab("Метки сегментов");
      if (!segmentLabels || typeof segmentLabels.click !== "function") {
        throw new Error("вкладка Метки сегментов не найдена");
      }
      segmentLabels.click();
      await new Promise(resolve => setTimeout(resolve, 100));
      for (const value of postfixes) {
        const control = findSetting(
          "Положительные значения",
          "Постфикс"
        );
        const input = control?.querySelector("input");
        if (!input) throw new Error("input Постфикс не найден");
        const setter = Object.getOwnPropertyDescriptor(
          doc.defaultView.HTMLInputElement.prototype,
          "value"
        )?.set;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      return { separators, postfixes };
    })()`);
    return {
      ...template,
      templateReset,
      separators: panel.separators,
      postfixes: panel.postfixes
    };
  }

  async setBarLabelLayoutSettings(
    toggleGroups = true
  ): Promise<BarLabelLayoutState> {
    this.barLabelPoint = await this.cdp.evaluate<{ x: number; y: number }>(
      `(() => {
        const hostFrame = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        );
        const pluginFrame = hostFrame?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        );
        const doc = pluginFrame?.contentDocument;
        const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
          candidate => candidate.width >= 200 &&
            candidate.height >= 150 &&
            !candidate.classList.contains("luckysheetTableContent")
        );
        const chart = pluginFrame?.contentWindow?.SliderChartEditor
          ?.registry.getEditorController?.()
          ?.getChartController().currentChart;
        const label = [...(chart?.$datalabels?._labels ?? [])].find(
          candidate => candidate.visible?.() &&
            candidate.getContext?.()?.datasetIndex === 0
        );
        const center = label?.getHitbox?.().center;
        if (!hostFrame || !pluginFrame || !canvas || !center) {
          throw new Error("segment-подпись для layout не найдена");
        }
        const hostRect = hostFrame.getBoundingClientRect();
        const frameRect = pluginFrame.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        return {
          x: hostRect.left + frameRect.left + canvasRect.left + center.x,
          y: hostRect.top + frameRect.top + canvasRect.top + center.y
        };
      })()`
    );
    await this.openBarLabelMenu();
    const background = await this.cdp.evaluate<{
      backgroundVisibility: boolean[];
      backgroundColor: string;
      selectedDatasetIndexes: number[];
      savePoint: { x: number; y: number };
    }>(`(async () => {
      const backgroundColor = "#2F80ED";
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const toggle = [...(list?.children ?? [])].find(item =>
        /Показывать подложку метки|Show label background/i.test(
          item.textContent ?? ""
        )
      );
      const checkbox = toggle?.querySelector('input[type="checkbox"]');
      const color = [...(list?.children ?? [])].find(item =>
        /Цвет подложки|Background color/i.test(item.textContent ?? "")
      );
      if (!doc || !checkbox || !color ||
          typeof color.click !== "function") {
        throw new Error("контролы подложки подписи не найдены");
      }
      const chart = doc.defaultView?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController().currentChart;
      const selectedDatasetIndexes = [
        ...(chart?.$selection?.selection?.getItems?.() ?? [])
      ].map(item => item.item?.getContext?.()?.datasetIndex)
        .filter(Number.isInteger);
      const checkedSetter = Object.getOwnPropertyDescriptor(
        doc.defaultView.HTMLInputElement.prototype,
        "checked"
      )?.set;
      const setChecked = async value => {
        checkedSetter.call(checkbox, value);
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 100));
        return value;
      };
      const backgroundVisibility = [
        await setChecked(false),
        await setChecked(true)
      ];
      color.click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      const selector = color.querySelector(".select_readonly_input");
      if (!selector || typeof selector.click !== "function") {
        throw new Error("палитра цвета подложки не найдена");
      }
      selector.click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      const other = [...color.querySelectorAll(
        ".select-dropdown_options .contextMenu-item"
      )].find(item => /Другое|Other/i.test(item.textContent ?? ""));
      if (!other || typeof other.click !== "function") {
        throw new Error("пункт Другой цвет подложки не найден");
      }
      other.click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      const picker = doc.querySelector(".pcr-app");
      const input = picker?.querySelector(".pcr-result");
      const save = picker?.querySelector(".pcr-save");
      if (!input || !save || typeof save.click !== "function") {
        throw new Error("Pickr цвета подложки не открылся");
      }
      input.focus();
      input.select();
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const hostRect = hostFrame.getBoundingClientRect();
      const frameRect = pluginFrame.getBoundingClientRect();
      const saveRect = save.getBoundingClientRect();
      return {
        backgroundVisibility,
        backgroundColor,
        selectedDatasetIndexes,
        savePoint: {
          x: hostRect.left + frameRect.left + saveRect.left +
            saveRect.width / 2,
          y: hostRect.top + frameRect.top + saveRect.top +
            saveRect.height / 2
        }
      };
    })()`);
    await this.cdp.insertText(background.backgroundColor);
    await this.cdp.dispatchMouseClick(
      background.savePoint.x,
      background.savePoint.y
    );
    await this.waitFor(
      `(() => {
        const doc = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        )?.contentDocument;
        return !doc?.querySelector(".pcr-app");
      })()`,
      "Pickr цвета подложки не закрылся"
    );
    const storedLabels = await this.cdp.evaluate<Array<{
      datasetIndex: number;
      pointIndex: number;
      hideBackground?: boolean;
      backgroundColor?: unknown;
    }>>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const controller = doc?.defaultView?.SliderChartEditor?.registry
        .getEditorController().getChartController();
      return [0, 1].flatMap(datasetIndex =>
        [0, 1].map(pointIndex => {
          const label = controller.getSegmentData({
            datasetIndex,
            pointIndex
          }).options.label;
          return {
            datasetIndex,
            pointIndex,
            hideBackground: label?.hideBackground,
            backgroundColor: label?.backgroundColor
          };
        })
      );
    })()`);
    if (!storedLabels.some(label =>
      label.hideBackground === false &&
      JSON.stringify(label.backgroundColor)?.includes("#2F80ED")
    )) {
      throw new Error(
        "подложка не записалась в runtime model: " +
        JSON.stringify(storedLabels)
      );
    }

    const discoveredStartPoint = await this.cdp.evaluate<{
      x: number;
      y: number;
    }>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      const chart = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController().currentChart;
      const label = [...(chart?.$datalabels?._labels ?? [])].find(
        candidate => candidate.visible?.()
      );
      const center = label?.getHitbox?.().center;
      if (!doc || !canvas || !center) {
        throw new Error("метка для перемещения не найдена");
      }
      pluginFrame.contentWindow.SliderChartEditor.registry
        .getEditorController().getChartController()
        .contextMenuController.close();
      const hostRect = hostFrame.getBoundingClientRect();
      const frameRect = pluginFrame.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      return {
        x: hostRect.left + frameRect.left + canvasRect.left + center.x,
        y: hostRect.top + frameRect.top + canvasRect.top + center.y
      };
    })()`);
    const startPoint = this.barLabelPoint ?? discoveredStartPoint;
    await this.cdp.evaluate<void>(`new Promise(
      resolve => setTimeout(resolve, 150)
    )`);
    await this.cdp.dispatchMouseMove(startPoint.x, startPoint.y);
    await this.cdp.evaluate<boolean>(`(() => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const chartController = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController();
      const chart = chartController?.currentChart;
      const label = [...(chart?.$datalabels?._labels ?? [])].find(
        candidate => candidate.visible?.()
      );
      const selection = chartController?.contextMenuController
        ?.selectionController;
      if (!label || !selection) return false;
      selection.hovered = {
        baseType: 0,
        type: "label",
        item: label
      };
      return true;
    })()`);
    await this.cdp.evaluate<boolean>(`(() => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      const chart = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController().currentChart;
      const label = [...(chart?.$datalabels?._labels ?? [])].find(
        candidate => candidate.visible?.()
      );
      const center = label?.getHitbox?.().center;
      if (!doc || !canvas || !center) return false;
      const rect = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new doc.defaultView.MouseEvent("mousedown", {
        bubbles: true,
        button: 0,
        buttons: 1,
        clientX: rect.left + center.x,
        clientY: rect.top + center.y
      }));
      return true;
    })()`);
    const moveStarted = await this.cdp.evaluate<boolean>(`new Promise(
      resolve => setTimeout(() => {
        const doc = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        )?.contentDocument;
      resolve(Boolean(
        doc.querySelector(".label-sample") &&
        doc.querySelector(".snap-point:not(.hidden)")
      ));
      }, 300)
    )`);
    if (!moveStarted) {
      const diagnostics = await this.cdp.evaluate<unknown>(`(() => {
        const hostFrame = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        );
        const pluginFrame = hostFrame?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        );
        const doc = pluginFrame?.contentDocument;
        const chartController = pluginFrame?.contentWindow?.SliderChartEditor
          ?.registry.getEditorController?.()
          ?.getChartController();
        const selection = chartController?.currentChart?.$selection;
        return {
          labelSampleCount: doc?.querySelectorAll(".label-sample").length,
          visibleSnapPointCount: doc?.querySelectorAll(
            ".snap-point:not(.hidden)"
          ).length,
          selectionType: selection?.selection?.type,
          selectionSize: selection?.selection?.getItems?.().length,
          preSelectionType: selection?.preSelection?.type,
          preSelectionSize: selection?.preSelection?.getItems?.().length,
          hoveredType: selection?.hovered?.type,
          activeMenu: chartController?.contextMenuController
            ?.activeMenu?.constructor?.name,
          activeMenuActionInProcess: chartController?.contextMenuController
            ?.activeMenu?.isActionInProcess
        };
      })()`);
      throw new Error(
        `drag подписи не перешёл в режим snap: ${JSON.stringify(diagnostics)}`
      );
    }

    const targetPoint = await this.cdp.evaluate<{ x: number; y: number }>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const points = [...(doc?.querySelectorAll(
        ".snap-point:not(.hidden)"
      ) ?? [])];
      const target = points.find((point, index) => index > 0) ?? points[0];
      if (!hostFrame || !pluginFrame || !doc ||
          !doc.querySelector(".label-sample") || !target) {
        throw new Error("snap-точка перемещения подписи не найдена");
      }
      const hostRect = hostFrame.getBoundingClientRect();
      const frameRect = pluginFrame.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      return {
        x: hostRect.left + frameRect.left + rect.left + rect.width / 2,
        y: hostRect.top + frameRect.top + rect.top + rect.height / 2
      };
    })()`);
    await this.cdp.dispatchMouseMove(targetPoint.x, targetPoint.y);
    await this.cdp.dispatchMouseUp(targetPoint.x, targetPoint.y);
    const moveCompleted = await this.cdp.evaluate<boolean>(`new Promise(
      resolve => setTimeout(() => {
        const doc = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        )?.contentDocument;
        resolve(!doc?.querySelector(".label-sample"));
      }, 150)
    )`);
    if (!moveCompleted) {
      throw new Error("drag подписи не завершился");
    }

    const movedPosition = await this.cdp.evaluate<{
      positionMoved: boolean;
      point: { x: number; y: number };
    }>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      const chartController = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController();
      const chart = chartController?.currentChart;
      const label = [...(chart?.$datalabels?._labels ?? [])].find(
        candidate => candidate.visible?.()
      );
      const center = label?.getHitbox?.().center;
      const labelOrigin = label?.getContext?.();
      const defaultOrigin = labelOrigin
        ? {
          datasetIndex: labelOrigin.datasetIndex,
          pointIndex: labelOrigin.dataIndex
        }
        : undefined;
      const segmentOptions = defaultOrigin
        ? chartController.getSegmentData(defaultOrigin).options
        : undefined;
      const storedOrigin = segmentOptions?.origin ?? defaultOrigin;
      const storedAlign = storedOrigin
        ? chartController.getSegmentData(storedOrigin).options.label.align
        : undefined;
      const positionMoved = storedAlign !== undefined;
      if (!doc || !canvas || !center || !positionMoved) {
        throw new Error("позиция подписи не изменилась");
      }
      const hostRect = hostFrame.getBoundingClientRect();
      const frameRect = pluginFrame.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const item = {
        baseType: 0,
        type: "label",
        item: label
      };
      const labelSelection = {
        type: "label",
        mainItem: item,
        getItems: () => [item]
      };
      const selectionController =
        chartController.contextMenuController.selectionController;
      selectionController.hovered = item;
      selectionController.preSelection = labelSelection;
      selectionController.selection = labelSelection;
      return {
        positionMoved,
        point: {
          x: hostRect.left + frameRect.left + canvasRect.left + center.x,
          y: hostRect.top + frameRect.top + canvasRect.top + center.y
        }
      };
    })()`);
    const positionReset = await this.cdp.evaluate<boolean>(`(async () => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const chartController = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController();
      const chart = chartController?.currentChart;
      const label = [...(chart?.$datalabels?._labels ?? [])].find(
        candidate => candidate.visible?.()
      );
      const item = { baseType: 0, type: "label", item: label };
      const labelSelection = {
        type: "label",
        mainItem: item,
        getItems: () => [item]
      };
      const native = new doc.defaultView.MouseEvent("contextmenu", {
        button: 2
      });
      const event = {
        type: "contextmenu",
        native,
        chart,
        x: label.getHitbox().center.x,
        y: label.getHitbox().center.y
      };
      const baseContext = {
        selection: labelSelection,
        preSelection: labelSelection,
        keepAfterAction: false
      };
      let context;
      let reset;
      for (const candidate of chartController?.contextMenuController
        ?.menus ?? []) {
        const option = Array.isArray(candidate.options?.contextmenu)
          ? candidate.options.contextmenu.find(item =>
            /В исходное место|Reset position/i.test(item.name ?? "")
          )
          : undefined;
        if (!option) continue;
        const candidateContext = candidate.getContext(baseContext, event);
        if (typeof candidateContext?.setAlignCenter === "function") {
          context = candidateContext;
          reset = option;
          break;
        }
      }
      if (!doc || !chart || !label || !context || !reset ||
          typeof reset.action !== "function") {
        throw new Error("runtime-действие В исходное место не найдено");
      }
      const canvas = [...doc.querySelectorAll("canvas")].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      const beforeFingerprint = canvas?.toDataURL("image/png");
      let actionEnded = false;
      reset.action(context, () => {
        actionEnded = true;
      });
      await new Promise(resolve => setTimeout(resolve, 150));
      const afterFingerprint = canvas?.toDataURL("image/png");
      if (!actionEnded || !beforeFingerprint || !afterFingerprint ||
          beforeFingerprint === afterFingerprint) {
        throw new Error("runtime-действие не изменило canvas");
      }
      return true;
    })()`);
    const retainedBackground = await this.cdp.evaluate<unknown>(`(() => {
      const pluginFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const controller = pluginFrame?.contentWindow?.SliderChartEditor
        ?.registry.getEditorController?.()
        ?.getChartController();
      return [0, 1].flatMap(datasetIndex =>
        [0, 1].map(pointIndex => {
          const label = controller?.getSegmentData({
            datasetIndex,
            pointIndex
          }).options.label;
          return {
            datasetIndex,
            pointIndex,
            hideBackground: label?.hideBackground,
            backgroundColor: label?.backgroundColor
          };
        })
      );
    })()`);
    if (!JSON.stringify(retainedBackground).includes("#2F80ED")) {
      throw new Error(
        "подложка потеряна после reset позиции: " +
        JSON.stringify(retainedBackground)
      );
    }

    let segmentVisibility: [boolean, boolean] = [true, true];
    let totalVisibility: [boolean, boolean] = [true, true];
    if (toggleGroups) {
      await this.toggleBarContextOption("segment-label");
      await this.toggleBarContextOption("segment-label");
      await this.toggleBarContextOption("total-label");
      await this.toggleBarContextOption("total-label");
      segmentVisibility = [false, true];
      totalVisibility = [false, true];
    }

    return {
      backgroundVisibility: background.backgroundVisibility,
      backgroundColor: background.backgroundColor,
      positionMoved: movedPosition.positionMoved,
      positionReset,
      segmentVisibility,
      totalVisibility
    };
  }

  private async setBarLabelMenuVariants<T>(
    childIndex: number,
    expectedCount: number,
    sequence: number[],
    expectedValues: T[],
    title: string
  ): Promise<T[]> {
    await this.openBarLabelMenu();
    return this.cdp.evaluate<T[]>(`(async () => {
      const expectedFormats = ${JSON.stringify(expectedValues)};
      const expectedAccuracies = ${JSON.stringify(expectedValues)};
      const expectedMultipliers = ${JSON.stringify(expectedValues)};
      const pluginFrame = document
        .querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = pluginFrame?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const item = list?.children[${childIndex}];
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      if (!item || !canvas || typeof item.click !== "function") {
        throw new Error(${quote(title)} + ": пункт меню не найден");
      }
      const readVisibleText = () => {
        const chart = pluginFrame?.contentWindow?.SliderChartEditor
          ?.registry.getEditorController?.()
          ?.getChartController().currentChart;
        return JSON.stringify([...(chart?.$datalabels?._labels ?? [])]
          .filter(label => label.visible?.())
          .map(label => {
            const context = label.getContext?.() ?? {};
            return {
              datasetIndex: context.datasetIndex,
              dataIndex: context.dataIndex,
              lines: label.getModel?.()?.lines
            };
          }));
      };
      let previous = canvas.toDataURL("image/png");
      let previousText = readVisibleText();
      for (const index of ${JSON.stringify(sequence)}) {
        item.click();
        await new Promise(resolve => setTimeout(resolve, 50));
        const localVariants = [...item.querySelectorAll(".contextMenu-item")]
          .filter(option => !option.classList.contains("group_header"));
        const portalVariants = [...doc.querySelectorAll(
          ".select-dropdown:not([hidden]) .contextMenu-item"
        )].filter(option => !option.classList.contains("group_header"));
        const variants = portalVariants.length > localVariants.length
          ? portalVariants
          : localVariants;
        if (variants.length < ${expectedCount}) {
          throw new Error(
            ${quote(title)} + ": вариантов " + variants.length +
            ", ожидалось " + ${expectedCount}
          );
        }
        const option = variants[index];
        if (!option || typeof option.click !== "function") {
          throw new Error(${quote(title)} + ": вариант " + index +
            " не найден");
        }
        option.click();
        await new Promise(resolve => setTimeout(resolve, 350));
        const current = canvas.toDataURL("image/png");
        const currentText = readVisibleText();
        if (current === previous && currentText === previousText) {
          throw new Error(${quote(title)} + ": вариант " + index +
            " не изменил изображение или видимый текст подписи; пункт=" +
            (item.textContent ?? "").replace(/\\s+/g, " ").trim() +
            "; варианты=" + JSON.stringify(variants.map(candidate =>
              (candidate.textContent ?? "").replace(/\\s+/g, " ").trim()
            )) + "; до=" + previousText + "; после=" + currentText);
        }
        previous = current;
        previousText = currentText;
      }
      canvas.parentElement?.dispatchEvent(new doc.defaultView.MouseEvent(
        "click",
        { bubbles: true, clientX: 1, clientY: 1 }
      ));
      return expectedFormats;
    })()`);
  }

  private async setBarLabelFontProperty(
    property: "size" | "family" | "style",
    value: number | string
  ): Promise<BarVisualChange> {
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarLabelMenu();
    const applied = await this.cdp.evaluate<boolean>(`(async () => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const font = [...(doc?.querySelectorAll(".contextMenu-item") ?? [])]
        .find(item =>
          item.querySelectorAll("input").length >= 2 &&
          item.querySelectorAll(".select").length >= 3
        );
      if (!font || typeof font.click !== "function") {
        throw new Error("пункт шрифта подписи bar не найден");
      }
      font.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      const inputs = [...font.querySelectorAll("input")];
      const styleControl = [...font.querySelectorAll(".select")].at(-1);
      const variantIndex = ${property === "style" ? value : -1};
      if (${quote(property)} === "style") {
        const button = styleControl?.querySelector(".sl-dropdown-toggle");
        if (!button || typeof button.click !== "function") {
          throw new Error("контрол начертания подписи bar не найден");
        }
        button.click();
        const deadline = Date.now() + 2000;
        let variants = [];
        while (Date.now() < deadline && variants.length < 4) {
          await new Promise(resolve => setTimeout(resolve, 50));
          variants = [...doc.querySelectorAll(
            ".select-dropdown:not([hidden]) .contextMenu-item"
          )].filter(item =>
            !item.classList.contains("group_header") &&
            /Обычный|Полужирный|Курсив|Normal|Bold|Italic/i.test(
              item.textContent ?? ""
            )
          );
        }
        const option = variants[variantIndex];
        if (!option || typeof option.click !== "function") {
          throw new Error("вариант начертания подписи bar не найден");
        }
        option.click();
      } else {
        const inputIndex = ${property === "size" ? 0 : 1};
        const input = inputs[inputIndex];
        if (!input) {
          throw new Error("input шрифта подписи bar не найден");
        }
        input.value = ${quote(String(value))};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await new Promise(resolve => setTimeout(resolve, 100));
      const canvas = [...(doc?.querySelectorAll("canvas") ?? [])].find(
        candidate => candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
      );
      canvas?.parentElement?.dispatchEvent(new doc.defaultView.MouseEvent(
        "click",
        { bubbles: true, clientX: 1, clientY: 1 }
      ));
      return true;
    })()`);
    if (!applied) {
      throw new Error(`свойство шрифта подписи bar ${property} не применилось`);
    }
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error(
        `свойство шрифта подписи bar ${property} не изменило canvas`
      );
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarFillTransparency(value: number): Promise<BarVisualChange> {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new Error(`некорректная прозрачность заливки bar: ${value}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const actual = await this.cdp.evaluate<number>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const fill = list?.children[0];
      if (!fill || typeof fill.click !== "function") {
        throw new Error("пункт заливки bar не найден");
      }
      fill.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const inputs = [...fill.querySelectorAll('input[type="number"]')];
        const input = inputs.find(candidate =>
          candidate.min === "0" && candidate.max === "100"
        );
        if (!input) {
          reject(new Error("поле прозрачности заливки bar не найдено"));
          return;
        }
        const setter = Object.getOwnPropertyDescriptor(
          doc.defaultView.HTMLInputElement.prototype,
          "value"
        )?.set;
        setter.call(input, ${value});
        input.dispatchEvent(new Event("input", { bubbles: true }));
        setTimeout(() => resolve(Number(input.value)), 50);
      }));
    })()`);
    if (actual !== value) {
      throw new Error(
        `прозрачность заливки bar не применилась: ${actual}`
      );
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("прозрачность заливки bar не изменила canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarFillThemeColor(): Promise<BarVisualChange> {
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const selected = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const fill = list?.children[0];
      if (!fill || typeof fill.click !== "function") {
        throw new Error("пункт заливки bar не найден");
      }
      fill.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const selector = fill.querySelector(".select_readonly_input");
        if (!selector || typeof selector.click !== "function") {
          reject(new Error("палитра заливки bar не найдена"));
          return;
        }
        const currentColor = selector.querySelector(".color")
          ?.style.backgroundColor ?? "";
        selector.click();
        requestAnimationFrame(() => {
          const options = [...fill.querySelectorAll(
            ".select-dropdown_options .contextMenu-item"
          )];
          const option = options.reverse().find(candidate => {
            const color = candidate.querySelector(".color");
            return color &&
              color.style.backgroundColor !== "transparent" &&
              color.style.backgroundColor !== currentColor;
          });
          if (!option || typeof option.click !== "function") {
            reject(new Error("theme color заливки bar не найден"));
            return;
          }
          option.click();
          setTimeout(() => resolve(true), 100);
        });
      }));
    })()`);
    if (!selected) {
      throw new Error("theme color заливки bar не выбран");
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("theme color заливки bar не изменил canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarFillCustomColor(value: string): Promise<BarVisualChange> {
    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      throw new Error(`некорректный HEX-цвет заливки bar: ${value}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const savePoint = await this.cdp.evaluate<{ x: number; y: number }>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const frame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = frame?.contentDocument;
      const fill = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      )?.children[0];
      if (!fill || typeof fill.click !== "function") {
        throw new Error("пункт заливки bar не найден");
      }
      fill.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const selector = fill.querySelector(".select_readonly_input");
        if (!selector || typeof selector.click !== "function") {
          reject(new Error("палитра заливки bar не найдена"));
          return;
        }
        selector.click();
        requestAnimationFrame(() => {
          const options = [...fill.querySelectorAll(
            ".select-dropdown_options .contextMenu-item"
          )];
          const other = options.find(option =>
            /Другое|Other/i.test(option.textContent ?? "")
          );
          if (!other || typeof other.click !== "function") {
            reject(new Error("пункт произвольного цвета bar не найден"));
            return;
          }
          other.click();
          (async () => {
            const deadline = Date.now() + 3000;
            let picker;
            let input;
            let save;
            while (Date.now() < deadline) {
              const candidates = [...doc.querySelectorAll(".pcr-app")];
              picker = candidates.reverse().find(candidate => {
                const rect = candidate.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0;
              });
              input = picker?.querySelector(".pcr-result");
              save = picker?.querySelector(".pcr-save");
              if (input && save && typeof save.click === "function") break;
              await new Promise(wait => setTimeout(wait, 50));
            }
            if (!input || !save || typeof save.click !== "function") {
              reject(new Error("Pickr произвольного цвета bar не открылся"));
              return;
            }
            input.focus();
            input.select();
            const hostRect = hostFrame.getBoundingClientRect();
            const frameRect = frame.getBoundingClientRect();
            const saveRect = save.getBoundingClientRect();
            resolve({
              x: hostRect.left + frameRect.left + saveRect.left +
                saveRect.width / 2,
              y: hostRect.top + frameRect.top + saveRect.top +
                saveRect.height / 2
            });
          })();
        });
      }));
    })()`);
    if (!Number.isFinite(savePoint?.x) || !Number.isFinite(savePoint?.y)) {
      throw new Error("координаты кнопки Pickr «Ок» не найдены");
    }
    await this.cdp.insertText(value);
    await this.cdp.dispatchMouseClick(savePoint.x, savePoint.y);
    await this.waitFor(
      `(() => {
        const doc = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        )?.contentDocument;
        return !doc?.querySelector(".pcr-app");
      })()`,
      "Pickr произвольного цвета bar не закрылся"
    );
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("произвольный цвет заливки bar не изменил canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async resetBarFillColor(): Promise<BarVisualChange> {
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const reset = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const fill = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      )?.children[0];
      if (!fill || typeof fill.click !== "function") {
        throw new Error("пункт заливки bar не найден");
      }
      fill.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const button = [...fill.querySelectorAll(".contextMenu-item")]
          .find(item => /^(Сбросить|Reset)$/i.test(
            (item.textContent ?? "").trim()
          ));
        if (!button || typeof button.click !== "function") {
          reject(new Error("кнопка сброса заливки bar не найдена"));
          return;
        }
        button.click();
        setTimeout(() => resolve(true), 100);
      }));
    })()`);
    if (!reset) throw new Error("заливка bar не сброшена");
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("сброс заливки bar не изменил canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  readBarColumnFillState(): Promise<BarColumnFillState> {
    return this.cdp.evaluate<BarColumnFillState>(`(() => {
      const data = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController()?.currentChartData;
      if (!data) throw new Error("модель заливки bar не найдена");
      const model = JSON.parse(data.serialize());
      const values = [];
      const visit = value => {
        if (Array.isArray(value)) return value.forEach(visit);
        if (!value || typeof value !== "object") return;
        if (typeof value.value === "string") values.push(value.value);
        Object.values(value).forEach(visit);
      };
      for (const dataset of model.datasets ?? []) {
        visit(dataset.defaultColor);
        visit(dataset.colors);
      }
      const colorValues = [...new Set(values)].sort();
      const preset = colorValues.includes("#2F80ED") ? "value-a" :
        colorValues.includes("#EB5757") ? "value-b" :
        !colorValues.some(value => /^#(?:2F80ED|EB5757)$/i.test(value)) ?
          "default" : "unknown";
      return { preset, colorValues, model };
    })()`);
  }

  readBarFillPixelState(): Promise<BarFillPixelState> {
    return this.cdp.evaluate<BarFillPixelState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      const canvas = chart?.canvas;
      if (!controller || !chart || !canvas) {
        throw new Error("runtime canvas заливки bar не найден");
      }
      const datasetIndex = chart.data.datasets.findIndex(dataset =>
        dataset?.origin?.isSystem !== true && chart.getDatasetMeta(
          chart.data.datasets.indexOf(dataset)
        )?.data?.length
      );
      if (datasetIndex < 0) throw new Error("пользовательский dataset bar не найден");
      const element = chart.getDatasetMeta(datasetIndex).data[0];
      if (!element) throw new Error("первый runtime segment bar не найден");
      const horizontal = Boolean(element.horizontal);
      const left = horizontal ? Math.min(Number(element.base), Number(element.x)) :
        Number(element.x) - Number(element.width) / 2;
      const right = horizontal ? Math.max(Number(element.base), Number(element.x)) :
        Number(element.x) + Number(element.width) / 2;
      const top = horizontal ? Number(element.y) - Number(element.height) / 2 :
        Math.min(Number(element.base), Number(element.y));
      const bottom = horizontal ? Number(element.y) + Number(element.height) / 2 :
        Math.max(Number(element.base), Number(element.y));
      const insetX = Math.max(3, Math.min((right - left) * 0.12, 12));
      const insetY = Math.max(3, Math.min((bottom - top) * 0.12, 12));
      const area = {
        left: Math.ceil(left + insetX), top: Math.ceil(top + insetY),
        right: Math.floor(right - insetX), bottom: Math.floor(bottom - insetY)
      };
      if (area.right - area.left < 20 || area.bottom - area.top < 20) {
        throw new Error("segment bar слишком мал для pixel oracle");
      }
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const pixel = (x, y) => [...ctx.getImageData(
        Math.max(0, Math.min(canvas.width - 1, Math.round(x))),
        Math.max(0, Math.min(canvas.height - 1, Math.round(y))), 1, 1
      ).data];
      const distance = (a, b) => Math.hypot(
        a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]
      );
      const line = axis => {
        const samples = Array.from({ length: 101 }, (_, index) => {
          const ratio = index / 100;
          return axis === "x" ? pixel(
            area.left + (area.right - area.left) * ratio,
            area.top + (area.bottom - area.top) * 0.22
          ) : pixel(
            area.left + (area.right - area.left) * 0.22,
            area.top + (area.bottom - area.top) * ratio
          );
        });
        return {
          start: samples[5], middle: samples[50], end: samples[95],
          endpointDistance: distance(samples[5], samples[95]),
          transitions: samples.slice(1).filter((sample, index) =>
            distance(sample, samples[index]) > 24
          ).length
        };
      };
      const periodicity = axis => {
        const maxLag = Math.min(30, axis === "x" ?
          area.right - area.left - 1 : area.bottom - area.top - 1);
        let best = { lag: 0, similarity: 0 };
        for (let lag = 6; lag <= maxLag; lag += 1) {
          let matches = 0;
          let total = 0;
          for (let y = area.top; y <= area.bottom; y += 3) {
            for (let x = area.left; x <= area.right; x += 3) {
              const shiftedX = axis === "x" ? x + lag : x;
              const shiftedY = axis === "y" ? y + lag : y;
              if (shiftedX > area.right || shiftedY > area.bottom) continue;
              total += 1;
              if (distance(pixel(x, y), pixel(shiftedX, shiftedY)) <= 8) {
                matches += 1;
              }
            }
          }
          const similarity = total ? matches / total : 0;
          if (similarity > best.similarity) best = { lag, similarity };
        }
        return best;
      };
      const model = JSON.parse(controller.currentChartData.serialize());
      const fill = model.datasets?.[0]?.colors?.[0] ??
        model.datasets?.[0]?.defaultColor ?? {};
      return {
        orientation: horizontal ? "horizontal" : "vertical",
        bounds: { left, top, right, bottom },
        fill: {
          angle: Number.isFinite(Number(fill.angle)) ? Number(fill.angle) : null,
          pattern: fill.colors?.[0]?.pattern ?? null,
          colors: (fill.colors ?? []).map(color => String(color?.value ?? ""))
        },
        horizontal: line("x"),
        vertical: line("y"),
        periodicity: { x: periodicity("x"), y: periodicity("y") },
        model
      };
    })()`);
  }

  readBarColumnBorderState(): Promise<BarColumnBorderState> {
    return this.cdp.evaluate<BarColumnBorderState>(`(() => {
      const data = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController()?.currentChartData;
      if (!data) throw new Error("модель обводки bar не найдена");
      const model = JSON.parse(data.serialize());
      const widths = (model.datasets ?? []).flatMap(dataset =>
        dataset.options?.borderDashWidth ?? []
      ).filter(value => typeof value === "number");
      const dashes = (model.datasets ?? []).flatMap(dataset =>
        dataset.options?.borderDash ?? []
      ).filter(value => Array.isArray(value));
      const max = widths.length ? Math.max(...widths) : 0;
      const preset = max < 0.000001 ? "none" :
        Math.abs(max - 4 / 3) < 0.01 ? "value-a" :
        Math.abs(max - 8) < 0.01 ? "value-b" : "unknown";
      return { preset, widths, dashes, model };
    })()`);
  }

  readBarColumnShadowState(): Promise<BarColumnShadowState> {
    return this.cdp.evaluate<BarColumnShadowState>(`(() => {
      const data = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController()?.currentChartData;
      if (!data) throw new Error("модель тени bar не найдена");
      const model = JSON.parse(data.serialize());
      const types = (model.datasets ?? []).flatMap(dataset =>
        dataset.options?.shadowType ?? []
      ).filter(value => typeof value === "string");
      const unique = [...new Set(types)];
      const preset = unique.length === 0 || unique.every(value => value === "none") ?
        "none" : unique.length === 1 && unique[0] === "soft" ? "soft" :
        unique.length === 1 && unique[0] === "regular" ? "regular" : "unknown";
      return { preset, types, model };
    })()`);
  }

  readBarColumnGeometryState(): Promise<BarColumnGeometryState> {
    return this.cdp.evaluate<BarColumnGeometryState>(`(() => {
      const controller = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow?.SliderChartEditor?.registry.getEditorController?.()
        ?.getChartController();
      const data = controller?.currentChartData;
      if (!data) throw new Error("модель геометрии bar не найдена");
      const model = JSON.parse(data.serialize());
      const barPercentage = Number(
        model.chartOptions?.datasets?.bar?.barPercentage ?? 0.65
      );
      const roundedBar = Number(model.contexts?.style?.roundedBar ?? 0);
      const sorts = Array.isArray(model.chartOptions?.custom?.segmentsSorts) ?
        model.chartOptions.custom.segmentsSorts : [];
      const uniqueSorts = [...new Set(sorts.length ? sorts : ["none"])]
        .filter(value => typeof value === "string");
      const widthPreset = Math.abs(barPercentage - 0.65) < 0.000001 ?
        "initial" : Math.abs(barPercentage - 0.3) < 0.000001 ? "value-a" :
        Math.abs(barPercentage - 0.8) < 0.000001 ? "value-b" : "unknown";
      const roundedPreset = roundedBar === 0 ? "initial" :
        roundedBar === 25 ? "value-a" : roundedBar === 75 ? "value-b" :
        "unknown";
      const sortPreset = uniqueSorts.length === 1 &&
        ["none", "desc", "asc", "reverse"].includes(uniqueSorts[0]) ?
        uniqueSorts[0] : "unknown";
      const renderedBarWidths = controller.currentChart
        ?.getSortedVisibleDatasetMetas?.()
        ?.filter(meta => meta.type === "bar")
        ?.flatMap(meta => meta.data ?? [])
        ?.filter(element => !element?.$context?.raw?.options?.origin?.isSystem)
        ?.map(element => Number(element.width))
        ?.filter(value => Number.isFinite(value) && value > 0) ?? [];
      return {
        widthPreset, roundedPreset, sortPreset, barPercentage, roundedBar,
        sorts, renderedBarWidths, model
      };
    })()`);
  }

  async setBarFillGradientAngle(value: number): Promise<BarVisualChange> {
    if (!Number.isFinite(value) || value < 0 || value > 360) {
      throw new Error(`некорректный угол градиента bar: ${value}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const actual = await this.cdp.evaluate<number>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const fill = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      )?.children[0];
      if (!fill || typeof fill.click !== "function") {
        throw new Error("пункт заливки bar не найден");
      }
      fill.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const inputs = [...fill.querySelectorAll('input[type="number"]')];
        const input = inputs.find(candidate =>
          candidate.min === "0" && candidate.max === "360"
        );
        if (!input) {
          reject(new Error("поле угла градиента bar не найдено"));
          return;
        }
        const setter = Object.getOwnPropertyDescriptor(
          doc.defaultView.HTMLInputElement.prototype,
          "value"
        )?.set;
        setter.call(input, ${value});
        input.dispatchEvent(new Event("input", { bubbles: true }));
        setTimeout(() => resolve(Number(input.value)), 50);
      }));
    })()`);
    if (actual !== value) {
      throw new Error(`угол градиента bar не применился: ${actual}`);
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("угол градиента bar не изменил canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarFillPattern(variantIndex: number): Promise<BarVisualChange> {
    if (!Number.isInteger(variantIndex) || variantIndex < 1 ||
        variantIndex > 2) {
      throw new Error(`некорректный вариант паттерна bar: ${variantIndex}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const selected = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const fill = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      )?.children[0];
      if (!fill || typeof fill.click !== "function") {
        throw new Error("пункт заливки bar не найден");
      }
      fill.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const selectors = [...fill.querySelectorAll(
          ".select_readonly_input"
        )];
        const patternSelector = selectors[1];
        if (!patternSelector || typeof patternSelector.click !== "function") {
          reject(new Error("список паттернов bar не найден"));
          return;
        }
        patternSelector.click();
        requestAnimationFrame(() => {
          const patternDropdown = patternSelector
            .closest(".dropdown_button")
            ?.querySelector(".select-dropdown_options");
          const options = [...(patternDropdown?.querySelectorAll(
            ".contextMenu-item"
          ) ?? [])];
          const option = options[${variantIndex}];
          if (!option || typeof option.click !== "function") {
            reject(new Error("вариант паттерна bar не найден"));
            return;
          }
          option.click();
          setTimeout(() => resolve(true), 100);
        });
      }));
    })()`);
    if (!selected) {
      throw new Error("паттерн заливки bar не выбран");
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("паттерн заливки bar не изменил canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarBorderStyle(variantIndex: number): Promise<BarVisualChange> {
    return this.setBarMenuVariant(
      1,
      variantIndex,
      "обводка",
      "стиль обводки"
    );
  }

  async setBarBorderCustomColor(value: string): Promise<BarVisualChange> {
    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      throw new Error(`некорректный HEX-цвет обводки bar: ${value}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const savePoint = await this.cdp.evaluate<{ x: number; y: number }>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const frame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = frame?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const border = list?.children[1];
      if (!border || typeof border.click !== "function") {
        throw new Error("пункт обводки bar не найден");
      }
      border.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const items = [...border.querySelectorAll(
          ":scope > .contextMenu > .dropdown-item.contextMenu-item"
        )];
        const color = items[1];
        if (!color || typeof color.click !== "function") {
          reject(new Error("пункт цвета обводки bar не найден"));
          return;
        }
        color.click();
        requestAnimationFrame(() => {
          const selector = color.querySelector(".select_readonly_input");
          if (!selector || typeof selector.click !== "function") {
            reject(new Error("палитра обводки bar не найдена"));
            return;
          }
          selector.click();
          requestAnimationFrame(() => {
            const options = [...color.querySelectorAll(
              ".select-dropdown_options .contextMenu-item"
            )];
            const other = options.find(option =>
              /Другое|Other/i.test(option.textContent ?? "")
            );
            if (!other || typeof other.click !== "function") {
              reject(new Error(
                "пункт произвольного цвета обводки bar не найден"
              ));
              return;
            }
            other.click();
            (async () => {
              const deadline = Date.now() + 3000;
              let picker;
              let input;
              let save;
              while (Date.now() < deadline) {
                const candidates = [...doc.querySelectorAll(".pcr-app")];
                picker = candidates.reverse().find(candidate => {
                  const rect = candidate.getBoundingClientRect();
                  return rect.width > 0 && rect.height > 0;
                });
                input = picker?.querySelector(".pcr-result");
                save = picker?.querySelector(".pcr-save");
                if (input && save && typeof save.click === "function") break;
                await new Promise(wait => setTimeout(wait, 50));
              }
              if (!input || !save || typeof save.click !== "function") {
                reject(new Error(
                  "Pickr произвольного цвета обводки bar не открылся"
                ));
                return;
              }
              input.focus();
              input.select();
              const hostRect = hostFrame.getBoundingClientRect();
              const frameRect = frame.getBoundingClientRect();
              const saveRect = save.getBoundingClientRect();
              resolve({
                x: hostRect.left + frameRect.left + saveRect.left +
                  saveRect.width / 2,
                y: hostRect.top + frameRect.top + saveRect.top +
                  saveRect.height / 2
              });
            })();
          });
        });
      }));
    })()`);
    if (!Number.isFinite(savePoint?.x) || !Number.isFinite(savePoint?.y)) {
      throw new Error("координаты кнопки Pickr «Ок» обводки не найдены");
    }
    await this.cdp.insertText(value);
    await this.cdp.dispatchMouseClick(savePoint.x, savePoint.y);
    await this.waitFor(
      `(() => {
        const doc = document.querySelector(
          ${quote(sliderSelectors.editorFrame)}
        )?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        )?.contentDocument;
        return !doc?.querySelector(".pcr-app");
      })()`,
      "Pickr произвольного цвета обводки bar не закрылся"
    );
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("произвольный цвет обводки bar не изменил canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarShadowType(variantIndex: number): Promise<BarVisualChange> {
    return this.setBarMenuVariant(2, variantIndex, "тень", "тип тени");
  }

  setBarWidth(value: number): Promise<BarVisualChange> {
    return this.setBarSliderValue(3, value, 0.1, 1, "ширина столбцов");
  }

  setBarCategoryWidth(value: number): Promise<BarVisualChange> {
    return this.setBarSliderValue(4, value, 0.1, 1, "ширина категорий");
  }

  setBarRounded(value: number): Promise<BarVisualChange> {
    return this.setBarRoundedSliderValue(value, 0, 100);
  }

  async readBarRoundedControl(): Promise<BarRoundedControlState> {
    await this.openBarStyleMenu();
    return this.readVisibleBarRoundedControl();
  }

  private readVisibleBarRoundedControl(): Promise<BarRoundedControlState> {
    return this.cdp.evaluate<BarRoundedControlState>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const menuItem = [...(list?.children ?? [])].find(item =>
        /закруг|скруг|round/i.test(item.textContent ?? "")
      );
      const input = menuItem?.querySelector("input[type=range]");
      if (!input) throw new Error("контрол скругления столбцов не найден: " +
        JSON.stringify([...(list?.children ?? [])].map((item, index) => ({
          index,
          text: item.textContent,
          inputs: [...item.querySelectorAll("input")].map(input => ({
            min: input.min, max: input.max, value: input.value
          }))
        }))));
      return {
        min: Number(input.min),
        max: Number(input.max),
        value: Number(input.value)
      };
    })()`);
  }

  readBarRoundedControlForSelection(): Promise<BarRoundedControlState> {
    return this.readVisibleBarRoundedControl();
  }

  async selectBarColumnsForRounding(
    columnKeys: string[]
  ): Promise<BarRoundedSelectionState> {
    const requested = [...new Set(columnKeys)].sort();
    if (requested.length === 0 || requested.some(value => !value)) {
      throw new Error(`некорректные ключи столбцов: ${JSON.stringify(columnKeys)}`);
    }
    await this.clearBarSelection();
    const targets = await this.cdp.evaluate<Array<{
      columnKey: string;
      pointIndex: number;
      x: number;
      y: number;
    }>>(`(() => {
      const hostFrame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const chart = pluginFrame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      const canvas = chart?.canvas;
      if (!hostFrame || !pluginFrame || !chart || !canvas) {
        throw new Error("runtime chart для выбора столбцов не найден");
      }
      const hostRect = hostFrame.getBoundingClientRect();
      const pluginRect = pluginFrame.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const indexAxis = chart.options.indexAxis || "x";
      const grouped = !chart.scales[indexAxis]?.options?.stacked;
      const keyOf = origin => grouped
        ? [origin.datasetIndex, origin.pointIndex, origin.valueScaleId || ""].join(":")
        : [origin.pointIndex, origin.valueScaleId || ""].join(":");
      const byPoint = new Map();
      chart.getSortedVisibleDatasetMetas()
        .forEach(meta => meta.data.forEach(element => {
          const origin = element?.$context?.raw?.options?.origin;
          if (!origin || origin.isSystem || !Number.isInteger(origin.pointIndex)) return;
          const columnKey = keyOf(origin);
          const props = element.getProps?.(["width", "height"], true) ?? element;
          const area = Math.abs(Number(props.width) * Number(props.height));
          const base = Number(element.base);
          const endpoint = element.horizontal ? Number(element.x) : Number(element.y);
          const crossAxis = element.horizontal ? Number(element.y) : Number(element.x);
          const candidates = byPoint.get(columnKey) ?? [];
          for (const ratio of [0.15, 0.85, 0.3, 0.7]) {
            const alongAxis = base + (endpoint - base) * ratio;
            const targetPoint = element.horizontal
              ? { x: alongAxis, y: crossAxis }
              : { x: crossAxis, y: alongAxis };
            candidates.push({
              columnKey,
              pointIndex: origin.pointIndex,
              area,
              x: hostRect.left + pluginRect.left + canvasRect.left +
                targetPoint.x * canvasRect.width / chart.width,
              y: hostRect.top + pluginRect.top + canvasRect.top +
                targetPoint.y * canvasRect.height / chart.height
            });
          }
          byPoint.set(columnKey, candidates);
        }));
      return [...byPoint.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .flatMap(([, candidates]) => candidates
          .sort((left, right) => right.area - left.area)
          .map(({ columnKey, pointIndex, x, y }) => ({
            columnKey, pointIndex, x, y
          })))
        .filter(target => Number.isFinite(target.x) && Number.isFinite(target.y));
    })()`);
    const targetByColumn = new Map<string, typeof targets>();
    for (const target of targets) {
      const candidates = targetByColumn.get(target.columnKey) ?? [];
      candidates.push(target);
      targetByColumn.set(target.columnKey, candidates);
    }
    const allColumnKeys = [...targetByColumn.keys()].sort();
    if (JSON.stringify(requested) === JSON.stringify(allColumnKeys)) {
      const candidates = targetByColumn.get(requested.at(-1)!) ?? [];
      for (const candidate of candidates) {
        await this.clearBarSelection();
        await this.cdp.dispatchMouseClick(candidate.x, candidate.y);
        await new Promise(resolve => setTimeout(resolve, 100));
        const current = await this.readBarRoundedSelectionState();
        if (JSON.stringify(current.selectedColumnKeys) ===
            JSON.stringify(requested)) {
          await this.readVisibleBarRoundedControl();
          return current;
        }
      }
      await this.clearBarSelection();
    }
    const successfulTargets: typeof targets = [];
    let selectedKeys: string[] = [];
    while (JSON.stringify(selectedKeys) !== JSON.stringify(requested)) {
      const columnKey = requested.find(key => !selectedKeys.includes(key))!;
      const candidates = targetByColumn.get(columnKey);
      if (!candidates?.length) {
        throw new Error(`столбец ${columnKey} не найден: ${JSON.stringify(targets)}`);
      }
      let selected = false;
      for (const candidate of candidates) {
        await this.clearBarSelection();
        for (const target of [...successfulTargets, candidate]) {
          await this.cdp.evaluate<void>(`(() => {
            const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
              ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
              ?.contentDocument;
            doc?.querySelectorAll(".contextMenu:not([hidden])").forEach(menu => {
              menu.hidden = true;
            });
          })()`);
          await this.cdp.dispatchMouseClick(target.x, target.y, 2);
          await new Promise(resolve => setTimeout(resolve, 75));
        }
        const current = await this.readBarRoundedSelectionState();
        const containsPrevious = selectedKeys.every(key =>
          current.selectedColumnKeys.includes(key)
        );
        const containsTarget = current.selectedColumnKeys.includes(columnKey);
        const onlyRequested = current.selectedColumnKeys.every(key =>
          requested.includes(key)
        );
        if (containsPrevious && containsTarget && onlyRequested) {
          successfulTargets.push(candidate);
          selectedKeys = current.selectedColumnKeys;
          selected = true;
          break;
        }
      }
      if (!selected) {
        throw new Error(`не удалось кликнуть внутри столбца ${columnKey}`);
      }
    }
    const state = await this.readBarRoundedSelectionState();
    if (JSON.stringify(state.selectedColumnKeys) !== JSON.stringify(requested)) {
      throw new Error(
        `выделение столбцов не применилось: ${JSON.stringify({ requested, state })}`
      );
    }
    await this.readVisibleBarRoundedControl();
    return state;
  }

  readBarRoundedSelectionState(): Promise<BarRoundedSelectionState> {
    return this.cdp.evaluate<BarRoundedSelectionState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      const selection = chart?.$selection?.selection;
      if (!chart || !selection?.getItems) {
        throw new Error("selection runtime скругления недоступен");
      }
      const indexAxis = chart.options.indexAxis || "x";
      const grouped = !chart.scales[indexAxis]?.options?.stacked;
      const keyOf = origin => grouped
        ? [origin.datasetIndex, origin.pointIndex, origin.valueScaleId || ""].join(":")
        : [origin.pointIndex, origin.valueScaleId || ""].join(":");
      const allItems = chart.getSortedVisibleDatasetMetas()
        .flatMap(meta => meta.data.map((element, dataIndex) => ({
          element,
          dataIndex,
          pointIndex: element?.$context?.raw?.options?.origin?.pointIndex ??
            element?.$context?.dataIndex ?? dataIndex,
          origin: element?.$context?.raw?.options?.origin
        })))
        .filter(item => !item.element?.$context?.raw?.options?.origin?.isSystem);
      const selectedItems = selection.getItems({ useFinalInstances: true });
      const selectedMatches = selectedItems.map(item => {
        const element = item?.item ?? item;
        const match = allItems.find(candidate => candidate.element === element) ??
          allItems.reduce((nearest, candidate) => {
            const distance = Math.abs(Number(candidate.element?.x) - Number(element?.x)) +
              Math.abs(Number(candidate.element?.y) - Number(element?.y));
            return !nearest || distance < nearest.distance
              ? { ...candidate, distance } : nearest;
          }, null);
        return match;
      }).filter(Boolean);
      const selectedPointIndexes = [...new Set(selectedMatches
        .map(match => match.pointIndex).filter(Number.isInteger))]
        .sort((left, right) => left - right);
      const selectedColumnKeys = [...new Set(selectedMatches
        .map(match => match.origin && keyOf(match.origin)).filter(Boolean))].sort();
      const totalColumnKeys = [...new Set(allItems
        .map(item => item.origin && keyOf(item.origin)).filter(Boolean))].sort();
      return {
        selectedColumnKeys,
        totalColumnKeys,
        selectedPointIndexes,
        selectedElementCount: selectedItems.length,
        totalPointIndexes: [...new Set(allItems.map(item => item.pointIndex)
          .filter(Number.isInteger))].sort((left, right) => left - right)
      };
    })()`);
  }

  async setBarRoundedForSelection(value: number): Promise<BarRoundedControlState> {
    const control = await this.readVisibleBarRoundedControl();
    if (!Number.isFinite(value) || value < control.min || value > control.max) {
      throw new Error(`некорректное скругление выделенных столбцов: ${value}`);
    }
    await this.cdp.evaluate<number>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(".contextMenu:not([hidden]) .contextMenuItemsList");
      const menuItem = [...(list?.children ?? [])].find(item =>
        /закруг|скруг|round/i.test(item.textContent ?? "")
      );
      const input = menuItem?.querySelector("input[type=range]");
      if (!input) throw new Error("контрол скругления выделенных столбцов не найден");
      const setter = Object.getOwnPropertyDescriptor(
        doc.defaultView.HTMLInputElement.prototype, "value"
      )?.set;
      setter.call(input, ${value});
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return Number(input.value);
    })()`);
    await new Promise(resolve => setTimeout(resolve, 100));
    const actual = await this.readVisibleBarRoundedControl();
    if (Math.abs(actual.value - value) > 0.000_001) {
      throw new Error(`скругление выделенных столбцов не применено: ${actual.value}`);
    }
    return actual;
  }

  readBarRoundedRuntimeState(): Promise<BarRoundedRuntimeState> {
    return this.cdp.evaluate<BarRoundedRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chartData = controller?.currentChartData;
      if (!controller || !chartData) {
        throw new Error("runtime model скругления недоступна");
      }
      const style = controller.getDataContext?.("style") ?? {};
      return {
        style: {
          roundedBar: style.roundedBar,
          roundedBarShared: style.roundedBarShared
        },
        datasetPercentages: (chartData.datasets ?? []).map((dataset, datasetIndex) => ({
          datasetIndex,
          roundedBar: (dataset.options?.roundedBar ?? []).map(value =>
            Number.isFinite(value) ? Number(value) : null
          )
        }))
      };
    })()`);
  }

  readBarStackRuntimeState(): Promise<BarStackRuntimeState> {
    return this.cdp.evaluate<BarStackRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      if (!chart?.data?.datasets) {
        throw new Error("runtime Chart.js stack недоступен");
      }
      const finiteOrNull = value => Number.isFinite(Number(value))
        ? Number(value) : null;
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const hiddenContext = controller?.contextService
        ?.getContext?.("hiddenColsNRows") ?? {};
      const sheet = frame?.contentWindow?.luckysheet;
      const sheetConfig = sheet?.getLuckysheetfile?.()?.find(item =>
        item?.status === 1
      )?.config ?? sheet?.getLuckysheetfile?.()?.[0]?.config ?? {};
      return {
        chartLabels: (chart.data.labels ?? []).map(value => String(value ?? "")),
        legendLabels: (chart.legend?.legendItems ?? [])
          .map(item => String(item.text ?? ""))
          .filter(Boolean),
        hidden: {
          contextRows: [...(hiddenContext.hiddenRows ?? [])].map(Number),
          contextColumns: [...(hiddenContext.hiddenCols ?? [])].map(Number),
          sheetRows: Object.keys(sheetConfig.rowhidden ?? {}).map(Number),
          sheetColumns: Object.keys(sheetConfig.colhidden ?? {}).map(Number)
        },
        datasets: chart.data.datasets.map((dataset, datasetIndex) => ({
          datasetIndex,
          label: dataset.label == null ? null : String(dataset.label),
          isSystem: dataset.origin?.isSystem === true,
          points: (dataset.data ?? []).map((point, elementIndex) => {
            const origin = point?.options?.origin ?? null;
            return {
              elementIndex,
              value: finiteOrNull(point?.value),
              bounds: Array.isArray(point?.y)
                ? point.y.map(finiteOrNull).filter(value => value !== null)
                : null,
              isEmpty: point?.options?.segment?.isEmpty === true,
              sourceDatasetIndex: finiteOrNull(origin?.datasetIndex),
              pointIndex: finiteOrNull(origin?.pointIndex)
            };
          })
        }))
      };
    })()`);
  }

  readPercentChartRuntimeState(): Promise<PercentChartRuntimeState> {
    return this.cdp.evaluate<PercentChartRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const controller = win?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      const chartData = controller?.currentChartData;
      const sheetData = win?.luckysheet?.getSheetData?.() ?? [];
      if (!chart || !chartData || !Array.isArray(chart.data?.datasets)) {
        throw new Error("runtime 100% диаграммы недоступен");
      }
      const finiteOrNull = value => Number.isFinite(Number(value))
        ? Number(value) : null;
      const useTotalDataRow = chartData.contexts?.data?.useTotalDataRow === true;
      const rawTotalRow = useTotalDataRow
        ? (sheetData[1] ?? []).map(cell => cell?.v === "" ? null
          : (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null))
        : null;
      let lastTotalColumn = (rawTotalRow?.length ?? 0) - 1;
      while (lastTotalColumn >= 0 && rawTotalRow?.[lastTotalColumn] == null) {
        lastTotalColumn -= 1;
      }
      const totalRow = rawTotalRow?.slice(0, lastTotalColumn + 1) ?? null;
      const segments = [];
      const signedSegments = [];
      const horizontal = chart.options?.indexAxis === "y";
      const valueAxis = horizontal ? "x" : "y";
      const zeroPixel = finiteOrNull(chart.scales?.[valueAxis]?.getPixelForValue?.(0));
      chart.data.datasets.forEach((dataset, datasetIndex) => {
        const elements = chart.getDatasetMeta?.(datasetIndex)?.data ?? [];
        (dataset.data ?? []).forEach((point, dataIndex) => {
          const element = elements[dataIndex];
          const origin = point?.options?.origin ?? null;
          const pixelLength = horizontal
            ? Math.abs(Number(element?.x ?? 0) - Number(element?.base ?? 0))
            : Math.abs(Number(element?.y ?? 0) - Number(element?.base ?? 0));
          const sourceDatasetIndex = finiteOrNull(origin?.datasetIndex);
          if (sourceDatasetIndex !== null && origin?.isSystem !== true) {
            const rawBounds = Array.isArray(point?.y) && point.y.length === 2
              ? point.y.map(finiteOrNull) : null;
            signedSegments.push({
              datasetIndex,
              dataIndex,
              sourceDatasetIndex,
              pointIndex: finiteOrNull(origin?.pointIndex),
              value: finiteOrNull(point?.value),
              dataBounds: rawBounds?.every(value => value !== null)
                ? rawBounds : null,
              pixelStart: finiteOrNull(element?.base),
              pixelEnd: finiteOrNull(horizontal ? element?.x : element?.y),
              zeroPixel,
              pixelLength,
              isEmpty: point?.options?.segment?.isEmpty === true
            });
          }
          if (point?.options?.segment?.isEmpty === true || pixelLength <= 0) return;
          segments.push({
            datasetIndex,
            dataIndex,
            sourceDatasetIndex,
            pointIndex: finiteOrNull(origin?.pointIndex),
            value: finiteOrNull(point?.value),
            pixelLength
          });
        });
      });
      return {
        chartType: chartData.chartType == null ? null : String(chartData.chartType),
        useTotalDataRow,
        stacksSum: (chartData.stacksSum ?? []).map(finiteOrNull),
        totalRow,
        segments,
        signedSegments
      };
    })()`);
  }

  readPercentAxisRuntimeState(): Promise<PercentAxisRuntimeState> {
    return this.cdp.evaluate<PercentAxisRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      const chartData = controller?.currentChartData;
      if (!chart || !chartData) {
        throw new Error("не удалось получить состояние процентной шкалы диаграммы");
      }
      const indexAxis = chart.options?.indexAxis === "y" ? "y" : "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      const scale = chart.scales?.[valueAxis];
      if (!scale) throw new Error("шкала значений 100% диаграммы не найдена");
      const toLines = value => (Array.isArray(value) ? value : [value])
        .filter(item => item !== undefined && item !== null && String(item).trim())
        .map(item => String(item).trim());
      const renderedTicks = (scale._labelItems ?? [])
        .flatMap(item => toLines(item?.label));
      if (renderedTicks.length < 2) {
        throw new Error("видимые подписи шкалы значений не найдены");
      }
      const scaleTicks = (scale.ticks ?? []).map(tick => ({
        value: Number.isFinite(Number(tick?.value)) ? Number(tick.value) : null,
        label: toLines(tick?.rawLabel ?? tick?.label).join(" ")
      }));
      const scalesService = controller?.scalesService;
      const resolvedTemplate = typeof scalesService?.getTicksOption === "function"
        ? scalesService.getTicksOption(valueAxis, {
            mode: "get_common", prop: "template"
          })
        : null;
      const context = chart.canvas?.getContext?.(
        "2d", { willReadFrequently: true }
      );
      if (!context) throw new Error("пиксели диаграммы недоступны");
      const ratio = Number(chart.currentDevicePixelRatio) || 1;
      const rotate = (point, angle, origin) => ({
        x: origin.x + point.x * Math.cos(angle) - point.y * Math.sin(angle),
        y: origin.y + point.x * Math.sin(angle) + point.y * Math.cos(angle)
      });
      const percentGlyphProbes = (scale._labelItems ?? []).flatMap(item => {
        const lines = toLines(item?.label);
        if (lines.length !== 1 || !lines[0].endsWith("%")) return [];
        const label = lines[0];
        context.save();
        if (item.font?.string) context.font = item.font.string;
        const textWidth = context.measureText(label).width;
        const glyphWidth = Math.max(2, context.measureText("%").width);
        context.restore();
        const align = item.options?.textAlign ?? "center";
        const textLeft = align === "right" || align === "end" ? -textWidth :
          align === "left" || align === "start" ? 0 : -textWidth / 2;
        const lineHeight = Math.max(4, Number(item.font?.lineHeight) || 12);
        const glyphLeft = textLeft + textWidth - glyphWidth - 1;
        const glyphRight = textLeft + textWidth + 1;
        const glyphTop = Number(item.textOffset || 0) - lineHeight / 2 - 1;
        const glyphBottom = glyphTop + lineHeight + 2;
        const translation = {
          x: Number(item.options?.translation?.[0]) || 0,
          y: Number(item.options?.translation?.[1]) || 0
        };
        const angle = Number(item.options?.rotation) || 0;
        const polygon = [
          { x: glyphLeft, y: glyphTop },
          { x: glyphRight, y: glyphTop },
          { x: glyphRight, y: glyphBottom },
          { x: glyphLeft, y: glyphBottom }
        ].map(point => rotate(point, angle, translation));
        const xs = polygon.map(point => point.x * ratio);
        const ys = polygon.map(point => point.y * ratio);
        const x = Math.max(0, Math.floor(Math.min(...xs)) - 1);
        const y = Math.max(0, Math.floor(Math.min(...ys)) - 1);
        const width = Math.max(1, Math.min(
          chart.canvas.width - x, Math.ceil(Math.max(...xs)) - x + 1
        ));
        const height = Math.max(1, Math.min(
          chart.canvas.height - y, Math.ceil(Math.max(...ys)) - y + 1
        ));
        const pixels = context.getImageData(x, y, width, height).data;
        const colors = new Map();
        for (let offset = 0; offset < pixels.length; offset += 4) {
          const key = [
            pixels[offset], pixels[offset + 1], pixels[offset + 2],
            pixels[offset + 3]
          ]
            .map(value => Math.round(value / 16) * 16).join(",");
          colors.set(key, (colors.get(key) ?? 0) + 1);
        }
        const dominant = Math.max(0, ...colors.values());
        return [{
          label,
          rect: { x, y, width, height },
          foregroundPixels: width * height - dominant,
          totalPixels: width * height
        }];
      });
      return {
        chartType: chartData.chartType == null ? null : String(chartData.chartType),
        direction: ["up", "down", "left", "right"].includes(
          chartData.chartOptions?.direction
        ) ? chartData.chartOptions.direction : null,
        indexAxis,
        valueAxis,
        valueAxisReversed: Boolean(scale.options?.reverse),
        renderedTicks,
        scaleTicks,
        resolvedTemplate,
        percentGlyphProbes
      };
    })()`);
  }

  setPercentManualBounds(
    min: number,
    max: number,
    step?: number
  ): Promise<PercentManualBoundsRuntimeState> {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max ||
        (step !== undefined && (!Number.isFinite(step) || step <= 0))) {
      throw new Error(`некорректные границы процентной шкалы: ${min}..${max}`);
    }
    return this.cdp.evaluate<PercentManualBoundsRuntimeState>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("процентная шкала недоступна");
      const valueAxis = chart.options?.indexAxis === "y" ? "x" : "y";
      controller.editScale(valueAxis, { mode: "set", prop: "min", value: ${min} }, true);
      controller.editScale(valueAxis, { mode: "set", prop: "max", value: ${max} }, true);
      ${step === undefined ? "" : `controller.editScale(valueAxis, { mode: "set", prop: "ticks.stepSize", value: ${step} }, true);`}
      await new Promise(resolve => setTimeout(resolve, 250));
      const scale = chart.scales?.[valueAxis];
      const modelScale = controller.currentChartData?.chartOptions?.scales?.[valueAxis] ?? {};
      return {
        valueAxis,
        configuredMin: Number.isFinite(Number(modelScale.min)) ? Number(modelScale.min) : null,
        configuredMax: Number.isFinite(Number(modelScale.max)) ? Number(modelScale.max) : null,
        configuredStep: Number.isFinite(Number(modelScale.ticks?.stepSize))
          ? Number(modelScale.ticks.stepSize) : null,
        scaleMin: Number.isFinite(Number(scale?.min)) ? Number(scale.min) : null,
        scaleMax: Number.isFinite(Number(scale?.max)) ? Number(scale.max) : null,
        tickValues: (scale?.ticks ?? []).map(tick => Number(tick.value)).filter(Number.isFinite),
        stackBounds: (chart.data?.stacks ?? []).map(stack => ({
          bottom: Number(stack.bottom), top: Number(stack.top)
        })).filter(item => Number.isFinite(item.bottom) && Number.isFinite(item.top))
      };
    })()`);
  }

  resetPercentManualBounds(): Promise<PercentManualBoundsRuntimeState> {
    return this.cdp.evaluate<PercentManualBoundsRuntimeState>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("процентная шкала недоступна");
      const valueAxis = chart.options?.indexAxis === "y" ? "x" : "y";
      controller.editScale(valueAxis, {
        mode: "set", prop: "max", value: undefined
      }, false);
      controller.editScale(valueAxis, {
        mode: "set", prop: "ticks.stepSize", value: undefined
      }, false);
      controller.editScale(valueAxis, {
        mode: "set", prop: "min", value: undefined
      }, true);
      await new Promise(resolve => setTimeout(resolve, 250));
      const scale = chart.scales?.[valueAxis];
      const modelScale = controller.currentChartData?.chartOptions?.scales?.[valueAxis] ?? {};
      return {
        valueAxis,
        configuredMin: Number.isFinite(Number(modelScale.min)) ? Number(modelScale.min) : null,
        configuredMax: Number.isFinite(Number(modelScale.max)) ? Number(modelScale.max) : null,
        configuredStep: Number.isFinite(Number(modelScale.ticks?.stepSize))
          ? Number(modelScale.ticks.stepSize) : null,
        scaleMin: Number.isFinite(Number(scale?.min)) ? Number(scale.min) : null,
        scaleMax: Number.isFinite(Number(scale?.max)) ? Number(scale.max) : null,
        tickValues: (scale?.ticks ?? []).map(tick => Number(tick.value)).filter(Number.isFinite),
        stackBounds: (chart.data?.stacks ?? []).map(stack => ({
          bottom: Number(stack.bottom), top: Number(stack.top)
        })).filter(item => Number.isFinite(item.bottom) && Number.isFinite(item.top))
      };
    })()`);
  }

  readPercentManualBounds(): Promise<PercentManualBoundsRuntimeState> {
    return this.cdp.evaluate<PercentManualBoundsRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) throw new Error("процентная шкала недоступна");
      const valueAxis = chart.options?.indexAxis === "y" ? "x" : "y";
      const scale = chart.scales?.[valueAxis];
      const modelScale = controller.currentChartData?.chartOptions?.scales?.[valueAxis] ?? {};
      return {
        valueAxis,
        configuredMin: Number.isFinite(Number(modelScale.min)) ? Number(modelScale.min) : null,
        configuredMax: Number.isFinite(Number(modelScale.max)) ? Number(modelScale.max) : null,
        configuredStep: Number.isFinite(Number(modelScale.ticks?.stepSize))
          ? Number(modelScale.ticks.stepSize) : null,
        scaleMin: Number.isFinite(Number(scale?.min)) ? Number(scale.min) : null,
        scaleMax: Number.isFinite(Number(scale?.max)) ? Number(scale.max) : null,
        tickValues: (scale?.ticks ?? []).map(tick => Number(tick.value)).filter(Number.isFinite),
        stackBounds: (chart.data?.stacks ?? []).map(stack => ({
          bottom: Number(stack.bottom), top: Number(stack.top)
        })).filter(item => Number.isFinite(item.bottom) && Number.isFinite(item.top))
      };
    })()`);
  }

  setBarCategorySortVariant(
    variant: "none" | "desc" | "asc" | "reverse"
  ): Promise<string> {
    return this.cdp.evaluate<string>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      if (!controller?.contextService) {
        throw new Error("сортировка категорий bar недоступна");
      }
      controller.contextService.updateContext(
        "sorted", { typeSortedAll: ${quote(variant)} }
      );
      await new Promise(resolve => setTimeout(resolve, 250));
      return String(controller.contextService.getContext("sorted")?.typeSortedAll ?? "");
    })()`);
  }

  readBarCategorySortVariant(): Promise<string> {
    return this.cdp.evaluate<string>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      if (!controller?.contextService) {
        throw new Error("сортировка категорий bar недоступна");
      }
      return String(controller.contextService.getContext("sorted")?.typeSortedAll ?? "");
    })()`);
  }

  setGroupedBarSegmentSortVariant(
    categoryIndex: number,
    variant: "none" | "desc" | "asc" | "reverse"
  ): Promise<GroupedBarSortRuntimeState> {
    return this.cdp.evaluate<GroupedBarSortRuntimeState>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart || controller.config?.chartType !== "groupedBar") {
        throw new Error("сортировка столбцов Гистограммы с группировкой недоступна");
      }
      const custom = controller.currentChartData.chartOptions.custom ??=
        chart.options.custom ?? {};
      const count = Math.max(
        Number(${categoryIndex}) + 1,
        controller.currentChartData.dataLabels?.length ?? 0
      );
      const sorts = Array.from({ length: count }, (_, index) =>
        String(custom.segmentsSorts?.[index] ?? "none")
      );
      sorts[${categoryIndex}] = ${quote(variant)};
      custom.segmentsSorts = sorts;
      chart.options.custom.segmentsSorts = sorts;
      controller.update();
      await new Promise(resolve => setTimeout(resolve, 300));
      const points = (chart.data.datasets ?? []).flatMap((dataset, displayDatasetIndex) =>
        (dataset.data ?? []).map((point, displayCategoryIndex) => ({
          displayDatasetIndex,
          displayCategoryIndex,
          value: Number.isFinite(Number(point?.value)) ? Number(point.value) : null,
          sourceDatasetIndex: Number.isInteger(point?.options?.origin?.datasetIndex)
            ? Number(point.options.origin.datasetIndex) : null,
          sourceCategoryIndex: Number.isInteger(point?.options?.origin?.pointIndex)
            ? Number(point.options.origin.pointIndex) : null
        }))
      );
      return {
        chartLabels: (chart.data.labels ?? []).map(String),
        categorySort: String(controller.contextService.getContext("sorted")?.typeSortedAll ?? "none"),
        segmentSorts: [...(chart.options.custom?.segmentsSorts ?? [])].map(String),
        points
      };
    })()`);
  }

  readGroupedBarSortRuntimeState(): Promise<GroupedBarSortRuntimeState> {
    return this.cdp.evaluate<GroupedBarSortRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart || controller.config?.chartType !== "groupedBar") {
        throw new Error("состояние сортировки Гистограммы с группировкой недоступно");
      }
      return {
        chartLabels: (chart.data.labels ?? []).map(String),
        categorySort: String(controller.contextService.getContext("sorted")?.typeSortedAll ?? "none"),
        segmentSorts: [...(chart.options.custom?.segmentsSorts ?? [])].map(String),
        points: (chart.data.datasets ?? []).flatMap((dataset, displayDatasetIndex) =>
          (dataset.data ?? []).map((point, displayCategoryIndex) => ({
            displayDatasetIndex,
            displayCategoryIndex,
            value: Number.isFinite(Number(point?.value)) ? Number(point.value) : null,
            sourceDatasetIndex: Number.isInteger(point?.options?.origin?.datasetIndex)
              ? Number(point.options.origin.datasetIndex) : null,
            sourceCategoryIndex: Number.isInteger(point?.options?.origin?.pointIndex)
              ? Number(point.options.origin.pointIndex) : null
          }))
        )
      };
    })()`);
  }

  readGroupedBarAnnotationsRuntimeState(): Promise<GroupedBarAnnotationsRuntimeState> {
    return this.cdp.evaluate<GroupedBarAnnotationsRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart || controller.config?.chartType !== "groupedBar") {
        throw new Error("аннотации Гистограммы с группировкой недоступны");
      }
      const point = value => value && Number.isInteger(value.index) &&
        Number.isInteger(value.datasetIndex) ? {
          index: Number(value.index), datasetIndex: Number(value.datasetIndex)
        } : null;
      const indexAxis = chart.options.indexAxis === "y" ? "y" : "x";
      return {
        indexScaleType: chart.scales?.[indexAxis]?.type == null
          ? null : String(chart.scales[indexAxis].type),
        annotations: (chart.$annotations?.elements ?? []).map(element => ({
          type: String(element?.options?.type ?? ""),
          id: element?.options?.id == null ? null : String(element.options.id),
          from: point(element?.options?.from),
          to: point(element?.options?.to),
          visible: element?.skip !== true && element?.options?.display !== false,
          length: [element?.x, element?.x2, element?.y, element?.y2].every(value =>
            Number.isFinite(Number(value))) ? Math.hypot(
              Number(element.x2) - Number(element.x),
              Number(element.y2) - Number(element.y)
            ) : 0
        }))
      };
    })()`);
  }

  readBarCreationRuntimeState(): Promise<BarCreationRuntimeState> {
    return this.cdp.evaluate<BarCreationRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      const data = controller?.currentChartData;
      if (!chart || !data) {
        throw new Error("не удалось получить параметры созданной столбчатой диаграммы");
      }
      const model = JSON.parse(data.serialize());
      const firstVisibleElement = Object.values(chart._metasets ?? {})
        .flatMap(meta => meta?.data ?? [])
        .find(element => !element?.hidden);
      const radiusOf = value => {
        if (typeof value === "number" && Number.isFinite(value)) return value;
        if (typeof value === "string" && Number.isFinite(Number(value))) {
          return Number(value);
        }
        if (!value || typeof value !== "object") return 0;
        return Math.max(0, ...[
          "topLeft", "topRight", "bottomLeft", "bottomRight"
        ].map(key => Number(value[key])).filter(Number.isFinite));
      };
      const visibleRoundedSegments = Object.values(chart._metasets ?? {})
        .flatMap(meta => meta?.data ?? [])
        .filter(element => !element?.hidden && radiusOf(
          element?.getProps?.(["options"], true)?.options?.borderRadius ??
          element?.options?.borderRadius
        ) > 0).length;
      return {
        direction: ["up", "down", "left", "right"].includes(
          model.chartOptions?.direction
        ) ? model.chartOptions.direction : null,
        orientation: firstVisibleElement == null ? null :
          (firstVisibleElement.horizontal ? "horizontal" : "vertical"),
        useRoundedCorners: Boolean(model.contexts?.style?.useSmooth),
        useGradient: Boolean(model.contexts?.style?.useGradient),
        axesVisible: {
          x: Boolean(model.chartOptions?.scales?.x?.display),
          y: Boolean(model.chartOptions?.scales?.y?.display)
        },
        hasEmbeddedTheme: model.theme !== undefined,
        visibleRoundedSegments
      };
    })()`);
  }

  readPercentCreationRuntimeState(): Promise<PercentCreationRuntimeState> {
    return this.readBarCreationRuntimeState();
  }

  readPercentLabelRuntimeState(): Promise<PercentLabelRuntimeState> {
    return this.cdp.evaluate<PercentLabelRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      if (!chart || !Array.isArray(chart.data?.datasets)) {
        throw new Error("подписи 100% диаграммы недоступны");
      }
      const resolvedLabels = chart.data.datasets.flatMap((dataset, datasetIndex) =>
        (dataset.data ?? []).flatMap((point, dataIndex) => {
          const label = point?.options?.label;
          if (!label || label.isHidden === true || point?.value == null) return [];
          const display = Array.isArray(point.displayValue)
            ? point.displayValue : [point.displayValue];
          return [{
            datasetIndex,
            dataIndex,
            isSystem: dataset?.origin?.isSystem === true,
            typeId: Number.isInteger(label.typeId) ? Number(label.typeId) : null,
            displayLines: display
              .filter(value => value !== undefined && value !== null)
              .map(String)
          }];
        })
      );
      const visibleLabels = [...(chart.$datalabels?._labels ?? [])].map(label => {
        const context = label.getContext?.() ?? {};
        const model = label.getModel?.();
        return {
          datasetIndex: Number(context.datasetIndex) || 0,
          dataIndex: Number(context.dataIndex) || 0,
          text: (model?.lines ?? []).map(String).join("\\n"),
          visible: label.visible?.() === true
        };
      });
      return { resolvedLabels, visibleLabels };
    })()`);
  }

  readPercentDiffArrowRuntimeState(): Promise<PercentDiffArrowRuntimeState> {
    return this.cdp.evaluate<PercentDiffArrowRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      if (!chart) throw new Error("100% диаграмма для стрелок сравнения недоступна");
      const arrows = (chart.$annotations?.elements ?? [])
        .filter(element => element?.options?.type === "diffArrow")
        .map(element => {
          const rawContent = element.options?.label?.content;
          const content = (Array.isArray(rawContent) ? rawContent : [rawContent])
            .flat(Infinity)
            .filter(value => value !== undefined && value !== null && String(value).trim())
            .map(value => String(value).trim());
          const labelElement = (element.elements ?? []).find(candidate =>
            candidate?.options?.content != null
          );
          const width = Math.max(0, Number(labelElement?.width) || 0);
          const height = Math.max(0, Number(labelElement?.height) || 0);
          return {
            id: element.options?.id == null ? null : String(element.options.id),
            content,
            visible: element.skip !== true && element.options?.display !== false,
            labelArea: width * height
          };
        });
      return { arrows };
    })()`);
  }

  readPercentLineAnnotationsRuntimeState():
  Promise<PercentLineAnnotationsRuntimeState> {
    return this.cdp.evaluate<PercentLineAnnotationsRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      if (!chart) throw new Error("линии процентной диаграммы недоступны");
      const accepted = new Set(["levelLine", "verticalLine", "trendLine"]);
      const lines = (chart.$annotations?.elements ?? [])
        .filter(element => accepted.has(element?.options?.type))
        .map(element => {
          const options = element.options;
          const point = value => value && Number.isInteger(value.index) &&
            Number.isInteger(value.datasetIndex) ? {
              index: Number(value.index), datasetIndex: Number(value.datasetIndex)
            } : null;
          const x = Number(element.x), x2 = Number(element.x2);
          const y = Number(element.y), y2 = Number(element.y2);
          return {
            type: String(options.type),
            id: options.id == null ? null : String(options.id),
            scaleId: options.xScaleID == null && options.yScaleID == null
              ? null : String(options.xScaleID ?? options.yScaleID),
            value: Number.isFinite(Number(options.value))
              ? Number(options.value) : null,
            from: point(options.from), to: point(options.to),
            visible: element.skip !== true && options.display !== false,
            length: Number.isFinite(x) && Number.isFinite(x2) &&
              Number.isFinite(y) && Number.isFinite(y2)
              ? Math.hypot(x2 - x, y2 - y) : 0
          };
        });
      return { lines };
    })()`);
  }

  createPercentGapAndConnectorFromSelection(
    startIndex = 0,
    datasetIndex = 0
  ): Promise<PercentGapConnectorRuntimeState> {
    return this.cdp.evaluate<PercentGapConnectorRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("процентная диаграмма для gap/connector недоступна");
      }
      const valueAxis = chart.options.indexAxis === "y" ? "x" : "y";
      const connector = controller.getDefaultConnectorOptions(
        ${startIndex}, ${datasetIndex}, chart.scales[valueAxis]
      );
      connector.id = "percent-selection-connector";
      connector.isCustom = true;
      const boundaryIndex = Number(connector.to.index);
      if (!controller.addAnnotation("barConnector", connector)) {
        throw new Error("соединительная линия выбранных сегментов не добавлена");
      }
      if (!controller.addAnnotation("gap", {
        id: "percent-selection-gap", value: boundaryIndex,
        width: 1, widthMultiplier: 1, borderWidth: 1,
        vScaleID: valueAxis
      })) {
        throw new Error("разрыв между выбранными категориями не добавлен");
      }
      controller.update();
      const read = () => {
        const elements = chart.$annotations?.elements ?? [];
        const gap = elements.find(item =>
          item?.options?.id === "percent-selection-gap"
        );
        const line = elements.find(item =>
          item?.options?.id === "percent-selection-connector"
        );
        if (!gap || !line) throw new Error("gap/connector не отрисованы");
        const from = line.options.from;
        const to = line.options.to;
        return {
          gap: {
            id: String(gap.options.id),
            boundaryIndex: Number(gap.options.value),
            visible: gap.skip !== true && gap.options.display !== false,
            length: Math.hypot(
              Number(gap.x2) - Number(gap.x), Number(gap.y2) - Number(gap.y)
            )
          },
          connector: {
            id: String(line.options.id),
            from: { index: Number(from.index), datasetIndex: Number(from.datasetIndex) },
            to: { index: Number(to.index), datasetIndex: Number(to.datasetIndex) },
            scaleId: line.options.vScaleID == null
              ? null : String(line.options.vScaleID),
            visible: line.skip !== true && line.options.display !== false,
            length: Math.hypot(
              Number(line.x2) - Number(line.x), Number(line.y2) - Number(line.y)
            )
          }
        };
      };
      return read();
    })()`);
  }

  readPercentGapConnectorRuntimeState():
  Promise<PercentGapConnectorRuntimeState> {
    return this.cdp.evaluate<PercentGapConnectorRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      const elements = chart?.$annotations?.elements ?? [];
      const gap = elements.find(item => item?.options?.id === "percent-selection-gap");
      const line = elements.find(item => item?.options?.id === "percent-selection-connector");
      if (!gap || !line) throw new Error("сохранённые gap/connector не отрисованы");
      const from = line.options.from, to = line.options.to;
      return {
        gap: {
          id: String(gap.options.id), boundaryIndex: Number(gap.options.value),
          visible: gap.skip !== true && gap.options.display !== false,
          length: Math.hypot(
            Number(gap.x2) - Number(gap.x), Number(gap.y2) - Number(gap.y)
          )
        },
        connector: {
          id: String(line.options.id),
          from: { index: Number(from.index), datasetIndex: Number(from.datasetIndex) },
          to: { index: Number(to.index), datasetIndex: Number(to.datasetIndex) },
          scaleId: line.options.vScaleID == null ? null : String(line.options.vScaleID),
          visible: line.skip !== true && line.options.display !== false,
          length: Math.hypot(Number(line.x2) - Number(line.x), Number(line.y2) - Number(line.y))
        }
      };
    })()`);
  }

  readPercentEditedAnnotationRuntimeState():
  Promise<PercentEditedAnnotationRuntimeState> {
    return this.cdp.evaluate<PercentEditedAnnotationRuntimeState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart) {
        throw new Error("изменённая аннотация процентной диаграммы недоступна");
      }
      const modelItems = controller.currentChartData.getAnnotations()
        .levelLine?.filter(item => item.id === "auto-edit") ?? [];
      const element = (chart.$annotations?.elements ?? []).find(item =>
        item?.options?.id === "auto-edit"
      );
      if (modelItems.length !== 1 || !element) {
        throw new Error("идентичность изменённой аннотации потеряна");
      }
      const model = modelItems[0];
      return {
        countWithId: modelItems.length,
        id: String(model.id),
        value: Number(model.value),
        borderWidth: Number(model.borderWidth),
        borderDash: (model.borderDash ?? []).map(Number),
        visible: element.skip !== true && element.options.display !== false,
        length: Math.hypot(
          Number(element.x2) - Number(element.x),
          Number(element.y2) - Number(element.y)
        )
      };
    })()`);
  }

  exercisePercentAnnotationDeleteHistory():
  Promise<PercentAnnotationDeleteHistoryState> {
    return this.cdp.evaluate<PercentAnnotationDeleteHistoryState>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const history = controller?.historyService;
      if (!controller || !history) {
        throw new Error("история аннотаций процентной диаграммы недоступна");
      }
      const phases = [];
      const snapshot = phase => {
        const annotations = controller.currentChartData.getAnnotations();
        phases.push({
          phase,
          levelLineIds: (annotations.levelLine ?? []).map(item => String(item.id)),
          verticalLineIds: (annotations.verticalLine ?? []).map(item => String(item.id))
        });
      };
      const waitForHistory = () => new Promise(resolve => setTimeout(resolve, 250));
      const add = (type, options) => {
        if (!controller.addAnnotation(type, options)) {
          throw new Error("тестовая аннотация не создана: " + type);
        }
        controller.update();
      };
      const valueAxis = controller.currentChart.options.indexAxis === "y" ? "x" : "y";
      const indexAxis = valueAxis === "x" ? "y" : "x";
      add("levelLine", {
        id: "delete-menu", value: 20,
        [valueAxis + "ScaleID"]: valueAxis, labelFormat: {}
      });
      add("verticalLine", {
        id: "delete-key", value: 0.5,
        xScaleID: indexAxis, vScaleID: valueAxis, useScaleValue: false,
        labelFormat: { templates: [] }
      });
      await waitForHistory();
      snapshot("created");

      if (!controller.removeAnnotation("levelLine", "delete-menu")) {
        throw new Error("команда меню не удалила линию уровня");
      }
      controller.update();
      await waitForHistory();
      snapshot("menu-delete");
      history.undo();
      await waitForHistory();
      snapshot("menu-undo");
      history.redo();
      await waitForHistory();
      snapshot("menu-redo");

      history.undo();
      await waitForHistory();
      if (!controller.removeAnnotation("verticalLine", "delete-key")) {
        throw new Error("команда клавиши не удалила вертикальную линию");
      }
      controller.update();
      await waitForHistory();
      snapshot("key-delete");
      history.undo();
      await waitForHistory();
      snapshot("key-undo");
      history.redo();
      await waitForHistory();
      snapshot("key-redo");
      return { phases, canUndo: history.canUndo, canRedo: history.canRedo };
    })()`);
  }

  readPercentDeleteAnnotationIds(): Promise<{
    levelLineIds: string[];
    verticalLineIds: string[];
  }> {
    return this.cdp.evaluate(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      if (!controller) throw new Error("модель аннотаций недоступна");
      const annotations = controller.currentChartData.getAnnotations();
      return {
        levelLineIds: (annotations.levelLine ?? []).map(item => String(item.id)),
        verticalLineIds: (annotations.verticalLine ?? []).map(item => String(item.id))
      };
    })()`);
  }

  readBarLabelCollisionState(): Promise<BarLabelCollisionState> {
    return this.cdp.evaluate<BarLabelCollisionState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      const canvas = chart?.canvas;
      const runtimeLabels = [...(chart?.$datalabels?._labels ?? [])];
      if (!chart || !canvas || runtimeLabels.length === 0) {
        throw new Error("runtime layout подписей bar недоступен");
      }
      const finite = value => Number.isFinite(Number(value))
        ? Number(value) : 0;
      const labels = runtimeLabels.map(label => {
        const context = label.getContext?.() ?? {};
        const dataset = chart.data?.datasets?.[context.datasetIndex];
        const point = dataset?.data?.[context.dataIndex];
        const origin = point?.options?.origin ?? dataset?.origin;
        const model = label.getModel?.();
        const rect = label.getHitbox?.(true)?.toBoundingRect?.() ?? {
          x: 0, y: 0, width: 0, height: 0
        };
        const normalized = {
          x: finite(rect.x),
          y: finite(rect.y),
          width: finite(rect.width),
          height: finite(rect.height)
        };
        return {
          datasetIndex: finite(context.datasetIndex),
          dataIndex: finite(context.dataIndex),
          sourceDatasetIndex: Number.isInteger(origin?.datasetIndex)
            ? Number(origin.datasetIndex) : null,
          sourcePointIndex: Number.isInteger(origin?.pointIndex)
            ? Number(origin.pointIndex) : null,
          isSystem: Boolean(dataset?.origin?.isSystem || origin?.isSystem),
          text: (model?.lines ?? []).map(String).join("\\n"),
          align: String(model?.align ?? ""),
          visible: label.visible?.() === true,
          rect: normalized,
          insideCanvas: normalized.x >= 0 && normalized.y >= 0 &&
            normalized.x + normalized.width <= canvas.width &&
            normalized.y + normalized.height <= canvas.height
        };
      });
      const intersections = [];
      for (let firstIndex = 0; firstIndex < runtimeLabels.length; firstIndex += 1) {
        if (!labels[firstIndex].visible) continue;
        for (let secondIndex = firstIndex + 1;
          secondIndex < runtimeLabels.length; secondIndex += 1) {
          if (!labels[secondIndex].visible) continue;
          const first = runtimeLabels[firstIndex].getHitbox?.(true);
          const second = runtimeLabels[secondIndex].getHitbox?.(true);
          if (!first?.intersects?.(second)) continue;
          intersections.push({
            first: {
              datasetIndex: labels[firstIndex].datasetIndex,
              dataIndex: labels[firstIndex].dataIndex,
              text: labels[firstIndex].text
            },
            second: {
              datasetIndex: labels[secondIndex].datasetIndex,
              dataIndex: labels[secondIndex].dataIndex,
              text: labels[secondIndex].text
            }
          });
        }
      }
      return {
        canvas: { width: canvas.width, height: canvas.height },
        labels,
        intersections
      };
    })()`);
  }

  async setBarSheetHidden(
    axis: "row" | "column",
    index: number,
    hidden: boolean
  ): Promise<BarStackRuntimeState> {
    if (!Number.isInteger(index) || index < 0) {
      throw new Error(`некорректный индекс скрытия ${axis}: ${index}`);
    }
    await this.cdp.evaluate<void>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const sheet = frame?.contentWindow?.luckysheet;
      if (!sheet) throw new Error("luckysheet для hide/show не найден");
      const method = ${quote(axis)} === "row"
        ? (${hidden} ? "hideRow" : "showRow")
        : (${hidden} ? "hideColumn" : "showColumn");
      if (typeof sheet[method] !== "function") {
        throw new Error("Luckysheet method недоступен: " + method);
      }
      sheet[method](${index}, ${index}, { order: 0, update: true });
    })()`);
    const deadline = Date.now() + 5_000;
    let actual = await this.readBarStackRuntimeState();
    while (Date.now() < deadline) {
      const sheetIndexes = axis === "row"
        ? actual.hidden.sheetRows : actual.hidden.sheetColumns;
      const contextIndexes = axis === "row"
        ? actual.hidden.contextRows : actual.hidden.contextColumns;
      if (sheetIndexes.includes(index) === hidden &&
          contextIndexes.includes(index) === hidden) {
        await new Promise(resolve => setTimeout(resolve, 300));
        return this.readBarStackRuntimeState();
      }
      await new Promise(resolve => setTimeout(resolve, 100));
      actual = await this.readBarStackRuntimeState();
    }
    throw new Error(`hide/show ${axis} не сошёлся: ${JSON.stringify(actual.hidden)}`);
  }

  async setBarRoundedInAvailableRange(value: number): Promise<BarVisualChange> {
    const control = await this.readBarRoundedControl();
    return this.setBarRoundedSliderValue(value, control.min, control.max);
  }

  private async setBarRoundedSliderValue(
    value: number,
    min: number,
    max: number,
    expectCanvasChange = true
  ): Promise<BarVisualChange> {
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error(`некорректное скругление столбцов bar: ${value}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const actual = await this.cdp.evaluate<number>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const menuItem = [...(list?.children ?? [])].find(item =>
        /закруг|скруг|round/i.test(item.textContent ?? "")
      );
      const input = menuItem?.querySelector("input[type=range]");
      if (!input) throw new Error("контрол скругления столбцов не найден");
      const setter = Object.getOwnPropertyDescriptor(
        doc.defaultView.HTMLInputElement.prototype,
        "value"
      )?.set;
      setter.call(input, ${value});
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return Number(input.value);
    })()`);
    if (Math.abs(actual - value) > 0.000_001) {
      throw new Error(`скругление столбцов bar не применено: ${actual}`);
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (expectCanvasChange && afterFingerprint === beforeFingerprint) {
      throw new Error("скругление столбцов bar не изменило canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async setBarRoundedForDiagnostics(value: number): Promise<BarVisualChange> {
    const control = await this.readBarRoundedControl();
    return this.setBarRoundedSliderValue(
      value,
      control.min,
      control.max,
      false
    );
  }

  readBarRoundedGeometry(): Promise<BarRoundedElementGeometry[]> {
    return this.cdp.evaluate<BarRoundedElementGeometry[]>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      if (!chart?.getSortedVisibleDatasetMetas) {
        throw new Error("runtime Chart.js для проверки скругления недоступен");
      }
      const cornerRadiiOf = value => {
        const numeric = typeof value === "number" && Number.isFinite(value)
          ? Math.max(0, value) : 0;
        if (!value || typeof value !== "object") {
          return {
            topLeft: numeric, topRight: numeric,
            bottomRight: numeric, bottomLeft: numeric
          };
        }
        const numberOrZero = candidate => Number.isFinite(candidate)
          ? Math.max(0, Number(candidate)) : 0;
        return {
          topLeft: numberOrZero(value.topLeft),
          topRight: numberOrZero(value.topRight),
          bottomRight: numberOrZero(value.bottomRight),
          bottomLeft: numberOrZero(value.bottomLeft)
        };
      };
      const indexAxis = chart.options.indexAxis || "x";
      const valueAxis = indexAxis === "x" ? "y" : "x";
      const grouped = !chart.scales[indexAxis]?.options?.stacked;
      const keyOf = origin => grouped
        ? [origin.datasetIndex, origin.pointIndex, origin.valueScaleId || ""].join(":")
        : [origin.pointIndex, origin.valueScaleId || ""].join(":");
      const metas = chart.getSortedVisibleDatasetMetas();
      const stackBounds = new Map();
      const stackKeyOf = (dataset, dataIndex) => [
        dataset?.[valueAxis + "AxisID"] || valueAxis,
        dataIndex
      ].join(":");
      metas.forEach((meta, sortedDatasetIndex) => {
        const datasetIndex = Number(meta.index ?? sortedDatasetIndex);
        const dataset = chart.data.datasets[datasetIndex];
        meta.data.forEach((element, dataIndex) => {
          const raw = element.$context?.raw;
          const origin = raw?.options?.origin;
          if (origin?.isSystem || !Array.isArray(raw?.y)) return;
          const values = raw.y.map(Number).filter(Number.isFinite);
          if (values.length < 2) return;
          const key = stackKeyOf(dataset, dataIndex);
          const current = stackBounds.get(key) ?? {
            min: Number.POSITIVE_INFINITY,
            max: Number.NEGATIVE_INFINITY
          };
          current.min = Math.min(current.min, ...values);
          current.max = Math.max(current.max, ...values);
          stackBounds.set(key, current);
        });
      });
      const closeTo = (left, right) => Math.abs(left - right) < 1e-6;
      return metas
        .flatMap((meta, sortedDatasetIndex) =>
        meta.data.map((element, elementIndex) => {
          const datasetIndex = Number(meta.index ?? sortedDatasetIndex);
          const dataset = chart.data.datasets[datasetIndex];
          const props = element.getProps?.(["width", "height"], true) ?? element;
          const raw = element.$context?.raw;
          const origin = raw?.options?.origin;
          const values = Array.isArray(raw?.y) ? raw.y.map(Number) : [];
          const bounds = stackBounds.get(stackKeyOf(dataset, elementIndex));
          const scaleId = dataset?.[valueAxis + "AxisID"] || valueAxis;
          const valueScale = chart.scales[scaleId];
          const roundLower = Boolean(bounds && values.length > 1 &&
            closeTo(values[0], bounds.min));
          const roundUpper = Boolean(bounds && values.length > 1 &&
            closeTo(values[1], bounds.max));
          const pixels = values.map(value =>
            valueScale?.getPixelForValue?.(value)
          );
          const exposedSides = {
            top: false, right: false, bottom: false, left: false
          };
          values.forEach((value, valueIndex) => {
            if (!bounds || (!closeTo(value, bounds.min) &&
                !closeTo(value, bounds.max))) return;
            const pixel = pixels[valueIndex];
            const otherPixel = pixels[valueIndex === 0 ? 1 : 0];
            if (!Number.isFinite(pixel) || !Number.isFinite(otherPixel)) return;
            if (valueAxis === "y") {
              exposedSides[pixel < otherPixel ? "top" : "bottom"] = true;
            } else {
              exposedSides[pixel < otherPixel ? "left" : "right"] = true;
            }
          });
          const cornerRadii = cornerRadiiOf(element.options?.borderRadius);
          return {
            datasetIndex,
            elementIndex,
            datasetType: String(meta.type ?? "unknown"),
            isSystem: Boolean(dataset?.origin?.isSystem || origin?.isSystem),
            isRoundingEligible: Array.isArray(raw?.y),
            width: Math.abs(Number(props.width) || 0),
            height: Math.abs(Number(props.height) || 0),
            radius: Math.max(...Object.values(cornerRadii)),
            cornerRadii,
            exposedSides,
            roundLower,
            roundUpper,
            horizontal: Boolean(element.horizontal),
            reversePixels: Boolean(valueScale?._reversePixels),
            isFirstCategory: elementIndex === 0,
            isLastCategory: elementIndex === meta.data.length - 1,
            pointIndex: Number.isInteger(origin?.pointIndex)
              ? origin.pointIndex : undefined,
            sourceDatasetIndex: Number.isInteger(origin?.datasetIndex)
              ? origin.datasetIndex : undefined,
            columnKey: origin ? keyOf(origin) : undefined
          };
        })
      ).filter(item => item.width > 0 && item.height > 0);
    })()`);
  }

  async setBarSortVariant(variantIndex: number): Promise<BarVisualChange> {
    if (!Number.isInteger(variantIndex) || variantIndex < 0 ||
        variantIndex > 3) {
      throw new Error(`некорректный вариант сортировки bar: ${variantIndex}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const selected = await this.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const menuItem = [...(list?.children ?? [])].find(item =>
        /Сортировка сегментов|Segment sorting/i.test(item.textContent ?? "")
      );
      if (!menuItem || typeof menuItem.click !== "function") {
        throw new Error("пункт сортировки сегментов bar не найден");
      }
      const dropdown = menuItem.matches(".sl-dropdown-toggle")
        ? menuItem
        : menuItem.querySelector(".sl-dropdown-toggle");
      dropdown.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const buttons = [...menuItem.querySelectorAll(
          ".contextMenu:not(.hidden) button"
        )];
        const option = buttons[${variantIndex}];
        if (!option || typeof option.click !== "function") {
          reject(new Error("вариант сортировки bar не найден"));
          return;
        }
        option.click();
        setTimeout(() => resolve(true), 100);
      }));
    })()`);
    if (!selected) throw new Error("сортировка bar не выбрана");
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error("сортировка bar не изменила canvas");
    }
    return { beforeFingerprint, afterFingerprint };
  }

  async isBarCategoryWidthAvailable(): Promise<boolean> {
    await this.openBarStyleMenu();
    return this.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      return [...(list?.children ?? [])].some(item =>
        /Ширина категорий|Category width/i.test(item.textContent ?? "")
      );
    })()`);
  }

  private async setBarSliderValue(
    menuIndex: number,
    value: number,
    min: number,
    max: number,
    name: string
  ): Promise<BarVisualChange> {
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error(`некорректное значение ${name} bar: ${value}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const actual = await this.cdp.evaluate<number>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const menuItem = list?.children[${menuIndex}];
      const input = [...(menuItem?.querySelectorAll("input") ?? [])].find(
        candidate => candidate.min === "${min}" && candidate.max === "${max}"
      );
      if (!input) throw new Error("контрол ${name} bar не найден");
      const setter = Object.getOwnPropertyDescriptor(
        doc.defaultView.HTMLInputElement.prototype,
        "value"
      )?.set;
      setter.call(input, ${value});
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return Number(input.value);
    })()`);
    if (Math.abs(actual - value) > 0.000_001) {
      throw new Error(`${name} bar не применена: ${actual}`);
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error(`${name} bar не изменила canvas`);
    }
    return { beforeFingerprint, afterFingerprint };
  }

  private async setBarMenuVariant(
    menuIndex: number,
    variantIndex: number,
    menuName: string,
    variantName: string
  ): Promise<BarVisualChange> {
    if (!Number.isInteger(variantIndex) || variantIndex < 0) {
      throw new Error(`некорректный индекс ${variantName} bar: ${variantIndex}`);
    }
    const beforeFingerprint = await this.readChartFingerprint();
    await this.openBarStyleMenu();
    const selected = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const doc = frame?.contentDocument;
      const list = doc?.querySelector(
        ".contextMenu:not([hidden]) .contextMenuItemsList"
      );
      const menuItem = list?.children[${menuIndex}];
      if (!menuItem || typeof menuItem.click !== "function") {
        throw new Error("пункт ${menuName} bar не найден");
      }
      menuItem.click();
      return new Promise((resolve, reject) => requestAnimationFrame(() => {
        const dropdown = menuItem.querySelector(".sl-dropdown-toggle");
        if (!dropdown || typeof dropdown.click !== "function") {
          reject(new Error("список ${variantName} bar не найден"));
          return;
        }
        dropdown.click();
        requestAnimationFrame(() => {
          const buttons = [...menuItem.querySelectorAll(
            ".contextMenu:not(.hidden) button"
          )];
          const option = buttons[${variantIndex}];
          if (!option || typeof option.click !== "function") {
            reject(new Error("вариант ${variantName} bar не найден"));
            return;
          }
          option.click();
          setTimeout(() => resolve(true), 100);
        });
      }));
    })()`);
    if (!selected) {
      throw new Error(`${variantName} bar не выбран`);
    }
    await this.clearBarSelection();
    const afterFingerprint = await this.readChartFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      throw new Error(`${variantName} bar не изменил canvas`);
    }
    return { beforeFingerprint, afterFingerprint };
  }

  private async clearBarSelection(): Promise<void> {
    const cleared = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.chart;
      if (chart?.$selection?.clear && typeof chart.update === "function") {
        chart.$selection.clear();
        chart.update();
        return true;
      }
      const canvases = [...(frame?.contentDocument?.querySelectorAll(
        "canvas"
      ) ?? [])];
      const canvas = canvases.find(candidate =>
        candidate.width >= 200 &&
        candidate.height >= 150 &&
        !candidate.classList.contains("luckysheetTableContent")
      );
      const target = canvas?.parentElement;
      if (!target || !frame?.contentWindow?.MouseEvent) return false;
      return target.dispatchEvent(new frame.contentWindow.MouseEvent("click", {
        bubbles: true,
        clientX: 1,
        clientY: 1
      }));
    })()`);
    if (!cleared) {
      throw new Error("не удалось снять выделение bar");
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }

  async readEditorState(): Promise<SliderEditorState> {
    return this.cdp.evaluate<SliderEditorState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const editorOpen = Boolean(frame?.contentDocument?.querySelector("canvas"));
      let chartType;
      try {
        const raw = frame?.contentWindow?.localStorage
          ?.getItem("slider_chart_settings");
        chartType = raw ? JSON.parse(raw).chartType : undefined;
      } catch {
        chartType = undefined;
      }
      return { chartType, editorOpen };
    })()`);
  }

  async setData(values: SliderDataValue[][]): Promise<void> {
    const expectedValues = values.map(row => [...row]);
    if (expectedValues[0]) {
      expectedValues[0][0] = null;
    }
    const actual = await this.cdp.evaluate<SliderDataState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const sheet = win?.luckysheet;
      if (!sheet) throw new Error("luckysheet не найден");

      const values = ${JSON.stringify(values)};
      const current = sheet.getSheetData();
      const currentRows = current.length;
      const currentColumns = Math.max(0, ...current.map(row => row?.length || 0));
      if (currentRows < values.length) {
        sheet.insertRow(currentRows - 1, { number: values.length - currentRows });
      }
      if (currentColumns < values[0].length) {
        sheet.insertColumn(currentColumns - 1, {
          number: values[0].length - currentColumns
        });
      }

      let lastRow = 0;
      let lastColumn = 0;
      current.forEach((row, rowIndex) => row?.forEach((cell, columnIndex) => {
        if (cell && (
          (cell.v !== undefined && cell.v !== null && cell.v !== "") ||
          (cell.m !== undefined && cell.m !== null && cell.m !== "")
        )) {
          lastRow = Math.max(lastRow, rowIndex);
          lastColumn = Math.max(lastColumn, columnIndex);
        }
      }));
      sheet.clearRange({
        range: {
          row: [0, Math.max(lastRow, values.length - 1)],
          column: [0, Math.max(lastColumn, values[0].length - 1)]
        }
      });

      const cells = values.map(row => row.map(value => ({
        v: value,
        m: value === null ? "" : String(value),
        ct: {
          fa: "General",
          t: typeof value === "number" ? "n" : "g"
        }
      })));
      sheet.setRangeValue(cells, {
        range: {
          row: [0, values.length - 1],
          column: [0, values[0].length - 1]
        }
      });

      const expected = ${JSON.stringify(expectedValues)};
      const readState = () => {
        const data = sheet.getSheetData();
        return {
          rows: values.length,
          columns: values[0].length,
          values: data.slice(0, values.length).map(row =>
            row.slice(0, values[0].length).map(cell =>
              cell?.v === "" ? null :
                (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null)
            )
          )
        };
      };
      return new Promise(resolve => {
        const deadline = Date.now() + 2_000;
        const poll = () => {
          const state = readState();
          if (
            JSON.stringify(state.values) === JSON.stringify(expected) ||
            Date.now() >= deadline
          ) {
            win.setTimeout(() => resolve(state), 125);
            return;
          }
          win.setTimeout(poll, 25);
        };
        poll();
      });
    })()`);

    const expected: SliderDataState = {
      rows: expectedValues.length,
      columns: expectedValues[0]?.length ?? 0,
      values: expectedValues
    };
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(`данные bar не применились: ${JSON.stringify(actual)}`);
    }
  }

  async readDataState(): Promise<SliderDataState> {
    return this.cdp.evaluate<SliderDataState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const sheet = frame?.contentWindow?.luckysheet;
      if (!sheet) throw new Error("luckysheet не найден");
      const data = sheet.getSheetData();
      let lastRow = -1;
      let lastColumn = -1;
      data.forEach((row, rowIndex) => row?.forEach((cell, columnIndex) => {
        if (cell && (
          (cell.v !== undefined && cell.v !== null && cell.v !== "") ||
          (cell.m !== undefined && cell.m !== null && cell.m !== "")
        )) {
          lastRow = Math.max(lastRow, rowIndex);
          lastColumn = Math.max(lastColumn, columnIndex);
        }
      }));
      const rows = lastRow + 1;
      const columns = lastColumn + 1;
      return {
        rows,
        columns,
        values: data.slice(0, rows).map(row =>
          row.slice(0, columns).map(cell => cell?.v === "" ? null :
            (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null))
        )
      };
    })()`);
  }

  async setDataCell(
    row: number,
    column: number,
    value: SliderDataValue
  ): Promise<void> {
    if (!Number.isInteger(row) || row < 0 ||
        !Number.isInteger(column) || column < 0) {
      throw new Error(`некорректная ячейка bar: ${row}:${column}`);
    }
    const actual = await this.cdp.evaluate<SliderDataValue>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const sheet = win?.luckysheet;
      if (!sheet) throw new Error("luckysheet не найден");
      const value = ${JSON.stringify(value)};
      sheet.setRangeValue([[{
        v: value,
        m: value === null ? "" : String(value),
        ct: { fa: "General", t: typeof value === "number" ? "n" : "g" }
      }]], { range: { row: [${row}, ${row}], column: [${column}, ${column}] } });
      return new Promise(resolve => win.setTimeout(() => {
        const cell = sheet.getSheetData()?.[${row}]?.[${column}];
        resolve(cell?.v === "" ? null :
          (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null));
      }, 150));
    })()`);
    if (actual !== value) {
      throw new Error(
        `ячейка bar ${row}:${column} не изменилась: ${String(actual)}`
      );
    }
  }

  async editDataCellThroughUi(
    row: number,
    column: number,
    value: SliderDataValue
  ): Promise<void> {
    if (!Number.isInteger(row) || row < 0 ||
        !Number.isInteger(column) || column < 0) {
      throw new Error(`некорректная ячейка bar: ${row}:${column}`);
    }
    const editorReady = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const sheet = win?.luckysheet;
      if (!win || !doc || !sheet) throw new Error("luckysheet не найден");

      sheet.setRangeShow({
        row: [${row}, ${row}],
        column: [${column}, ${column}]
      });
      sheet.enterEditMode();

      const editor = doc.querySelector("#luckysheet-rich-text-editor");
      const inputBox = doc.querySelector("#luckysheet-input-box");
      if (!(editor instanceof win.HTMLElement)) return false;
      if (!(inputBox instanceof win.HTMLElement) ||
          Number.parseFloat(inputBox.style.top) <= 0) return false;
      editor.focus();
      const range = doc.createRange();
      range.selectNodeContents(editor);
      const selection = win.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return doc.activeElement === editor;
    })()`);
    if (!editorReady) {
      throw new Error(`не удалось открыть DOM-редактор ячейки ${row}:${column}`);
    }

    await this.cdp.insertText(value === null ? "" : String(value));
    const actual = await this.cdp.evaluate<SliderDataValue>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const sheet = win?.luckysheet;
      const editor = doc?.querySelector("#luckysheet-rich-text-editor");
      if (!win || !sheet || !(editor instanceof win.HTMLElement)) {
        throw new Error("DOM-редактор luckysheet не найден");
      }
      for (const type of ["keydown", "keyup"]) {
        editor.dispatchEvent(new win.KeyboardEvent(type, {
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true
        }));
      }
      return new Promise(resolve => win.setTimeout(() => {
        const cell = sheet.getSheetData()?.[${row}]?.[${column}];
        resolve(cell?.v === "" ? null :
          (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null));
      }, 250));
    })()`);
    if (String(actual ?? "") !== String(value ?? "")) {
      throw new Error(
        `DOM-ввод в ячейку bar ${row}:${column} не применился: ${String(actual)}`
      );
    }
  }

  async undoDataEdit(): Promise<void> {
    await this.applySpreadsheetHistory("undo");
  }

  async redoDataEdit(): Promise<void> {
    await this.applySpreadsheetHistory("redo");
  }

  async transposeData(values: SliderDataValue[][]): Promise<void> {
    const expectedValues = values[0]?.map((_, columnIndex) =>
      values.map(row => row[columnIndex] ?? null)
    ) ?? [];
    if (expectedValues[0]) {
      expectedValues[0][0] = null;
    }
    const actual = await this.cdp.evaluate<SliderDataState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const image = doc?.querySelector('img[src$="toggle_row_column.svg"]');
      const button = image?.closest("button");
      if (!button || typeof button.click !== "function") {
        throw new Error("кнопка транспонирования таблицы не найдена");
      }
      button.click();
      return new Promise(resolve => win.setTimeout(() => {
        const sheet = win.luckysheet;
        const data = sheet.getSheetData();
        const rows = ${expectedValues.length};
        const columns = ${expectedValues[0]?.length ?? 0};
        resolve({
          rows,
          columns,
          values: data.slice(0, rows).map(row =>
            row.slice(0, columns).map(cell => cell?.v === "" ? null :
              (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null))
          )
        });
      }, 50));
    })()`);

    const expected: SliderDataState = {
      rows: expectedValues.length,
      columns: expectedValues[0]?.length ?? 0,
      values: expectedValues
    };
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        `таблица bar не транспонировалась: ${JSON.stringify(actual)}`
      );
    }
  }

  async transposeChart(values: SliderDataValue[][]): Promise<void> {
    const actual = await this.cdp.evaluate<SliderDataState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const image = doc?.querySelector('img[src$="transpose.svg"]');
      const button = image?.closest("button");
      if (!button || typeof button.click !== "function") {
        throw new Error("кнопка транспонирования диаграммы не найдена");
      }
      button.click();
      return new Promise(resolve => win.setTimeout(() => {
        const data = win.luckysheet.getSheetData();
        const rows = ${values.length};
        const columns = ${values[0]?.length ?? 0};
        resolve({
          rows,
          columns,
          values: data.slice(0, rows).map(row =>
            row.slice(0, columns).map(cell => cell?.v === "" ? null :
              (cell?.v ?? (cell?.m === "" ? null : cell?.m) ?? null))
          )
        });
      }, 50));
    })()`);

    const expected: SliderDataState = {
      rows: values.length,
      columns: values[0]?.length ?? 0,
      values
    };
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        `данные bar изменились при транспонировании диаграммы: ${JSON.stringify(actual)}`
      );
    }
  }

  async setTotalRow(enabled: boolean): Promise<void> {
    const actual = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const readState = () => {
        const sheet = win.luckysheet.getSheetData().some(row =>
          row?.some(cell => {
            const value = cell?.v ?? cell?.m;
            return value === "100%=";
          })
        );
        const controller = win?.SliderChartEditor?.registry
          ?.getEditorController?.()?.getChartController?.();
        const model = controller?.currentChartData?.contexts?.data
          ?.useTotalDataRow;
        return { sheet, model: typeof model === "boolean" ? model : null };
      };
      const image = doc?.querySelector(
        'img[src$="toggle_100_percent_row.svg"]'
      );
      const button = image?.closest("button");
      if (!button || typeof button.click !== "function") {
        throw new Error("кнопка итоговой строки не найдена");
      }
      const before = readState();
      if ((before.model ?? before.sheet) !== ${enabled}) {
        button.click();
      }
      return new Promise(resolve => {
        const deadline = Date.now() + 2_000;
        const poll = () => {
          const state = readState();
          if (state.sheet === ${enabled} &&
              (state.model === null || state.model === ${enabled})) {
            resolve(${enabled});
            return;
          }
          if (Date.now() >= deadline) {
            resolve(false);
            return;
          }
          win.setTimeout(poll, 25);
        };
        poll();
      });
    })()`);

    if (actual !== enabled) {
      throw new Error(
        `итоговая строка bar не переключилась: ${String(actual)}`
      );
    }
  }

  readChartFingerprint(): Promise<string> {
    return this.cdp.evaluate<string>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const canvases = [...(frame?.contentDocument?.querySelectorAll(
        "canvas"
      ) ?? [])];
      const canvas = canvases.find(candidate =>
        candidate.width >= 200 &&
        candidate.height >= 150 &&
        !candidate.classList.contains("luckysheetTableContent")
      );
      if (!canvas || typeof canvas.toDataURL !== "function") {
        throw new Error("canvas диаграммы не найден");
      }
      const encoded = canvas.toDataURL("image/png").split(",", 2)[1];
      const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(digest)]
        .map(value => value.toString(16).padStart(2, "0"))
        .join("");
    })()`);
  }

  readCurrentOleModelFingerprint(): Promise<string> {
    return this.cdp.evaluate<string>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const win = frame?.contentWindow;
      const api = win?.Asc?.editor ?? win?.editor;
      const logic = api?.WordControl?.m_oLogicDocument;
      const page = logic?.CurPage ?? 0;
      const slide = logic?.Slides?.[page];
      const ole = [...(slide?.cSld?.spTree ?? [])]
        .reverse()
        .find(object => {
          if (!object?.isOleObject?.()) return false;
          try {
            return JSON.parse(object.m_sData)?.chartType !== "legend";
          } catch {
            return true;
          }
        });
      if (!ole || typeof ole.m_sData !== "string") {
        throw new Error("сериализованная OLE-модель диаграммы не найдена");
      }
      const bytes = new TextEncoder().encode(ole.m_sData);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(digest)]
        .map(value => value.toString(16).padStart(2, "0"))
        .join("");
    })()`);
  }

  async undo(expectedFingerprint: string): Promise<void> {
    await this.applyHistory("undo", "M0.526977", expectedFingerprint);
  }

  async redo(expectedFingerprint: string): Promise<void> {
    await this.applyHistory("redo", "M19.473", expectedFingerprint);
  }

  undoVisualChange(changedFingerprint: string): Promise<string> {
    return this.applyHistory(
      "undo",
      "M0.526977",
      changedFingerprint,
      "different"
    );
  }

  redoVisualChange(undoneFingerprint: string): Promise<string> {
    return this.applyHistory(
      "redo",
      "M19.473",
      undoneFingerprint,
      "different"
    );
  }

  async saveChart(): Promise<void> {
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const doc = pluginFrame?.contentDocument;
      const win = pluginFrame?.contentWindow;
      const button = [...(doc?.querySelectorAll("button.wrapper") ?? [])]
        .find(candidate => candidate.querySelector(
          'svg path[d^="M4 4.8"]'
        ));
      if (!button || typeof button.click !== "function") {
        throw new Error("кнопка сохранения диаграммы не найдена");
      }
      win?.setTimeout(() => button.click(), 0);
      return true;
    })()`);

    if (!clicked) {
      throw new Error("диаграмма не сохранена в OLE");
    }
    // Не ждём уничтожения plugin iframe внутри одного Runtime.evaluate:
    // при закрытии execution context CDP может не вернуть response, хотя OLE
    // уже сохранён. Отдельные короткие probes наблюдают host-состояние.
    await this.waitFor(`(() => {
      const hostFrame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      return !hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
    })()`, "редактор диаграммы не закрылся");
    // EditOleObject закрывает WebView раньше, чем host завершает фиксацию
    // изменения в истории презентации.
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  async closeWithoutSave(): Promise<void> {
    const started = await this.cdp.evaluate<boolean>(`(() => {
      const pluginWin = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentWindow;
      if (typeof pluginWin?.closeWindow !== "function") {
        return false;
      }
      void pluginWin.closeWindow();
      return true;
    })()`);
    if (!started) {
      throw new Error("команда закрытия редактора диаграммы не найдена");
    }
    await this.waitFor(
      `document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument
        ?.querySelectorAll(".dialog_window .dialog_buttons button")
        ?.length === 3`,
      "диалог несохранённой диаграммы не появился"
    );
    const clicked = await this.cdp.evaluate<boolean>(`(() => {
      const buttons = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      )?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      )?.contentDocument?.querySelectorAll(
        ".dialog_window .dialog_buttons button"
      );
      const discard = buttons?.[1];
      if (!discard || typeof discard.click !== "function") {
        return false;
      }
      discard.click();
      return true;
    })()`);
    if (!clicked) {
      throw new Error("кнопка закрытия без сохранения не найдена");
    }
    await this.waitFor(
      `!document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})`,
      "редактор не закрылся после отказа от сохранения"
    );
  }

  async savePresentation(): Promise<void> {
    if (typeof this.cdp.nativeDocumentSave === "function") {
      await this.cdp.nativeDocumentSave();
      return;
    }
    const started = await this.cdp.evaluate<boolean>(`(() => {
      const win = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentWindow;
      if (typeof win?.AscDesktopEditor_Save !== "function") {
        return false;
      }
      win.AscDesktopEditor_Save();
      return true;
    })()`);
    if (!started) {
      throw new Error("native-команда сохранения презентации Р7 недоступна");
    }
  }

  async addBlankSlide(): Promise<number> {
    const slideNumber = await this.cdp.evaluate<number>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const win = frame?.contentWindow;
      const api = win?.Asc?.editor ?? win?.editor;
      if (typeof api?.AddSlide !== "function" ||
          typeof api?.getCountPages !== "function" ||
          typeof api?.getCurrentPage !== "function") {
        throw new Error("host API добавления слайда Р7 недоступен");
      }
      const beforeCount = api.getCountPages();
      api.AddSlide();
      return new Promise((resolve, reject) => {
        const deadline = Date.now() + 5_000;
        const poll = () => {
          const count = api.getCountPages();
          const currentPage = api.getCurrentPage();
          if (count === beforeCount + 1 && currentPage === count - 1) {
            resolve(count);
            return;
          }
          if (Date.now() >= deadline) {
            reject(new Error(
              "Р7 не создал и не открыл новый пустой слайд"
            ));
            return;
          }
          win.setTimeout(poll, 50);
        };
        poll();
      });
    })()`);
    if (!Number.isInteger(slideNumber) || slideNumber < 1) {
      throw new Error(
        `Р7 вернул некорректный номер нового слайда: ${slideNumber}`
      );
    }
    return slideNumber;
  }

  async readSlideCount(): Promise<number> {
    const slideCount = await this.cdp.evaluate<number>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const win = frame?.contentWindow;
      const api = win?.Asc?.editor ?? win?.editor;
      if (typeof api?.getCountPages !== "function") {
        throw new Error("host API чтения слайдов Р7 недоступен");
      }
      return api.getCountPages();
    })()`);
    if (!Number.isInteger(slideCount) || slideCount < 1) {
      throw new Error(
        `Р7 вернул некорректное количество слайдов: ${slideCount}`
      );
    }
    return slideCount;
  }

  async goToSlide(slideNumber: number): Promise<void> {
    if (!Number.isInteger(slideNumber) || slideNumber < 1) {
      throw new Error(`Некорректный номер слайда: ${slideNumber}`);
    }
    const currentSlide = await this.cdp.evaluate<number>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const win = frame?.contentWindow;
      const api = win?.Asc?.editor ?? win?.editor;
      if (typeof api?.goToPage !== "function" ||
          typeof api?.getCurrentPage !== "function" ||
          typeof api?.getCountPages !== "function") {
        throw new Error("host API навигации по слайдам Р7 недоступен");
      }
      const targetIndex = ${slideNumber - 1};
      if (targetIndex >= api.getCountPages()) {
        throw new Error("целевой слайд отсутствует");
      }
      api.goToPage(targetIndex);
      return api.getCurrentPage() + 1;
    })()`);
    if (currentSlide !== slideNumber) {
      throw new Error(
        `Р7 не перешёл к слайду ${slideNumber}: открыт ${currentSlide}`
      );
    }
  }

  async openExistingChart(options: { allowModelMigration?: boolean } = {}): Promise<void> {
    const allowModelMigration = options.allowModelMigration === true;
    const opening = await this.cdp.evaluate<{
      started: boolean;
      expectedSignature: string;
      expectedChartType: string;
    }>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const win = frame?.contentWindow;
      const api = win?.Asc?.editor ?? win?.editor;
      const logic = api?.WordControl?.m_oLogicDocument;
      const page = logic?.CurPage ?? 0;
      const slide = logic?.Slides?.[page];
      const ole = [...(slide?.cSld?.spTree ?? [])]
        .reverse()
        .find(object => {
          if (!object?.isOleObject?.()) return false;
          try {
            return JSON.parse(object.m_sData)?.chartType !== "legend";
          } catch {
            return true;
          }
        });
      if (!ole || !slide?.graphicObjects ||
          typeof api?.asc_startEditCurrentOleObject !== "function") {
        return { started: false, expectedSignature: "", expectedChartType: "" };
      }
      const model = JSON.parse(ole.m_sData);
      const expectedSignature = JSON.stringify({
        chartType: model.chartType,
        datasets: model.datasets,
        numberFormats: model.contexts?.numberFormats,
        dataLinks: model.dataLinks
      });
      slide.graphicObjects.resetSelection?.();
      ole.select(slide.graphicObjects, page);
      setTimeout(() => api.asc_startEditCurrentOleObject(), 0);
      return {
        started: true,
        expectedSignature,
        expectedChartType: model.chartType
      };
    })()`);
    if (!opening.started) {
      throw new Error("существующая диаграмма OLE не найдена");
    }

    await this.waitFor(
      `Boolean(
        document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentDocument
          ?.querySelector("canvas")
      )`,
      "редактор существующей диаграммы не открылся"
    );
    await this.waitFor(
      `(() => {
        const win = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument
          ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
          ?.contentWindow;
        const current = win?.SliderChartEditor?.registry
          .getEditorController?.()?.getChartController?.()?.currentChartData;
        if (!current?.serialize) return false;
        const model = JSON.parse(current.serialize());
        const signature = JSON.stringify({
          chartType: model.chartType,
          datasets: model.datasets,
          numberFormats: model.contexts?.numberFormats,
          dataLinks: model.dataLinks
        });
        const data = win?.luckysheet?.getSheetData?.() ?? [];
        const dataLoaded = data.some(row => row?.some(cell =>
          (cell?.v ?? cell?.m) !== undefined &&
          (cell?.v ?? cell?.m) !== null &&
          (cell?.v ?? cell?.m) !== ""
        ));
        const modelMatches = ${allowModelMigration}
          ? model.chartType === ${quote(opening.expectedChartType)}
          : signature === ${quote(opening.expectedSignature)};
        return modelMatches && dataLoaded;
      })()`,
      "модель существующей диаграммы не загрузилась"
    );
  }

  async pasteDataFromClipboard(row: number, column: number): Promise<void> {
    if (!Number.isInteger(row) || row < 0 ||
        !Number.isInteger(column) || column < 0) {
      throw new Error(`некорректная ячейка bar: ${row}:${column}`);
    }
    if (!this.cdp.dispatchPaste) {
      throw new Error("CDP не поддерживает вставку из системного буфера");
    }
    const point = await this.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const sheet = win?.luckysheet;
      const main = doc?.querySelector("#luckysheet-cell-main");
      const selected = doc?.querySelector("#luckysheet-cell-selected-focus");
      const outer = document.querySelector(${quote(sliderSelectors.editorFrame)});
      if (!sheet || !(main instanceof win.HTMLElement) ||
          !(outer instanceof HTMLElement) || !frame?.getBoundingClientRect) return null;
      sheet.setRangeShow({ row: [${row}, ${row}], column: [${column}, ${column}] });
      const focus = selected?.getBoundingClientRect();
      if (focus && focus.width > 0 && focus.height > 0) {
        const a = outer.getBoundingClientRect();
        const b = frame.getBoundingClientRect();
        return { x: a.x + b.x + focus.x + focus.width / 2,
          y: a.y + b.y + focus.y + focus.height / 2 };
      }
      const file = sheet.getLuckysheetfile().find(item => item.index === sheet.getSheet().index);
      const visibleColumns = file?.visibledatacolumn ?? [0, 73];
      const visibleRows = file?.visibledatarow ?? [0, 19];
      const a = outer.getBoundingClientRect();
      const b = frame.getBoundingClientRect();
      const r = main.getBoundingClientRect();
      return {
        x: a.x + b.x + r.x + (visibleColumns[0] + visibleColumns[1]) / 2 - main.scrollLeft,
        y: a.y + b.y + r.y + (visibleRows[0] + visibleRows[1]) / 2 - main.scrollTop
      };
    })()`);
    if (!point) {
      throw new Error(`не удалось получить координаты ячейки bar ${row}:${column}`);
    }
    await this.cdp.dispatchMouseClick(point.x, point.y);
    await this.cdp.dispatchPaste();
  }

  readPresentationAccessState(): Promise<PresentationAccessState> {
    return this.cdp.evaluate<PresentationAccessState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)});
      const win = frame?.contentWindow;
      const api = win?.Asc?.editor ?? win?.editor;
      // Шапка с режимом чтения может принадлежать внешнему окну, а не iframe.
      const bodyText = [document.body?.innerText,
        frame?.contentDocument?.body?.innerText].filter(Boolean).join(" ");
      const safeCall = (target, name) => {
        try {
          return typeof target?.[name] === "function"
            ? target[name]()
            : target?.[name];
        } catch {
          return null;
        }
      };
      const scalar = value => ["boolean", "number", "string"].includes(
        typeof value
      ) ? value : value == null ? null : String(value);
      const apiNames = [
        "isViewMode", "canSave", "canEdit", "isDocumentLoadComplete",
        "asc_getCanEdit", "asc_isDocumentCanSave", "asc_getRestriction"
      ];
      const apiState = Object.fromEntries(apiNames.map(name => [
        name, scalar(safeCall(api, name))
      ]));
      const doc = api?.DocInfo ?? {};
      const documentInfo = Object.fromEntries([
        "Format", "OfflineApp", "ViewMode", "ReadOnly", "IsLocalFile"
      ].map(name => [name, scalar(doc?.[name])]));
      const markers = ["Только чтение", "Только для чтения", "Просмотр", "Read only"];
      return {
        title: String(frame?.contentDocument?.title ?? document.title ?? ""),
        readOnlyMarkers: markers.filter(marker => bodyText.includes(marker)),
        isLocalFile: scalar(safeCall(win?.AscDesktopEditor, "IsLocalFile")),
        api: apiState,
        documentInfo
      };
    })()`);
  }

  async closeChartEditorWithoutSaving(): Promise<void> {
    const started = await this.cdp.evaluate<boolean>(`(() => {
      const pluginWin = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentWindow;
      if (typeof pluginWin?.closeWindow !== "function") return false;
      void pluginWin.closeWindow();
      return true;
    })()`);
    if (!started) throw new Error("команда закрытия редактора не найдена");
    await this.cdp.evaluate<void>(`new Promise((resolve, reject) => {
      const deadline = Date.now() + 5000;
      const poll = () => {
        const host = document.querySelector(${quote(sliderSelectors.editorFrame)});
        const plugin = host?.contentDocument?.querySelector(
          ${quote(sliderSelectors.pluginEditorFrame)}
        );
        if (!plugin) return resolve();
        const buttons = plugin.contentDocument?.querySelectorAll(
          ".dialog_window .dialog_buttons button"
        );
        if (buttons?.length === 3 && typeof buttons[1]?.click === "function") {
          buttons[1].click();
        }
        if (Date.now() >= deadline) {
          reject(new Error("редактор диаграммы не закрылся"));
          return;
        }
        setTimeout(poll, 50);
      };
      poll();
    })`);
  }

  captureChartPng(): Promise<ChartPngCapture> {
    return this.cdp.evaluate<ChartPngCapture>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const chart = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.()?.currentChart;
      const candidates = [...(frame?.contentDocument?.querySelectorAll(
        "canvas"
      ) ?? [])].filter(candidate =>
        candidate.width >= 200 &&
        candidate.height >= 150 &&
        !candidate.classList.contains("luckysheetTableContent")
      );
      const canvas = chart?.canvas ?? candidates[0];
      if (!canvas || typeof canvas.toDataURL !== "function") {
        throw new Error("canvas диаграммы не найден");
      }
      chart?.stop?.();
      chart?.update?.("none");
      const primaryRect = canvas.getBoundingClientRect();
      const layers = candidates.filter(candidate => {
        const rect = candidate.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 &&
          Math.abs(rect.left - primaryRect.left) <= 2 &&
          Math.abs(rect.top - primaryRect.top) <= 2 &&
          Math.abs(rect.width - primaryRect.width) <= 2 &&
          Math.abs(rect.height - primaryRect.height) <= 2 &&
          getComputedStyle(candidate).visibility !== "hidden" &&
          getComputedStyle(candidate).display !== "none";
      }).sort((left, right) =>
        Number.parseInt(getComputedStyle(left).zIndex || "0", 10) -
        Number.parseInt(getComputedStyle(right).zIndex || "0", 10)
      );
      const capture = async () => {
        let background = "rgb(255, 255, 255)";
        for (let element = canvas; element; element = element.parentElement) {
          const color = getComputedStyle(element).backgroundColor;
          if (color && color !== "transparent" && !color.endsWith(", 0)")) {
            background = color;
            break;
          }
        }
        const output = frame.contentDocument.createElement("canvas");
        output.width = canvas.width;
        output.height = canvas.height;
        const context = output.getContext("2d");
        if (!context) throw new Error("контекст PNG canvas недоступен");
        context.fillStyle = background;
        context.fillRect(0, 0, output.width, output.height);
        for (const layer of layers) {
          context.drawImage(layer, 0, 0, output.width, output.height);
        }
        const base64 = output.toDataURL("image/png").split(",", 2)[1];
        const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return {
          base64,
          width: canvas.width,
          height: canvas.height,
          layers: layers.length,
          sha256: [...new Uint8Array(digest)]
            .map(value => value.toString(16).padStart(2, "0"))
            .join("")
        };
      };
      let previous;
      let consecutiveMatches = 0;
      await new Promise(resolve => setTimeout(resolve, 1_000));
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise(resolve => requestAnimationFrame(() =>
          setTimeout(resolve, 100)
        ));
        const current = await capture();
        if (previous &&
            current.sha256 === previous.sha256 &&
            current.width === previous.width &&
            current.height === previous.height) {
          consecutiveMatches += 1;
          if (consecutiveMatches >= 3) return current;
        } else {
          consecutiveMatches = 0;
        }
        previous = current;
      }
      throw new Error("canvas диаграммы не стабилизировался за 3 секунды");
    })()`);
  }

  captureWatermarkExportComparison(): Promise<WatermarkExportComparison> {
    return this.cdp.evaluate<WatermarkExportComparison>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const controller = frame?.contentWindow?.SliderChartEditor?.registry
        ?.getEditorController?.()?.getChartController?.();
      const chart = controller?.currentChart;
      if (!controller || !chart || typeof controller.getBase64Image !== "function") {
        throw new Error("экспорт изображения диаграммы недоступен");
      }
      if (!controller.config?.watermark?.base64) {
        throw new Error("изображение водяного знака не настроено");
      }
      const width = Math.round(chart.width);
      const height = Math.round(chart.height);
      const originalFlag = controller.config.exportWithWatermark;
      const sha256 = async base64 => {
        const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return [...new Uint8Array(digest)]
          .map(value => value.toString(16).padStart(2, "0"))
          .join("");
      };
      const exportPng = async enabled => {
        controller.config.exportWithWatermark = enabled;
        const dataUrl = await controller.getBase64Image(width, height, 1, "png");
        const base64 = dataUrl.split(",", 2).at(-1);
        if (!base64) throw new Error("экспорт вернул пустое изображение");
        return {
          base64,
          width,
          height,
          layers: 1,
          sha256: await sha256(base64)
        };
      };
      let configured;
      let withWatermark;
      let withoutWatermark;
      try {
        configured = await exportPng(Boolean(originalFlag));
        withoutWatermark = await exportPng(false);
        withWatermark = await exportPng(true);
      } finally {
        controller.config.exportWithWatermark = originalFlag;
        chart.resize(width, height);
        controller.update?.();
      }
      const readPixels = base64 => new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          const output = frame.contentDocument.createElement("canvas");
          output.width = width;
          output.height = height;
          const context = output.getContext("2d", { willReadFrequently: true });
          if (!context) return reject(new Error("контекст сравнения PNG недоступен"));
          context.drawImage(image, 0, 0, width, height);
          resolve(context.getImageData(0, 0, width, height).data);
        };
        image.onerror = () => reject(new Error("экспортированный PNG не читается"));
        image.src = "data:image/png;base64," + base64;
      });
      const actual = await readPixels(withWatermark.base64);
      const control = await readPixels(withoutWatermark.base64);
      let changedPixels = 0;
      let left = width;
      let top = height;
      let right = -1;
      let bottom = -1;
      for (let offset = 0; offset < actual.length; offset += 4) {
        const changed = Math.max(
          Math.abs(actual[offset] - control[offset]),
          Math.abs(actual[offset + 1] - control[offset + 1]),
          Math.abs(actual[offset + 2] - control[offset + 2]),
          Math.abs(actual[offset + 3] - control[offset + 3])
        ) > 4;
        if (!changed) continue;
        changedPixels += 1;
        const pixel = offset / 4;
        const x = pixel % width;
        const y = Math.floor(pixel / width);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
      return {
        configuredExportWithWatermark: Boolean(originalFlag),
        configured,
        withWatermark,
        withoutWatermark,
        changedPixels,
        changedPixelRatio: changedPixels / (width * height),
        changedBounds: changedPixels > 0 ? { left, top, right, bottom } : null
      };
    })()`);
  }

  async probeFormulaHintThroughUi(row:number,column:number,prefix:string,onObserved?:(evidence:unknown)=>Promise<void>):Promise<unknown>{
    if(!Number.isInteger(row)||row<0||!Number.isInteger(column)||column<0||!/^=[A-Z]+$/.test(prefix))throw Error('TEST_PRECONDITION: native hint coordinates/prefix');
    const native=this.cdp as SliderCdp&{call?:(method:string,params:Record<string,unknown>)=>Promise<unknown>};
    if(typeof native.call!=='function')throw Error('TESTABILITY_GAP: native hint keyboard required');
    const frameExpression=`document.querySelector(${quote(sliderSelectors.editorFrame)})?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})`;
    const panelRead=`(async()=>{
      const outer=document.querySelector(${quote(sliderSelectors.editorFrame)}),frame=${frameExpression},doc=frame?.contentDocument;
      const button=doc?.querySelector('button.panel_button'),grid=doc?.querySelector('#luckysheet-cell-main');
      for(const f of [outer,frame]){if(!f)return{ready:false,reason:'table panel frame absent'};const r=f.getBoundingClientRect();if(Math.abs(r.width/f.offsetWidth-1)>.001||Math.abs(r.height/f.offsetHeight-1)>.001||f.clientLeft||f.clientTop)return{ready:false,reason:'table panel iframe scaling'};for(let n=f;n;n=n.parentElement)if(n.ownerDocument.defaultView.getComputedStyle(n).transform!=='none')return{ready:false,reason:'table panel ancestor transform'};}
      const visible=e=>{if(!e||!e.isConnected)return false;const r=e.getBoundingClientRect();if(r.width<10||r.height<10)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)===0)return false;}return true;};
      if(!visible(button))return{ready:false,reason:'table panel button hidden'};
      const points=[];for(let i=0;i<3;i++){await new Promise(r=>requestAnimationFrame(r));const r=button.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;points.push({x:a.x+b.x+x,y:a.y+b.y+y,hit:button.contains(doc.elementFromPoint(x,y))&&outer.contentDocument.elementFromPoint(b.x+x,b.y+y)===frame&&document.elementFromPoint(a.x+b.x+x,a.y+b.y+y)===outer});}
      const last=points[2],stable=points.every(p=>p.hit&&Math.abs(p.x-last.x)<.5&&Math.abs(p.y-last.y)<.5);
      return{ready:stable,selected:button.classList.contains('selected'),gridVisible:visible(grid),point:last};
    })()`;
    let panel=await this.cdp.evaluate<{ready:boolean;selected:boolean;gridVisible:boolean;point:{x:number;y:number}}>(panelRead);
    if(!panel.ready)throw Error('TEST_PRECONDITION: native table panel target hidden/covered/unstable');
    if(!panel.selected)await this.cdp.dispatchMouseClick(panel.point.x,panel.point.y);
    const panelDeadline=Date.now()+Math.min(this.timeoutMs,10000);
    while(!panel.selected||!panel.gridVisible){
      if(Date.now()>=panelDeadline)throw Error('TEST_PRECONDITION: native table panel did not expose actual grid');
      await new Promise(resolve=>setTimeout(resolve,this.pollIntervalMs));panel=await this.cdp.evaluate(panelRead);
    }
    if(!panel.ready)throw Error('TEST_PRECONDITION: opened table panel target no longer qualified');
    const baseline=await this.readFormulaCellState(row,column);
    const point=await this.cdp.evaluate<{x:number;y:number}>(`(()=>{
      const outer=document.querySelector(${quote(sliderSelectors.editorFrame)}),frame=${frameExpression},doc=frame?.contentDocument,win=frame?.contentWindow,sheet=win?.luckysheet;
      const main=doc?.querySelector('#luckysheet-cell-main'),file=sheet?.getLuckysheetfile?.()?.find(s=>s.index===sheet.getSheet().index),rows=file?.visibledatarow,cols=file?.visibledatacolumn;
      if(!main||!rows||!cols)throw Error('TEST_PRECONDITION: native hint grid geometry');
      for(const f of [outer,frame]){const r=f.getBoundingClientRect();if(Math.abs(r.width/f.offsetWidth-1)>.001||Math.abs(r.height/f.offsetHeight-1)>.001||f.clientLeft||f.clientTop)throw Error('TEST_PRECONDITION: hint iframe scaling');}
      const r=main.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),x=r.x+((${column}===0?0:cols[${column-1}])+cols[${column}])/2-main.scrollLeft,y=r.y+((${row}===0?0:rows[${row-1}])+rows[${row}])/2-main.scrollTop;
      if(!(x>r.left&&x<r.right&&y>r.top&&y<r.bottom)||!main.contains(doc.elementFromPoint(x,y))||outer.contentDocument.elementFromPoint(b.x+x,b.y+y)!==frame||document.elementFromPoint(a.x+b.x+x,a.y+b.y+y)!==outer)throw Error('TEST_PRECONDITION: hint cell covered/outside');return{x:a.x+b.x+x,y:a.y+b.y+y};
    })()`);
    await this.cdp.dispatchMouseClick(point.x,point.y);
    const selected=await this.cdp.evaluate<boolean>(`(()=>{const frame=${frameExpression},ranges=frame.contentWindow.luckysheet.getluckysheet_select_save();return ranges.length===1&&ranges[0].row[0]===${row}&&ranges[0].row[1]===${row}&&ranges[0].column[0]===${column}&&ranges[0].column[1]===${column};})()`);
    if(!selected)throw Error('TEST_PRECONDITION: native hint selected wrong cell');
    const key=async(name:string,code:string,vk:number,modifiers=0)=>{for(const type of ['rawKeyDown','keyUp'])await native.call!('Input.dispatchKeyEvent',{type,key:name,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers});};
    await key('F2','F2',113);
    await key('a','KeyA',65,2);
    let observation:unknown,restoreFailure:unknown;
    try{
      const keyboard=await probeHintKeyboard(this.cdp,prefix,frameExpression);
      const suggestions=await this.cdp.evaluate<string[]>(`(()=>{const doc=(${frameExpression}).contentDocument;return [...doc.querySelectorAll('#luckysheet-formula-search-c .luckysheet-formula-search-item')].filter(e=>{if(!e.getBoundingClientRect().width||!e.getBoundingClientRect().height)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)===0)return false;}return true;}).map(e=>e.textContent.trim());})()`);
      observation={prefix,keyboard,suggestions,status:suggestions.length?'OBSERVED':'REVIEW_REQUIRED',argumentHelp:'NOT_RUN'};
      await onObserved?.(observation);
    }catch(error){
      if(observation===undefined)await onObserved?.({prefix,status:'TESTABILITY_GAP',error:String(error)});
      throw error;
    }finally{
      try{
      await key('Escape','Escape',27);
      const deadline=Date.now()+Math.min(this.timeoutMs,10000);let restored:boolean,cleanupDiagnostic:unknown;
      do{
        const input=await this.cdp.evaluate<{closed:boolean}>(`(()=>{const doc=(${frameExpression}).contentDocument,e=doc.querySelector('#luckysheet-input-box'),editor=doc.querySelector('#luckysheet-rich-text-editor'),s=e&&doc.defaultView.getComputedStyle(e),r=e?.getBoundingClientRect(),active=doc.activeElement;return{closed:!e||r.height===0||(Number.parseFloat(s.top)<=-10000&&r.bottom<=0),inputStyle:e?.getAttribute('style'),inlineTop:e?.style.top,computed:e?{top:s.top,display:s.display,visibility:s.visibility}:null,rect:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,editorText:editor?.textContent,active:{tag:active?.tagName,id:active?.id,class:active?.className},suggestionsVisible:[...doc.querySelectorAll('#luckysheet-formula-search-c')].some(e=>{const r=e.getBoundingClientRect(),s=doc.defaultView.getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';})};})()`);
        const actual=await this.readFormulaCellState(row,column),cellUnchanged=JSON.stringify(actual)===JSON.stringify(baseline);restored=input.closed&&cellUnchanged;
        cleanupDiagnostic={baseline,actual,input,cellUnchanged};
        if(restored)break;await new Promise(resolve=>setTimeout(resolve,this.pollIntervalMs));
      }while(Date.now()<deadline);
      await onObserved?.({...(observation as Record<string,unknown>),cleanup:cleanupDiagnostic,cleanupStatus:restored?'RESTORED':'TESTABILITY_GAP'});
      if(!restored)restoreFailure=Error('TEST_PRECONDITION: hint Escape did not close editor/preserve cell');
      }catch(error){restoreFailure=error;}
    }
    if(restoreFailure)throw restoreFailure;
    return observation;
  }

  async editFormulaCellThroughUi(
    row: number,
    column: number,
    formula: string
  ): Promise<BarFormulaCellState> {
    if (!formula.startsWith("=")) {
      throw new Error("формула Slider Diagram должна начинаться с =");
    }
    const ready = await this.cdp.evaluate<boolean>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const sheet = win?.luckysheet;
      if (!win || !doc || !sheet) throw new Error("luckysheet не найден");
      sheet.setRangeShow({row:[${row},${row}],column:[${column},${column}]});
      await new Promise(resolve => win.setTimeout(resolve, 100));
      sheet.enterEditMode();
      const editor = doc.querySelector("#luckysheet-rich-text-editor");
      if (!(editor instanceof win.HTMLElement)) return false;
      editor.focus();
      const range = doc.createRange(); range.selectNodeContents(editor);
      const selection = win.getSelection(); selection?.removeAllRanges();
      selection?.addRange(range);
      return doc.activeElement === editor;
    })()`);
    if (!ready) throw new Error("редактор формулы Luckysheet не получил фокус");
    if (this.cdp.typeText) await this.cdp.typeText(formula);
    else await this.cdp.insertText(formula);
    await new Promise(resolve => setTimeout(resolve, 300));
    const suggestions = await this.cdp.evaluate<string[]>(`(() => {
      const doc = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)})
        ?.contentDocument;
      return [...(doc?.querySelectorAll('#luckysheet-formula-search-c .luckysheet-formula-search-item') ?? [])]
        .filter(x => { const r=x.getBoundingClientRect();
          for(let n=x;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);
            if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||n.hidden)return false;}
          return r.width > 0 && r.height > 0; })
        .map(x => x.className + '|' + (x.textContent ?? '').trim())
        .filter(x => !x.endsWith('|'));
    })()`);
    if (this.cdp.dispatchEnter) {
      await this.cdp.dispatchEnter();
    } else {
      await this.cdp.evaluate<void>(`(() => {
        const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
          ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
        const win = frame?.contentWindow; const doc = frame?.contentDocument;
        const editor = doc?.querySelector('#luckysheet-rich-text-editor');
        for (const type of ['keydown','keyup']) editor?.dispatchEvent(
          new win.KeyboardEvent(type,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true})
        );
      })()`);
    }
    const result = await this.cdp.evaluate<BarFormulaCellState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow; const doc = frame?.contentDocument;
      return new Promise((resolve, reject) => {
        const deadline = Date.now() + 3000;
        const readSettledCell = () => {
        const cell = win.luckysheet?.getSheetData?.()?.[${row}]?.[${column}];
        const value = String(cell?.v ?? '');
        const display = String(cell?.m ?? '');
        if (cell?.f !== ${quote(formula)}) {
          if (Date.now() < deadline) {
            win.setTimeout(readSettledCell, 100);
            return;
          }
          reject(new Error(
            'формула не зафиксировалась в ячейке: value=' + value +
            ', display=' + display + ', formula=' + String(cell?.f ?? '')
          ));
          return;
        }
        resolve({row:${row + 1},column:${column + 1},value:cell?.v ?? null,
          display:String(cell?.m ?? ''),format:String(cell?.ct?.fa ?? 'General'),
          type:String(cell?.ct?.t ?? 'g'),formula:cell?.f,
          formulaType:cell?.ct?.t,suggestions:${JSON.stringify([])}});
        };
        win.setTimeout(readSettledCell, 100);
      });
    })()`);
    return {...result, suggestions};
  }

  readFormulaCellState(row: number, column: number): Promise<BarFormulaCellState> {
    return this.cdp.evaluate<BarFormulaCellState>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const cell=frame?.contentWindow?.luckysheet?.getSheetData?.()?.[${row}]?.[${column}];
      if(!cell) throw new Error('formula cell не найдена');
      return {row:${row + 1},column:${column + 1},value:cell.v ?? null,
        display:String(cell.m ?? ''),format:String(cell.ct?.fa ?? 'General'),
        type:String(cell.ct?.t ?? 'g'),formula:cell.f,
        formulaType:cell.ct?.t,suggestions:[]};
    })()`);
  }

  readChartShapeFingerprint(): Promise<ChartShapeFingerprint> {
    return this.cdp.evaluate<ChartShapeFingerprint>(`(async () => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const canvases = [...(frame?.contentDocument?.querySelectorAll(
        "canvas"
      ) ?? [])];
      const canvas = canvases.find(candidate =>
        candidate.width >= 200 &&
        candidate.height >= 150 &&
        !candidate.classList.contains("luckysheetTableContent")
      );
      const context = canvas?.getContext?.("2d", { willReadFrequently: true });
      if (!canvas || !context) {
        throw new Error("canvas диаграммы для shape fingerprint не найден");
      }
      const { width, height } = canvas;
      const blockSize = 4;
      const blocksWide = Math.ceil(width / blockSize);
      const blocksHigh = Math.ceil(height / blockSize);
      const sampleCanvas = frame.contentDocument.createElement("canvas");
      sampleCanvas.width = blocksWide;
      sampleCanvas.height = blocksHigh;
      const sampleContext = sampleCanvas.getContext(
        "2d",
        { willReadFrequently: true }
      );
      if (!sampleContext) {
        throw new Error("offscreen canvas для shape fingerprint недоступен");
      }
      sampleContext.drawImage(canvas, 0, 0, blocksWide, blocksHigh);
      const pixels = sampleContext.getImageData(
        0,
        0,
        blocksWide,
        blocksHigh
      ).data;
      const background = [pixels[0], pixels[1], pixels[2], pixels[3]];
      const mask = new Uint8Array(blocksWide * blocksHigh);
      let foregroundPixels = 0;
      for (let y = 0; y < blocksHigh; y += 1) {
        for (let x = 0; x < blocksWide; x += 1) {
          const offset = (y * blocksWide + x) * 4;
          const delta = Math.max(
            Math.abs(pixels[offset] - background[0]),
            Math.abs(pixels[offset + 1] - background[1]),
            Math.abs(pixels[offset + 2] - background[2]),
            Math.abs(pixels[offset + 3] - background[3])
          );
          if (delta < 32) continue;
          foregroundPixels += blockSize * blockSize;
          const block = y * blocksWide + x;
          mask[block] = 1;
        }
      }
      const digest = await crypto.subtle.digest("SHA-256", mask);
      return {
        fingerprint: [...new Uint8Array(digest)]
          .map(value => value.toString(16).padStart(2, "0"))
          .join(""),
        foregroundPixels,
        width,
        height,
        blockSize
      };
    })()`);
  }

  undoChartHistory(): Promise<void> {
    return this.applyChartHistoryOnce("undo", "M0.526977");
  }

  redoChartHistory(): Promise<void> {
    return this.applyChartHistoryOnce("redo", "M19.473");
  }

  async commitExistingBarData(values: SliderDataValue[][]): Promise<void> {
    const committed = await this.cdp.evaluate<boolean>(`(() => {
      const hostFrame = document.querySelector(
        ${quote(sliderSelectors.editorFrame)}
      );
      const hostWin = hostFrame?.contentWindow;
      const api = hostWin?.Asc?.editor ?? hostWin?.editor;
      const logic = api?.WordControl?.m_oLogicDocument;
      const page = logic?.CurPage ?? 0;
      const slide = logic?.Slides?.[page];
      const ole = [...(slide?.cSld?.spTree ?? [])]
        .reverse()
        .find(object => object?.isOleObject?.());
      const pluginFrame = hostFrame?.contentDocument?.querySelector(
        ${quote(sliderSelectors.pluginEditorFrame)}
      );
      const canvas = pluginFrame?.contentDocument?.querySelector("canvas");
      if (!ole || !canvas || typeof api?.asc_editOleObject !== "function") {
        return false;
      }

      const matrix = ${JSON.stringify(values)};
      const model = JSON.parse(ole.m_sData);
      const rows = matrix.slice(1);
      if (!Array.isArray(model.datasets) ||
          model.datasets.length !== rows.length) {
        throw new Error("структура datasets существующего bar не совпадает");
      }
      rows.forEach((row, index) => {
        model.datasets[index].label = row[0] ?? "";
        model.datasets[index].values = row.slice(1);
      });
      const serialized = JSON.stringify(model);
      const xfrm = ole?.spPr?.xfrm;
      api.asc_editOleObject({
        objectId: ole.Get_Id(),
        resize: true,
        imgSrc: canvas.toDataURL("image/png"),
        data: serialized,
        width: xfrm?.extX,
        height: xfrm?.extY,
        widthPix: canvas.width,
        heightPix: canvas.height
      });

      return new Promise(resolve => {
        const deadline = Date.now() + 5_000;
        const poll = () => {
          if (ole.m_sData === serialized) {
            pluginFrame?.contentWindow?.Asc?.plugin?.executeCommand?.(
              "close",
              ""
            );
            resolve(true);
            return;
          }
          if (Date.now() >= deadline) {
            resolve(false);
            return;
          }
          setTimeout(poll, 50);
        };
        poll();
      });
    })()`);
    if (!committed) {
      throw new Error("изменения не зафиксированы в существующем OLE bar");
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  private async applyHistory(
    action: "undo" | "redo",
    pathPrefix: string,
    expectedFingerprint: string,
    comparison: "equal" | "different" = "equal"
  ): Promise<string> {
    let actual = "";
    for (let attempt = 0; attempt < 4; attempt += 1) {
      actual = await this.cdp.evaluate<string>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const readFingerprint = async () => {
        const canvases = [...(doc?.querySelectorAll("canvas") ?? [])];
        const canvas = canvases.find(candidate =>
          candidate.width >= 200 &&
          candidate.height >= 150 &&
          !candidate.classList.contains("luckysheetTableContent")
        );
        if (!canvas || typeof canvas.toDataURL !== "function") {
          throw new Error("canvas диаграммы не найден");
        }
        const encoded = canvas.toDataURL("image/png").split(",", 2)[1];
        const bytes = Uint8Array.from(
          atob(encoded),
          char => char.charCodeAt(0)
        );
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return [...new Uint8Array(digest)]
          .map(value => value.toString(16).padStart(2, "0"))
          .join("");
      };

      return new Promise((resolve, reject) => win.setTimeout(() => {
        const run = async () => {
          const button = [...doc.querySelectorAll("button.wrapper")]
            .find(candidate => candidate.querySelector(
              'svg path[d^="${pathPrefix}"]'
            ));
          if (!button || typeof button.click !== "function") {
            throw new Error("кнопка ${action} не найдена");
          }
          if (button.classList.contains("disabled")) {
            resolve(await readFingerprint());
            return;
          }
          button.click();

          const deadline = Date.now() + 2_000;
          while (true) {
            const fingerprint = await readFingerprint();
            if (
              fingerprint ${comparison === "equal" ? "===" : "!=="} ${
                JSON.stringify(expectedFingerprint)
              } ||
              Date.now() >= deadline
            ) {
              resolve(fingerprint);
              return;
            }
            await new Promise(next => win.setTimeout(next, 25));
          }
        };
        run().catch(reject);
      }, 150));
    })()`);

      const matched = comparison === "equal"
        ? actual === expectedFingerprint
        : actual !== expectedFingerprint;
      if (matched) {
        return actual;
      }
    }

    throw new Error(
      `${action} не восстановил диаграмму bar за 4 шага: ${actual}`
    );
  }

  private async applyChartHistoryOnce(
    action: "undo" | "redo",
    pathPrefix: string
  ): Promise<void> {
    const applied = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const doc = frame?.contentDocument;
      const button = [...(doc?.querySelectorAll("button.wrapper") ?? [])]
        .find(candidate => candidate.querySelector(
          'svg path[d^="${pathPrefix}"]'
        ));
      if (!win || !button || typeof button.click !== "function" ||
          button.classList.contains("disabled")) return false;
      button.click();
      return new Promise(resolve => win.setTimeout(() => resolve(true), 250));
    })()`);
    if (!applied) throw new Error(`кнопка ${action} axis history недоступна`);
  }

  private async applySpreadsheetHistory(action: "undo" | "redo"):
  Promise<void> {
    const applied = await this.cdp.evaluate<boolean>(`(() => {
      const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
        ?.contentDocument
        ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
      const win = frame?.contentWindow;
      const sheet = win?.luckysheet;
      if (!win || !sheet || typeof sheet[${quote(action)}] !== "function") {
        throw new Error("history API luckysheet не найден");
      }
      const operation = sheet[${quote(action)}]();
      return new Promise(resolve => win.setTimeout(() => {
        resolve(Boolean(operation && Object.keys(operation).length));
      }, 300));
    })()`);
    if (!applied) {
      throw new Error(`luckysheet ${action} не нашёл data-операцию`);
    }
  }

  private async waitFor(expression: string, message: string): Promise<void> {
    const deadline = Date.now() + this.timeoutMs;
    do {
      if (await this.cdp.evaluate<boolean>(expression)) {
        return;
      }
      if (this.pollIntervalMs > 0) {
        await new Promise(resolve => setTimeout(resolve, this.pollIntervalMs));
      }
    } while (Date.now() < deadline);
    throw new Error(message);
  }
}

function selectedChartTypeExpression(expected?: string): string {
  return `(() => {
    const frame = document.querySelector(${quote(sliderSelectors.editorFrame)})
      ?.contentDocument
      ?.querySelector(${quote(sliderSelectors.pluginEditorFrame)});
    const selected = frame?.contentDocument?.querySelector(".wrapper.selected img");
    const match = selected?.getAttribute("src")?.match(/\\/([^/]+)_mono\\.svg(?:\\?.*)?$/);
    const type = match?.[1];
    return ${expected ? `type === ${quote(expected)}` : "type"};
  })()`;
}

function quote(value: string): string {
  return JSON.stringify(value);
}
