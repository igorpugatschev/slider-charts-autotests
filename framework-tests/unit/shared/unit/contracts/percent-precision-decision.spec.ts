import { expect, test } from "@playwright/test";

import {
  validatePercentPrecisionDecision
} from "../../../../../src/contracts/percent-precision-decision.js";

test("BAR-A115 остаётся ORACLE_REQUIRED для pending decision", () => {
  expect(() => validatePercentPrecisionDecision({
    schemaVersion: 1,
    ruleId: "BAR-A115",
    status: "pending"
  })).toThrow(/PERCENT_PRECISION_ORACLE_REQUIRED/);
});

test("BAR-A115 принимает только полное решение product owner", () => {
  const decision = {
    schemaVersion: 1,
    ruleId: "BAR-A115",
    status: "approved",
    contract: "preserve-source-raw-value",
    expectedRawValue: 0.12345,
    approvedByRole: "product-owner",
    approvedAt: "2026-08-22T12:00:00.000Z",
    evidence: "product-owner decision reference"
  } as const;
  expect(validatePercentPrecisionDecision(decision)).toEqual(decision);
});

test("BAR-A115 принимает подтверждённый Excel-подобный product contract", () => {
  const decision = {
    schemaVersion: 1,
    ruleId: "BAR-A115",
    status: "approved",
    contract: "preserve-source-raw-value",
    expectedRawValue: 0.12345,
    approvedByRole: "accepted-product-contract",
    approvedAt: "2026-08-24T09:00:00.000Z",
    evidence: "Excel display format does not alter underlying value"
  } as const;
  expect(validatePercentPrecisionDecision(decision)).toEqual(decision);
});

test("BAR-A115 не принимает approved без независимого evidence", () => {
  expect(() => validatePercentPrecisionDecision({
    schemaVersion: 1,
    ruleId: "BAR-A115",
    status: "approved",
    contract: "quantize-to-displayed-value",
    expectedRawValue: 0.1235,
    approvedByRole: "product-owner",
    approvedAt: "2026-08-22T12:00:00.000Z",
    evidence: ""
  })).toThrow(/PERCENT_PRECISION_DECISION_INVALID/);
});

test("BAR-A115 отклоняет expected value от другого precision-контракта", () => {
  expect(() => validatePercentPrecisionDecision({
    schemaVersion: 1,
    ruleId: "BAR-A115",
    status: "approved",
    contract: "preserve-source-raw-value",
    expectedRawValue: 0.1235,
    approvedByRole: "product-owner",
    approvedAt: "2026-08-22T12:00:00.000Z",
    evidence: "product-owner decision reference"
  })).toThrow(/expectedRawValue не соответствует/);
});
