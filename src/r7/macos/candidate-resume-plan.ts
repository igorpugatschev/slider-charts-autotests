import type { CandidateRawCase, CandidateRawStatus } from "./candidate-run-audit.js";
export type CandidateSourceHash = { file: string; sourceSha256: string };
export type CandidateResumeCase = { caseID: string; file: string; line: number };
const statuses: CandidateRawStatus[] = ["RAW_PASSED", "RAW_FAILED", "SKIPPED", "TIMED_OUT", "INTERRUPTED", "NOT_RUN"];
function invalid(code: string): never { throw new Error(`MAC_CANDIDATE_RESUME_INVALID:${code}`); }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("STRUCTURE");
  return value as Record<string, unknown>;
}
function parseCase(caseID: unknown): CandidateResumeCase {
  if (typeof caseID !== "string") invalid("CASE_ID");
  const match = /^([\w.-]+\.spec\.ts):([1-9]\d*):([^\r\n]+)$/.exec(caseID);
  if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) >= Number.MAX_SAFE_INTEGER) invalid("CASE_ID");
  return { caseID, file: match[1]!, line: Number(match[2]) + 1 };
}
function keys(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length) invalid("CASE_LIST");
  const result = value.map(item => parseCase(item).caseID);
  if (new Set(result).size !== result.length) invalid("DUPLICATE_CASE_ID");
  return result;
}
function hashes(value: unknown): Map<string, string> {
  if (!Array.isArray(value) || !value.length) invalid("SOURCE_HASH_LIST");
  const result = new Map<string, string>();
  for (const item of value) {
    const row = object(item);
    if (typeof row.file !== "string" || !/^[\w.-]+\.spec\.ts$/.test(row.file) || typeof row.sourceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(row.sourceSha256)) invalid("SOURCE_HASH");
    if (result.has(row.file)) invalid("DUPLICATE_SOURCE_FILE");
    result.set(row.file, row.sourceSha256);
  }
  return result;
}
/** Планирует только NOT_RUN: без GUI, повторов skipped и изменения ledger. */
export function planMacCandidateResume(input: { previousBasis: unknown; audit: unknown; currentMappedKeys: unknown; previousSourceHashes: unknown; currentSourceHashes: unknown }): CandidateResumeCase[] {
  const basis = object(input.previousBasis), previous = keys(basis.mappedKeys), current = keys(input.currentMappedKeys);
  if (basis.originalCases !== previous.length || basis.generatedCases !== previous.length) invalid("BASIS_DENOMINATOR");
  if (JSON.stringify([...previous].sort()) !== JSON.stringify([...current].sort())) invalid("COLLECTION_CHANGED");
  const oldHashes = hashes(input.previousSourceHashes), newHashes = hashes(input.currentSourceHashes);
  if (oldHashes.size !== newHashes.size || [...oldHashes].some(([file, hash]) => newHashes.get(file) !== hash)) invalid("SOURCE_CHANGED");
  if (previous.some(key => !oldHashes.has(parseCase(key).file))) invalid("SOURCE_COVERAGE");
  const audit = object(input.audit), counts = object(audit.counts);
  if (audit.auditStatus !== "RAW_AUDIT" || audit.total !== previous.length || !Array.isArray(audit.cases) || audit.cases.length !== previous.length) invalid("AUDIT_DENOMINATOR");
  const seen = new Set<string>(), actualCounts = Object.fromEntries(statuses.map(status => [status, 0])) as Record<CandidateRawStatus, number>;
  const plan: CandidateResumeCase[] = [];
  for (const value of audit.cases) {
    const row = object(value), parsed = parseCase(row.caseID);
    if (!previous.includes(parsed.caseID)) invalid("FOREIGN_CASE_ID");
    if (seen.has(parsed.caseID)) invalid("DUPLICATE_AUDIT_CASE");
    seen.add(parsed.caseID);
    if (!statuses.includes(row.actualStatus as CandidateRawStatus)) invalid("ACTUAL_STATUS");
    const status = row.actualStatus as CandidateRawStatus;
    if (row.attemptCount !== (status === "NOT_RUN" ? 0 : 1)) invalid("ATTEMPT_COUNT");
    actualCounts[status]++;
    if (status === "NOT_RUN") plan.push(parsed);
  }
  if (statuses.some(status => counts[status] !== actualCounts[status]) || audit.remaining !== plan.length) invalid("AUDIT_COUNTS");
  if (!plan.length) invalid("NO_NOT_RUN");
  return plan;
}

