import { expect, test } from "@playwright/test";

import { R7BarRegressionExecutor } from "../../../../../src/r7/slider/r7-bar-regression-executor.js";
import type {
  SliderDataState,
  SliderDataValue
} from "../../../../../src/r7/slider/slider-diagram-driver.js";
import { BAR_SCENARIOS } from "../../../../../src/scenarios/bar/bar-catalog.js";

test("использует первый пустой слайд, затем добавляет новый для следующего кейса", async () => {
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => {
      events.push("add-slide");
      return 2;
    }
  };
  const executor = new R7BarRegressionExecutor(slider);

  await expect(executor.prepareScenario(BAR_SCENARIOS[0]!)).resolves.toBe(1);
  await expect(executor.prepareScenario(BAR_SCENARIOS[1]!)).resolves.toBe(2);
  expect(events).toEqual(["add-slide"]);
});

test("создаёт bar по параметрам creation-сценария и сохраняет evidence", async () => {
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => 2,
    openSliderTab: async () => { events.push("tab"); },
    openCreateChart: async () => { events.push("create-dialog"); },
    selectChartType: async () => { events.push("select-bar"); },
    setCreationOptions: async () => { events.push("options"); },
    createChart: async () => { events.push("create"); },
    readChartFingerprint: async () => "sha-bar",
    saveChart: async () => { events.push("save-chart"); }
  };
  const executor = new R7BarRegressionExecutor(slider);
  const scenario = BAR_SCENARIOS[0]!;
  const action = scenario.actions[0]!;

  expect(executor.supports(action)).toBe(true);
  await executor.execute(scenario, action);
  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    fingerprint: "sha-bar"
  });

  expect(events).toEqual([
    "tab",
    "create-dialog",
    "select-bar",
    "options",
    "create",
    "save-chart"
  ]);
});

test("объявляет базовую легенду desktop-поддержанной", () => {
  const executor = new R7BarRegressionExecutor({
    addBlankSlide: async () => 2
  });
  const unsupported = BAR_SCENARIOS.find(
    scenario => scenario.id === "bar.legend.basic"
  )!.actions[0]!;

  expect(executor.supports(unsupported)).toBe(true);
});

for (const scenarioId of [
  "bar.legend.basic",
  "bar.legend.external",
  "bar.legend.data-table"
]) {
  test(`выполняет и фиксирует настройки легенды ${scenarioId}`, async () => {
    const scenario = BAR_SCENARIOS.find(item => item.id === scenarioId)!;
    const caseName = scenario.actions[0]!.case as
      "basic" | "external" | "all-options";
    const data = {
      rows: 3,
      columns: 3,
      values: [
        [null, "A", "B"],
        ["План", 10, 20],
        ["Факт", 12, 18]
      ]
    };
    const legendState = { caseName, checks: { applied: true }, model: {} };
    const slider = {
      addBlankSlide: async () => 25,
      openSliderTab: async () => undefined,
      openCreateChart: async () => undefined,
      selectChartType: async () => undefined,
      setCreationOptions: async () => undefined,
      createChart: async () => undefined,
      setData: async () => undefined,
      readDataState: async () => data,
      setBarLegendSettings: async () => legendState,
      readChartFingerprint: async () => "legend-final",
      saveChart: async () => undefined
    };
    const executor = new R7BarRegressionExecutor(slider);

    expect(executor.supports(scenario.actions[0]!)).toBe(true);
    await executor.execute(scenario, scenario.actions[0]!);
    await expect(executor.captureEvidence(scenario)).resolves.toEqual({
      data,
      legendSettingsChecked: legendState,
      fingerprint: "legend-final"
    });
  });
}

for (const scenarioId of [
  "bar.annotations.arrows-lines",
  "bar.annotations.break-gap-connector"
]) {
  test(`выполняет и фиксирует аннотации ${scenarioId}`, async () => {
    const scenario = BAR_SCENARIOS.find(item => item.id === scenarioId)!;
    const caseName = scenario.actions[0]!.case as
      "arrows-lines" | "break-gap-connector";
    const data = { rows: 3, columns: 3, values: [
      [null, "A", "B"], ["План", 10, 20], ["Факт", 12, 18]
    ] };
    const annotationState = { caseName, checks: { applied: true }, model: {} };
    const slider = {
      addBlankSlide: async () => 28,
      openSliderTab: async () => undefined,
      openCreateChart: async () => undefined,
      selectChartType: async () => undefined,
      setCreationOptions: async () => undefined,
      createChart: async () => undefined,
      setData: async () => undefined,
      readDataState: async () => data,
      setBarAnnotationSettings: async () => annotationState,
      readChartFingerprint: async () => "annotation-final",
      saveChart: async () => undefined
    };
    const executor = new R7BarRegressionExecutor(slider);
    await executor.execute(scenario, scenario.actions[0]!);
    await expect(executor.captureEvidence(scenario)).resolves.toMatchObject({
      data, annotationSettingsChecked: annotationState
    });
  });
}

