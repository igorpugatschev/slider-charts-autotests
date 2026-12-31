import type {
  BarRegressionEvidence,
  BarRegressionExecutor
} from "../../scenarios/bar/bar-regression-runner.js";
import type {
  BarAction,
  BarScenario
} from "../../scenarios/bar/bar-scenario.js";
import {
  BAR_STRUCTURE_DATA,
  applyBarDataEdit,
  barDataForCase,
  transposeBarData
} from "../../scenarios/bar/bar-data.js";
import type {
  CreateBarOptions,
  SliderDataState,
  SliderDataValue,
  SliderEditorTheme,
  SliderEditorThemeState,
  BarVisualChange,
  BarContextOption,
  BarLabelTypographyState,
  BarLabelFormatsState,
  BarLabelTemplateState,
  BarLabelLayoutState,
  BarAxisState,
  BarLegendState,
  BarAnnotationState,
  BarDataLinkState,
  BarWatermarkState
} from "./slider-diagram-driver.js";

interface R7BarRegressionDriver {
  addBlankSlide(): Promise<number>;
  openSliderTab?(): Promise<void>;
  openCreateChart?(): Promise<void>;
  selectChartType?(chartType: "bar"): Promise<void>;
  setCreationOptions?(options: CreateBarOptions): Promise<void>;
  readCreationOptions?(): Promise<CreateBarOptions>;
  cancelCreation?(): Promise<void>;
  setData?(values: SliderDataValue[][]): Promise<void>;
  readDataState?(): Promise<SliderDataState>;
  transposeData?(values: SliderDataValue[][]): Promise<void>;
  transposeChart?(values: SliderDataValue[][]): Promise<void>;
  setTotalRow?(enabled: boolean): Promise<void>;
  changeChartType?(chartType: "bar" | "line"): Promise<void>;
  setEditorTheme?(
    theme: SliderEditorTheme
  ): Promise<SliderEditorThemeState>;
  undo?(expectedFingerprint: string): Promise<void>;
  redo?(expectedFingerprint: string): Promise<void>;
  undoVisualChange?(changedFingerprint: string): Promise<string>;
  redoVisualChange?(undoneFingerprint: string): Promise<string>;
  openExistingChart?(): Promise<void>;
  closeWithoutSave?(): Promise<void>;
  setBarFillTransparency?(value: number): Promise<BarVisualChange>;
  setBarFillThemeColor?(): Promise<BarVisualChange>;
  setBarFillCustomColor?(value: string): Promise<BarVisualChange>;
  setBarFillGradientAngle?(value: number): Promise<BarVisualChange>;
  setBarFillPattern?(variantIndex: number): Promise<BarVisualChange>;
  setBarBorderStyle?(variantIndex: number): Promise<BarVisualChange>;
  setBarBorderCustomColor?(value: string): Promise<BarVisualChange>;
  setBarShadowType?(variantIndex: number): Promise<BarVisualChange>;
  setBarWidth?(value: number): Promise<BarVisualChange>;
  setBarCategoryWidth?(value: number): Promise<BarVisualChange>;
  isBarCategoryWidthAvailable?(): Promise<boolean>;
  setBarRounded?(value: number): Promise<BarVisualChange>;
  setBarSortVariant?(variantIndex: number): Promise<BarVisualChange>;
  toggleBarContextOption?(
    option: BarContextOption
  ): Promise<BarVisualChange>;
  setBarLabelFontSize?(value: number): Promise<BarVisualChange>;
  setBarLabelFontSizes?(values: number[]): Promise<number[]>;
  setBarLabelTypography?(
    sizes: number[]
  ): Promise<BarLabelTypographyState>;
  setBarLabelFontFamily?(value: string): Promise<BarVisualChange>;
  setBarLabelFontStyle?(variantIndex: number): Promise<BarVisualChange>;
  setBarLabelType?(typeId: number): Promise<BarVisualChange>;
  setBarLabelFormats?(): Promise<BarLabelFormatsState>;
  setBarLabelTemplateSettings?(): Promise<BarLabelTemplateState>;
  setBarLabelLayoutSettings?(): Promise<BarLabelLayoutState>;
  setBarAxisSettings?(caseName: BarAxisState["caseName"]):
    Promise<BarAxisState>;
  setBarLegendSettings?(caseName: BarLegendState["caseName"]):
    Promise<BarLegendState>;
  setBarAnnotationSettings?(caseName: BarAnnotationState["caseName"]):
    Promise<BarAnnotationState>;
  setBarDataLinkSettings?(caseName: BarDataLinkState["caseName"]):
    Promise<BarDataLinkState>;
  readBarWatermarkState?(): Promise<BarWatermarkState>;
  createChart?(): Promise<void>;
  readChartFingerprint?(): Promise<string>;
  readCurrentOleModelFingerprint?(): Promise<string>;
  saveChart?(): Promise<void>;
}

export class R7BarRegressionExecutor implements BarRegressionExecutor {
  private preparedScenarios = 0;
  private readonly evidence = new Map<string, BarRegressionEvidence>();
  private readonly initialized = new Set<string>();
  private readonly history = new Map<string, {
    beforeFingerprint: string;
    afterFingerprint: string;
    undoneFingerprint: string;
  }>();

