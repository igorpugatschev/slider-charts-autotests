export type BarXlsxOracleValue = string | number | boolean | null;

export interface BarXlsxActualCell {
  row: number;
  column: number;
  value: BarXlsxOracleValue;
  display: string;
  format: string;
  type: string;
}

export interface BarXlsxExpectedCell {
  row: number;
  column: number;
  value: BarXlsxOracleValue;
  display: string | RegExp | readonly string[];
  format: string | readonly string[];
  type: string | readonly string[];
}

export interface BarXlsxCellCheck {
  row: number;
  column: number;
  exists: boolean;
  valueMatches: boolean;
  displayMatches: boolean;
  formatMatches: boolean;
  typeMatches: boolean;
  actual?: BarXlsxActualCell;
}

export interface BarXlsxCellOracleResult {
  supported: boolean;
  countMatches: boolean;
  valueMatches: boolean;
  displayMatches: boolean;
  formatMatches: boolean;
  typeMatches: boolean;
  expectedCells: number;
  actualPopulatedCells: number;
  checks: BarXlsxCellCheck[];
}

export function inspectBarXlsxCells(
  actual: BarXlsxActualCell[],
  expected: BarXlsxExpectedCell[]
): BarXlsxCellOracleResult {
  const checks = expected.map(item => {
    const found = actual.find(cell =>
      cell.row === item.row && cell.column === item.column
    );
    return {
      row: item.row,
      column: item.column,
      exists: found !== undefined,
      valueMatches: found !== undefined && valuesEqual(found.value, item.value),
      displayMatches: found !== undefined && displayMatches(
        found.display, item.display
      ),
      formatMatches: found !== undefined && textMatches(
        found.format, item.format
      ),
      typeMatches: found !== undefined && textMatches(found.type, item.type),
      actual: found
    };
  });
  const actualPopulatedCells = actual.filter(cell =>
    cell.value !== null && cell.value !== ""
  ).length;
  const countMatches = actualPopulatedCells === expected.length;
  const valueMatches = checks.every(item => item.valueMatches);
  const displayResult = checks.every(item => item.displayMatches);
  const formatMatches = checks.every(item => item.formatMatches);
  const typeMatches = checks.every(item => item.typeMatches);
  return {
    supported: countMatches && valueMatches && displayResult &&
      formatMatches && typeMatches,
    countMatches,
    valueMatches,
    displayMatches: displayResult,
    formatMatches,
    typeMatches,
    expectedCells: expected.length,
    actualPopulatedCells,
    checks
  };
}

function displayMatches(
  actual: string,
  expected: string | RegExp | readonly string[]
): boolean {
  if (typeof expected === "string") return actual === expected;
  if (expected instanceof RegExp) {
    expected.lastIndex = 0;
    return expected.test(actual);
  }
  return expected.includes(actual);
}

function textMatches(
  actual: string,
  expected: string | readonly string[]
): boolean {
  return typeof expected === "string" ? actual === expected :
    expected.includes(actual);
}

function valuesEqual(
  actual: BarXlsxOracleValue,
  expected: BarXlsxOracleValue
): boolean {
  if (typeof actual !== "number" || typeof expected !== "number") {
    return actual === expected;
  }
  const scale = Math.max(1, Math.abs(actual), Math.abs(expected));
  return Math.abs(actual - expected) <= 1e-10 * scale;
}
