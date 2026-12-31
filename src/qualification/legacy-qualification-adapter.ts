import {
  buildQualificationReceiptV1,
  type QualificationClaim,
  type QualificationObservation,
  type QualificationReceiptV1,
  type QualificationReceiptV1Input
} from "./qualification-receipt.js";

export interface LegacyQualificationSummary {
  status: "PASS" | "FAIL" | "NOT_RUN" | "SKIP" | "XFAIL" | string;
  expected: number;
  passed: number;
  failed: number;
  skipped: number;
  cleanup: { status: "PASS" | "FAIL" | "NOT_RUN" | string };
}

export interface LegacyQualificationAdapterInput {
  base: Omit<QualificationReceiptV1Input, "execution" | "scope" | "evidence">;
  legacy: LegacyQualificationSummary;
  observations: readonly QualificationObservation[];
  limitations: QualificationReceiptV1["scope"]["limitations"];
  evidence: QualificationReceiptV1["evidence"];
}

export function legacyExecutionPassed(legacy: LegacyQualificationSummary): boolean {
  return legacy.status === "PASS" && legacy.expected > 0 && legacy.passed === legacy.expected &&
    legacy.failed === 0 && legacy.skipped === 0 && legacy.cleanup.status === "PASS";
}

const CLAIMS: readonly QualificationClaim[] = ["ADAPTER_RUNTIME", "NORMAL_QUIT", "FORCED_CLEANUP", "SAVE_BARRIER", "REOPEN_NEW_PID"];
const EXECUTION = ["PASS", "FAIL", "NOT_RUN", "SKIP", "XFAIL"] as const;
const CLEANUP = ["PASS", "FAIL", "NOT_RUN"] as const;

/** Явно задаёт observed claims; остальные native actions остаются NOT_RUN. */
export function qualificationObservations(evidenceId: string, observedClaims: readonly QualificationClaim[]): QualificationObservation[] {
  const observed = new Set(observedClaims);
  return CLAIMS.map(claim => observed.has(claim)
    ? { claim, status: "OBSERVED", evidenceIds: [evidenceId] }
    : { claim, status: "NOT_RUN", evidenceIds: [] });
}

/**
 * Совместимый adapter поверх legacy receipt.
 *
 * Boolean PASS и counts переносятся как record, но не создают observations.
 * Каждый не переданный явно claim остаётся NOT_RUN и потому не может быть
 * квалифицирован verifier-ом.
 */
export function adaptLegacyQualificationReceiptV1(input: LegacyQualificationAdapterInput): QualificationReceiptV1 {
  const status = EXECUTION.includes(input.legacy.status as typeof EXECUTION[number])
    ? input.legacy.status as typeof EXECUTION[number]
    : "FAIL";
  const cleanupStatus = CLEANUP.includes(input.legacy.cleanup.status as typeof CLEANUP[number])
    ? input.legacy.cleanup.status as typeof CLEANUP[number]
    : "FAIL";
  const explicit = new Map(input.observations.map(observation => [observation.claim, observation]));
  return buildQualificationReceiptV1({
    ...input.base,
    execution: {
      status,
      expected: input.legacy.expected,
      passed: input.legacy.passed,
      failed: input.legacy.failed,
      skipped: input.legacy.skipped,
      cleanup: { status: cleanupStatus }
    },
    scope: {
      observations: CLAIMS.map(claim => explicit.get(claim) ?? { claim, status: "NOT_RUN", evidenceIds: [] }),
      limitations: input.limitations
    },
    evidence: input.evidence
  });
}
