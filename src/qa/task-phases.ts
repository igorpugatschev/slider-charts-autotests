export type QaPhase = "context-review" | "product-testing" | "release-regression" | "publication-review";

export type Lifecycle =
  | "CONTEXT_REVIEW"
  | "TEST_BASIS_APPROVED"
  | "PRODUCT_TESTING"
  | "PRODUCT_VERDICT_READY"
  | "RELEASE_REGRESSION"
  | "REGRESSION_RESULT_READY"
  | "USER_REVIEW"
  | "PUBLICATION_APPROVED"
  | "PUBLISHED_AND_READ_BACK";

export const LIFECYCLE: Lifecycle[] = [
  "CONTEXT_REVIEW",
  "TEST_BASIS_APPROVED",
  "PRODUCT_TESTING",
  "PRODUCT_VERDICT_READY",
  "RELEASE_REGRESSION",
  "REGRESSION_RESULT_READY",
  "USER_REVIEW",
  "PUBLICATION_APPROVED",
  "PUBLISHED_AND_READ_BACK",
];

export type PhaseOutcome = "RUN" | "REFUSED";

export interface PhaseGate {
  phase: QaPhase;
  entryLifecycle: Lifecycle[];
  producesLifecycle: Lifecycle;
  /** Что фаза обязана оставить после себя, кроме перехода жизненного цикла. */
  requiredEvidence: string[];
}

export const PHASE_GATES: PhaseGate[] = [
  {
    phase: "context-review",
    entryLifecycle: ["CONTEXT_REVIEW"],
    producesLifecycle: "TEST_BASIS_APPROVED",
    requiredEvidence: ["источники с хешами", "требования с provenance", "решения oracle", "contextBasisId"],
  },
  {
    phase: "product-testing",
    entryLifecycle: ["TEST_BASIS_APPROVED", "PRODUCT_TESTING"],
    producesLifecycle: "PRODUCT_VERDICT_READY",
    requiredEvidence: ["runtimeBasisId", "результаты по platform×host", "cleanup", "evidence"],
  },
  {
    phase: "release-regression",
    entryLifecycle: ["PRODUCT_VERDICT_READY", "RELEASE_REGRESSION"],
    producesLifecycle: "REGRESSION_RESULT_READY",
    requiredEvidence: ["новый runtimeBasisId", "targeted scope с причиной", "дельта контекста и payload"],
  },
  {
    phase: "publication-review",
    entryLifecycle: ["USER_REVIEW", "PUBLICATION_APPROVED"],
    producesLifecycle: "PUBLISHED_AND_READ_BACK",
    requiredEvidence: ["user review", "отдельный approval", "receipt публикации", "read-back"],
  },
];

export interface PlatformRow {
  platform: "macos" | "windows" | "linux";
  host: string;
  state: "PASS" | "FAIL" | "BLOCKED" | "SCOPED" | "NOT_RUN";
  evidence?: string | null;
}

export interface PlatformSummary {
  measured: number;
  notRun: number;
  scoped: number;
  failing: string[];
  blocked: string[];
  verdict: "PASS" | "FAIL" | "BLOCKED" | "SCOPED" | "NOT_RUN";
}

/** Итог считается только по измеренным строкам; NOT_RUN никогда не превращается в PASS. */
export function summarizePlatforms(rows: PlatformRow[]): PlatformSummary {
  const failing = rows.filter(row => row.state === "FAIL").map(row => `${row.platform}×${row.host}`);
  const blocked = rows.filter(row => row.state === "BLOCKED").map(row => `${row.platform}×${row.host}`);
  const measured = rows.filter(row => row.state === "PASS" || row.state === "FAIL").length;
  const notRun = rows.filter(row => row.state === "NOT_RUN").length;
  const scoped = rows.filter(row => row.state === "SCOPED").length;
  let verdict: PlatformSummary["verdict"];
  if (failing.length > 0) verdict = "FAIL";
  else if (blocked.length > 0) verdict = "BLOCKED";
  else if (measured > 0 && notRun === 0 && scoped === 0) verdict = "PASS";
  else if (measured === 0) verdict = "NOT_RUN";
  else verdict = "SCOPED";
  return { measured, notRun, scoped, failing, blocked, verdict };
}

export interface PhaseDecision {
  outcome: PhaseOutcome;
  phase: QaPhase;
  lifecycle: string;
  nextLifecycle: Lifecycle | null;
  reasons: string[];
}

export interface TaskPhaseState {
  schema_version?: unknown;
  schemaVersion?: unknown;
  task_id?: unknown;
  taskId?: unknown;
  lifecycle?: unknown;
  context_review?: { contextBasisId?: unknown; approval?: { basisId?: unknown; status?: unknown } };
  contextReview?: { contextBasisId?: unknown; approval?: { basisId?: unknown; status?: unknown } };
  product_testing?: { verdict?: unknown };
  productTesting?: { verdict?: unknown };
  release_regression?: { targetScope?: readonly unknown[] };
  releaseRegression?: { targetScope?: readonly unknown[] };
  publication?: { userReviewed?: unknown; approval?: { status?: unknown } };
}

