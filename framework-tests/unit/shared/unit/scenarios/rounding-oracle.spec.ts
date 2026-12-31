import { expect, test } from "@playwright/test";

import {
  applicableRoundingCorners,
  effectiveObservedCornerRadii,
  elementIdentity,
  expectedRoundingGeometry,
  resolveRoundingColumnLimits,
  ROUNDING_DEPENDENCY_DATA,
  type RoundingGeometryElement
} from "../../../../../src/scenarios/bar/rounding-oracle.js";

const base = (overrides: Partial<RoundingGeometryElement> = {}):
RoundingGeometryElement => ({
  datasetIndex: 0,
  elementIndex: 0,
  columnKey: "0:",
  width: 40,
  height: 20,
  isRoundingEligible: true,
  cornerRadii: { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 },
  exposedSides: { top: true, right: false, bottom: false, left: false },
  roundLower: false,
  roundUpper: true,
  horizontal: false,
  reversePixels: true,
  isFirstCategory: true,
  isLastCategory: false,
  ...overrides
});

test("Element применяет скругление ко всем четырём углам", () => {
  expect(applicableRoundingCorners(base(), "element")).toEqual([
    "topLeft", "topRight", "bottomRight", "bottomLeft"
  ]);
});

test("Stack применяет углы только к открытым границам", () => {
  expect(applicableRoundingCorners(base(), "stack"))
    .toEqual(["topLeft", "topRight"]);
  expect(applicableRoundingCorners(base({
    exposedSides: { top: false, right: false, bottom: true, left: false },
    roundLower: true,
    roundUpper: false
  }), "stack")).toEqual(["bottomRight", "bottomLeft"]);
});

test("наблюдаемый радиус ограничивается геометрией и маской углов", () => {
  const observed = effectiveObservedCornerRadii(base({
    cornerRadii: {
      topLeft: 100,
      topRight: 100,
      bottomRight: 100,
      bottomLeft: 100
    }
  }), "stack");
  expect(observed).toEqual({
    topLeft: 10,
    topRight: 10,
    bottomRight: 0,
    bottomLeft: 0
  });
});

test("служебный элемент без диапазона raw.y исключается из маски", () => {
  expect(applicableRoundingCorners(base({
    isRoundingEligible: false,
    height: 0.5
  }), "stack")).toEqual([]);
});

test("Edge оставляет только внешние углы первой и последней категории", () => {
  expect(applicableRoundingCorners(base(), "edge")).toEqual(["topLeft"]);
  expect(applicableRoundingCorners(base({
    elementIndex: 3,
    columnKey: "3:",
    isFirstCategory: false,
    isLastCategory: true
  }), "edge")).toEqual(["topRight"]);
  expect(applicableRoundingCorners(base({
    elementIndex: 1,
    columnKey: "1:",
    isFirstCategory: false
  }), "edge")).toEqual([]);
});

test("предел Stack зависит от крайних сегментов, а не полной высоты", () => {
  const geometry = [
    base({ datasetIndex: 0, height: 12 }),
    base({ datasetIndex: 1, elementIndex: 0, height: 80,
      exposedSides: { top: false, right: false, bottom: false, left: false },
      roundLower: false, roundUpper: false }),
    base({ datasetIndex: 2, elementIndex: 0, height: 30,
      exposedSides: { top: false, right: false, bottom: true, left: false },
      roundLower: true, roundUpper: false })
  ];
  expect(resolveRoundingColumnLimits(geometry, "stack").get("0:"))
    .toEqual({ columnKey: "0:", sharedMaxRadius: 6, independentMaxRadius: 15 });
});

test("общий режим использует минимум, а частичный — максимум выбранных пределов", () => {
  const geometry = [
    base({ columnKey: "0:", height: 20 }),
    base({ datasetIndex: 1, elementIndex: 0, columnKey: "1:", height: 60,
      isFirstCategory: false, isLastCategory: true }),
    base({ datasetIndex: 2, elementIndex: 0, columnKey: "2:", height: 30,
      isFirstCategory: false, isLastCategory: true })
  ];
  const shared = expectedRoundingGeometry({
    geometry,
    target: "stack",
    selectedColumnKeys: ["0:", "1:", "2:"],
    allColumnKeys: ["0:", "1:", "2:"],
    percent: 100
  });
  expect(shared.get(elementIdentity(geometry[0]!))?.topLeft).toBe(10);
  expect(shared.get(elementIdentity(geometry[1]!))?.topLeft).toBe(10);

  const subset = expectedRoundingGeometry({
    geometry,
    target: "stack",
    selectedColumnKeys: ["0:", "1:"],
    allColumnKeys: ["0:", "1:", "2:"],
    percent: 100
  });
  expect(subset.get(elementIdentity(geometry[0]!))?.topLeft).toBe(10);
  expect(subset.get(elementIdentity(geometry[1]!))?.topLeft).toBe(20);
  expect(subset.get(elementIdentity(geometry[2]!))?.topLeft).toBe(0);
});

test("радиус Stack меняется от геометрии крайнего сегмента, а не от общей суммы", () => {
  const geometry = (upperHeight: number, internalHeight: number) => [
    base({ datasetIndex: 0, height: upperHeight, roundUpper: true }),
    base({ datasetIndex: 1, height: internalHeight,
      exposedSides: { top: false, right: false, bottom: false, left: false },
      roundLower: false, roundUpper: false }),
    base({ datasetIndex: 2, height: 40,
      exposedSides: { top: false, right: false, bottom: true, left: false },
      roundLower: true, roundUpper: false })
  ];
  const radius = (items: RoundingGeometryElement[]) =>
    expectedRoundingGeometry({
      geometry: items,
      target: "stack",
      selectedColumnKeys: ["0:"],
      allColumnKeys: ["0:"],
      percent: 100
    }).get(elementIdentity(items[0]!))!.topLeft;

  expect(radius(geometry(4, 20))).toBe(2);
  expect(radius(geometry(4, 80))).toBe(2);
  expect(radius(geometry(24, 20))).toBe(12);
});

test("fixture независимо варьирует верх, низ и полную высоту", () => {
  const lower = ROUNDING_DEPENDENCY_DATA[1]!.slice(1).map((value, index) =>
    Number(value) + Number(ROUNDING_DEPENDENCY_DATA[2]![index + 1]));
  const upper = ROUNDING_DEPENDENCY_DATA[3]!.slice(1).map(Number);
  const totals = lower.map((value, index) => value + upper[index]!);
  expect(lower).toEqual([20, 70, 20, 70]);
  expect(upper).toEqual([4, 4, 24, 24]);
  expect(totals).toEqual([24, 74, 44, 94]);
});
