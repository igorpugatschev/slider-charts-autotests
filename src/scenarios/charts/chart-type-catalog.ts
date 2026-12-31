export type ChartFamily = "bar-like" | "line-area" | "xy" | "circular" | "radar" | "gantt";
export type CapabilityStatus = "CONFIRMED" | "UNKNOWN" | "NOT_APPLICABLE" | "DEFERRED";
export type ChartCapability = "axes" | "labels" | "legend" | "annotations" | "dataTable" | "rounding";

export type ChartTypeCatalogEntry = Readonly<{
  chartType: string;
  displayName: string;
  family: ChartFamily;
  directions: readonly string[];
  scaleIds: readonly string[];
  dataModel: string;
  menuProfile: string;
  researchStatus: "BASELINED" | "PILOT_COMPLETE";
  capabilities: Readonly<Record<ChartCapability, CapabilityStatus>>;
  constraints: readonly string[];
  evidence: readonly Readonly<{ path: string; symbol: string }>[];
}>;

const variants = { path: "src/views/svelte/chartSelectionScreen/chartVariants.ts", symbol: "ChartVariantOptions" } as const;
const registry = { path: "src/index.ts", symbol: "registerDefaultCharts" } as const;
const evidence = [variants, registry] as const;
const directions4 = ["up", "down", "left", "right"] as const;
const directions2 = ["up", "down"] as const;
const none = [] as const;
const c = (
  axes: CapabilityStatus, labels: CapabilityStatus, legend: CapabilityStatus,
  annotations: CapabilityStatus, dataTable: CapabilityStatus, rounding: CapabilityStatus
): Readonly<Record<ChartCapability, CapabilityStatus>> => ({ axes, labels, legend, annotations, dataTable, rounding });
const all = c("CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED");
const barNoTable = c("CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "NOT_APPLICABLE", "CONFIRMED");
const lineArea = c("CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "NOT_APPLICABLE", "NOT_APPLICABLE");
const xy = c("CONFIRMED", "CONFIRMED", "CONFIRMED", "NOT_APPLICABLE", "NOT_APPLICABLE", "NOT_APPLICABLE");

export const USER_CHART_TYPE_CATALOG = [
  { chartType: "bar", displayName: "Гистограмма с накоплением", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "stacked-segments", menuProfile: "bar", researchStatus: "PILOT_COMPLETE", capabilities: all, constraints: [], evidence },
  { chartType: "100percent", displayName: "100% гистограмма с накоплением", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "normalized-stacked-segments", menuProfile: "percent-bar", researchStatus: "BASELINED", capabilities: all, constraints: ["Требуется независимый oracle нормализации 100%."], evidence },
  { chartType: "waterfall", displayName: "Каскадная диаграмма", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "increments-and-total", menuProfile: "waterfall", researchStatus: "BASELINED", capabilities: barNoTable, constraints: ["Итоговый столбец имеет отдельную семантику."], evidence },
  { chartType: "waterfallDesc", displayName: "Каскадная диаграмма по убыванию", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "descending-increments-and-total", menuProfile: "waterfall", researchStatus: "BASELINED", capabilities: barNoTable, constraints: ["Убывающий порядок является частью data oracle."], evidence },
  { chartType: "groupedBar", displayName: "Гистограмма с группировкой", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "grouped-independent-bars", menuProfile: "grouped-bar", researchStatus: "BASELINED", capabilities: all, constraints: ["Скругление применяется к Element, а не Stack."], evidence },
  { chartType: "mekko", displayName: "Диаграмма Мекко 100%", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "normalized-variable-width-stacks", menuProfile: "mekko-percent", researchStatus: "BASELINED", capabilities: barNoTable, constraints: ["Скругление применяется к Edge; ширина входит в data oracle."], evidence },
  { chartType: "mekkoNonPercent", displayName: "Диаграмма Мекко с единицами", family: "bar-like", directions: directions4, scaleIds: ["x", "y"], dataModel: "variable-width-unit-stacks", menuProfile: "mekko-unit", researchStatus: "BASELINED", capabilities: barNoTable, constraints: ["Скругление применяется к Edge; ширина входит в data oracle."], evidence },
  { chartType: "compositeBar", displayName: "Комбинированная диаграмма", family: "bar-like", directions: directions2, scaleIds: ["x", "y", "y2"], dataModel: "stacked-bars-and-lines", menuProfile: "composite-bar", researchStatus: "BASELINED", capabilities: all, constraints: ["Тип серии и y2 требуют отдельного oracle."], evidence },
  { chartType: "compositeGroupedBar", displayName: "Комбинированная диаграмма с группировкой", family: "bar-like", directions: directions2, scaleIds: ["x", "y", "y2"], dataModel: "grouped-bars-and-lines", menuProfile: "composite-grouped-bar", researchStatus: "BASELINED", capabilities: barNoTable, constraints: ["Скругление применяется к Element; таблица данных отсутствует в меню."], evidence },
  { chartType: "butterflyBar", displayName: "Диаграмма «Бабочка»", family: "bar-like", directions: directions4, scaleIds: ["x", "x2", "y", "y2"], dataModel: "dual-sided-stacks", menuProfile: "butterfly", researchStatus: "BASELINED", capabilities: c("CONFIRMED", "CONFIRMED", "CONFIRMED", "CONFIRMED", "NOT_APPLICABLE", "DEFERRED"), constraints: ["Скругление отложено до решения владельца продукта."], evidence },
  { chartType: "line", displayName: "Линейная диаграмма", family: "line-area", directions: directions2, scaleIds: ["x", "y"], dataModel: "lines-and-points", menuProfile: "line", researchStatus: "BASELINED", capabilities: lineArea, constraints: ["Точки, линии и сглаживание требуют geometry oracle."], evidence },
  { chartType: "areaUnstacked", displayName: "Диаграмма с областями", family: "line-area", directions: directions2, scaleIds: ["x", "y"], dataModel: "independent-areas", menuProfile: "area", researchStatus: "BASELINED", capabilities: lineArea, constraints: ["Независимые области не используют oracle накопления."], evidence },
  { chartType: "area", displayName: "Диаграмма с областями и накоплением", family: "line-area", directions: directions2, scaleIds: ["x", "y"], dataModel: "stacked-areas", menuProfile: "area", researchStatus: "BASELINED", capabilities: lineArea, constraints: ["Накопление входит в data oracle."], evidence },
  { chartType: "100percentArea", displayName: "100% диаграмма с областями", family: "line-area", directions: directions2, scaleIds: ["x", "y"], dataModel: "normalized-stacked-areas", menuProfile: "percent-area", researchStatus: "BASELINED", capabilities: lineArea, constraints: ["Требуется независимый oracle нормализации 100%."], evidence },
  { chartType: "bubble", displayName: "Пузырьковая диаграмма", family: "xy", directions: none, scaleIds: ["x", "y"], dataModel: "x-y-radius", menuProfile: "bubble", researchStatus: "BASELINED", capabilities: xy, constraints: ["Размер пузырька — третий независимый домен."], evidence },
  { chartType: "scatter", displayName: "Точечная диаграмма", family: "xy", directions: none, scaleIds: ["x", "y"], dataModel: "x-y-points", menuProfile: "scatter", researchStatus: "BASELINED", capabilities: xy, constraints: ["Порядок точек не заменяет координатный oracle."], evidence },
  { chartType: "pie", displayName: "Круговая диаграмма", family: "circular", directions: none, scaleIds: none, dataModel: "arc-shares", menuProfile: "pie", researchStatus: "BASELINED", capabilities: c("NOT_APPLICABLE", "CONFIRMED", "CONFIRMED", "UNKNOWN", "NOT_APPLICABLE", "NOT_APPLICABLE"), constraints: ["Сумма, вращение и отделение требуют arc oracle."], evidence },
  { chartType: "doughnut", displayName: "Кольцевая диаграмма", family: "circular", directions: none, scaleIds: none, dataModel: "ring-shares", menuProfile: "doughnut", researchStatus: "BASELINED", capabilities: c("NOT_APPLICABLE", "CONFIRMED", "CONFIRMED", "UNKNOWN", "NOT_APPLICABLE", "NOT_APPLICABLE"), constraints: ["Внутренний радиус требует отдельной геометрической границы."], evidence },
  { chartType: "radar", displayName: "Диаграмма «Радар»", family: "radar", directions: none, scaleIds: ["r"], dataModel: "radial-series", menuProfile: "radar", researchStatus: "BASELINED", capabilities: xy, constraints: ["Радиальная шкала не эквивалентна декартовым осям."], evidence },
  { chartType: "gantt", displayName: "Диаграмма Ганта", family: "gantt", directions: none, scaleIds: none, dataModel: "tasks-milestones-dependencies", menuProfile: "gantt", researchStatus: "BASELINED", capabilities: c("CONFIRMED", "CONFIRMED", "NOT_APPLICABLE", "UNKNOWN", "NOT_APPLICABLE", "NOT_APPLICABLE"), constraints: ["Недоступна при смене типа; использует временную модель и notes table."], evidence: [...evidence, { path: "src/menus/ganttChart/index.ts", symbol: "GanttChartMenus" }] }
] as const satisfies readonly ChartTypeCatalogEntry[];

export const INTERNAL_CHART_TYPES = ["histogram", "legend", "table"] as const;

export function validateChartTypeCatalog(catalog: readonly ChartTypeCatalogEntry[] = USER_CHART_TYPE_CATALOG): string[] {
  const errors: string[] = [];
  const types = catalog.map(entry => entry.chartType);
  if (catalog.length !== 20) errors.push(`Ожидалось 20 пользовательских типов, получено ${catalog.length}.`);
  if (new Set(types).size !== types.length) errors.push("chartType должны быть уникальны.");
  for (const type of INTERNAL_CHART_TYPES) if (types.includes(type)) errors.push(`В denominator попал внутренний тип ${type}.`);
  for (const entry of catalog) {
    if (!entry.family) errors.push(`${entry.chartType}: отсутствует family.`);
    if (entry.evidence.length === 0) errors.push(`${entry.chartType}: отсутствует source evidence.`);
    if (entry.evidence.some(item => !item.path || !item.symbol)) errors.push(`${entry.chartType}: evidence требует path и symbol.`);
  }
  return errors;
}
