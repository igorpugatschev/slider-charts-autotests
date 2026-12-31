export type PercentTotalRowDecision = Readonly<{
  id: string;
  enabled: boolean;
  editedTotal: number | null;
  lifecycle: "runtime" | "save-reopen" | "restart";
  expectedVisible: boolean;
  expectedLabel: "100%=" | null;
  expectedTotal: number | null;
}>;

export const PERCENT_TOTAL_ROW_DECISIONS: readonly PercentTotalRowDecision[] = [
  {
    id: "total-row-off",
    enabled: false,
    editedTotal: null,
    lifecycle: "runtime",
    expectedVisible: false,
    expectedLabel: null,
    expectedTotal: null
  },
  {
    id: "total-row-on-default",
    enabled: true,
    editedTotal: null,
    lifecycle: "runtime",
    expectedVisible: true,
    expectedLabel: "100%=",
    expectedTotal: 100
  },
  {
    id: "total-row-on-edited",
    enabled: true,
    editedTotal: 80,
    lifecycle: "runtime",
    expectedVisible: true,
    expectedLabel: "100%=",
    expectedTotal: 80
  },
  {
    id: "total-row-save-reopen",
    enabled: true,
    editedTotal: 80,
    lifecycle: "save-reopen",
    expectedVisible: true,
    expectedLabel: "100%=",
    expectedTotal: 80
  },
  {
    id: "total-row-restart",
    enabled: true,
    editedTotal: 80,
    lifecycle: "restart",
    expectedVisible: true,
    expectedLabel: "100%=",
    expectedTotal: 80
  }
];

export type PercentAxisDecision = Readonly<{
  direction: "up" | "down" | "left" | "right";
  indexAxis: "x" | "y";
  valueAxis: "x" | "y";
  expectedReverse: boolean;
  expectedSuffix: "%";
}>;

export const PERCENT_AXIS_DECISIONS: readonly PercentAxisDecision[] = [
  { direction: "up", indexAxis: "x", valueAxis: "y", expectedReverse: false, expectedSuffix: "%" },
  { direction: "down", indexAxis: "x", valueAxis: "y", expectedReverse: true, expectedSuffix: "%" },
  { direction: "left", indexAxis: "y", valueAxis: "x", expectedReverse: true, expectedSuffix: "%" },
  { direction: "right", indexAxis: "y", valueAxis: "x", expectedReverse: false, expectedSuffix: "%" }
];