  constructor(private readonly slider: R7BarRegressionDriver) {}

  supports(action: BarAction): boolean {
    if (action.kind === "set-label") {
      return [
        "segment-total-visibility",
        "typography-type",
        "formats",
        "template",
        "layout-visibility"
      ].includes(action.case);
    }
    if (action.kind === "set-legend") {
      return ["hide-item", "basic", "external"].includes(action.case);
    }
    if (action.kind === "set-data-table") {
      return action.case === "all-options";
    }
    if (action.kind === "add-annotation") {
      return ["arrows-lines", "break-gap-connector"].includes(action.case);
    }
    if (action.kind === "edit-annotation") return action.case === "style-position";
    if (action.kind === "delete-annotation") return action.case === "menu-key";
    if (action.kind === "set-data-link") {
      return ["create-update-path", "errors-status-restore"].includes(action.case);
    }
    if (action.kind === "assert-watermark") return action.case === "role-specific";
    if (action.kind === "set-axis") {
      return ["visibility-position", "style-range", "labels-sort"]
        .includes(action.case);
    }
    if (action.kind === "set-grid") {
      return action.case === "horizontal-vertical";
    }
    return [
      "set-creation",
      "reopen",
      "cancel-creation",
      "set-data",
      "edit-data-structure",
      "transpose-data",
      "transpose-chart",
      "toggle-total-row",
      "change-chart-type",
      "set-editor-theme",
      "set-fill",
      "set-border",
      "set-shadow",
      "set-bar-width",
      "set-category-width",
      "set-rounded",
      "set-sort",
      "undo",
      "redo",
      "save",
      "close-without-save",
      "edit-existing",
      "assert-thumbnail",
      "reopen"
    ].includes(action.kind);
  }

  async prepareScenario(scenario: BarScenario): Promise<number> {
    void scenario;
    this.preparedScenarios += 1;
    if (this.preparedScenarios === 1) {
      return 1;
    }
    return this.slider.addBlankSlide();
  }

  async execute(
    scenario: BarScenario,
    action: BarAction
  ): Promise<void> {
    if (!this.supports(action)) {
      throw new Error(
        `Действие bar ${action.kind}/${action.case} не поддерживается executor`
      );
    }
    if (action.kind === "reopen") {
      if (action.case === "model") {
        await this.reopenModel(scenario);
      } else {
        await this.verifyPersistedCreationOptions(scenario);
      }
      return;
    }
    if (action.kind === "cancel-creation") {
      await this.cancelCreation(scenario);
      return;
    }
    if (action.kind === "set-data") {
      await this.setData(scenario, action.case);
      return;
    }
    if (action.kind === "edit-data-structure") {
      await this.editDataStructure(scenario);
      return;
    }
    if (action.kind === "transpose-data") {
      await this.transposeData(scenario);
      return;
    }
    if (action.kind === "transpose-chart") {
      await this.transposeChart(scenario);
      return;
    }
    if (action.kind === "toggle-total-row") {
      await this.toggleTotalRow(scenario);
      return;
    }
    if (action.kind === "change-chart-type") {
      await this.changeChartType(scenario);
      return;
    }
    if (action.kind === "set-editor-theme") {
      await this.setEditorThemes(scenario);
      return;
    }
    if (action.kind === "set-fill") {
      await this.setFillVariants(scenario);
      return;
    }
    if (action.kind === "set-border") {
      await this.setBorderVariants(scenario);
      return;
    }
    if (action.kind === "set-shadow") {
      await this.setShadowVariants(scenario);
      return;
    }
    if (action.kind === "set-bar-width") {
      await this.setBarWidths(scenario);
      return;
    }
    if (action.kind === "set-category-width") {
      await this.setCategoryWidths(scenario);
      return;
    }
    if (action.kind === "set-rounded") {
      await this.setRoundedValues(scenario);
      return;
    }
    if (action.kind === "set-sort") {
      await this.setSortVariants(scenario);
      return;
    }
    if (action.kind === "set-label") {
      if (action.case === "typography-type") {
        await this.setLabelTypography(scenario);
      } else if (action.case === "formats") {
        await this.setLabelFormats(scenario);
      } else if (action.case === "template") {
        await this.setLabelTemplate(scenario);
      } else if (action.case === "layout-visibility") {
        await this.setLabelLayout(scenario);
      } else {
        await this.setLabelVisibility(scenario);
      }
      return;
    }
    if (action.kind === "set-legend") {
      if (action.case === "hide-item") {
        await this.setLegendItemVisibility(scenario);
      } else {
        await this.setLegendSettings(scenario, action.case);
      }
      return;
    }
    if (action.kind === "set-data-table") {
      await this.setLegendSettings(scenario, action.case);
      return;
    }
    if (["add-annotation", "edit-annotation", "delete-annotation"]
      .includes(action.kind)) {
      await this.setAnnotationSettings(scenario, action.case);
      return;
    }
    if (action.kind === "set-data-link") {
      await this.setDataLinkSettings(scenario, action.case);
      return;
    }
    if (action.kind === "assert-watermark") {
      await this.assertWatermark(scenario);
      return;
    }
    if (action.kind === "set-axis" || action.kind === "set-grid") {
      await this.setAxisSettings(scenario, action.case);
      return;
    }
    if (action.kind === "undo") {
      if (action.case === "delete") {
        await this.undoAnnotationDelete(scenario);
      } else {
        await this.undoMeaningfulChange(scenario);
      }
      return;
    }
    if (action.kind === "redo") {
      await this.redoMeaningfulChange(scenario);
      return;
    }
    if (action.kind === "save") {
      await this.saveModel();
      return;
    }
    if (action.kind === "close-without-save") {
      await this.closeWithoutSave(scenario);
      return;
    }
    if (action.kind === "edit-existing") {
      await this.editExisting(scenario);
      return;
    }
    if (action.kind === "assert-thumbnail") {
      this.assertThumbnailChanged(scenario);
      return;
    }
    await this.createBar(scenario);
  }