for (const scenarioId of [
  "bar.axes.visibility",
  "bar.axes.style-range",
  "bar.axes.labels-sort",
  "bar.axes.grid"
]) {
  test(`выполняет и фиксирует настройки осей ${scenarioId}`, async () => {
    const scenario = BAR_SCENARIOS.find(item => item.id === scenarioId)!;
    const caseName = scenario.actions[0]!.case as
      "visibility-position" | "style-range" |
      "labels-sort" | "horizontal-vertical";
    const data = {
      rows: 3,
      columns: 3,
      values: [
        [null, "A", "B"],
        ["План", 10, 20],
        ["Факт", 12, 18]
      ]
    };
    const axisState = {
      caseName,
      indexAxis: "x",
      valueAxis: "y",
      checks: { applied: true },
      model: {}
    };
    const slider = {
      addBlankSlide: async () => 21,
      openSliderTab: async () => undefined,
      openCreateChart: async () => undefined,
      selectChartType: async () => undefined,
      setCreationOptions: async () => undefined,
      createChart: async () => undefined,
      setData: async () => undefined,
      readDataState: async () => data,
      setBarAxisSettings: async () => axisState,
      readChartFingerprint: async () => "axis-final",
      saveChart: async () => undefined
    };
    const executor = new R7BarRegressionExecutor(slider);

    expect(executor.supports(scenario.actions[0]!)).toBe(true);
    await executor.execute(scenario, scenario.actions[0]!);
    await expect(executor.captureEvidence(scenario)).resolves.toEqual({
      data,
      axisSettingsChecked: axisState,
      fingerprint: "axis-final"
    });
  });
}

test("переключает подписи и элемент легенды с восстановлением видимости", async () => {
  const scenario = BAR_SCENARIOS.find(
    item => item.id === "bar.columns.visibility"
  )!;
  const events: string[] = [];
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const slider = {
    addBlankSlide: async () => 16,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    readDataState: async () => data,
    toggleBarContextOption: async (option: string) => {
      events.push(option);
      return {
        beforeFingerprint: `${option}-before`,
        afterFingerprint: `${option}-after`
      };
    },
    readChartFingerprint: async () => "visibility-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    segmentLabelVisibilityChecked: true,
    totalLabelVisibilityChecked: true,
    legendItemVisibilityChecked: true,
    fingerprint: "visibility-final"
  });
  expect(events).toEqual([
    "seed",
    "segment-label", "segment-label",
    "total-label", "total-label",
    "legend-item", "legend-item",
    "save"
  ]);
});

test("проверяет размеры, семейство, начертания и типы подписей", async () => {
  const scenario = BAR_SCENARIOS.find(
    item => item.id === "bar.labels.typography"
  )!;
  const events: string[] = [];
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const change = async (event: string) => {
    events.push(event);
    return {
      beforeFingerprint: `${event}-before`,
      afterFingerprint: `${event}-after`
    };
  };
  const slider = {
    addBlankSlide: async () => 17,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    readDataState: async () => data,
    setBarLabelFontSize: async (value: number) =>
      change(`size:${value}`),
    setBarLabelFontSizes: async (values: number[]) => {
      events.push(`sizes:${values.join(",")}`);
      return values;
    },
    setBarLabelTypography: async (values: number[]) => {
      events.push(`typography:${values.join(",")}`);
      return {
        sizes: values,
        family: "Arial",
        styles: [1, 2, 3, 0, 3],
        types: []
      };
    },
    setBarLabelFontFamily: async (value: string) =>
      change(`family:${value}`),
    setBarLabelFontStyle: async (value: number) =>
      change(`style:${value}`),
    setBarLabelType: async (value: number) =>
      change(`type:${value}`),
    readChartFingerprint: async () => "typography-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    labelFontSizesChecked: [
      2, 4, 6, 8, 9, 10, 11, 12, 14, 16,
      18, 20, 22, 24, 26, 28, 36, 48, 100
    ],
    labelFontFamilyChecked: "Arial",
    labelFontStylesChecked: [
      "normal", "bold", "italic", "bold-italic"
    ],
    labelTypesChecked: [
      "absolute", "percent", "absolute-percent", "percent-absolute"
    ],
    fingerprint: "typography-final"
  });
  expect(events).toEqual([
    "seed",
    "typography:2,4,6,8,9,10,11,12,14,16,18,20,22,24,26,28,36,48,100,14",
    "type:0", "type:1",
    "type:0", "type:2",
    "type:0", "type:3",
    "type:0", "type:2",
    "save"
  ]);
});

