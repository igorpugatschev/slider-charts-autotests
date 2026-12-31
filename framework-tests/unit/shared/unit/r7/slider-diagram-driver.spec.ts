import { runInNewContext } from "node:vm";
import { expect, test } from "@playwright/test";
import { XlsxPreviewDriver } from "../../../../../src/r7/slider/xlsx-preview-driver.js";

import {
  EnterpriseActivationError,
  SliderDiagramDriver,
  type SliderCdp
} from "../../../../../src/r7/slider/slider-diagram-driver.js";

for (const [outer, inner, expected] of [
  ["Файл.pptx (Только чтение)", "Таблица", ["Только чтение"]],
  ["Файл.pptx", "Только для чтения", ["Только для чтения"]],
  ["Файл.pptx", "Таблица", []]
] as const) {
  test(`диагностика чтения учитывает шапку и iframe: ${outer} / ${inner}`, async () => {
    const cdp = new RecordingCdp();
    await new SliderDiagramDriver(cdp).readPresentationAccessState();
    const result = runInNewContext(cdp.expressions[0]!, {
      document: {
        title: "Р-7", body: {innerText: outer},
        querySelector: () => ({
          contentDocument: {title: "Файл.pptx", body: {innerText: inner}},
          contentWindow: {Asc: {editor: {canEdit: true}}}
        })
      }
    });
    expect(result.readOnlyMarkers).toEqual(expected);
    expect(result.api.canEdit).toBe(true);
  });
}

class RecordingCdp implements SliderCdp {
  expressions: string[] = [];
  results: unknown[] = [];
  clicks: Array<{ x: number; y: number; modifiers?: number }> = [];
  contextClicks: Array<{ x: number; y: number }> = [];
  moves: Array<{ x: number; y: number }> = [];
  downs: Array<{ x: number; y: number }> = [];
  ups: Array<{ x: number; y: number }> = [];
  insertedTexts: string[] = [];
  typedTexts: string[] = [];
  enterCount = 0;
  pasteCount = 0;

  async evaluate<T>(expression: string): Promise<T> {
    this.expressions.push(expression);
    return this.results.shift() as T;
  }

  async dispatchMouseClick(
    x: number,
    y: number,
    modifiers?: number
  ): Promise<void> {
    this.clicks.push({ x, y, modifiers });
  }

  async dispatchMouseContextClick(x: number, y: number): Promise<void> {
    this.contextClicks.push({ x, y });
  }

  async insertText(text: string): Promise<void> {
    this.insertedTexts.push(text);
  }

  async typeText(text: string): Promise<void> {
    this.typedTexts.push(text);
  }

  async dispatchEnter(): Promise<void> {
    this.enterCount += 1;
  }

  async dispatchPaste(): Promise<void> {
    this.pasteCount += 1;
  }

  async dispatchMouseMove(x: number, y: number): Promise<void> {
    this.moves.push({ x, y });
  }

  async dispatchMouseDown(x: number, y: number): Promise<void> {
    this.downs.push({ x, y });
  }

  async dispatchMouseUp(x: number, y: number): Promise<void> {
    this.ups.push({ x, y });
  }
}

test("открывает вкладку через frameEditor и проверяет active state", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openSliderTab();

  expect(cdp.expressions.join("\n")).toContain("frameEditor");
  expect(cdp.expressions.join("\n")).toContain("toolbar-slider-diagram");
});

for (const caseName of [
  "visibility-position",
  "style-range",
  "labels-sort",
  "horizontal-vertical"
] as const) {
  test(`применяет runtime-настройки осей ${caseName}`, async () => {
    const cdp = new RecordingCdp();
    cdp.results.push({
      caseName,
      indexAxis: "x",
      valueAxis: "y",
      checks: { applied: true },
      model: {}
    });
    const driver = new SliderDiagramDriver(cdp);

    await expect(driver.setBarAxisSettings(caseName)).resolves.toMatchObject({
      caseName,
      indexAxis: "x",
      valueAxis: "y"
    });
    const expression = cdp.expressions[0]!;
    expect(expression).toContain("editScale");
    expect(expression).toContain("getChartController()?.currentChart");
    expect(expression).not.toContain(".account_info");
    expect(expression).toContain(caseName);
  });
}

test("задаёт и читает ручные границы процентной шкалы", async () => {
  const cdp = new RecordingCdp();
  const state = {
    valueAxis: "y" as const,
    configuredMin: 10,
    configuredMax: 30,
    configuredStep: 10,
    scaleMin: 10,
    scaleMax: 30,
    tickValues: [10, 20, 30],
    stackBounds: [{ bottom: 10, top: 30 }]
  };
  cdp.results.push(state, state);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setPercentManualBounds(10, 30, 10)).resolves.toEqual(state);
  await expect(driver.readPercentManualBounds()).resolves.toEqual(state);

  const expression = cdp.expressions[0]!;
  expect(expression).toContain('prop: "min", value: 10');
  expect(expression).toContain('prop: "max", value: 30');
  expect(expression).toContain('prop: "ticks.stepSize", value: 10');
  expect(expression).toContain("chart.data?.stacks");
  expect(cdp.expressions[1]).not.toContain("editScale");
  expect(() => driver.setPercentManualBounds(30, 10)).toThrow(
    "некорректные границы процентной шкалы"
  );
});

test("независимо задаёт и читает две сетки шкал", async () => {
  const cdp = new RecordingCdp();
  const state = {
    indexAxis: "x",
    valueAxis: "y",
    indexGridVisible: false,
    valueGridVisible: true,
    model: {}
  };
  cdp.results.push(state, state);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setBarGridVisibility(false, true)).resolves.toEqual(state);
  await expect(driver.readBarGridVisibility()).resolves.toEqual(state);
  const expression = cdp.expressions[0]!;
  expect(expression).toContain('prop: "grid.drawOnChartArea", value: false');
  expect(expression).toContain('prop: "grid.drawOnChartArea", value: true');
  expect(cdp.expressions[1]).not.toContain("editScale");
});

test("сбрасывает min, max и step процентной шкалы в auto", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    valueAxis: "y",
    configuredMin: null,
    configuredMax: null,
    configuredStep: null,
    scaleMin: 0,
    scaleMax: 100,
    tickValues: [0, 20, 40, 60, 80, 100],
    stackBounds: []
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.resetPercentManualBounds()).resolves.toMatchObject({
    configuredMin: null,
    configuredMax: null,
    configuredStep: null
  });
  const expression = cdp.expressions[0]!;
  expect(expression).toContain('prop: "max", value: undefined');
  expect(expression).toContain('prop: "ticks.stepSize", value: undefined');
  expect(expression).toContain('prop: "min", value: undefined');
});

test("задаёт и читает сортировку категорий bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("desc", "desc");
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setBarCategorySortVariant("desc")).resolves.toBe("desc");
  await expect(driver.readBarCategorySortVariant()).resolves.toBe("desc");

  expect(cdp.expressions[0]).toContain('typeSortedAll: "desc"');
  expect(cdp.expressions[0]).toContain('updateContext(\n        "sorted"');
  expect(cdp.expressions[1]).not.toContain("updateContext");
});

test("переключает и читает transition-тип аннотации bar", async () => {
  const cdp = new RecordingCdp();
  const state = {
    active: "vertical-line" as const,
    levelLines: 0,
    verticalLines: 1,
    model: {}
  };
  cdp.results.push(state, state);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setBarAnnotationType("vertical-line")).resolves
    .toEqual(state);
  await expect(driver.readBarAnnotationType()).resolves.toEqual(state);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("transition-annotation-level");
  expect(expression).toContain("transition-annotation-vertical");
  expect(expression).toContain('addAnnotation("verticalLine"');
  expect(expression).toContain("removeAnnotation");
  expect(expression).toContain("setTimeout(resolve, 200)");
});

test("активирует ENTERPRISE без встраивания ключа в JavaScript expression", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    true, true, true, true, true, true, true,
    {
      status: "activated", license: "ENTERPRISE", rejection: null,
      errorVisible: false, openDialogs: 1,
      requestState: "completed", responseStatus: 200, requestDurationMs: 120
    },
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });
  const secret = "TEST-000000000000000000000001";

  await expect(driver.activateEnterpriseKey(secret)).resolves.toMatchObject({
    status: "activated",
    license: "ENTERPRISE"
  });

  expect(cdp.insertedTexts).toEqual([secret]);
  expect(cdp.expressions.join("\n")).not.toContain(secret);
  expect(cdp.expressions.join("\n")).toContain("slider_userInfo");
  expect(cdp.expressions.at(-2)).toContain("__sliderTestActivationRequest");
});