  private async createBar(scenario: BarScenario): Promise<void> {
    const {
      openSliderTab,
      openCreateChart,
      selectChartType,
      setCreationOptions,
      createChart
    } = this.slider;
    if (!openSliderTab || !openCreateChart || !selectChartType ||
        !setCreationOptions || !createChart) {
      throw new Error("R7 driver для creation-сценария подключён не полностью");
    }
    await openSliderTab.call(this.slider);
    await openCreateChart.call(this.slider);
    await selectChartType.call(this.slider, "bar");
    await setCreationOptions.call(this.slider, scenario.creation);
    await createChart.call(this.slider);
    this.initialized.add(scenario.id);
  }

  async captureEvidence(
    scenario: BarScenario
  ): Promise<BarRegressionEvidence> {
    const existing = this.evidence.get(scenario.id);
    if (existing?.cancelled || existing?.fingerprint) {
      return existing;
    }
    const { readChartFingerprint, saveChart } = this.slider;
    if (!readChartFingerprint || !saveChart) {
      throw new Error("R7 driver для evidence подключён не полностью");
    }
    const fingerprint = await readChartFingerprint.call(this.slider);
    await saveChart.call(this.slider);
    return { ...existing, fingerprint };
  }

  private async verifyPersistedCreationOptions(
    scenario: BarScenario
  ): Promise<void> {
    const {
      readChartFingerprint,
      saveChart,
      openSliderTab,
      openCreateChart,
      selectChartType,
      readCreationOptions,
      cancelCreation
    } = this.slider;
    if (!readChartFingerprint || !saveChart || !openSliderTab ||
        !openCreateChart || !selectChartType || !readCreationOptions ||
        !cancelCreation) {
      throw new Error("R7 driver для reopen creation-options подключён не полностью");
    }
    const fingerprint = await readChartFingerprint.call(this.slider);
    await saveChart.call(this.slider);
    await openSliderTab.call(this.slider);
    await openCreateChart.call(this.slider);
    await selectChartType.call(this.slider, "bar");
    const actual = await readCreationOptions.call(this.slider);
    if (JSON.stringify(actual) !== JSON.stringify(scenario.creation)) {
      throw new Error(
        "параметры создания не сохранились после повторного открытия: " +
        JSON.stringify(actual)
      );
    }
    await cancelCreation.call(this.slider);
    this.evidence.set(scenario.id, { fingerprint });
  }

  private async cancelCreation(scenario: BarScenario): Promise<void> {
    const {
      openSliderTab,
      openCreateChart,
      selectChartType,
      setCreationOptions,
      cancelCreation
    } = this.slider;
    if (!openSliderTab || !openCreateChart || !selectChartType ||
        !setCreationOptions || !cancelCreation) {
      throw new Error("R7 driver для cancel creation подключён не полностью");
    }
    await openSliderTab.call(this.slider);
    await openCreateChart.call(this.slider);
    await selectChartType.call(this.slider, "bar");
    await setCreationOptions.call(this.slider, scenario.creation);
    await cancelCreation.call(this.slider);
    this.evidence.set(scenario.id, { cancelled: true });
  }

  private async setData(
    scenario: BarScenario,
    caseName: string
  ): Promise<void> {
    await this.createBar(scenario);
    const { setData, readDataState } = this.slider;
    if (!setData || !readDataState) {
      throw new Error("R7 driver для set-data подключён не полностью");
    }
    const values = barDataForCase(caseName);
    await setData.call(this.slider, values);
    const data = await readDataState.call(this.slider);
    const expectedValues = values.map(row => [...row]);
    if (expectedValues[0]) {
      expectedValues[0][0] = null;
    }
    const expected: SliderDataState = {
      rows: expectedValues.length,
      columns: expectedValues[0]?.length ?? 0,
      values: expectedValues
    };
    if (JSON.stringify(data) !== JSON.stringify(expected)) {
      throw new Error(
        `данные bar не совпали после записи: ${JSON.stringify(data)}`
      );
    }
    this.evidence.set(scenario.id, { data });
  }