test("проверяет числовые форматы, точность, масштаб и отрицательные значения", async () => {
  const scenario = BAR_SCENARIOS.find(
    item => item.id === "bar.labels.formats"
  )!;
  const events: string[] = [];
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, -20],
      ["Факт", 12, -18]
    ]
  };
  const formats = {
    formats: ["general", "number", "currency", "percent"],
    accuracies: [0, 1, 2, 3, 4],
    multipliers: [
      1e6, 1e4, 1e3, 1e2, 1, 1e-1, 1e-2,
      1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-9, 1e-12
    ],
    negativeStyles: ["parentheses", "auto"]
  };
  const slider = {
    addBlankSlide: async () => 18,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed-negative"); },
    readDataState: async () => data,
    setBarLabelFormats: async () => {
      events.push("formats");
      return formats;
    },
    readChartFingerprint: async () => "formats-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    labelFormatsChecked: formats.formats,
    labelAccuraciesChecked: formats.accuracies,
    labelMultipliersChecked: formats.multipliers,
    labelNegativeStylesChecked: formats.negativeStyles,
    fingerprint: "formats-final"
  });
  expect(events).toEqual(["seed-negative", "formats", "save"]);
});

test("проверяет шаблон, разделители, постфикс и сброс шаблона", async () => {
  const scenario = BAR_SCENARIOS.find(
    item => item.id === "bar.labels.template"
  )!;
  const events: string[] = [];
  const data = {
    rows: 2,
    columns: 2,
    values: [
      [null, "A"],
      ["Факт", 12]
    ]
  };
  const state = {
    templateBefore: "AUTO ",
    templateAfter: " ед.",
    templateReset: true,
    separators: [
      "1234.5", "1 234.5", "1234,5",
      "1 234,5", "1,234.5", "1.234,5"
    ],
    postfixes: [" ед.", "", " ед."]
  };
  const slider = {
    addBlankSlide: async () => 19,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async (values: unknown) => {
      expect(values).toEqual([
        [null, "A"],
        ["Факт", 12]
      ]);
      events.push("seed");
    },
    readDataState: async () => data,
    setBarLabelTemplateSettings: async () => {
      events.push("template-settings");
      return state;
    },
    readChartFingerprint: async () => "template-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    labelTemplateBeforeChecked: "AUTO ",
    labelTemplateAfterChecked: " ед.",
    labelTemplateResetChecked: true,
    labelSeparatorsChecked: state.separators,
    labelPostfixesChecked: state.postfixes,
    fingerprint: "template-final"
  });
  expect(events).toEqual(["seed", "template-settings", "save"]);
});

test("проверяет подложку, позицию и видимость групп подписей", async () => {
  const scenario = BAR_SCENARIOS.find(
    item => item.id === "bar.labels.layout"
  )!;
  const events: string[] = [];
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const state = {
    backgroundVisibility: [false, true],
    backgroundColor: "#2F80ED",
    positionMoved: true,
    positionReset: true,
    segmentVisibility: [false, true],
    totalVisibility: [false, true]
  };
  const slider = {
    addBlankSlide: async () => 20,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    readDataState: async () => data,
    setBarLabelLayoutSettings: async () => {
      events.push("layout-settings");
      return state;
    },
    readChartFingerprint: async () => "layout-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    labelBackgroundVisibilityChecked: [false, true],
    labelBackgroundColorChecked: "#2F80ED",
    labelPositionMovedChecked: true,
    labelPositionResetChecked: true,
    labelSegmentVisibilityChecked: [false, true],
    labelTotalVisibilityChecked: [false, true],
    fingerprint: "layout-final"
  });
  expect(events).toEqual(["seed", "layout-settings", "save"]);
});