test("классифицирует отказ ENTERPRISE без раскрытия ключа", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    true, true, true, true, true, true, true,
    {
      status: "rejected", license: "FREE", rejection: "invalid-key",
      errorVisible: true, openDialogs: 2,
      requestState: "completed", responseStatus: 200, requestDurationMs: 90
    }
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });
  const secret = "TEST-000000000000000000000002";

  const error = await driver.activateEnterpriseKey(secret).catch(reason => reason);

  expect(error).toBeInstanceOf(EnterpriseActivationError);
  expect(error).toMatchObject({
    diagnostic: {
      status: "rejected",
      license: "FREE",
      rejection: "invalid-key",
      errorVisible: true,
      requestState: "completed",
      responseStatus: 200
    }
  });
  expect(String(error)).not.toContain(secret);
  expect(cdp.expressions.join("\n")).not.toContain(secret);
  expect(cdp.insertedTexts).toEqual([secret]);
  expect(cdp.expressions.at(-1)).toContain("__sliderTestActivationRequest");
});

test("не отправляет активацию при пустом фактическом поле ключа", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, true, true, true, false);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });
  const secret = "TEST-000000000000000000000003";

  await expect(driver.activateEnterpriseKey(secret)).rejects.toThrow(
    "ENTERPRISE key не введён в видимое поле"
  );

  expect(cdp.insertedTexts).toEqual([secret]);
  expect(cdp.expressions.join("\n")).not.toContain(secret);
  expect(cdp.expressions.join("\n")).not.toContain("KEYS-AI");
});

test("деактивирует ENTERPRISE штатным UI и подтверждает переход в FREE", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, true, true, true, true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.deactivateEnterpriseLicense();

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("деактивировать");
  expect(expression).toContain("slider_userInfo");
  expect(expression).toContain("FREE");
});

test("проверяет ролевой доступ к «Моим шаблонам» без сохранения текста ответа", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, {
    license: "FREE", access: "restricted", viewMarker: "tariff-restriction"
  }, true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.readMyTemplatesRoleState()).resolves.toEqual({
    license: "FREE", access: "restricted", viewMarker: "tariff-restriction"
  });
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("мои шаблоны");
  expect(expression).toContain("tariff-restriction");
});

test("применяет и читает semantic transition осей bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    {
      property: "range", preset: "value-a", indexAxis: "x", valueAxis: "y",
      display: true, position: "left", lineWidth: 1, min: 0, model: {}
    },
    {
      property: "range", preset: "value-a", indexAxis: "x", valueAxis: "y",
      display: true, position: "left", lineWidth: 1, min: 0, model: {}
    }
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarAxisTransition("range", "value-a"))
    .resolves.toMatchObject({ property: "range", preset: "value-a", min: 0 });
  await expect(driver.readBarAxisTransition("range"))
    .resolves.toMatchObject({ property: "range", preset: "value-a", min: 0 });
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain('property === "style" ? "grid.lineWidth"');
  expect(expression).toContain("controller.editScale");
  expect(expression).toContain("currentChartData.serialize()");
});

test("применяет и читает semantic transition легенды bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    {
      property: "position", preset: "value-a", legendDisplay: true,
      legendPosition: "bottom", dataTableDisplay: false, detached: false,
      externalId: null, model: {}
    },
    {
      property: "position", preset: "value-a", legendDisplay: true,
      legendPosition: "bottom", dataTableDisplay: false, detached: false,
      externalId: null, model: {}
    }
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarLegendTransition("position", "value-a"))
    .resolves.toMatchObject({ property: "position", preset: "value-a" });
  await expect(driver.readBarLegendTransition("position"))
    .resolves.toMatchObject({ property: "position", preset: "value-a" });
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("legend-transition");
  expect(expression).toContain("detachLegend");
  expect(expression).toContain("plugins.datatable");
});

test("меняет и читает стиль и позицию transition-аннотации bar", async () => {
  const cdp = new RecordingCdp();
  const state = {
    preset: "value-b" as const,
    exists: true,
    value: 24,
    borderWidth: 5,
    borderDash: [2, 2],
    model: {}
  };
  cdp.results.push(state, state);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setBarAnnotationStyle("value-b")).resolves
    .toEqual(state);
  await expect(driver.readBarAnnotationStyle()).resolves.toEqual(state);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("transition-annotation-style");
  expect(expression).toContain('controller.editAnnotation("levelLine"');
  expect(expression).toContain("borderWidth: 5");
  expect(expression).toContain("borderDash: [2, 2]");
});

for (const caseName of ["create-update-path", "errors-status-restore"] as const) {
  test(`применяет runtime data links ${caseName}`, async () => {
    const cdp = new RecordingCdp();
    cdp.results.push({ caseName, checks: { applied: true }, links: [] });
    const driver = new SliderDiagramDriver(cdp);
    await expect(driver.setBarDataLinkSettings(caseName)).resolves
      .toMatchObject({ caseName, checks: { applied: true } });
    expect(cdp.expressions[0]).toContain("linksController");
    expect(cdp.expressions[0]).toContain(caseName);
  });
}

test("импортирует реальный XLSX через parser и linksController", async () => {
  const cdp = new RecordingCdp();
  const state = {
    path: "C:\\data\\source.xlsx",
    sheet: "Лист1",
    range: "B13:I16",
    linkId: "link-1",
    cells: [{
      row: 15, column: 5, value: 0.12,
      display: "12%", format: "0%", type: "n", formula: "=1+1"
    }],
    links: [{ id: "link-1" }],
    model: { chartType: "bar" }
  };
  cdp.results.push(state);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.importBarDataLinkFromXlsx(
    state.path, state.sheet, state.range
  )).resolves.toEqual(state);

  const expression = cdp.expressions[0]!;
  expect(expression).toContain("XLSXController");
  expect(expression).toContain("getFileSheetData");
  expect(expression).toContain("chartSpreadsheet.addNewRanges");
  expect(expression).toContain("chartSpreadsheet.applyChanges");
  expect(expression).toContain("JSON.parse(chartData.serialize())");
  expect(expression).toContain('display: String(cell.m ?? "")');
  expect(expression).toContain('format: String(cell.ct?.fa ?? "General")');
  expect(expression).toContain('formula: typeof cell.f === "string"');
});

test("читает value/display/format из runtime Luckysheet", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push([{
    row: 3, column: 4, value: 0.12,
    display: "12%", format: "0%", type: "n", formula: "=1+1"
  }]);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readBarSpreadsheetCells()).resolves.toMatchObject([{
    value: 0.12, display: "12%", format: "0%", type: "n", formula: "=1+1"
  }]);
  expect(cdp.expressions[0]).toContain("luckysheet?.getSheetData");
  expect(cdp.expressions[0]).toContain('formula: typeof cell.f === "string"');
});

test("использует штатную file_open ветку для открытой Excel-книги", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    success: false,
    mergeOpened: false,
    errorTexts: ["Ошибка"],
    requests: [{ url: "http://127.0.0.1/api/rpc?command=getRangeSelection" }],
    links: [],
    cells: []
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.importBarDataLinkFromOpenedWorkbook()).resolves
    .toMatchObject({ success: false, mergeOpened: false });
  const expression = cdp.expressions[0]!;
  expect(expression).toContain('openXLSXSpreadsheetPreview({ path: "file_open" })');
  expect(expression).toContain("#btApplyRangeMerge");
  expect(expression).toContain("const mergeDeadline = Date.now() + 4000");
  expect(expression).toContain("setTimeout(resolve, 1500)");
  expect(expression).toContain("const linkDeadline = Date.now() + 6000");
  expect(expression).toContain("getDataLinks");
  expect(expression).toContain("requests.push");
});

test("обновляет path и lifecycle реальной XLSX-привязки", async () => {
  const cdp = new RecordingCdp();
  const state = {
    changed: true,
    mainStatus: "no_changes",
    statuses: [{ id: "link-1", status: "no_changes", hash: "hash-2" }],
    links: [{ id: "link-1", path: "C:\\data\\updated.xlsx" }],
    cells: [{
      row: 3, column: 4, value: 0.34,
      display: "34.00%", format: "0.00%", type: "n"
    }],
    sourceCells: [],
    model: {}
  };
  cdp.results.push(state);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.refreshBarDataLinkFromXlsx(
    "C:\\data\\updated.xlsx", "Лист2", "A1:C4"
  )).resolves.toEqual(state);

  const expression = cdp.expressions[0]!;
  expect(expression).toContain("linksController.update(link.id");
  expect(expression).toContain('const nextSheet = "Лист2"');
  expect(expression).toContain('const nextRange = "A1:C4"');
  expect(expression).toContain("linksController.updateStatus(true)");
  expect(expression).toContain("await editor.updateDataLinks()");
  expect(expression.indexOf("linksController.updateStatus(true)"))
    .toBeLessThan(expression.indexOf("await editor.updateDataLinks()"));
  expect(expression).toContain("catch (cause)");
  expect(expression).toContain("...(error ? { error } : {})");
  expect(expression).toContain("statuses.map(item");
  expect(expression).toContain("JSON.parse(chartData.serialize())");
  expect(expression).toContain("getSheetData()");
});

test("читает ролевой watermark config", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    license: "FREE", rawLicense: "FREE",
    exportWithWatermark: true, watermarkConfigured: true
  });
  const driver = new SliderDiagramDriver(cdp);
  await expect(driver.readBarWatermarkState()).resolves.toMatchObject({
    license: "FREE", exportWithWatermark: true
  });
  expect(cdp.expressions[0]).toContain("exportWithWatermark");
  expect(cdp.expressions[0]).toContain("getEditorController");
  expect(cdp.expressions[0]).toContain("querySelectorAll");
});

