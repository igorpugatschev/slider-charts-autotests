export const ROUNDING_COLUMN_CHART_TYPES = [
  {
    chartType: "bar",
    displayName: "Гистограмма с накоплением",
    roundingTarget: "stack"
  },
  {
    chartType: "100percent",
    displayName: "100% гистограмма с накоплением",
    roundingTarget: "stack"
  },
  {
    chartType: "groupedBar",
    displayName: "Гистограмма с группировкой",
    roundingTarget: "element"
  },
  {
    chartType: "mekko",
    displayName: "Диаграмма Мекко 100%",
    roundingTarget: "edge"
  },
  {
    chartType: "mekkoNonPercent",
    displayName: "Диаграмма Мекко с единицами",
    roundingTarget: "edge"
  },
  {
    chartType: "waterfall",
    displayName: "Каскадная диаграмма",
    roundingTarget: "stack"
  },
  {
    chartType: "waterfallDesc",
    displayName: "Каскадная диаграмма по убыванию",
    roundingTarget: "stack"
  },
  {
    chartType: "compositeBar",
    displayName: "Комбинированная диаграмма",
    roundingTarget: "stack"
  },
  {
    chartType: "compositeGroupedBar",
    displayName: "Комбинированная диаграмма с группировкой",
    roundingTarget: "element"
  }
] as const;

export const DEFERRED_ROUNDING_COLUMN_CHART_TYPES = [
  {
    chartType: "butterflyBar",
    displayName: "Диаграмма «Бабочка»",
    reason: "исключена до решения владельца продукта и исправления разработчиком"
  }
] as const;

export type RoundingColumnChartType =
  typeof ROUNDING_COLUMN_CHART_TYPES[number]["chartType"];

export type RoundingTarget =
  typeof ROUNDING_COLUMN_CHART_TYPES[number]["roundingTarget"];