test("проверяет сохранение creation-options после закрытия созданной диаграммы", async () => {
  const events: string[] = [];
  const scenario = BAR_SCENARIOS[2]!;
  const slider = {
    addBlankSlide: async () => 3,
    openSliderTab: async () => { events.push("tab"); },
    openCreateChart: async () => { events.push("dialog"); },
    selectChartType: async () => { events.push("bar"); },
    setCreationOptions: async () => { events.push("set-options"); },
    createChart: async () => { events.push("create"); },
    readChartFingerprint: async () => "left-sha",
    saveChart: async () => { events.push("save"); },
    readCreationOptions: async () => scenario.creation,
    cancelCreation: async () => { events.push("cancel-dialog"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    fingerprint: "left-sha"
  });
  expect(events).toEqual([
    "tab", "dialog", "bar", "set-options", "create",
    "save", "tab", "dialog", "bar", "cancel-dialog"
  ]);
});

test("отменяет создание и возвращает negative evidence без сохранения chart", async () => {
  const events: string[] = [];
  const scenario = BAR_SCENARIOS[3]!;
  const slider = {
    addBlankSlide: async () => 4,
    openSliderTab: async () => { events.push("tab"); },
    openCreateChart: async () => { events.push("dialog"); },
    selectChartType: async () => { events.push("bar"); },
    setCreationOptions: async () => { events.push("set-options"); },
    cancelCreation: async () => { events.push("cancel"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    cancelled: true
  });
  expect(events).toEqual(["tab", "dialog", "bar", "set-options", "cancel"]);
});

test("создаёт bar, применяет mixed-values и сохраняет data evidence", async () => {
  const events: string[] = [];
  const scenario = BAR_SCENARIOS[4]!;
  const state = {
    rows: 4,
    columns: 4,
    values: [
      [null, "Q1", "Q2", "Q3"],
      ["План", 10, -5, 0],
      ["Факт", 12, 8, -2],
      ["Прогноз", 11, 9, 1]
    ]
  };
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => { events.push("tab"); },
    openCreateChart: async () => { events.push("dialog"); },
    selectChartType: async () => { events.push("bar"); },
    setCreationOptions: async () => { events.push("options"); },
    createChart: async () => { events.push("create"); },
    setData: async () => { events.push("set-data"); },
    readDataState: async () => state,
    readChartFingerprint: async () => "data-sha",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data: state,
    fingerprint: "data-sha"
  });
  expect(events).toEqual([
    "tab", "dialog", "bar", "options", "create", "set-data", "save"
  ]);
});

test("выполняет add/delete строк и столбцов с возвратом к исходной структуре", async () => {
  const scenario = BAR_SCENARIOS[5]!;
  const writes: unknown[] = [];
  const base = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async (values: unknown) => { writes.push(values); },
    readDataState: async () => base,
    readChartFingerprint: async () => "structure-sha",
    saveChart: async () => undefined
  };
  const executor = new R7BarRegressionExecutor(slider);

  await executor.execute(scenario, scenario.actions[0]!);
  const evidence = await executor.captureEvidence(scenario);

  expect(writes).toHaveLength(5);
  expect(writes[0]).toEqual(base.values);
  expect(writes[4]).toEqual(base.values);
  expect(evidence).toEqual({ data: base, fingerprint: "structure-sha" });
});

test("транспонирует таблицу и затем ориентацию диаграммы без изменения данных", async () => {
  const scenario = BAR_SCENARIOS[6]!;
  const transposed = {
    rows: 3,
    columns: 3,
    values: [
      [null, "План", "Факт"],
      ["A", 10, 12],
      ["B", 20, 18]
    ]
  };
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    transposeData: async () => { events.push("transpose-data"); },
    transposeChart: async () => { events.push("transpose-chart"); },
    readDataState: async () => transposed,
    readChartFingerprint: async () => "transpose-sha",
    saveChart: async () => undefined
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data: transposed,
    fingerprint: "transpose-sha"
  });
  expect(events).toEqual(["seed", "transpose-data", "transpose-chart"]);
});

test("добавляет и удаляет итоговую строку с возвратом к исходным данным", async () => {
  const scenario = BAR_SCENARIOS[7]!;
  const base = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    setTotalRow: async (enabled: boolean) => {
      events.push(enabled ? "total-on" : "total-off");
    },
    readDataState: async () => base,
    readChartFingerprint: async () => "total-sha",
    saveChart: async () => undefined
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data: base,
    fingerprint: "total-sha",
    totalRowToggled: true
  });
  expect(events).toEqual(["seed", "total-on", "total-off"]);
});