test("нормализует raw Business в роль ENTERPRISE", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({ license: "ENTERPRISE", rawLicense: "Business" });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readStoredLicense()).resolves.toEqual({
    license: "ENTERPRISE", rawLicense: "Business"
  });
  const expression = cdp.expressions[0]!;
  expect(expression).toContain('toUpperCase() === "BUSINESS"');
  expect(expression).toContain('? "ENTERPRISE"');
  expect(expression).toContain(".account_info");
  expect(expression).toContain("querySelectorAll");
});

for (const caseName of ["basic", "external", "all-options"] as const) {
  test(`применяет runtime-настройки легенды ${caseName}`, async () => {
    const cdp = new RecordingCdp();
    cdp.results.push({
      caseName,
      checks: { applied: true },
      model: {}
    });
    const driver = new SliderDiagramDriver(cdp);

    await expect(driver.setBarLegendSettings(caseName)).resolves.toMatchObject({
      caseName,
      checks: { applied: true }
    });
    const expression = cdp.expressions[0]!;
    expect(expression).toContain("setPluginProperty");
    expect(expression).toContain(caseName);
    if (caseName === "external") {
      expect(expression).toContain("detachLegend");
      expect(expression).toContain("getDependencies");
    }
    if (caseName === "all-options") {
      expect(expression).toContain('set("datatable", "display", true)');
      expect(expression).toContain("displayMarker");
    }
  });
}

for (const caseName of [
  "arrows-lines", "break-gap-connector", "style-position", "menu-key"
] as const) {
  test(`применяет runtime-аннотации ${caseName}`, async () => {
    const cdp = new RecordingCdp();
    cdp.results.push("before", {
      caseName, checks: { applied: true }, model: {}
    }, "after");
    const driver = new SliderDiagramDriver(cdp);
    await expect(driver.setBarAnnotationSettings(caseName)).resolves
      .toMatchObject({ caseName, checks: { applied: true } });
    const expression = cdp.expressions.join("\n");
    expect(expression).toContain("addAnnotation");
    expect(expression).toContain(caseName);
  });
}

test("ждёт позднюю регистрацию вкладки Slider Diagram после загрузки Office", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(false, true, true, true);
  const driver = new SliderDiagramDriver(cdp, {
    timeoutMs: 100,
    pollIntervalMs: 0
  });

  await driver.openSliderTab();

  expect(cdp.expressions.filter(expression =>
    expression.includes("toolbar-slider-diagram")
  ).length).toBeGreaterThanOrEqual(4);
});

test("сообщает понятную ошибку при отсутствии вкладки", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(false);
  const driver = new SliderDiagramDriver(cdp, {
    timeoutMs: 0,
    pollIntervalMs: 0
  });

  await expect(driver.openSliderTab()).rejects.toThrow(
    "вкладка Slider Diagram не найдена"
  );
});

test("читает выбранный chart type компактным значением", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("bar");
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readSelectedChartType()).resolves.toBe("bar");
});

test("применяет параметры создания и проверяет компактное состояние", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    direction: "left",
    rounded: false,
    gradient: true,
    axes: false,
    embedTheme: true
  });
  const driver = new SliderDiagramDriver(cdp);

  await driver.setCreationOptions({
    direction: "left",
    rounded: false,
    gradient: true,
    axes: false,
    embedTheme: true
  });

  expect(cdp.expressions.join("\n")).toContain("button.checkbox");
  expect(cdp.expressions.join("\n")).toContain("direction");
});

test("читает сохранённые параметры из повторно открытого creation dialog", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    direction: "left",
    rounded: true,
    gradient: false,
    axes: true,
    embedTheme: false
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readCreationOptions()).resolves.toEqual({
    direction: "left",
    rounded: true,
    gradient: false,
    axes: true,
    embedTheme: false
  });

  expect(cdp.expressions.join("\n")).toContain("button.checkbox");
});

test("закрывает creation dialog штатной командой плагина", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.cancelCreation();

  expect(cdp.expressions.join("\n")).toContain("win.closeWindow()");
});

test("создаёт chart и ждёт canvas editor", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.createChart();

  expect(cdp.expressions.join("\n")).toContain("button.button.accent.large");
  expect(cdp.expressions.join("\n")).toContain("canvas");
});

test("читает состояние созданного editor по canvas и сохранённому chart type", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({ chartType: "bar", editorOpen: true });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readEditorState()).resolves.toEqual({
    chartType: "bar",
    editorOpen: true
  });
  expect(cdp.expressions.join("\n")).toContain("slider_chart_settings");
  expect(cdp.expressions.join("\n")).toContain("canvas");
});

test("записывает прямоугольную таблицу bar через luckysheet и проверяет read-back", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    rows: 4,
    columns: 3,
    values: [
      [null, "План", "Факт"],
      ["A", 10, 12],
      ["B", -5, 0],
      ["C", 25, 21]
    ]
  });
  const driver = new SliderDiagramDriver(cdp);

  await driver.setData([
    ["Категория", "План", "Факт"],
    ["A", 10, 12],
    ["B", -5, 0],
    ["C", 25, 21]
  ]);

  expect(cdp.expressions.join("\n")).toContain("luckysheet");
  expect(cdp.expressions.join("\n")).toContain("setRangeValue");
  expect(cdp.expressions.join("\n")).toContain("getSheetData");
  expect(cdp.expressions.join("\n")).toContain('cell?.m === "" ? null');
  expect(cdp.expressions.join("\n")).toContain(
    "win.setTimeout(() => resolve(state), 125)"
  );
});

test("читает компактное состояние таблицы bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    rows: 2,
    columns: 2,
    values: [
      ["Категория", "Факт"],
      ["A", 12]
    ]
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readDataState()).resolves.toEqual({
    rows: 2,
    columns: 2,
    values: [
      ["Категория", "Факт"],
      ["A", 12]
    ]
  });
  expect(cdp.expressions.join("\n")).toContain("getSheetData");
  expect(cdp.expressions.join("\n")).toContain('cell.v !== ""');
});

test("изменяет одну ячейку bar как отдельный data-переход", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(30);
  const driver = new SliderDiagramDriver(cdp);

  await driver.setDataCell(1, 1, 30);

  const expression = cdp.expressions[0]!;
  expect(expression).toContain("setRangeValue");
  expect(expression).toContain("row: [1, 1]");
  expect(expression).toContain("column: [1, 1]");
  expect(expression).toContain("getSheetData");
});

test("редактирует ячейку bar через DOM-ввод Luckysheet", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, 30);
  const driver = new SliderDiagramDriver(cdp);

  await driver.editDataCellThroughUi(1, 1, 30);

  expect(cdp.expressions[0]).toContain("setRangeShow");
  expect(cdp.expressions[0]).toContain("enterEditMode");
  expect(cdp.expressions[0]).toContain("#luckysheet-rich-text-editor");
  expect(cdp.insertedTexts).toEqual(["30"]);
  expect(cdp.expressions[1]).toContain('new win.KeyboardEvent(type');
  expect(cdp.expressions[1]).toContain('key: "Enter"');
});

test("отменяет и повторяет DOM-редактирование через history Luckysheet", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true);
  const driver = new SliderDiagramDriver(cdp);

  await driver.undoDataEdit();
  await driver.redoDataEdit();

  expect(cdp.expressions[0]).toContain('sheet["undo"]()');
  expect(cdp.expressions[1]).toContain('sheet["redo"]()');
  expect(cdp.expressions.join("\n")).toContain("Object.keys(operation).length");
});

test("транспонирует таблицу bar и проверяет новую матрицу", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    rows: 3,
    columns: 2,
    values: [
      [null, "A"],
      ["План", 10],
      ["Факт", 12]
    ]
  });
  const driver = new SliderDiagramDriver(cdp);

  await driver.transposeData([
    ["Категория", "План", "Факт"],
    ["A", 10, 12]
  ]);

  expect(cdp.expressions.join("\n")).toContain(
    "toggle_row_column.svg"
  );
});

test("транспонирует диаграмму bar без перестановки таблицы", async () => {
  const values = [
    [null, "A", "B"],
    ["План", 10, 20],
    ["Факт", 12, 18]
  ];
  const cdp = new RecordingCdp();
  cdp.results.push({
    rows: 3,
    columns: 3,
    values
  });
  const driver = new SliderDiagramDriver(cdp);

  await driver.transposeChart(values);

  expect(cdp.expressions.join("\n")).toContain('transpose.svg"');
  expect(cdp.expressions.join("\n")).not.toContain(
    "toggle_row_column.svg"
  );
});

test("включает итоговую строку bar и проверяет ячейку 100%=", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, true, true, true);
  const driver = new SliderDiagramDriver(cdp);

  await driver.setTotalRow(true);

  expect(cdp.expressions.join("\n")).toContain(
    "toggle_100_percent_row.svg"
  );
  expect(cdp.expressions.join("\n")).toContain('value === "100%="');
});