  private async editDataStructure(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { setData, readDataState } = this.slider;
    if (!setData || !readDataState) {
      throw new Error("R7 driver для data structure подключён не полностью");
    }
    const withRow = applyBarDataEdit(BAR_STRUCTURE_DATA, {
      kind: "add-row",
      index: 2,
      values: ["Прогноз", 11, 19]
    });
    const withoutRow = applyBarDataEdit(withRow, {
      kind: "delete-row",
      index: 2
    });
    const withColumn = applyBarDataEdit(withoutRow, {
      kind: "add-column",
      index: 2,
      values: ["C", 30, 28]
    });
    const withoutColumn = applyBarDataEdit(withColumn, {
      kind: "delete-column",
      index: 2
    });
    for (const values of [
      BAR_STRUCTURE_DATA,
      withRow,
      withoutRow,
      withColumn,
      withoutColumn
    ]) {
      await setData.call(this.slider, values);
    }
    const data = await readDataState.call(this.slider);
    this.assertData(data, BAR_STRUCTURE_DATA);
    this.evidence.set(scenario.id, { data });
  }

  private async transposeData(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { setData, transposeData, readDataState } = this.slider;
    if (!setData || !transposeData || !readDataState) {
      throw new Error("R7 driver для transpose-data подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    await transposeData.call(this.slider, BAR_STRUCTURE_DATA);
    const expected = transposeBarData(BAR_STRUCTURE_DATA);
    const data = await readDataState.call(this.slider);
    this.assertData(data, expected);
    this.evidence.set(scenario.id, { data });
  }

  private async transposeChart(scenario: BarScenario): Promise<void> {
    if (!this.initialized.has(scenario.id)) {
      throw new Error("transpose-chart требует созданную диаграмму");
    }
    const { transposeChart, readDataState } = this.slider;
    if (!transposeChart || !readDataState) {
      throw new Error("R7 driver для transpose-chart подключён не полностью");
    }
    const expected = transposeBarData(BAR_STRUCTURE_DATA);
    await transposeChart.call(this.slider, expected);
    const data = await readDataState.call(this.slider);
    this.assertData(data, expected);
    this.evidence.set(scenario.id, { data });
  }

  private async toggleTotalRow(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { setData, setTotalRow, readDataState } = this.slider;
    if (!setData || !setTotalRow || !readDataState) {
      throw new Error("R7 driver для итоговой строки подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    await setTotalRow.call(this.slider, true);
    await setTotalRow.call(this.slider, false);
    const data = await readDataState.call(this.slider);
    this.assertData(data, BAR_STRUCTURE_DATA);
    this.evidence.set(scenario.id, { data, totalRowToggled: true });
  }

  private async changeChartType(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { setData, changeChartType, readDataState } = this.slider;
    if (!setData || !changeChartType || !readDataState) {
      throw new Error("R7 driver для смены типа подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    for (const chartType of ["line", "bar"] as const) {
      await changeChartType.call(this.slider, chartType);
      const data = await readDataState.call(this.slider);
      this.assertData(data, BAR_STRUCTURE_DATA);
    }
    const data = await readDataState.call(this.slider);
    this.evidence.set(scenario.id, {
      data,
      chartTypesChecked: ["line", "bar"]
    });
  }

  private async setEditorThemes(scenario: BarScenario): Promise<void> {
    if (!this.initialized.has(scenario.id)) {
      throw new Error("set-editor-theme требует созданную диаграмму");
    }
    const { setEditorTheme } = this.slider;
    if (!setEditorTheme) {
      throw new Error("R7 driver для тем редактора подключён не полностью");
    }
    const themes: SliderEditorTheme[] = ["light", "dark"];
    for (const theme of themes) {
      const state = await setEditorTheme.call(this.slider, theme);
      if (state.type !== theme || !state.color) {
        throw new Error(
          `тема редактора ${theme} не подтверждена: ${JSON.stringify(state)}`
        );
      }
    }
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      editorThemesChecked: themes
    });
  }

  private async setFillVariants(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      setBarFillThemeColor,
      setBarFillCustomColor,
      setBarFillTransparency,
      setBarFillGradientAngle,
      setBarFillPattern
    } = this.slider;
    if (!setData || !readDataState || !setBarFillThemeColor ||
        !setBarFillCustomColor || !setBarFillTransparency ||
        !setBarFillGradientAngle || !setBarFillPattern) {
      throw new Error("R7 driver для вариантов заливки подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    await setBarFillThemeColor.call(this.slider);
    await setBarFillCustomColor.call(this.slider, "#2F80ED");
    await setBarFillTransparency.call(this.slider, 35);
    await setBarFillGradientAngle.call(this.slider, 135);
    await setBarFillPattern.call(this.slider, 1);
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "изменения вариантов заливки"
    );
    this.evidence.set(scenario.id, {
      data,
      fillVariantsChecked: [
        "theme",
        "custom",
        "transparency",
        "gradient",
        "pattern"
      ]
    });
  }

  private async setBorderVariants(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      setBarBorderStyle,
      setBarBorderCustomColor
    } = this.slider;
    if (!setData || !readDataState || !setBarBorderStyle ||
        !setBarBorderCustomColor) {
      throw new Error("R7 driver для вариантов обводки подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    for (let index = 1; index < 33; index += 1) {
      await setBarBorderStyle.call(this.slider, index);
    }
    await setBarBorderStyle.call(this.slider, 0);
    await setBarBorderStyle.call(this.slider, 3);
    await setBarBorderCustomColor.call(this.slider, "#2F80ED");
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "изменения вариантов обводки"
    );
    this.evidence.set(scenario.id, {
      data,
      borderVariantsChecked: 33,
      borderColorChecked: "#2F80ED"
    });
  }

  private async setShadowVariants(scenario: BarScenario): Promise<void> {
    const { setBarShadowType } = this.slider;
    if (!setBarShadowType) {
      throw new Error("R7 driver для вариантов тени подключён не полностью");
    }
    const types = ["soft", "regular", "retro", "glow", "none"];
    for (const index of [1, 2, 3, 4, 0, 2]) {
      await setBarShadowType.call(this.slider, index);
    }
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      shadowTypesChecked: types
    });
  }

