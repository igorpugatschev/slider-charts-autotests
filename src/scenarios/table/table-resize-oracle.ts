export const TABLE_RESIZE_MIN_SIZE = 20;
export const TABLE_DEFAULT_CELL_SIZE = { width: 200, height: 50 } as const;

export function minimumTableSize(value: number): number {
  return Math.max(TABLE_RESIZE_MIN_SIZE, value);
}

export function expectedRowHeight(
  currentHeight: number,
  requiredTextHeight: number,
  defaultHeight = TABLE_DEFAULT_CELL_SIZE.height
): number {
  return Math.max(defaultHeight, currentHeight, requiredTextHeight);
}

export function preservesVisibleTable(columns: number[], rows: number[]): boolean {
  return columns.length > 0 && rows.length > 0 &&
    columns.every(size => size >= TABLE_RESIZE_MIN_SIZE) &&
    rows.every(size => size >= TABLE_RESIZE_MIN_SIZE);
}

export function neighbourRedistribution(
  self: number,
  neighbour: number,
  delta: number
): { self: number; neighbour: number } {
  const actualDelta = Math.max(TABLE_RESIZE_MIN_SIZE - self,
    Math.min(delta, neighbour - TABLE_RESIZE_MIN_SIZE));
  return {
    self: self + actualDelta,
    neighbour: neighbour - actualDelta
  };
}