test("читает компактный SHA-256 fingerprint canvas диаграммы", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("baseline-sha256");
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readChartFingerprint()).resolves.toBe(
    "baseline-sha256"
  );

  expect(cdp.expressions.join("\n")).toContain("SHA-256");
  expect(cdp.expressions.join("\n")).toContain(
    "!candidate.classList.contains(\"luckysheetTableContent\")"
  );
});

test("читает SHA-256 сериализованной OLE-модели текущего bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("ole-model-sha");
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readCurrentOleModelFingerprint()).resolves.toBe(
    "ole-model-sha"
  );

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("ole.m_sData");
  expect(expression).toContain("TextEncoder");
  expect(expression).toContain("crypto.subtle.digest");
});

test("отменяет изменение bar и проверяет fingerprint диаграммы", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("before-change");
  const driver = new SliderDiagramDriver(cdp);

  await driver.undo("before-change");

  expect(cdp.expressions.join("\n")).toContain("M0.526977");
});

test("повторяет undo до ожидаемого fingerprint сложного menu action", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("intermediate", "before-menu");
  const driver = new SliderDiagramDriver(cdp);

  await driver.undo("before-menu");

  expect(cdp.expressions.filter(expression =>
    expression.includes("M0.526977")
  )).toHaveLength(2);
});

test("повторяет изменение bar и проверяет fingerprint диаграммы", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("after-change");
  const driver = new SliderDiagramDriver(cdp);

  await driver.redo("after-change");

  expect(cdp.expressions.join("\n")).toContain("M19.473");
});

test("подтверждает визуальные undo и redo без сравнения с нестабильной рамкой", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push("undo-state", "redo-state");
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.undoVisualChange("changed-state")).resolves.toBe(
    "undo-state"
  );
  await expect(driver.redoVisualChange("undo-state")).resolves.toBe(
    "redo-state"
  );
});

test("сохраняет диаграмму в OLE и ждёт закрытия редактора", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true);
  const driver = new SliderDiagramDriver(cdp);

  await driver.saveChart();

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("M4 4.8");
  expect(expression).toContain("pluginFrameEditor");
  expect(expression).toContain("setTimeout(() => button.click(), 0)");
  expect(cdp.expressions).toHaveLength(2);
});

test("вставляет данные из системного буфера только после фокуса ячейки bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({ x: 10, y: 20 });
  const driver = new SliderDiagramDriver(cdp);

  await driver.pasteDataFromClipboard(0, 0);

  expect(cdp.expressions[0]).toContain("setRangeShow");
  expect(cdp.expressions[0]).toContain("#luckysheet-cell-main");
  expect(cdp.clicks).toEqual([{ x: 10, y: 20, modifiers: undefined }]);
  expect(cdp.pasteCount).toBe(1);
});

test("закрывает изменённую диаграмму через отказ от сохранения", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, true, true);
  const driver = new SliderDiagramDriver(cdp);

  await driver.closeWithoutSave();

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("pluginWin.closeWindow()");
  expect(expression).toContain(".dialog_window .dialog_buttons button");
  expect(expression).toContain("buttons?.[1]");
  expect(expression).toContain('typeof discard.click !== "function"');
});

test("сохраняет текущую презентацию native-командой Р7", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true);
  const driver = new SliderDiagramDriver(cdp);

  await driver.savePresentation();

  expect(cdp.expressions.join("\n")).toContain("AscDesktopEditor_Save");
});

test("добавляет пустой слайд через host API Р7 и возвращает его номер", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(2);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.addBlankSlide()).resolves.toBe(2);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("api.AddSlide()");
  expect(expression).toContain("api.getCountPages()");
  expect(expression).toContain("api.getCurrentPage()");
});

test("читает количество слайдов после повторного открытия презентации", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(2);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readSlideCount()).resolves.toBe(2);

  expect(cdp.expressions.join("\n")).toContain("api.getCountPages()");
});

test("переходит к заданному слайду через host API Р7", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(2);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.goToSlide(2)).resolves.toBeUndefined();

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("api.goToPage(targetIndex)");
  expect(expression).toContain("api.getCurrentPage()");
});

test("выбирает последний не-legend OLE и открывает его редактор", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    started: true,
    expectedSignature: '{"chartType":"bar","datasets":[]}',
    expectedChartType: "bar"
  }, true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openExistingChart();

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("isOleObject");
  expect(expression).toContain('chartType !== "legend"');
  expect(expression).toContain("asc_startEditCurrentOleObject");
  expect(expression).toContain("canvas");
  expect(expression).toContain("expectedSignature");
  expect(expression).toContain("currentChartData");
  expect(expression).toContain("numberFormats");
  expect(expression).toContain("getSheetData");
});

test("читает финальные bounding boxes и пересечения подписей bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    canvas: { width: 640, height: 360 },
    labels: [],
    intersections: []
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readBarLabelCollisionState()).resolves.toMatchObject({
    canvas: { width: 640, height: 360 },
    intersections: []
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("getHitbox?.(true)?.toBoundingRect");
  expect(expression).toContain("first?.intersects?.(second)");
  expect(expression).toContain("insideCanvas");
  expect(expression).toContain("point?.options?.origin ?? dataset?.origin");
  expect(expression).toContain("sourceDatasetIndex");
  expect(expression).toContain("sourcePointIndex");
  expect(expression).toContain("dataset?.origin?.isSystem || origin?.isSystem");
});

test("проверяет пользовательскую геометрию подписей оси после rotation и skip", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(undefined, {
    indexAxis: "x",
    configuredRotation: -45,
    runtimeRotation: -45,
    configuredSkip: 2,
    autoSkip: false,
    canvas: { width: 640, height: 360 },
    chartArea: { left: 20, top: 20, right: 620, bottom: 320 },
    ticks: [],
    intersections: []
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setBarAxisLabelLayout(-45, 2)).resolves.toMatchObject({
    configuredRotation: -45,
    configuredSkip: 2,
    autoSkip: false,
    intersections: []
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain('prop: "ticks.minRotation"');
  expect(expression).toContain('prop: "ticks.skip"');
  expect(expression).toContain("ctx.measureText");
  expect(expression).toContain("const intersects");
  expect(expression).toContain("insideCanvas");
});

test("снимает направленные и периодические pixel-метрики заливки bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    orientation: "vertical",
    bounds: { left: 10, top: 10, right: 100, bottom: 200 },
    fill: { angle: 0, pattern: null, colors: ["#2F80ED", "accent1"] },
    horizontal: {
      start: [1, 2, 3, 255], middle: [4, 5, 6, 255],
      end: [7, 8, 9, 255], endpointDistance: 10, transitions: 0
    },
    vertical: {
      start: [1, 2, 3, 255], middle: [1, 2, 3, 255],
      end: [1, 2, 3, 255], endpointDistance: 0, transitions: 0
    },
    periodicity: { x: { lag: 10, similarity: 0.1 }, y: { lag: 10, similarity: 0.1 } },
    model: {}
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readBarFillPixelState()).resolves.toMatchObject({
    orientation: "vertical",
    fill: { angle: 0, pattern: null },
    periodicity: { x: { lag: 10 } }
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("getImageData");
  expect(expression).toContain("endpointDistance");
  expect(expression).toContain("periodicity");
  expect(expression).toContain("origin?.isSystem !== true");
});

test("разрешает ожидаемое изменение модели при открытии legacy-диаграммы", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    started: true,
    expectedSignature: '{"chartType":"bar","datasets":[]}',
    expectedChartType: "bar"
  }, true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openExistingChart({ allowModelMigration: true });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("model.chartType ===");
  expect(expression).toContain("const modelMatches = true");
});

test("захватывает стабильный PNG canvas с размерами и SHA-256", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    base64: "cG5n",
    width: 640,
    height: 360,
    sha256: "stable-sha256",
    layers: 2
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.captureChartPng()).resolves.toEqual({
    base64: "cG5n",
    width: 640,
    height: 360,
    sha256: "stable-sha256",
    layers: 2
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("requestAnimationFrame");
  expect(expression).toContain("currentChart");
  expect(expression).toContain('chart?.update?.("none")');
  expect(expression).toContain("consecutiveMatches >= 3");
  expect(expression).toContain("context.fillRect");
  expect(expression).toContain("for (const layer of layers)");
  expect(expression).toContain("canvas.width");
  expect(expression).toContain("SHA-256");
});

test("сравнивает FREE-экспорт с контрольным PNG без водяного знака", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    configuredExportWithWatermark: true,
    configured: { base64: "d2l0aA==", width: 640, height: 360, sha256: "a", layers: 1 },
    withWatermark: { base64: "d2l0aA==", width: 640, height: 360, sha256: "a", layers: 1 },
    withoutWatermark: { base64: "d2l0aG91dA==", width: 640, height: 360, sha256: "b", layers: 1 },
    changedPixels: 23040,
    changedPixelRatio: 0.1,
    changedBounds: { left: 0, top: 0, right: 639, bottom: 359 }
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.captureWatermarkExportComparison()).resolves.toMatchObject({
    configuredExportWithWatermark: true,
    configured: { sha256: "a" },
    changedPixels: 23040,
    changedPixelRatio: 0.1
  });
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("controller.getBase64Image");
  expect(expression).toContain("controller.config.exportWithWatermark = enabled");
  expect(expression).toContain("controller.config.exportWithWatermark = originalFlag");
  expect(expression).toContain("configured = await exportPng(Boolean(originalFlag))");
  expect(expression).toContain("getImageData");
});

