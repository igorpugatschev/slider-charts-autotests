import { expect,test } from "@playwright/test";
import { PERCENT_ALGORITHM_RULES,percentCoverageSnapshot } from "../../../../../src/scenarios/percent/percent-algorithm-inventory.js";
import {
PERCENT_AXIS_DECISIONS,
PERCENT_TOTAL_ROW_DECISIONS
} from "../../../../../src/scenarios/percent/percent-decisions.js";
import { PERCENT_FIXTURES } from "../../../../../src/scenarios/percent/percent-fixtures.js";
import {
assertDefaultPercentAndTotalLabels,
assertEquivalentRenderedGeometry,
assertOnlyNumericCellsFormVisibleSegments,
assertPercentDiffArrowLabels,
assertPercentGlyphPixels,
assertPercentStackOrder,
assertRenderedPercentGeometry,
assertSameRelativeGeometry,
assertSignedPercentSegments,
assertValuesForStatedPercentTotal,
assertVisiblePercentTicks,
expectedVisibleNumericIndexes,
relativePixelShares,
relativeShares,
valuesForStatedPercentTotal
} from "../../../../../src/scenarios/percent/percent-oracle.js";

export function register001() {
test("PERCENT-A001 использует введённые числа как процентные пункты", () => {
  expect(valuesForStatedPercentTotal(PERCENT_FIXTURES.percentPoints, 100))
    .toEqual(PERCENT_FIXTURES.percentPoints);
  expect(relativeShares(PERCENT_FIXTURES.percentPoints)).toEqual([25, 25, 50]);
});
}

export function register002() {
test("PERCENT-A001 сохраняет геометрию при общем множителе", () => {
  expect(() => assertSameRelativeGeometry(PERCENT_FIXTURES.percentPoints, PERCENT_FIXTURES.scaleInvariant)).not.toThrow();
});
}

export function register003() {
test("PERCENT-A001 сравнивает пользовательскую геометрию независимо от source-алгоритма", () => {
  expect(relativePixelShares([100, 100, 200])).toEqual([25, 25, 50]);
  expect(() => assertRenderedPercentGeometry([50, 50, 100], PERCENT_FIXTURES.percentPoints)).not.toThrow();
  expect(() => assertEquivalentRenderedGeometry([50, 50, 100], [100, 100, 200])).not.toThrow();
  expect(() => assertRenderedPercentGeometry([50, 75, 75], [1, 1, 2])).toThrow(/не соответствуют/);
});
}

export function register004() {
test("PERCENT-A002: таблица условий охватывает показ, изменение и сохранение итогов", () => {
  expect(PERCENT_TOTAL_ROW_DECISIONS.map(row => row.id)).toEqual([
    "total-row-off", "total-row-on-default", "total-row-on-edited",
    "total-row-save-reopen", "total-row-restart"
  ]);
  expect(PERCENT_TOTAL_ROW_DECISIONS.filter(row => row.expectedVisible))
    .toHaveLength(4);
  expect(PERCENT_TOTAL_ROW_DECISIONS.find(row => row.id === "total-row-off"))
    .toMatchObject({ expectedVisible: false, expectedLabel: null, expectedTotal: null });
});
}

export function register005() {
test("PERCENT-A003: таблица условий сопоставляет четыре направления со шкалой значений", () => {
  expect(PERCENT_AXIS_DECISIONS).toEqual([
    { direction: "up", indexAxis: "x", valueAxis: "y", expectedReverse: false, expectedSuffix: "%" },
    { direction: "down", indexAxis: "x", valueAxis: "y", expectedReverse: true, expectedSuffix: "%" },
    { direction: "left", indexAxis: "y", valueAxis: "x", expectedReverse: true, expectedSuffix: "%" },
    { direction: "right", indexAxis: "y", valueAxis: "x", expectedReverse: false, expectedSuffix: "%" }
  ]);
  expect(() => assertVisiblePercentTicks(["0%", "50%", "100%"])).not.toThrow();
  expect(() => assertVisiblePercentTicks(["0", "50%", "100%"])).toThrow(/знак %/);
  expect(() => assertPercentGlyphPixels([
    { label: "0%", foregroundPixels: 7, totalPixels: 40 },
    { label: "100%", foregroundPixels: 9, totalPixels: 50 }
  ])).not.toThrow();
  expect(() => assertPercentGlyphPixels([
    { label: "0%", foregroundPixels: 0, totalPixels: 40 },
    { label: "100%", foregroundPixels: 9, totalPixels: 50 }
  ])).toThrow(/не подтверждён/);
});
}

export function register006() {
test("PERCENT-A004: строка 100%= переводит процентные точки в указанный итог", () => {
  expect(valuesForStatedPercentTotal([1, 1, 2], 80)).toEqual([0.8, 0.8, 1.6]);
  expect(() => assertValuesForStatedPercentTotal([0.8, 0.8, 1.6], [1, 1, 2], 80))
    .not.toThrow();
  expect(() => assertValuesForStatedPercentTotal([1, 1, 2], [1, 1, 2], 80))
    .toThrow(/ожидались значения/);
});
}

