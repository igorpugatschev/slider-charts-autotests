export const PERCENT_PRECISION_DECISION_SCHEMA = 1 as const;

export type PercentPrecisionContract =
  | "preserve-source-raw-value"
  | "quantize-to-displayed-value";

export const BAR_A115_EXPECTED_RAW_VALUE = {
  "preserve-source-raw-value": 0.12345,
  "quantize-to-displayed-value": 0.1235
} as const satisfies Record<PercentPrecisionContract, number>;

export interface PercentPrecisionDecision {
  schemaVersion: typeof PERCENT_PRECISION_DECISION_SCHEMA;
  ruleId: "BAR-A115";
  status: "approved";
  contract: PercentPrecisionContract;
  expectedRawValue: number;
  approvedByRole: "product-owner" | "accepted-product-contract";
  approvedAt: string;
  evidence: string;
}

export function validatePercentPrecisionDecision(
  input: unknown
): PercentPrecisionDecision {
  if (!isRecord(input) ||
      input.schemaVersion !== PERCENT_PRECISION_DECISION_SCHEMA ||
      input.ruleId !== "BAR-A115") {
    throw new Error("PERCENT_PRECISION_DECISION_INVALID: неверная schema или ruleId");
  }
  if (input.status !== "approved") {
    throw new Error(
      "PERCENT_PRECISION_ORACLE_REQUIRED: требуется решение product owner"
    );
  }
  if ((input.contract !== "preserve-source-raw-value" &&
       input.contract !== "quantize-to-displayed-value") ||
      typeof input.expectedRawValue !== "number" ||
      !Number.isFinite(input.expectedRawValue) ||
      (input.approvedByRole !== "product-owner" &&
       input.approvedByRole !== "accepted-product-contract") ||
      typeof input.approvedAt !== "string" ||
      !Number.isFinite(new Date(input.approvedAt).valueOf()) ||
      typeof input.evidence !== "string" ||
      input.evidence.trim() === "") {
    throw new Error(
      "PERCENT_PRECISION_DECISION_INVALID: approved decision неполон"
    );
  }
  const expectedForContract = BAR_A115_EXPECTED_RAW_VALUE[input.contract];
  if (input.expectedRawValue !== expectedForContract) {
    throw new Error(
      "PERCENT_PRECISION_DECISION_INVALID: expectedRawValue не соответствует " +
      `выбранному contract ${input.contract}`
    );
  }
  return input as unknown as PercentPrecisionDecision;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