test("читает формулу из пользовательской строки формул Luckysheet", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    row: 2,
    column: 2,
    calculatedValue: 8,
    runtimeDisplay: "8",
    formulaBar: "=10+5-7"
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readBarFormulaBar(1, 1)).resolves.toEqual({
    row: 2,
    column: 2,
    calculatedValue: 8,
    runtimeDisplay: "8",
    formulaBar: "=10+5-7"
  });
  expect(cdp.expressions[0]).toContain("#luckysheet-functionbox-cell");
  expect(cdp.expressions[0]).toContain("setRangeShow");
});

for(const initiallySelected of [false,true])test(`hint транзакция: panel selected=${initiallySelected}, evidence до Escape без полной формулы`,async()=>{
 const cdp=new RecordingCdp(),events:Record<string,unknown>[]=[],observed:unknown[]=[];
 const baseline={row:2,column:3,value:2,display:'2',format:'General',type:'n',suggestions:[]};
 const scripts:string[]=[];let panelReads=0;
 cdp.evaluate=async<T>(script:string):Promise<T>=>{
  scripts.push(script);
  if(script.includes('table panel button hidden')){panelReads++;return{ready:true,selected:initiallySelected||panelReads>1,gridVisible:initiallySelected||panelReads>1,point:{x:10,y:20}} as T;}
  if(script.includes('const cell=frame?.contentWindow'))return baseline as T;
  if(script.includes('native hint grid geometry'))return {x:100,y:200} as T;
  if(script.includes('getluckysheet_select_save'))return true as T;
  if(script.includes('return ob.events'))return [] as T;
  if(script.includes('#luckysheet-formula-search-c .luckysheet-formula-search-item'))return ['SUM'] as T;
  if(script.includes('#luckysheet-input-box'))return {closed:true} as T;
  return {} as T;
 };
 const native=Object.assign(cdp,{call:async(_method:string,args:Record<string,unknown>)=>{events.push(args);}});
 await new SliderDiagramDriver(native).probeFormulaHintThroughUi(1,2,'=SUM',async receipt=>{
  if(!Object.hasOwn(receipt as object,'cleanup'))expect(events.some(e=>e.key==='Escape')).toBe(false);observed.push(receipt);
 });
 expect(observed).toHaveLength(2);expect(observed[1]).toMatchObject({cleanupStatus:'RESTORED',cleanup:{cellUnchanged:true,baseline,actual:baseline}});expect(cdp.clicks).toHaveLength(initiallySelected?1:2);
 expect(events.filter(e=>e.type==='char').map(e=>e.text)).toEqual(['=','S','U','M']);
 expect(events.filter(e=>e.key==='Escape')).toHaveLength(2);
 expect(cdp.typedTexts).toEqual([]);expect(cdp.enterCount).toBe(0);
 const cleanupRead=scripts.find(script=>script.includes('inputStyle:'))!;
 const readClosed=(top:number)=>{
  const input={style:{top:''},getAttribute:()=>null,getBoundingClientRect:()=>({x:0,y:top,width:15.23,height:19,bottom:top+19})};
  const doc={querySelector:(selector:string)=>selector==='#luckysheet-input-box'?input:{textContent:'2'},querySelectorAll:()=>[],activeElement:{id:'luckysheet-rich-text-editor'},defaultView:{getComputedStyle:()=>({top:`${top}px`,display:'block',visibility:'visible'})}};
  const frame={contentDocument:doc};
  return runInNewContext(cleanupRead,{document:{querySelector:()=>({contentDocument:{querySelector:()=>frame}})}}) as {closed:boolean;inlineTop:string};
 };
 expect(readClosed(-10000)).toMatchObject({closed:true,inlineTop:''});
 expect(readClosed(100)).toMatchObject({closed:false,inlineTop:''});
 for(const script of scripts)for(const forbidden of ['.focus()','removeAllRanges','setRangeShow','enterEditMode'])expect(script).not.toContain(forbidden);
});

test("завершает независимый ввод формулы клавишей Enter", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, ["formula-search|SUM"], {
    row: 2,
    column: 2,
    value: 20,
    display: "20",
    format: "General",
    type: "n",
    formula: "=СУММ(10,5; 9,5)",
    formulaType: "n",
    suggestions: []
  });
  const driver = new SliderDiagramDriver(cdp);

  const state = await driver.editFormulaCellThroughUi(
    1,
    1,
    "=СУММ(10,5; 9,5)"
  );

  expect(cdp.typedTexts).toEqual(["=СУММ(10,5; 9,5)"]);
  expect(cdp.expressions.some(x=>x.includes("#luckysheet-formula-search-c .luckysheet-formula-search-item"))).toBe(true);
  expect(cdp.enterCount).toBe(1);
  expect(state).toMatchObject({
    value: 20,
    display: "20",
    formula: "=СУММ(10,5; 9,5)",
    suggestions: ["formula-search|SUM"]
  });
});

test("снимает pixel fingerprint отображаемой ячейки Luckysheet", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    row: 2,
    column: 2,
    fingerprint: "cell-sha256",
    width: 68,
    height: 15,
    foregroundPixels: 23,
    crop: {
      x: 119,
      y: 41,
      canvasWidth: 1200,
      canvasHeight: 700,
      viewportLeft: 46,
      viewportTop: 22
    }
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readBarSpreadsheetCellVisualFingerprint(1, 1))
    .resolves.toMatchObject({ fingerprint: "cell-sha256" });
  const expression = cdp.expressions[0]!;
  expect(expression).toContain("canvas#luckysheetTableContent");
  expect(expression).toContain("visibledatarow");
  expect(expression).toContain("mainRect.left - canvasRect.left");
  expect(expression).toContain('digest("SHA-256", pixels)');
});

test("читает устойчивый shape fingerprint canvas без цветового шума", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    fingerprint: "shape-sha256",
    foregroundPixels: 1234,
    width: 1120,
    height: 560,
    blockSize: 4
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readChartShapeFingerprint()).resolves.toEqual({
    fingerprint: "shape-sha256",
    foregroundPixels: 1234,
    width: 1120,
    height: 560,
    blockSize: 4
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("getImageData");
  expect(expression).toContain("delta < 32");
  expect(expression).toContain("blockSize = 4");
  expect(expression).toContain("SHA-256");
});

test("нажимает chart undo/redo для последующего semantic oracle", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true);
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.undoChartHistory()).resolves.toBeUndefined();
  await expect(driver.redoChartHistory()).resolves.toBeUndefined();
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("M0.526977");
  expect(expression).toContain("M19.473");
  expect(expression).toContain('button.classList.contains("disabled")');
});

test("меняет тип существующей диаграммы через штатное окно выбора", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true, true, true, true, true, true, true, true);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.changeChartType("line");

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain('svg[viewBox="0 0 64 64"]');
  expect(expression).toContain("line_mono.svg");
  expect(expression).toContain("button.button.accent.large");
  expect(expression).toContain("getSheetData");
});

test("переключает фон редактора штатной кнопкой и проверяет CSS", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    type: "dark",
    color: "#0F0F0F"
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.setEditorTheme("dark")).resolves.toEqual({
    type: "dark",
    color: "#0F0F0F"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain('svg[viewBox="0 0 80 80"]');
  expect(expression).toContain("slider_chart_bg");
  expect(expression).toContain("--slide-background");
});

test("фиксирует изменённые данные и canvas в том же существующем OLE", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(true);
  const driver = new SliderDiagramDriver(cdp);

  await driver.commitExistingBarData([
    [null, "План", "Факт"],
    ["A", 10, 15],
    ["B", 24, 18]
  ]);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("asc_editOleObject");
  expect(expression).toContain("m_sData");
  expect(expression).toContain('toDataURL("image/png")');
});

test("нативно кликает по bar и ждёт обычное HTML-меню стилей", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [
      { x: 427.5, y: 353.25 },
      { x: 515.25, y: 410.75 }
    ],
    false,
    true,
    false,
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openBarStyleMenu();

  expect(cdp.moves).toEqual([
    { x: 427.5, y: 353.25 },
    { x: 515.25, y: 410.75 }
  ]);
  expect(cdp.clicks).toEqual([
    { x: 515.25, y: 410.75 },
    { x: 515.25, y: 410.75 }
  ]);
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("getSortedVisibleDatasetMetas");
  expect(expression).toContain("getCenterPoint");
  expect(expression).toContain("for (const ratio of [0.2, 0.8])");
  expect(expression).toContain("base + (endpoint - base) * ratio");
  expect(expression).toContain("coloredRuns");
  expect(expression).toContain("imageCandidates");
  expect(expression).toContain("candidateRatios");
  expect(expression).toContain('style.cursor === "pointer"');
  expect(expression).toContain("getBoundingClientRect");
  expect(expression).toContain("contextMenuItemsList");
  expect(expression).toContain("children.length > 0");
});