export function register007() {
test("PERCENT-A005: сегменты и итог имеют разные пользовательские подписи", () => {
  expect(() => assertDefaultPercentAndTotalLabels({
    resolvedLabels: [
      { datasetIndex: 0, dataIndex: 0, isSystem: false, typeId: 1, displayLines: ["25%"] },
      { datasetIndex: 1, dataIndex: 0, isSystem: false, typeId: 1, displayLines: ["75%"] },
      { datasetIndex: 2, dataIndex: 0, isSystem: true, typeId: 0, displayLines: ["4"] }
    ],
    visibleLabels: [
      { datasetIndex: 0, dataIndex: 0, text: "25%", visible: true },
      { datasetIndex: 1, dataIndex: 0, text: "75%", visible: true },
      { datasetIndex: 2, dataIndex: 0, text: "4", visible: true }
    ]
  })).not.toThrow();
});
}

export function register008() {
test("PERCENT-A006: обе стрелки сравнения имеют видимую процентную подпись", () => {
  expect(() => assertPercentDiffArrowLabels({ arrows: [
    { id: "horizontal", content: ["+25%"], visible: true, labelArea: 120 },
    { id: "vertical", content: ["-10%"], visible: true, labelArea: 110 }
  ] })).not.toThrow();
  expect(() => assertPercentDiffArrowLabels({ arrows: [
    { id: "horizontal", content: ["+25"], visible: true, labelArea: 120 },
    { id: "vertical", content: ["-10%"], visible: true, labelArea: 110 }
  ] })).toThrow(/не отрисованы/);
});
}

export function register009() {
test("BAR-A010: положительные, нулевые и отрицательные значения образуют разные классы", () => {
  expect(() => assertSignedPercentSegments([
    { sourceDatasetIndex: 0, value: 30, dataBounds: [0, 30], pixelLength: 60, isEmpty: false },
    { sourceDatasetIndex: 1, value: 0, dataBounds: [0, 0], pixelLength: 0, isEmpty: true },
    { sourceDatasetIndex: 2, value: -20, dataBounds: [-20, 0], pixelLength: 40, isEmpty: false }
  ], [30, 0, -20])).not.toThrow();
  expect(() => assertSignedPercentSegments([
    { sourceDatasetIndex: 0, value: 30, dataBounds: [-30, 0], pixelLength: 60, isEmpty: false },
    { sourceDatasetIndex: 1, value: 0, dataBounds: [0, 0], pixelLength: 0, isEmpty: true },
    { sourceDatasetIndex: 2, value: -20, dataBounds: [-20, 0], pixelLength: 40, isEmpty: false }
  ], [30, 0, -20])).toThrow(/выше нуля/);
});
}

export function register010() {
test("BAR-A020: части стека непрерывно сходятся к нулю", () => {
  const segments = [
    { sourceDatasetIndex: 0, value: 30, dataBounds: [10, 40], pixelLength: 30, isEmpty: false },
    { sourceDatasetIndex: 1, value: 10, dataBounds: [0, 10], pixelLength: 10, isEmpty: false },
    { sourceDatasetIndex: 2, value: 0, dataBounds: [0, 0], pixelLength: 0, isEmpty: true },
    { sourceDatasetIndex: 3, value: -20, dataBounds: [-20, 0], pixelLength: 20, isEmpty: false },
    { sourceDatasetIndex: 4, value: -5, dataBounds: [-25, -20], pixelLength: 5, isEmpty: false }
  ];
  expect(() => assertPercentStackOrder(segments, [30, 10, 0, -20, -5])).not.toThrow();
  expect(() => assertPercentStackOrder(
    segments.map((segment, index) => index === 1 ? { ...segment, dataBounds: [1, 10] } : segment),
    [30, 10, 0, -20, -5]
  )).toThrow(/не заканчивается на нуле|разрывает/);
});
}

export function register011() {
test("BAR-A011: пустые и нечисловые ячейки не создают видимые сегменты", () => {
  expect(expectedVisibleNumericIndexes(PERCENT_FIXTURES.ignoredCells)).toEqual([0]);
  expect(() => assertOnlyNumericCellsFormVisibleSegments(
    [0], PERCENT_FIXTURES.ignoredCells
  )).not.toThrow();
  expect(() => assertOnlyNumericCellsFormVisibleSegments(
    [0, 2], PERCENT_FIXTURES.ignoredCells
  )).toThrow(/не соответствуют числовым ячейкам/);
});
}

export function register012() {
test("пробный набор отражает подтверждённое покрытие без завышения", () => {
  expect(PERCENT_ALGORITHM_RULES.map(rule => rule.id)).toEqual([
    "PERCENT-A001", "PERCENT-A002", "PERCENT-A003", "PERCENT-A004", "PERCENT-A005", "PERCENT-A006"
  ]);
  expect(percentCoverageSnapshot()).toEqual({ rules: 6, obligations: 24, automated: 24, remaining: 0 });
  expect(PERCENT_ALGORITHM_RULES.filter(rule => rule.status === "covered").map(rule => rule.id))
    .toEqual(["PERCENT-A001", "PERCENT-A002", "PERCENT-A003", "PERCENT-A004", "PERCENT-A005", "PERCENT-A006"]);
});
}