export type MacCandidateAudit = {
  auditStatus: "RAW_AUDIT"; total: number; counts: Record<CandidateRawStatus, number>; remaining: number;
  runnerErrorCount: number; collectionGroups: number; executionGroups: number; cases: CandidateRawCase[];
};
function validatedAudit(value: unknown): MacCandidateAudit {
  const audit = object(value), counts = object(audit.counts);
  if (audit.auditStatus !== "RAW_AUDIT" || !Array.isArray(audit.cases) || !audit.cases.length || audit.total !== audit.cases.length) invalid("AUDIT_DENOMINATOR");
  const seen = new Set<string>(), actualCounts = Object.fromEntries(statuses.map(status => [status, 0])) as Record<CandidateRawStatus, number>;
  const cases = audit.cases.map(value => {
    const row = object(value), { caseID } = parseCase(row.caseID);
    if (seen.has(caseID)) invalid("DUPLICATE_AUDIT_CASE");
    seen.add(caseID);
    if (!statuses.includes(row.actualStatus as CandidateRawStatus)) invalid("ACTUAL_STATUS");
    const actualStatus = row.actualStatus as CandidateRawStatus;
    if (row.attemptCount !== (actualStatus === "NOT_RUN" ? 0 : 1)) invalid("ATTEMPT_COUNT");
    actualCounts[actualStatus]++;
    return { caseID, actualStatus, attemptCount: row.attemptCount as number };
  });
  if (statuses.some(status => counts[status] !== actualCounts[status]) || audit.remaining !== actualCounts.NOT_RUN) invalid("AUDIT_COUNTS");
  for (const field of ["runnerErrorCount", "collectionGroups", "executionGroups"]) {
    if (!Number.isSafeInteger(audit[field]) || (audit[field] as number) < 0) invalid("AUDIT_METADATA");
  }
  return { auditStatus: "RAW_AUDIT", total: cases.length, counts: actualCounts, remaining: actualCounts.NOT_RUN,
    runnerErrorCount: audit.runnerErrorCount as number, collectionGroups: audit.collectionGroups as number,
    executionGroups: audit.executionGroups as number, cases };
}
/** Объединяет независимые попытки цепочки; повтор уже проведённого случая запрещён. */
export function mergeMacCandidateAudits(previousAudit: unknown, currentAudit: unknown): MacCandidateAudit {
  const previous = validatedAudit(previousAudit), current = validatedAudit(currentAudit);
  if (previous.total !== current.total || previous.cases.some((row, index) => row.caseID !== current.cases[index]?.caseID)) invalid("AUDIT_BASIS_CHANGED");
  const counts = Object.fromEntries(statuses.map(status => [status, 0])) as Record<CandidateRawStatus, number>;
  const cases = previous.cases.map((before, index) => {
    const after = current.cases[index]!;
    if (before.attemptCount && after.attemptCount) invalid("DUPLICATE_ATTEMPT");
    const row = before.attemptCount ? before : after;
    counts[row.actualStatus]++;
    return { ...row };
  });
  const sum = (field: "runnerErrorCount" | "collectionGroups" | "executionGroups") => {
    const value = previous[field] + current[field];
    if (!Number.isSafeInteger(value)) invalid("AUDIT_METADATA_OVERFLOW");
    return value;
  };
  return { auditStatus: "RAW_AUDIT", total: cases.length, counts, remaining: counts.NOT_RUN, cases,
    runnerErrorCount: sum("runnerErrorCount"), collectionGroups: sum("collectionGroups"), executionGroups: sum("executionGroups") };
}


/** Playwright line selector может выбрать несколько параметризованных tests одной строки. */
export function macResumeTitleGrep(caseID: string): string {
  const title=parseCase(caseID).caseID.replace(/^[^:]+:[0-9]+:/, "");
  return `(?:^| )${title.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}$`;
}