test("меняет тип bar с возвратом и проверяет все темы редактора", async () => {
  const scenario = BAR_SCENARIOS[9]!;
  const base = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    changeChartType: async (type: string) => {
      events.push(`type-${type}`);
    },
    setEditorTheme: async (theme: "slide" | "light" | "dark") => {
      events.push(`theme-${theme}`);
      return { type: theme, color: theme };
    },
    readDataState: async () => base,
    readChartFingerprint: async () => "workflow-sha",
    saveChart: async () => undefined
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data: base,
    fingerprint: "workflow-sha",
    chartTypesChecked: ["line", "bar"],
    editorThemesChecked: ["light", "dark"]
  });
  expect(events).toEqual([
    "seed",
    "type-line",
    "type-bar",
    "theme-light",
    "theme-dark"
  ]);
});

test("проверяет undo/redo, сохраняет и повторно открывает изменённую модель", async () => {
  const scenario = BAR_SCENARIOS[10]!;
  const base = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const state = base;
  let visual = "base-sha";
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("set-base"); },
    setBarFillThemeColor: async () => {
      events.push("change-style");
      visual = "changed-sha";
      return {
        beforeFingerprint: "base-sha",
        afterFingerprint: "changed-sha"
      };
    },
    readDataState: async () => state,
    readChartFingerprint: async () => visual,
    undoVisualChange: async () => {
      events.push("undo");
      visual = "base-sha";
      return visual;
    },
    redo: async () => {
      events.push("redo");
      visual = "changed-sha";
    },
    saveChart: async () => { events.push("save"); },
    openExistingChart: async () => { events.push("reopen"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data: base,
    fingerprint: "changed-sha",
    fillChanged: true,
    historyChecked: true,
    modelReopened: true
  });
  expect(events).toEqual([
    "set-base",
    "change-style",
    "undo",
    "redo",
    "save",
    "reopen",
    "save"
  ]);
});

test("отменяет несохранённое изменение, редактирует OLE и обновляет превью", async () => {
  const scenario = BAR_SCENARIOS[11]!;
  const base = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const edited = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 15, 25],
      ["Факт", 17, 23]
    ]
  };
  let state: SliderDataState = base;
  let fingerprint = "base-preview";
  let modelFingerprint = "base-model";
  const events: string[] = [];
  const slider = {
    addBlankSlide: async () => 1,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async (values: SliderDataValue[][]) => {
      events.push("set-data");
      state = {
        rows: values.length,
        columns: values[0]?.length ?? 0,
        values
      };
    },
    readDataState: async () => state,
    readChartFingerprint: async () => fingerprint,
    readCurrentOleModelFingerprint: async () => {
      events.push("read-model");
      return modelFingerprint;
    },
    setBarFillThemeColor: async () => {
      events.push("change-style");
      const beforeFingerprint = fingerprint;
      fingerprint = "unsaved-preview";
      return {
        beforeFingerprint,
        afterFingerprint: fingerprint
      };
    },
    saveChart: async () => {
      events.push("save");
      if (state.values[1]?.[1] === 15) {
        fingerprint = "updated-preview";
        modelFingerprint = "edited-model";
      }
    },
    openExistingChart: async () => { events.push("reopen"); },
    closeWithoutSave: async () => {
      events.push("discard");
      state = base;
      fingerprint = "rerendered-base-preview";
    }
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    closeWithoutSaveChecked: true,
    data: edited,
    existingChartEdited: true,
    fingerprint: "updated-preview",
    thumbnailChanged: true
  });
  expect(events).toEqual([
    "set-data",
    "save",
    "read-model",
    "reopen",
    "change-style",
    "discard",
    "read-model",
    "reopen",
    "set-data",
    "save",
    "reopen",
    "save"
  ]);
});