test("нативно кликает правой кнопкой по bar и ждёт меню действий", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [{ x: 515.25, y: 410.75 }],
    true,
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openBarContextMenu();

  expect(cdp.contextClicks).toEqual([
    { x: 515.25, y: 410.75 }
  ]);
  expect(cdp.clicks).toEqual([]);
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain('"contextmenu"');
  expect(expression).toContain(".radial-menu");
  expect(expression).toContain("menu-option_content__invisible");
});

test("переключает подпись сегмента через контекстное меню bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-label",
    [{ x: 515.25, y: 410.75 }],
    true,
    true,
    [
      { x: 610.5, y: 330.25 },
      { x: 645.75, y: 365.5 }
    ],
    "Удалить из условных обозначений",
    "Скрыть метку сегмента",
    "after-label"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(
    driver.toggleBarContextOption("segment-label")
  ).resolves.toEqual({
    beforeFingerprint: "before-label",
    afterFingerprint: "after-label"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain(".tippy-box:not([hidden])");
  expect(cdp.moves).toEqual([
    { x: 515.25, y: 410.75 },
    { x: 610.5, y: 330.25 },
    { x: 645.75, y: 365.5 }
  ]);
  expect(cdp.clicks).toEqual([{ x: 645.75, y: 365.5 }]);
});

test("распознаёт добавление элемента в русской локализации легенды", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-legend",
    [{ x: 515.25, y: 410.75 }],
    true,
    true,
    [{ x: 610.5, y: 330.25 }],
    "Добавить в условные обозначения",
    "after-legend"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(
    driver.toggleBarContextOption("legend-item")
  ).resolves.toEqual({
    beforeFingerprint: "before-legend",
    afterFingerprint: "after-legend"
  });
});

test("распознаёт удаление элемента в русской локализации легенды", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-legend",
    [{ x: 515.25, y: 410.75 }],
    true,
    true,
    [{ x: 610.5, y: 330.25 }],
    "Удалить из условных обозначений",
    "after-legend"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(
    driver.toggleBarContextOption("legend-item")
  ).resolves.toEqual({
    beforeFingerprint: "before-legend",
    afterFingerprint: "after-legend"
  });
});

test("кликает по datalabel и открывает HTML-меню подписи", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [{ x: 601.25, y: 338.5 }],
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openBarLabelMenu();

  expect(cdp.clicks).toEqual([{ x: 601.25, y: 338.5 }]);
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("registry.getEditorController");
  expect(expression).toContain("getChartController().currentChart");
  expect(expression).toContain("chart.width");
  expect(expression).toContain("chart.height");
  expect(expression).toContain("chart?.animating");
  expect(expression).toContain("requestAnimationFrame");
  expect(expression).toContain("getImageData");
  expect(expression).toContain("labelCandidates");
  expect(expression).toContain("candidateRatios");
  expect(expression).toContain("contextMenuItemsList");
  expect(expression).toContain("Абсолютное значение|Absolute value");
});

test("не переносит координату метки в новую диаграмму", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [{ x: 601.25, y: 338.5 }],
    true,
    true,
    true,
    [{ x: 658, y: 207 }],
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openBarLabelMenu();
  await driver.createChart();
  await driver.openBarLabelMenu();

  expect(cdp.clicks).toEqual([
    { x: 601.25, y: 338.5 },
    { x: 658, y: 207 }
  ]);
});

test("вызывает меню подписи click-событием после одиночного выбора", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [{ x: 658, y: 207 }],
    false,
    1,
    true,
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openBarLabelMenu();

  expect(cdp.clicks).toEqual([{ x: 658, y: 207 }]);
  expect(cdp.expressions.join("\n")).toContain(
    'new doc.defaultView.MouseEvent("click"'
  );
});

test("закрывает ошибочное меню столбца перед следующим кандидатом подписи", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [
      { x: 401.25, y: 338.5 },
      { x: 601.25, y: 338.5 }
    ],
    false,
    0,
    false,
    true,
    true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openBarLabelMenu();

  expect(cdp.moves).toEqual([
    { x: 401.25, y: 338.5 },
    { x: 601.25, y: 338.5 }
  ]);
  expect(cdp.clicks).toEqual([
    { x: 401.25, y: 338.5 },
    { x: 401.25, y: 338.5 },
    { x: 601.25, y: 338.5 }
  ]);
  expect(cdp.expressions.join("\n")).toContain(
    "contextMenuController.close()"
  );
});

for (const [name, invoke, marker] of [
  [
    "размер",
    (driver: SliderDiagramDriver) => driver.setBarLabelFontSize(14),
    'value = "14"'
  ],
  [
    "семейство",
    (driver: SliderDiagramDriver) => driver.setBarLabelFontFamily("Arial"),
    'value = "Arial"'
  ],
  [
    "начертание",
    (driver: SliderDiagramDriver) => driver.setBarLabelFontStyle(3),
    "variantIndex"
  ]
] as const) {
  test(`меняет ${name} шрифта подписи через datalabel menu`, async () => {
    const cdp = new RecordingCdp();
    cdp.results.push(
      "before-font",
      [{ x: 601.25, y: 338.5 }],
      true,
      true,
      "after-font"
    );
    const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

    await expect(invoke(driver)).resolves.toEqual({
      beforeFingerprint: "before-font",
      afterFingerprint: "after-font"
    });

    const expression = cdp.expressions.join("\n");
    expect(expression).toContain(marker);
    expect(expression).toContain('font.querySelectorAll("input")');
  });
}

test("меняет тип подписи через datalabel menu", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-type",
    [{ x: 601.25, y: 338.5 }],
    true,
    "% (Абсолютное значение)",
    "after-type"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarLabelType(3)).resolves.toEqual({
    beforeFingerprint: "before-type",
    afterFingerprint: "after-type"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("typeVariants");
  expect(expression).toContain("menuItem.click()");
  expect(expression).toContain("Абсолютное значение (%)");
});

test("проверяет все числовые форматы подписи через UI", async () => {
  const cdp = new RecordingCdp();
  const result = {
    formats: ["general", "number", "currency", "percent"],
    accuracies: [0, 1, 2, 3, 4],
    multipliers: [
      1e6, 1e4, 1e3, 1e2, 1, 1e-1, 1e-2,
      1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-9, 1e-12
    ],
    negativeStyles: ["parentheses", "auto"]
  };
  cdp.results.push(
    [{ x: 601.25, y: 338.5 }], true,
    ["general", "number", "currency", "percent"],
    [{ x: 601.25, y: 338.5 }], true,
    [0, 1, 2, 3, 4],
    {
      multipliers: result.multipliers,
      negativeStyles: result.negativeStyles
    }
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarLabelFormats()).resolves.toEqual(result);
  expect(cdp.clicks).toHaveLength(2);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("expectedFormats");
  expect(expression).toContain("expectedAccuracies");
  expect(expression).toContain("expectedMultipliers");
  expect(expression).toContain("negativeStyles");
  expect(expression).toContain("Метки сегментов");
  expect(expression).toContain("Кратность");
  expect(expression).toContain("Числовой");
  expect(expression).toContain("1.00");
  expect(expression).toContain("Отрицательные значения");
  expect(expression).toContain("не отобразилась в контроле");
  expect(expression).toContain('toDataURL("image/png")');
});

test("редактирует и сбрасывает шаблон, разделитель и постфикс подписи", async () => {
  const cdp = new RecordingCdp();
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
  cdp.results.push(
    [{ x: 601.25, y: 338.5 }], true,
    { templateBefore: "AUTO ", templateAfter: " ед." },
    [{ x: 601.25, y: 338.5 }], true,
    true,
    {
      separators: state.separators,
      postfixes: state.postfixes
    }
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarLabelTemplateSettings()).resolves.toEqual(state);

  expect(cdp.clicks).toEqual([
    { x: 601.25, y: 338.5 },
    { x: 601.25, y: 338.5 }
  ]);
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain(".label_input[contenteditable]");
  expect(expression).not.toContain("list?.children[0]");
  expect(expression).toContain("AUTO ");
  expect(expression).toContain(" ед.");
  expect(expression).toContain("Сбросить текст метки");
  expect(expression).toContain("Все метки");
  expect(expression).toContain("1234.5");
  expect(expression).toContain("Постфикс");
});

