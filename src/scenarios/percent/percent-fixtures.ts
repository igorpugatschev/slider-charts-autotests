export const PERCENT_FIXTURES = {
  percentPoints: [1, 1, 2],
  scaleInvariant: [10, 10, 20],
  signedValues: [30, 10, 0, -20, -5],
  ignoredCells: [25, null, "не число"],
  zeroTotal: [0, 0, 0],
  statedTotal: 80
} as const;

export const PERCENT_TWO_CATEGORY_DATA = [
  [null, "Категория A", "Категория B"],
  ["Серия 1", 25, 40],
  ["Серия 2", 75, 60]
] as const;

export function percentSheetData(values: readonly (string | number | null)[]) {
  return [
    [null, "Категория A"],
    ...values.map((value, index) => [`Серия ${index + 1}`, value])
  ];
}
