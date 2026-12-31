import type {
  SliderDataValue
} from "../../r7/slider/slider-diagram-driver.js";

export type BarDataMatrix = SliderDataValue[][];

export const BAR_MIXED_DATA: BarDataMatrix = [
  [null, "Q1", "Q2", "Q3"],
  ["План", 10, -5, 0],
  ["Факт", 12, 8, -2],
  ["Прогноз", 11, 9, 1]
];

export const BAR_STRUCTURE_DATA: BarDataMatrix = [
  [null, "A", "B"],
  ["План", 10, 20],
  ["Факт", 12, 18]
];

export const BAR_BOUNDARY_DATA: BarDataMatrix = [
  [
    null,
    "Очень длинная категория ".repeat(16),
    "Пусто",
    "Большое",
    "Малое"
  ],
  ["Ряд", 42, null, 1_000_000_000, 0.000_001]
];

export function barDataForCase(caseName: string): BarDataMatrix {
  switch (caseName) {
    case "mixed-values":
      return BAR_MIXED_DATA.map(row => [...row]);
    case "boundaries":
      return BAR_BOUNDARY_DATA.map(row => [...row]);
    default:
      throw new Error(`неизвестный набор данных bar: ${caseName}`);
  }
}

export function transposeBarData(source: BarDataMatrix): BarDataMatrix {
  return source[0]?.map((_, columnIndex) =>
    source.map(row => row[columnIndex] ?? null)
  ) ?? [];
}

export type BarDataEdit =
  | {
      kind: "add-row";
      index: number;
      values: SliderDataValue[];
    }
  | {
      kind: "delete-row";
      index: number;
    }
  | {
      kind: "add-column";
      index: number;
      values: SliderDataValue[];
    }
  | {
      kind: "delete-column";
      index: number;
    };

export function applyBarDataEdit(
  source: BarDataMatrix,
  edit: BarDataEdit
): BarDataMatrix {
  const result = source.map(row => [...row]);

  switch (edit.kind) {
    case "add-row":
      result.splice(edit.index, 0, [...edit.values]);
      return result;
    case "delete-row":
      result.splice(edit.index, 1);
      return result;
    case "add-column":
      result.forEach((row, rowIndex) => {
        row.splice(edit.index, 0, edit.values[rowIndex] ?? null);
      });
      return result;
    case "delete-column":
      result.forEach(row => row.splice(edit.index, 1));
      return result;
  }
}