test("меняет подложку, позицию и видимость групп подписей", async () => {
  const cdp = new RecordingCdp();
  const state = {
    backgroundVisibility: [false, true],
    backgroundColor: "#2F80ED",
    positionMoved: true,
    positionReset: true,
    segmentVisibility: [false, true],
    totalVisibility: [false, true]
  };
  cdp.results.push(
    { x: 601.25, y: 338.5 },
    [{ x: 601.25, y: 338.5 }], true,
    {
      backgroundVisibility: state.backgroundVisibility,
      backgroundColor: state.backgroundColor,
      selectedDatasetIndexes: [0],
      savePoint: { x: 620, y: 360 }
    },
    true,
    [{
        datasetIndex: 0,
        pointIndex: 1,
        hideBackground: false,
        backgroundColor: { colors: [{ value: "#2F80ED" }] }
    }],
    { x: 610, y: 350 },
    undefined,
    true,
    true,
    true,
    { x: 640, y: 380 },
    true,
    {
      positionMoved: true,
      point: { x: 650, y: 390 }
    },
    true,
    [{
      pointIndex: 1,
      hideBackground: false,
      backgroundColor: { colors: [{ value: "#2F80ED" }] }
    }]
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });
  const toggles: string[] = [];
  driver.toggleBarContextOption = async option => {
    toggles.push(option);
    return {
      beforeFingerprint: `${option}-before`,
      afterFingerprint: `${option}-after`
    };
  };

  await expect(driver.setBarLabelLayoutSettings()).resolves.toEqual(state);

  expect(toggles).toEqual([
    "segment-label", "segment-label",
    "total-label", "total-label"
  ]);
  expect(cdp.downs).toEqual([]);
  expect(cdp.ups).toEqual([{ x: 640, y: 380 }]);
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("Показывать подложку метки");
  expect(expression).toContain("#2F80ED");
  expect(expression).toContain("label-sample");
  expect(expression).toContain("В исходное место");
});

test("проверяет диапазон размеров в одном открытом меню подписи", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    [{ x: 601.25, y: 338.5 }],
    true,
    [2, 4, 14]
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(
    driver.setBarLabelFontSizes([2, 4, 14])
  ).resolves.toEqual([2, 4, 14]);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("for (const value of values)");
  expect(expression).toContain('toDataURL("image/png")');
  expect(expression).toContain("canvas изменился не для каждого размера");
  expect(expression).toContain("clientX: 1");
});

test("проверяет всю типографику в одной сессии меню подписи", async () => {
  const cdp = new RecordingCdp();
  const result = {
    sizes: [2, 14],
    family: "Arial",
    styles: [1, 2, 3, 0, 3],
    types: []
  };
  cdp.results.push(
    [{ x: 601.25, y: 338.5 }],
    true,
    result
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarLabelTypography([2, 14])).resolves.toEqual(
    result
  );

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("styleSequence");
  expect(expression).toContain('"Arial"');
  expect(expression).toMatch(
    /doc\.querySelectorAll\(\s*"\.select-dropdown:not\(\[hidden\]\) \.contextMenu-item"/
  );
  expect(expression).toContain("Date.now() + 2000");
  expect(expression).toContain("currentStyleControl");
  expect(expression).toContain("currentFamilyInput");
  expect(expression).toContain('querySelectorAll("input").length >= 2');
});

test("меняет прозрачность заливки bar через первый пункт HTML-меню", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-fill",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    35,
    true,
    "after-fill"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarFillTransparency(35)).resolves.toEqual({
    beforeFingerprint: "before-fill",
    afterFingerprint: "after-fill"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("list?.children[0]");
  expect(expression).toContain('input[type="number"]');
  expect(expression).toContain('dispatchEvent(new Event("input"');
  expect(expression).toContain("chart?.$selection?.clear");
  expect(expression).toContain("chart.update()");
  expect(expression).toContain("new frame.contentWindow.MouseEvent");
});

test("выбирает первый непрозрачный theme color заливки bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-color",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    true,
    true,
    "after-color"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarFillThemeColor()).resolves.toEqual({
    beforeFingerprint: "before-color",
    afterFingerprint: "after-color"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain(".select_readonly_input");
  expect(expression).toContain(".select-dropdown_options");
  expect(expression).toContain('querySelector(".color")');
  expect(expression).toContain("backgroundColor !== \"transparent\"");
  expect(expression).toContain("backgroundColor !== currentColor");
});

test("задаёт произвольный HEX-цвет заливки через Pickr", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-custom",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    { x: 640, y: 520 },
    true,
    true,
    "after-custom"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarFillCustomColor("#2F80ED")).resolves.toEqual({
    beforeFingerprint: "before-custom",
    afterFingerprint: "after-custom"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain(".select-dropdown_options");
  expect(expression).toContain(".pcr-app");
  expect(expression).toContain(".pcr-result");
  expect(expression).toContain(".pcr-save");
  expect(expression).toContain("Date.now() + 3000");
  expect(expression).toContain("rect.width > 0 && rect.height > 0");
  expect(expression).toContain("setTimeout(wait, 50)");
  expect(expression).toContain("input.focus()");
  expect(expression).toContain("input.select()");
  expect(expression).toContain("Date.now() + 3000");
  expect(expression).toContain("rect.width > 0 && rect.height > 0");
  expect(expression).toContain("setTimeout(wait, 50)");
  expect(expression).toContain("/Другое|Other/i");
  expect(expression).toContain("getBoundingClientRect");
  expect(cdp.insertedTexts).toEqual(["#2F80ED"]);
  expect(cdp.clicks).toContainEqual({ x: 640, y: 520 });
});

test("сбрасывает заливку bar штатной кнопкой палитры", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-reset",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    true,
    true,
    "after-reset"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.resetBarFillColor()).resolves.toEqual({
    beforeFingerprint: "before-reset",
    afterFingerprint: "after-reset"
  });
  expect(cdp.expressions.join("\n")).toContain(
    "/^(Сбросить|Reset)$/i"
  );
});

test("читает семантические состояния заливки, обводки и тени bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    { preset: "value-a", colorValues: ["#2F80ED"], model: {} },
    { preset: "value-b", widths: [8, 8], dashes: [[0, 0]], model: {} },
    { preset: "regular", types: ["regular", "regular"], model: {} },
    {
      widthPreset: "initial", roundedPreset: "value-a", sortPreset: "desc",
      barPercentage: 0.65, roundedBar: 25, sorts: ["desc"], model: {}
    }
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.readBarColumnFillState()).resolves.toMatchObject({
    preset: "value-a"
  });
  await expect(driver.readBarColumnBorderState()).resolves.toMatchObject({
    preset: "value-b"
  });
  await expect(driver.readBarColumnShadowState()).resolves.toMatchObject({
    preset: "regular"
  });
  await expect(driver.readBarColumnGeometryState()).resolves.toMatchObject({
    widthPreset: "initial", roundedPreset: "value-a", sortPreset: "desc"
  });
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("data.serialize()");
  expect(expression).toContain("borderDashWidth");
  expect(expression).toContain("shadowType");
  expect(expression).toContain("segmentsSorts");
});

test("задаёт угол градиента заливки через input 0..360", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-gradient",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    135,
    true,
    "after-gradient"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarFillGradientAngle(135)).resolves.toEqual({
    beforeFingerprint: "before-gradient",
    afterFingerprint: "after-gradient"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain('candidate.min === "0"');
  expect(expression).toContain('candidate.max === "360"');
  expect(expression).toContain('dispatchEvent(new Event("input"');
});

test("выбирает диагональный паттерн заливки", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-pattern",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    true,
    true,
    "after-pattern"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarFillPattern(1)).resolves.toEqual({
    beforeFingerprint: "before-pattern",
    afterFingerprint: "after-pattern"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain(".select_readonly_input");
  expect(expression).toContain('closest(".dropdown_button")');
  expect(expression).toContain(
    'querySelector(".select-dropdown_options")'
  );
  expect(expression).toContain("patternSelector");
  expect(expression).toContain("options[1]");
});

test("выбирает вариант обводки bar через второй пункт HTML-меню", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-border",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    true,
    true,
    "after-border"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarBorderStyle(3)).resolves.toEqual({
    beforeFingerprint: "before-border",
    afterFingerprint: "after-border"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("list?.children[1]");
  expect(expression).toContain(".sl-dropdown-toggle");
  expect(expression).toContain("buttons[3]");
});