  private async setBarWidths(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { setData, setBarWidth } = this.slider;
    if (!setData || !setBarWidth) {
      throw new Error("R7 driver для ширины столбцов подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const values = [0.1, 1, 0.65];
    for (const value of values) await setBarWidth.call(this.slider, value);
    this.evidence.set(scenario.id, { barWidthsChecked: values });
  }

  private async setCategoryWidths(scenario: BarScenario): Promise<void> {
    const { isBarCategoryWidthAvailable, setBarCategoryWidth } = this.slider;
    if (!isBarCategoryWidthAvailable) {
      throw new Error("R7 driver доступности ширины категорий не подключён");
    }
    const available = await isBarCategoryWidthAvailable.call(this.slider);
    if (!available) {
      this.evidence.set(scenario.id, {
        ...this.evidence.get(scenario.id),
        categoryWidthAvailable: false
      });
      return;
    }
    if (!setBarCategoryWidth) {
      throw new Error("R7 driver для ширины категорий подключён не полностью");
    }
    const values = [0.1, 1, 0.75];
    for (const value of values) {
      await setBarCategoryWidth.call(this.slider, value);
    }
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      categoryWidthAvailable: true,
      categoryWidthsChecked: values
    });
  }

  private async setRoundedValues(scenario: BarScenario): Promise<void> {
    const { setBarRounded } = this.slider;
    if (!setBarRounded) {
      throw new Error("R7 driver для скругления подключён не полностью");
    }
    const values = [0, 50, 100, 25];
    for (const value of values) await setBarRounded.call(this.slider, value);
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      roundedValuesChecked: values
    });
  }

  private async setSortVariants(scenario: BarScenario): Promise<void> {
    const { setBarSortVariant, readDataState } = this.slider;
    if (!setBarSortVariant || !readDataState) {
      throw new Error("R7 driver для сортировки подключён не полностью");
    }
    for (const index of [1, 2, 3, 0]) {
      await setBarSortVariant.call(this.slider, index);
    }
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "сортировки сегментов"
    );
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      data,
      sortVariantsChecked: ["desc", "asc", "reverse", "none"]
    });
  }

  private async setLabelVisibility(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      toggleBarContextOption
    } = this.slider;
    if (!setData || !readDataState || !toggleBarContextOption) {
      throw new Error(
        "R7 driver для видимости подписей подключён не полностью"
      );
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    for (const option of ["segment-label", "total-label"] as const) {
      await toggleBarContextOption.call(this.slider, option);
      await toggleBarContextOption.call(this.slider, option);
    }
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "переключения видимости подписей"
    );
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      data,
      segmentLabelVisibilityChecked: true,
      totalLabelVisibilityChecked: true
    });
  }

  private async setLabelTypography(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      setBarLabelTypography,
      setBarLabelType
    } = this.slider;
    if (!setData || !readDataState || !setBarLabelTypography ||
        !setBarLabelType) {
      throw new Error(
        "R7 driver типографики подписей подключён не полностью"
      );
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const sizes = [
      2, 4, 6, 8, 9, 10, 11, 12, 14, 16,
      18, 20, 22, 24, 26, 28, 36, 48, 100
    ];
    const typography = await setBarLabelTypography.call(
      this.slider,
      [...sizes, 14]
    );
    if (JSON.stringify(typography.sizes) !==
        JSON.stringify([...sizes, 14]) ||
        typography.family !== "Arial" ||
        JSON.stringify(typography.styles) !==
          JSON.stringify([1, 2, 3, 0, 3]) ||
        typography.types.length !== 0) {
      throw new Error(
        `типографика подписи применилась не полностью: ${
          JSON.stringify(typography)
        }`
      );
    }
    const types = [0, 1, 0, 2, 0, 3, 0, 2];
    for (const type of types) {
      await setBarLabelType.call(this.slider, type);
    }
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "изменения типографики и типа подписей"
    );
    this.evidence.set(scenario.id, {
      data,
      labelFontSizesChecked: sizes,
      labelFontFamilyChecked: "Arial",
      labelFontStylesChecked: [
        "normal", "bold", "italic", "bold-italic"
      ],
      labelTypesChecked: [
        "absolute", "percent", "absolute-percent", "percent-absolute"
      ]
    });
  }

  private async setLabelFormats(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { setData, readDataState, setBarLabelFormats } = this.slider;
    if (!setData || !readDataState || !setBarLabelFormats) {
      throw new Error(
        "R7 driver числовых форматов подписей подключён не полностью"
      );
    }
    const negativeData = BAR_STRUCTURE_DATA.map((row, rowIndex) =>
      row.map((value, columnIndex) =>
        rowIndex > 0 && columnIndex === 2 && typeof value === "number"
          ? -value
          : value
      )
    );
    await setData.call(this.slider, negativeData);
    const state = await setBarLabelFormats.call(this.slider);
    const expected = {
      formats: ["general", "number", "currency", "percent"],
      accuracies: [0, 1, 2, 3, 4],
      multipliers: [
        1e6, 1e4, 1e3, 1e2, 1, 1e-1, 1e-2,
        1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-9, 1e-12
      ],
      negativeStyles: ["parentheses", "auto"]
    };
    if (JSON.stringify(state) !== JSON.stringify(expected)) {
      throw new Error(
        `числовые форматы подписи применились не полностью: ${
          JSON.stringify(state)
        }`
      );
    }
    const data = await this.waitForData(
      readDataState,
      negativeData,
      "числовых форматов подписей"
    );
    this.evidence.set(scenario.id, {
      data,
      labelFormatsChecked: state.formats,
      labelAccuraciesChecked: state.accuracies,
      labelMultipliersChecked: state.multipliers,
      labelNegativeStylesChecked: state.negativeStyles
    });
  }

  private async setLabelTemplate(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      setBarLabelTemplateSettings
    } = this.slider;
    if (!setData || !readDataState || !setBarLabelTemplateSettings) {
      throw new Error(
        "R7 driver шаблонов подписей подключён не полностью"
      );
    }
    const singleLabelData: SliderDataValue[][] = [
      [null, "A"],
      ["Факт", 12]
    ];
    await setData.call(this.slider, singleLabelData);
    const state = await setBarLabelTemplateSettings.call(this.slider);
    const expected = {
      templateBefore: "AUTO ",
      templateAfter: " ед.",
      templateReset: true,
      separators: [
        "1234.5", "1 234.5", "1234,5",
        "1 234,5", "1,234.5", "1.234,5"
      ],
      postfixes: [" ед.", "", " ед."]
    };
    if (JSON.stringify(state) !== JSON.stringify(expected)) {
      throw new Error(
        `настройки шаблона подписи применились не полностью: ${
          JSON.stringify(state)
        }`
      );
    }
    const data = await this.waitForData(
      readDataState,
      singleLabelData,
      "шаблона подписей"
    );
    this.evidence.set(scenario.id, {
      data,
      labelTemplateBeforeChecked: state.templateBefore,
      labelTemplateAfterChecked: state.templateAfter,
      labelTemplateResetChecked: state.templateReset,
      labelSeparatorsChecked: state.separators,
      labelPostfixesChecked: state.postfixes
    });
  }

  private async setLabelLayout(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      setBarLabelLayoutSettings
    } = this.slider;
    if (!setData || !readDataState || !setBarLabelLayoutSettings) {
      throw new Error(
        "R7 driver компоновки подписей подключён не полностью"
      );
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const state = await setBarLabelLayoutSettings.call(this.slider);
    const expected: BarLabelLayoutState = {
      backgroundVisibility: [false, true],
      backgroundColor: "#2F80ED",
      positionMoved: true,
      positionReset: true,
      segmentVisibility: [false, true],
      totalVisibility: [false, true]
    };
    if (JSON.stringify(state) !== JSON.stringify(expected)) {
      throw new Error(
        `компоновка подписей применилась не полностью: ${
          JSON.stringify(state)
        }`
      );
    }
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "компоновки подписей"
    );
    this.evidence.set(scenario.id, {
      data,
      labelBackgroundVisibilityChecked: state.backgroundVisibility,
      labelBackgroundColorChecked: state.backgroundColor,
      labelPositionMovedChecked: state.positionMoved,
      labelPositionResetChecked: state.positionReset,
      labelSegmentVisibilityChecked: state.segmentVisibility,
      labelTotalVisibilityChecked: state.totalVisibility
    });
  }

  private async setLegendItemVisibility(
    scenario: BarScenario
  ): Promise<void> {
    if (!this.initialized.has(scenario.id)) {
      throw new Error("set-legend требует созданную диаграмму");
    }
    const { toggleBarContextOption } = this.slider;
    if (!toggleBarContextOption) {
      throw new Error(
        "R7 driver для видимости элемента легенды подключён не полностью"
      );
    }
    await toggleBarContextOption.call(this.slider, "legend-item");
    await toggleBarContextOption.call(this.slider, "legend-item");
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      legendItemVisibilityChecked: true
    });
  }

  private async setLegendSettings(
    scenario: BarScenario,
    caseName: string
  ): Promise<void> {
    await this.createBar(scenario);
    const { setData, readDataState, setBarLegendSettings } = this.slider;
    if (!setData || !readDataState || !setBarLegendSettings) {
      throw new Error("R7 driver легенды подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const state = await setBarLegendSettings.call(
      this.slider,
      caseName as BarLegendState["caseName"]
    );
    if (!Object.values(state.checks).every(value =>
      value !== false && value !== undefined && value !== null
    )) {
      throw new Error(
        `настройки легенды применились не полностью: ${JSON.stringify(state)}`
      );
    }
    const data = await this.waitForData(
      readDataState, BAR_STRUCTURE_DATA, `легенды ${caseName}`
    );
    this.evidence.set(scenario.id, {
      data,
      legendSettingsChecked: state
    });
  }

  private async setAnnotationSettings(
    scenario: BarScenario,
    caseName: string
  ): Promise<void> {
    if (!this.initialized.has(scenario.id)) await this.createBar(scenario);
    const { setData, readDataState, setBarAnnotationSettings } = this.slider;
    if (!setData || !readDataState || !setBarAnnotationSettings) {
      throw new Error("R7 driver аннотаций подключён не полностью");
    }
    if (!this.evidence.get(scenario.id)?.data) {
      await setData.call(this.slider, BAR_STRUCTURE_DATA);
    }
    const state = await setBarAnnotationSettings.call(
      this.slider, caseName as BarAnnotationState["caseName"]
    );
    if (!Object.values(state.checks).every(Boolean)) {
      throw new Error(`аннотации применились не полностью: ${JSON.stringify(state)}`);
    }
    if (caseName === "menu-key" && state.change) {
      this.history.set(scenario.id, {
        beforeFingerprint: state.change.beforeFingerprint,
        afterFingerprint: state.change.afterFingerprint,
        undoneFingerprint: ""
      });
    }
    const data = await this.waitForData(readDataState, BAR_STRUCTURE_DATA,
      `аннотаций ${caseName}`);
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id), data, annotationSettingsChecked: state
    });
  }

  private async setDataLinkSettings(
    scenario: BarScenario,
    caseName: string
  ): Promise<void> {
    await this.createBar(scenario);
    const { setData, readDataState, setBarDataLinkSettings } = this.slider;
    if (!setData || !readDataState || !setBarDataLinkSettings) {
      throw new Error("R7 driver data links подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const state = await setBarDataLinkSettings.call(
      this.slider, caseName as BarDataLinkState["caseName"]
    );
    if (!Object.values(state.checks).every(Boolean)) {
      throw new Error(`data links применились не полностью: ${JSON.stringify(state)}`);
    }
    const data = await this.waitForData(readDataState, BAR_STRUCTURE_DATA,
      `data links ${caseName}`);
    this.evidence.set(scenario.id, { data, dataLinkSettingsChecked: state });
  }

  private async assertWatermark(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const { readBarWatermarkState } = this.slider;
    if (!readBarWatermarkState) throw new Error("R7 watermark oracle не подключён");
    const state = await readBarWatermarkState.call(this.slider);
    const enterprise = ["BUSINESS", "ENTERPRISE"].includes(state.license);
    if (state.exportWithWatermark === enterprise || !state.watermarkConfigured) {
      throw new Error(`watermark не соответствует роли: ${JSON.stringify(state)}`);
    }
    this.evidence.set(scenario.id, { watermarkChecked: state });
  }

  private async setAxisSettings(
    scenario: BarScenario,
    caseName: string
  ): Promise<void> {
    await this.createBar(scenario);
    const { setData, readDataState, setBarAxisSettings } = this.slider;
    if (!setData || !readDataState || !setBarAxisSettings) {
      throw new Error("R7 driver настроек осей подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const state = await setBarAxisSettings.call(
      this.slider,
      caseName as BarAxisState["caseName"]
    );
    if (!Object.values(state.checks).every(value =>
      value !== false && value !== undefined && value !== null
    )) {
      throw new Error(
        `настройки осей применились не полностью: ${JSON.stringify(state)}`
      );
    }
    const data = await this.waitForData(
      readDataState, BAR_STRUCTURE_DATA, `настроек осей ${caseName}`
    );
    this.evidence.set(scenario.id, { data, axisSettingsChecked: state });
  }

  private async undoMeaningfulChange(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      setBarFillThemeColor,
      undoVisualChange
    } = this.slider;
    if (!setData || !readDataState || !setBarFillThemeColor ||
        !undoVisualChange) {
      throw new Error("R7 driver для undo подключён не полностью");
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    const {
      beforeFingerprint,
      afterFingerprint
    } = await setBarFillThemeColor.call(this.slider);
    const undoneFingerprint = await undoVisualChange.call(
      this.slider,
      afterFingerprint
    );
    await this.waitForData(readDataState, BAR_STRUCTURE_DATA, "undo");
    this.history.set(scenario.id, {
      beforeFingerprint,
      afterFingerprint,
      undoneFingerprint
    });
    this.evidence.set(scenario.id, { historyChecked: true });
  }

  private async undoAnnotationDelete(scenario: BarScenario): Promise<void> {
    const fingerprints = this.history.get(scenario.id);
    const { undoVisualChange } = this.slider;
    if (!fingerprints || !undoVisualChange) {
      throw new Error("undo удаления требует выполненное удаление аннотации");
    }
    const undoneFingerprint = await undoVisualChange.call(
      this.slider, fingerprints.afterFingerprint
    );
    this.history.set(scenario.id, { ...fingerprints, undoneFingerprint });
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id), historyChecked: true
    });
  }

  private async redoMeaningfulChange(scenario: BarScenario): Promise<void> {
    const fingerprints = this.history.get(scenario.id);
    const { redo, readDataState } = this.slider;
    if (!fingerprints || !redo || !readDataState) {
      throw new Error("redo требует выполненный undo и подключённый driver");
    }
    await redo.call(
      this.slider,
      fingerprints.afterFingerprint
    );
    this.history.set(scenario.id, {
      ...fingerprints,
      afterFingerprint: fingerprints.afterFingerprint
    });
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "redo"
    );
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      data,
      fillChanged: true
    });
  }

  private async saveModel(): Promise<void> {
    const { saveChart } = this.slider;
    if (!saveChart) {
      throw new Error("R7 driver для сохранения модели не подключён");
    }
    await saveChart.call(this.slider);
  }

  private async reopenModel(scenario: BarScenario): Promise<void> {
    const {
      openExistingChart,
      readDataState
    } = this.slider;
    if (!openExistingChart || !readDataState) {
      throw new Error("R7 driver для повторного открытия модели не подключён");
    }
    await openExistingChart.call(this.slider);
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "reopen"
    );
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      data,
      modelReopened: true
    });
  }

  private async closeWithoutSave(scenario: BarScenario): Promise<void> {
    await this.createBar(scenario);
    const {
      setData,
      readDataState,
      saveChart,
      openExistingChart,
      closeWithoutSave,
      readCurrentOleModelFingerprint,
      setBarFillThemeColor
    } = this.slider;
    if (!setData || !readDataState || !saveChart || !openExistingChart ||
        !closeWithoutSave || !readCurrentOleModelFingerprint ||
        !setBarFillThemeColor) {
      throw new Error(
        "R7 driver для закрытия без сохранения подключён не полностью"
      );
    }
    await setData.call(this.slider, BAR_STRUCTURE_DATA);
    await saveChart.call(this.slider);
    const savedModel = await readCurrentOleModelFingerprint.call(this.slider);
    await openExistingChart.call(this.slider);
    const visualChange = await setBarFillThemeColor.call(this.slider);
    if (visualChange.afterFingerprint === visualChange.beforeFingerprint) {
      throw new Error("тестовое изменение перед закрытием не применилось");
    }
    await closeWithoutSave.call(this.slider);
    const reopenedModel =
      await readCurrentOleModelFingerprint.call(this.slider);
    if (reopenedModel !== savedModel) {
      throw new Error("несохранённое визуальное изменение попало в OLE");
    }
    await openExistingChart.call(this.slider);
    const data = await this.waitForData(
      readDataState,
      BAR_STRUCTURE_DATA,
      "закрытия без сохранения"
    );
    this.evidence.set(scenario.id, {
      data,
      closeWithoutSaveChecked: true
    });
  }

  private async editExisting(scenario: BarScenario): Promise<void> {
    const {
      setData,
      readDataState,
      readChartFingerprint,
      saveChart,
      openExistingChart
    } = this.slider;
    if (!setData || !readDataState || !readChartFingerprint || !saveChart ||
        !openExistingChart) {
      throw new Error(
        "R7 driver для изменения существующей диаграммы подключён не полностью"
      );
    }
    const beforeThumbnail = await readChartFingerprint.call(this.slider);
    const edited = BAR_STRUCTURE_DATA.map(row => [...row]);
    edited[1]![1] = 15;
    edited[1]![2] = 25;
    edited[2]![1] = 17;
    edited[2]![2] = 23;
    await setData.call(this.slider, edited);
    await saveChart.call(this.slider);
    await openExistingChart.call(this.slider);
    const data = await this.waitForData(
      readDataState,
      edited,
      "изменения существующей диаграммы"
    );
    const afterThumbnail = await readChartFingerprint.call(this.slider);
    this.evidence.set(scenario.id, {
      ...this.evidence.get(scenario.id),
      data,
      existingChartEdited: true,
      thumbnailChanged: beforeThumbnail !== afterThumbnail
    });
  }

  private assertThumbnailChanged(scenario: BarScenario): void {
    if (!this.evidence.get(scenario.id)?.thumbnailChanged) {
      throw new Error("превью OLE не изменилось после редактирования bar");
    }
  }

  private assertData(
    actual: SliderDataState,
    values: SliderDataValue[][]
  ): void {
    const expected: SliderDataState = {
      rows: values.length,
      columns: values[0]?.length ?? 0,
      values
    };
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        `данные bar не совпали: ${JSON.stringify(actual)}`
      );
    }
  }

  private async waitForData(
    readDataState: () => Promise<SliderDataState>,
    values: SliderDataValue[][],
    operation: string
  ): Promise<SliderDataState> {
    const deadline = Date.now() + 3_000;
    let actual = await readDataState.call(this.slider);
    while (!this.dataMatches(actual, values) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
      actual = await readDataState.call(this.slider);
    }
    if (!this.dataMatches(actual, values)) {
      throw new Error(
        `данные bar не совпали после ${operation}: ${JSON.stringify(actual)}`
      );
    }
    return actual;
  }

  private dataMatches(
    actual: SliderDataState,
    values: SliderDataValue[][]
  ): boolean {
    return JSON.stringify(actual) === JSON.stringify({
      rows: values.length,
      columns: values[0]?.length ?? 0,
      values
    });
  }
}