test("проверяет все варианты заливки столбца bar", async () => {
  const scenario = BAR_SCENARIOS[12]!;
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const events: string[] = [];
  let fingerprintIndex = 0;
  const change = async (name: string) => {
    events.push(name);
    const beforeFingerprint = `fill-${fingerprintIndex++}`;
    return {
      beforeFingerprint,
      afterFingerprint: `fill-${fingerprintIndex}`
    };
  };
  const slider = {
    addBlankSlide: async () => 13,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    readDataState: async () => data,
    setBarFillThemeColor: async () => change("theme"),
    setBarFillCustomColor: async () => change("custom"),
    setBarFillTransparency: async () => change("transparency"),
    setBarFillGradientAngle: async () => change("gradient"),
    setBarFillPattern: async () => change("pattern"),
    readChartFingerprint: async () => "fill-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  await executor.execute(scenario, scenario.actions[0]!);

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    fillVariantsChecked: [
      "theme",
      "custom",
      "transparency",
      "gradient",
      "pattern"
    ],
    fingerprint: "fill-final"
  });
  expect(events).toEqual([
    "seed",
    "theme",
    "custom",
    "transparency",
    "gradient",
    "pattern",
    "save"
  ]);
});

test("проверяет все стили обводки, её цвет и все типы тени bar", async () => {
  const scenario = BAR_SCENARIOS[13]!;
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const events: string[] = [];
  let fingerprintIndex = 0;
  const change = async (name: string) => {
    events.push(name);
    const beforeFingerprint = `style-${fingerprintIndex++}`;
    return {
      beforeFingerprint,
      afterFingerprint: `style-${fingerprintIndex}`
    };
  };
  const slider = {
    addBlankSlide: async () => 14,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    readDataState: async () => data,
    setBarBorderStyle: async (index: number) =>
      change(`border-style:${index}`),
    setBarBorderCustomColor: async (value: string) =>
      change(`border-color:${value}`),
    setBarShadowType: async (index: number) =>
      change(`shadow:${index}`),
    readChartFingerprint: async () => "style-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  expect(executor.supports(scenario.actions[0]!)).toBe(true);
  expect(executor.supports(scenario.actions[1]!)).toBe(true);
  for (const action of scenario.actions) {
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    borderVariantsChecked: 33,
    borderColorChecked: "#2F80ED",
    shadowTypesChecked: ["soft", "regular", "retro", "glow", "none"],
    fingerprint: "style-final"
  });
  expect(events).toEqual([
    "seed",
    ...Array.from({ length: 32 }, (_, index) =>
      `border-style:${index + 1}`),
    "border-style:0",
    "border-style:3",
    "border-color:#2F80ED",
    "shadow:1",
    "shadow:2",
    "shadow:3",
    "shadow:4",
    "shadow:0",
    "shadow:2",
    "save"
  ]);
});

test("проверяет диапазоны геометрии столбцов и все варианты сортировки", async () => {
  const scenario = BAR_SCENARIOS[14]!;
  const data = {
    rows: 3,
    columns: 3,
    values: [
      [null, "A", "B"],
      ["План", 10, 20],
      ["Факт", 12, 18]
    ]
  };
  const events: string[] = [];
  const change = async (name: string) => {
    events.push(name);
    return { beforeFingerprint: `${name}:before`, afterFingerprint: `${name}:after` };
  };
  const slider = {
    addBlankSlide: async () => 15,
    openSliderTab: async () => undefined,
    openCreateChart: async () => undefined,
    selectChartType: async () => undefined,
    setCreationOptions: async () => undefined,
    createChart: async () => undefined,
    setData: async () => { events.push("seed"); },
    readDataState: async () => data,
    setBarWidth: async (value: number) => change(`bar-width:${value}`),
    isBarCategoryWidthAvailable: async () => false,
    setBarRounded: async (value: number) => change(`rounded:${value}`),
    setBarSortVariant: async (index: number) => change(`sort:${index}`),
    readChartFingerprint: async () => "geometry-final",
    saveChart: async () => { events.push("save"); }
  };
  const executor = new R7BarRegressionExecutor(slider);

  for (const action of scenario.actions) {
    expect(executor.supports(action)).toBe(true);
    await executor.execute(scenario, action);
  }

  await expect(executor.captureEvidence(scenario)).resolves.toEqual({
    data,
    barWidthsChecked: [0.1, 1, 0.65],
    categoryWidthAvailable: false,
    roundedValuesChecked: [0, 50, 100, 25],
    sortVariantsChecked: ["desc", "asc", "reverse", "none"],
    fingerprint: "geometry-final"
  });
  expect(events).toEqual([
    "seed",
    "bar-width:0.1", "bar-width:1", "bar-width:0.65",
    "rounded:0", "rounded:50", "rounded:100", "rounded:25",
    "sort:1", "sort:2", "sort:3", "sort:0",
    "save"
  ]);
});