test("задаёт произвольный HEX-цвет обводки bar через Pickr", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-border-color",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    { x: 642, y: 522 },
    true,
    true,
    "after-border-color"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(
    driver.setBarBorderCustomColor("#2F80ED")
  ).resolves.toEqual({
    beforeFingerprint: "before-border-color",
    afterFingerprint: "after-border-color"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("list?.children[1]");
  expect(expression).toContain(
    ":scope > .contextMenu > .dropdown-item.contextMenu-item"
  );
  expect(expression).toContain("items[1]");
  expect(expression).toContain("/Другое|Other/i");
  expect(expression).toContain("input.focus()");
  expect(expression).toContain("input.select()");
  expect(cdp.insertedTexts).toEqual(["#2F80ED"]);
  expect(cdp.clicks).toContainEqual({ x: 642, y: 522 });
});

for (const [name, method, menuIndex, value, min, max] of [
  ["ширину столбца", "setBarWidth", 3, 0.65, "0.1", "1"],
  ["ширину категории", "setBarCategoryWidth", 4, 0.75, "0.1", "1"],
  ["скругление столбца", "setBarRounded", 4, 25, "0", "100"]
] as const) {
  test(`задаёт ${name} через slider контекстного меню`, async () => {
    const cdp = new RecordingCdp();
    cdp.results.push(
      `before-${method}`,
      [{ x: 427.5, y: 353.25 }],
      true,
      true,
      value,
      true,
      `after-${method}`
    );
    const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

    await expect(driver[method](value)).resolves.toEqual({
      beforeFingerprint: `before-${method}`,
      afterFingerprint: `after-${method}`
    });

    const expression = cdp.expressions.join("\n");
    if (method === "setBarRounded") {
      expect(expression).toContain("/закруг|скруг|round/i");
      expect(expression).toContain("input[type=range]");
      expect(expression).toContain(`setter.call(input, ${value})`);
    } else {
      expect(expression).toContain(`list?.children[${menuIndex}]`);
      expect(expression).toContain(`candidate.min === "${min}"`);
      expect(expression).toContain(`candidate.max === "${max}"`);
    }
  });
}

test("предпросмотр XLSX подтверждает оба этапа без прямой подмены модели", async () => {
  const cdp = new RecordingCdp();
  const point = {x:20,y:30};
  const state = {path:"C:/test.xlsx",sheet:"Integer",range:"A1:D4",linkId:"1",links:[],model:{}};
  cdp.results.push(undefined, true, undefined, true, undefined, false, true, point,
    true, true, point, true, true, true, [], state);
  await expect(new XlsxPreviewDriver(cdp).importFile(
    "C:/test.xlsx", "Integer", "A1:D4"
  )).resolves.toEqual({...state,cells:[]});
  expect(cdp.clicks).toHaveLength(2);
  const expressions = cdp.expressions.join("\n");
  expect(expressions).toContain("openXLSXSpreadsheetPreview");
  expect(expressions).toContain("btApplyExternalRangeSelection");
  expect(expressions).toContain("btApplyRangeMerge");
  expect(expressions).not.toContain("addNewRanges");
  expect(expressions).not.toContain("applyChanges()");
  expect(expressions).not.toContain("updateFromSpreadsheetData");
});

test("предпросмотр XLSX закрывает модальное предупреждение до выбора диапазона", async () => {
  const cdp = new RecordingCdp();
  const point = {x:20,y:30};
  const confirm = {x:100,y:200};
  const state = {path:"C:/test.xlsx",sheet:"Integer",range:"A1:D4",linkId:"1",links:[],model:{}};
  cdp.results.push(undefined, true, undefined, true, undefined,
    true, true, confirm, true, false,
    true, point, true, true, point, true, true, true, [], state);
  await expect(new XlsxPreviewDriver(cdp).importFile(
    "C:/test.xlsx", "Integer", "A1:D4"
  )).resolves.toEqual({...state,cells:[]});
  expect(cdp.clicks).toEqual([confirm, point, point]);
  expect(cdp.expressions.join("\n")).toContain("warning-window .warning-confirm");
});

test("предпросмотр XLSX отклоняет адрес до обращения к приложению", async () => {
  const cdp = new RecordingCdp();
  await expect(new XlsxPreviewDriver(cdp).importFile(
    "C:/test.xlsx", "Integer", "A0:D4"
  )).rejects.toThrow("прямоугольный диапазон");
  expect(cdp.expressions).toEqual([]);
});

test("таблица раскрывается один раз и проверяется выбранная панель", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(false, true, {x:10,y:15}, true);
  await new XlsxPreviewDriver(cdp).openDataEditor();
  expect(cdp.clicks).toEqual([{x:10,y:15,modifiers:undefined}]);
});

test("окно перемещения привязок: links.edit, native drag, очистка и сохранение", async () => {
  const cdp = new RecordingCdp();
  const point = { x: 20, y: 30 };
  const geometry = { x: 120, y: 140, dx: 74, dy: 20 };
  cdp.results.push(
    true, true, true, true, true,
    true, geometry,
    true, point, undefined,
    true, point, true
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await driver.openLinksMoveWindow();
  await expect(driver.moveLinkedRange(1, 1)).resolves.toEqual({
    from: { x: 120, y: 140 },
    to: { x: 194, y: 160 }
  });
  await driver.clearNotLinkedData();
  await driver.applyLinksMoveWindow();

  expect(cdp.clicks).toEqual([point, point]);
  expect(cdp.downs).toEqual([{ x: 120, y: 140 }]);
  expect(cdp.moves).toHaveLength(6);
  expect(cdp.moves[5]).toEqual({ x: 194, y: 160 });
  expect(cdp.ups).toEqual([{ x: 194, y: 160 }]);
  const expressions = cdp.expressions.join("\n");
  expect(expressions).toContain("M1.67632");
  expect(expressions).toContain("/^(изменить|change)$/i");
  expect(expressions).toContain("btClearDataOutOfRanges");
  expect(expressions).toContain("btApplyRangeMerge");
});

test("проверяет границы применимости разрыва по фактическим частям шкалы", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push({
    valueAxis: "y",
    validValue: 5,
    invalidValue: 1010,
    validApplicable: true,
    invalidApplicable: false,
    minimumPartLengthPixels: 36,
    validPartLengthPixels: 120,
    partsWithoutBreakBefore: 3,
    storedIdsBeforeCleanup: ["auto-break-valid"],
    renderedIdsBeforeCleanup: ["auto-break-valid"],
    storedIdsAfterCleanup: ["auto-break-valid"],
    renderedIdsAfterCleanup: ["auto-break-valid"]
  });
  const driver = new SliderDiagramDriver(cdp);

  await expect(driver.readBarScaleBreakDecision()).resolves.toMatchObject({
    storedIdsBeforeCleanup: ["auto-break-valid"],
    renderedIdsBeforeCleanup: ["auto-break-valid"]
  });
  const expression = cdp.expressions[0]!;
  expect(expression).toContain("valueScale?.scaleParts");
  expect(expression).toContain("getMinRangeWithBreakHeight");
  expect(expression).toContain("isPossibleBreakPosition(validValue)");
  expect(expression).toContain("auto-break-valid");
  expect(expression).toContain("auto-break-outside");
  expect(expression).toContain('addAnnotation("scaleBreak"');
  expect(expression).toContain('item?.type === "scaleBreak"');
});

test("читает геометрию скругления с типом dataset и признаком system", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push([{
    datasetIndex: 2,
    elementIndex: 1,
    datasetType: "bar",
    isSystem: true,
    width: 40,
    height: 10,
    radius: 5
  }]);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.readBarRoundedGeometry()).resolves.toEqual([{
    datasetIndex: 2,
    elementIndex: 1,
    datasetType: "bar",
    isSystem: true,
    width: 40,
    height: 10,
    radius: 5
  }]);

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("getSortedVisibleDatasetMetas()");
  expect(expression).toContain("origin?.isSystem");
  expect(expression).toContain("meta.index ?? sortedDatasetIndex");
});

test("отделяет служебный stack от пользовательских серий", async () => {
  const cdp = new RecordingCdp();
  const state = {
    chartLabels: ["A", "B"],
    legendLabels: ["План", "Факт"],
    hidden: {
      contextRows: [], contextColumns: [], sheetRows: [], sheetColumns: []
    },
    datasets: [
      { datasetIndex: 0, label: "План", isSystem: false, points: [] },
      { datasetIndex: 1, label: "Факт", isSystem: false, points: [] },
      { datasetIndex: 2, label: null, isSystem: true, points: [] }
    ]
  };
  cdp.results.push(state);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.readBarStackRuntimeState()).resolves.toEqual(state);
  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("dataset.origin?.isSystem === true");
  expect(expression).toContain("chart.legend?.legendItems");
});

test("скрывает строку компактного листа и ждёт chart context", async () => {
  const cdp = new RecordingCdp();
  const hiddenState = {
    chartLabels: ["A", "B"],
    legendLabels: ["План"],
    hidden: {
      contextRows: [2], contextColumns: [], sheetRows: [2], sheetColumns: []
    },
    datasets: []
  };
  cdp.results.push(undefined, hiddenState, hiddenState);
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarSheetHidden("row", 2, true)).resolves.toMatchObject({
    hidden: { contextRows: [2], sheetRows: [2] }
  });
  const expression = cdp.expressions[0]!;
  expect(expression).toContain('"hideRow"');
  expect(expression).toContain("sheet[method](2, 2");
});

test("выбирает вариант сортировки сегментов bar", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-sort",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    true,
    true,
    "after-sort"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarSortVariant(2)).resolves.toEqual({
    beforeFingerprint: "before-sort",
    afterFingerprint: "after-sort"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("/Сортировка сегментов|Segment sorting/i");
  expect(expression).toContain("buttons[2]");
});

test("выбирает вариант тени bar через третий пункт HTML-меню", async () => {
  const cdp = new RecordingCdp();
  cdp.results.push(
    "before-shadow",
    [{ x: 427.5, y: 353.25 }],
    true,
    true,
    true,
    true,
    "after-shadow"
  );
  const driver = new SliderDiagramDriver(cdp, { pollIntervalMs: 0 });

  await expect(driver.setBarShadowType(2)).resolves.toEqual({
    beforeFingerprint: "before-shadow",
    afterFingerprint: "after-shadow"
  });

  const expression = cdp.expressions.join("\n");
  expect(expression).toContain("list?.children[2]");
  expect(expression).toContain(".sl-dropdown-toggle");
  expect(expression).toContain("buttons[2]");
});
