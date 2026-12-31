export type GroupedBarCell = number | null | undefined | string;

export type GroupedBarExpectedElement = Readonly<{
  seriesIndex: number;
  categoryIndex: number;
  value: number;
  start: number;
  end: number;
}>;

/**
 * Пользовательская модель группированной гистограммы: каждая числовая ячейка
 * образует отдельный столбец от нулевой линии. Соседние серии не складываются.
 */
export function expectedGroupedBars(
  series: readonly (readonly GroupedBarCell[])[]
): GroupedBarExpectedElement[] {
  const result: GroupedBarExpectedElement[] = [];
  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex += 1) {
    const row = series[seriesIndex]!;
    for (let categoryIndex = 0; categoryIndex < row.length; categoryIndex += 1) {
      const raw = row[categoryIndex];
      if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
      result.push({
        seriesIndex,
        categoryIndex,
        value: raw,
        start: Math.min(0, raw),
        end: Math.max(0, raw)
      });
    }
  }
  return result;
}

export function groupedCategoryRange(
  elements: readonly GroupedBarExpectedElement[],
  categoryIndex: number
): Readonly<{ min: number; max: number }> {
  const values = elements
    .filter(item => item.categoryIndex === categoryIndex)
    .map(item => item.value);
  return {
    min: Math.min(0, ...values),
    max: Math.max(0, ...values)
  };
}

/** Максимальный эффективный видимый радиус отдельного столбца. */
export function groupedElementRadiusLimit(width: number, height: number): number {
  return Math.min(Math.abs(width), Math.abs(height)) / 2;
}

export function expectedGroupedElementRadius(
  percent: number,
  width: number,
  height: number
): number {
  const normalized = Math.min(100, Math.max(0, percent)) / 100;
  return groupedElementRadiusLimit(width, height) * normalized;
}

export type GroupedSortVariant = "none" | "asc" | "desc" | "reverse";

export function expectedGroupedSeriesOrder(
  values: readonly number[],
  variant: GroupedSortVariant
): number[] {
  const indexed = values.map((value, origin) => ({ value, origin }));
  if (variant === "reverse") return indexed.reverse().map(item => item.origin);
  if (variant === "asc") indexed.sort((a, b) => a.value - b.value);
  if (variant === "desc") indexed.sort((a, b) => b.value - a.value);
  return indexed.map(item => item.origin);
}

export function expectedGroupedCategoryOrder(
  series: readonly (readonly number[])[],
  variant: GroupedSortVariant
): number[] {
  const categoryCount = Math.max(0, ...series.map(row => row.length));
  const indexed = Array.from({ length: categoryCount }, (_, origin) => ({
    origin,
    sum: series.reduce((sum, row) => sum + (row[origin] ?? 0), 0)
  }));
  if (variant === "reverse") return indexed.reverse().map(item => item.origin);
  if (variant === "asc") indexed.sort((a, b) => a.sum - b.sum);
  if (variant === "desc") indexed.sort((a, b) => b.sum - a.sum);
  return indexed.map(item => item.origin);
}