type StateInput = TaskPhaseState | null | undefined;

// Каноническое состояние control-plane v3 использует camelCase, legacy-состояния — snake_case.
// Принимаем оба варианта на границе gate; при конфликте aliases отказываем (fail-closed).
const STATE_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["schema_version", "schemaVersion"],
  ["task_id", "taskId"],
  ["context_review", "contextReview"],
  ["product_testing", "productTesting"],
  ["release_regression", "releaseRegression"],
];

export function normalizeState(input: StateInput): { state: StateInput; conflicts: string[] } {
  if (!input || typeof input !== "object") return { state: input, conflicts: [] };
  const raw = input as Record<string, unknown>;
  const next: Record<string, unknown> = { ...raw };
  const conflicts: string[] = [];
  for (const [legacy, canonical] of STATE_ALIASES) {
    const legacyValue = raw[legacy];
    const canonicalValue = raw[canonical];
    if (legacyValue !== undefined && canonicalValue !== undefined) {
      if (JSON.stringify(legacyValue) !== JSON.stringify(canonicalValue)) conflicts.push(`STATE_ALIAS_CONFLICT_${legacy.toUpperCase()}`);
      continue;
    }
    if (legacyValue === undefined && canonicalValue !== undefined) next[legacy] = canonicalValue;
  }
  return { state: next as TaskPhaseState, conflicts };
}

function stateReasons(state: StateInput, lifecycle: string): string[] {
  const reasons: string[] = [];
  if (!LIFECYCLE.includes(lifecycle as Lifecycle)) reasons.push("LIFECYCLE_UNKNOWN");
  if (state?.schema_version !== 3) reasons.push("STATE_SCHEMA_NOT_V3");
  if (!state?.context_review || !state?.product_testing || !state?.release_regression || !state?.publication) {
    reasons.push("STATE_SECTIONS_MISSING");
  }
  return reasons;
}

function basisReasons(state: StateInput): string[] {
  const review = state?.context_review;
  const approvalBasis = review?.approval?.basisId;
  const basis = review?.contextBasisId;
  return approvalBasis && basis && approvalBasis !== basis ? ["TEST_BASIS_STALE"] : [];
}

function productReasons(state: StateInput): string[] {
  const review = state?.context_review;
  const approval = review?.approval;
  if (approval?.status !== "APPROVED") return ["TEST_BASIS_NOT_APPROVED"];
  const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.length > 0;
  const basis = review?.contextBasisId;
  const approvalBasis = approval.basisId;
  // Оба базиса обязательны и непусты; только затем сравниваем равенство.
  if (!nonEmpty(basis) || !nonEmpty(approvalBasis) || approvalBasis !== basis) return ["TEST_BASIS_APPROVAL_BASIS_MISMATCH"];
  return [];
}

function regressionReasons(state: StateInput): string[] {
  const reasons: string[] = [];
  if (!state?.product_testing?.verdict) reasons.push("PRODUCT_VERDICT_MISSING");
  if (!state?.release_regression?.targetScope?.length) reasons.push("REGRESSION_SCOPE_EMPTY");
  return reasons;
}

function publicationReasons(state: StateInput): string[] {
  const publication = state?.publication;
  const reasons: string[] = [];
  if (publication?.userReviewed !== true) reasons.push("USER_REVIEW_REQUIRED");
  if (publication?.approval?.status !== "APPROVED") reasons.push("PUBLICATION_APPROVAL_REQUIRED");
  return reasons;
}

const validators: Record<QaPhase, (state: StateInput) => string[]> = {
  "context-review": () => [],
  "product-testing": productReasons,
  "release-regression": regressionReasons,
  "publication-review": publicationReasons,
};

export function gatePhase(phase: QaPhase, input: StateInput): PhaseDecision {
  const gate = PHASE_GATES.find(item => item.phase === phase);
  if (!gate) {
    return { outcome: "REFUSED", phase, lifecycle: String(input?.lifecycle), nextLifecycle: null, reasons: ["PHASE_UNKNOWN"] };
  }
  const normalized = normalizeState(input);
  const state = normalized.state;
  const lifecycle = String(state?.lifecycle ?? "");
  const reasons = [...normalized.conflicts, ...stateReasons(state, lifecycle)];
  if (reasons.length === 0 && !gate.entryLifecycle.includes(lifecycle as Lifecycle)) {
    reasons.push(`PHASE_NOT_AVAILABLE_AT_${lifecycle}`);
  }
  if (reasons.length === 0) reasons.push(...basisReasons(state));
  if (reasons.length === 0) reasons.push(...validators[phase](state));
  return {
    outcome: reasons.length === 0 ? "RUN" : "REFUSED",
    phase,
    lifecycle,
    nextLifecycle: reasons.length === 0 ? gate.producesLifecycle : null,
    reasons,
  };
}
