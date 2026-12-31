/** Подготовленные конфигурации Windows; наличие записи не означает выполнение или PASS на Mac. */
export type MacCandidateConfiguration = {
  id: string;
  env: Readonly<Record<string, string>>;
  specGroups: readonly (readonly string[])[];
  sourceEvidence: string;
};

const name = "Гистограмма с группировкой";
const specs = (...files: string[]) => files.map(file => `tests/r7-desktop/${file}.spec.ts`);
const wrapper = (file: string) => `scripts/run-r7-${file}.ts`;

export const MAC_CANDIDATE_CONFIGURATIONS: readonly MacCandidateConfiguration[] = [
  {
    id: "grouped-bar:axes", sourceEvidence: wrapper("grouped-bar-axes"),
    env: { SLIDER_AXES_CHART_TYPE: "groupedBar", SLIDER_AXIS_LAYOUT_CHART_TYPE: "groupedBar", SLIDER_AXIS_LAYOUT_CHART_NAME: name, SLIDER_SCALE_BREAK_CHART_TYPE: "groupedBar", SLIDER_SCALE_BREAK_CHART_NAME: name },
    specGroups: [specs("percent-axis-visibility-regression", "percent-scale-range-regression", "percent-grid-regression", "bar-axis-label-layout", "bar-scale-break-decision")]
  },
  {
    id: "grouped-bar:fill", sourceEvidence: wrapper("grouped-bar-fill"),
    env: { SLIDER_FILL_CHART_TYPE: "groupedBar", SLIDER_FILL_CHART_NAME: name },
    specGroups: [specs("bar-fill-persistence-regression", "bar-fill-pixel-oracle")]
  },
  {
    id: "grouped-bar:column-style", sourceEvidence: wrapper("grouped-bar-column-style"),
    env: { SLIDER_STYLE_CHART_TYPE: "groupedBar", SLIDER_STYLE_CHART_NAME: name },
    specGroups: [specs("bar-column-style-reuse-regression")]
  },
  {
    id: "grouped-bar:xlsx-conditional", sourceEvidence: wrapper("grouped-bar-xlsx-conditional"),
    env: { SLIDER_CONDITIONAL_CHART_TYPE: "groupedBar", SLIDER_CONDITIONAL_CHART_NAME: name },
    specGroups: [specs("bar-xlsx-conditional-formatting")]
  },
  {
    id: "grouped-bar:label-style-layout", sourceEvidence: wrapper("grouped-bar-label-style-layout"),
    env: { SLIDER_LABEL_LAYOUT_CHART_TYPE: "groupedBar", SLIDER_LABEL_LAYOUT_CHART_NAME: name },
    specGroups: [specs("grouped-bar-label-composition"), specs("percent-label-layout-regression")]
  },
  {
    id: "grouped-bar:labels-external-legend", sourceEvidence: wrapper("grouped-bar-labels-external-legend"),
    env: { SLIDER_COLLISION_CHART_TYPE: "groupedBar", SLIDER_COLLISION_CHART_NAME: name, SLIDER_EXTERNAL_LEGEND_CHART_TYPE: "groupedBar", SLIDER_EXTERNAL_LEGEND_CHART_NAME: name },
    specGroups: [specs("bar-label-collision"), specs("grouped-bar-label-group-visibility"), specs("percent-external-legend-regression")]
  },
  {
    id: "grouped-bar:annotation-transitions", sourceEvidence: wrapper("grouped-bar-annotation-transitions"),
    env: { SLIDER_ANNOTATION_CHART_TYPE: "groupedBar", SLIDER_ANNOTATION_CHART_NAME: name },
    specGroups: [specs("percent-annotation-edit-regression", "percent-annotation-delete-history")]
  },
  {
    id: "grouped-bar:xlsx-inputs-update", sourceEvidence: wrapper("grouped-bar-xlsx-inputs-update"),
    env: { SLIDER_LOCAL_LINK_CHART_TYPE: "groupedBar", SLIDER_LOCAL_LINK_CHART_NAME: name, SLIDER_OPENED_WORKBOOK_CHART_TYPE: "groupedBar", SLIDER_OPENED_WORKBOOK_CHART_NAME: name, SLIDER_XLSX_CHART_TYPE: "groupedBar", SLIDER_XLSX_CHART_NAME: name },
    specGroups: [specs("percent-xlsx-local-link", "bar-opened-excel-workbook-link", "bar-xlsx-number-formats")]
  },
  {
    id: "grouped-bar:xlsx-path-recovery", sourceEvidence: wrapper("grouped-bar-xlsx-path-recovery"),
    env: { SLIDER_LINK_PATH_CHART_TYPE: "groupedBar", SLIDER_LINK_PATH_CHART_NAME: name, SLIDER_LINK_BREAK_CHART_TYPE: "groupedBar", SLIDER_LINK_BREAK_CHART_NAME: name },
    specGroups: [specs("percent-xlsx-path-change", "percent-xlsx-break-restore")]
  },
  {
    id: "grouped-bar:xlsx-formats-formulas", sourceEvidence: wrapper("grouped-bar-xlsx-formats-formulas"),
    env: { SLIDER_XLSX_CHART_TYPE: "groupedBar", SLIDER_XLSX_CHART_NAME: name, SLIDER_XLSX_FORMULA_CHART_TYPE: "groupedBar", SLIDER_XLSX_FORMULA_CHART_NAME: name },
    specGroups: [specs("bar-xlsx-number-format-matrix", "bar-xlsx-formulas")]
  },
  {
    id: "grouped-bar:manual-formulas", sourceEvidence: wrapper("grouped-bar-manual-formulas"),
    env: { SLIDER_FORMULA_CHART_TYPE: "groupedBar", SLIDER_FORMULA_CHART_NAME: name },
    specGroups: [specs("bar-formulas-regression")]
  },
  {
    id: "percent:close-without-save", sourceEvidence: wrapper("percent-close-without-save"),
    env: { SLIDER_CLOSE_CHART_TYPE: "100percent" }, specGroups: [specs("bar-close-without-save-diagnostic")]
  },
  {
    id: "percent:formulas", sourceEvidence: wrapper("percent-formulas"),
    env: { SLIDER_FORMULA_CHART_TYPE: "100percent" }, specGroups: [specs("bar-formulas-regression")]
  },
  {
    id: "percent:xlsx-formulas", sourceEvidence: wrapper("percent-xlsx-formulas"),
    env: { SLIDER_XLSX_FORMULA_CHART_TYPE: "100percent" }, specGroups: [specs("bar-xlsx-formulas")]
  },
  {
    id: "percent:xlsx-color-hash", sourceEvidence: wrapper("percent-xlsx-color-hash"),
    env: { SLIDER_XLSX_COLOR_CHART_TYPE: "100percent" }, specGroups: [specs("bar-xlsx-color-hash")]
  },
  {
    id: "percent:opened-workbook", sourceEvidence: wrapper("percent-opened-workbook"),
    env: { SLIDER_OPENED_WORKBOOK_CHART_TYPE: "100percent" }, specGroups: [specs("bar-opened-excel-workbook-link")]
  },
  {
    id: "percent:xlsx-lifecycle", sourceEvidence: wrapper("percent-xlsx-lifecycle"),
    env: { SLIDER_XLSX_CHART_TYPE: "100percent" }, specGroups: [specs("bar-xlsx-number-formats")]
  },
  {
    id: "percent:xlsx-format-matrix", sourceEvidence: wrapper("percent-xlsx-format-matrix"),
    env: { SLIDER_XLSX_CHART_TYPE: "100percent" }, specGroups: [specs("bar-xlsx-number-format-matrix")]
  }
];
