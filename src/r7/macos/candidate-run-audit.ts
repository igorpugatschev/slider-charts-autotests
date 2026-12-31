import path from "node:path";

export type CandidateRawStatus = "RAW_PASSED" | "RAW_FAILED" | "SKIPPED" | "TIMED_OUT" | "INTERRUPTED" | "NOT_RUN";
export type CandidateRawCase = { caseID: string; actualStatus: CandidateRawStatus; attemptCount: number };
const statuses: Record<string, CandidateRawStatus> = { passed: "RAW_PASSED", failed: "RAW_FAILED", skipped: "SKIPPED", timedOut: "TIMED_OUT", interrupted: "INTERRUPTED" };
function invalid(code: string): never { throw new Error(`MAC_CANDIDATE_AUDIT_INVALID:${code}`); }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("STRUCTURE");
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] { if (!Array.isArray(value)) invalid("ARRAY_REQUIRED"); return value; }
function keyList(value: unknown): string[] {
  const keys = array(value);
  if (keys.some(key => typeof key !== "string" || !/^[\w.-]+\.spec\.ts:[1-9]\d*:[^\r\n]+$/.test(key))) invalid("CASE_ID");
  if (new Set(keys).size !== keys.length) invalid("DUPLICATE_CASE_ID");
  return keys as string[];
}

/** Допускается только канонический group-N.json прямо внутри явно указанного run folder. */
export function resolveCandidateReportPath(folder: string, value: unknown, group: number): string | null {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(group) || group < 0) invalid("GROUP_INDEX");
  const filename = `group-${group}.json`, expected = path.join(path.resolve(folder), filename);
  if (value !== filename && value !== expected) invalid("REPORT_PATH");
  return expected;
}

/** Raw execution accounting; RAW_PASSED никогда не является product acceptance. */
export function auditMacCandidateRun(basisValue: unknown, manifestValue: unknown, reports: Readonly<Record<string, unknown>>) {
  const basis = object(basisValue), manifest = object(manifestValue), keys = keyList(basis.mappedKeys);
  if (!keys.length || basis.originalCases !== keys.length || basis.generatedCases !== keys.length) invalid("BASIS_DENOMINATOR");
  const cases = new Map<string, CandidateRawCase>(keys.map(caseID => [caseID, { caseID, actualStatus: "NOT_RUN", attemptCount: 0 }]));
  const assigned = new Set<string>(), usedReports = new Set<string>();
  let runnerErrorCount = 0, collectionGroups = 0, executionGroups = 0;
  const groups = array(manifest.groups);
  for (const [index, value] of groups.entries()) {
    const group = object(value);
    if (group.group !== index) invalid("GROUP_INDEX");
    if (group.mode !== "execution" && group.mode !== "collection") invalid("GROUP_MODE");
    const expected = keyList(group.mappedKeys);
    if (group.cases !== expected.length || !expected.length) invalid("GROUP_DENOMINATOR");
    for (const key of expected) {
      if (!cases.has(key)) invalid("FOREIGN_CASE_ID");
      if (assigned.has(key)) invalid("DUPLICATE_GROUP_CASE");
      assigned.add(key);
    }
    if (group.mode === "collection") { collectionGroups++; continue; }
    executionGroups++;
    if (group.report === null || group.report === undefined) continue;
    const reportName = `group-${index}.json`;
    if (!Object.hasOwn(reports, reportName)) invalid("REPORT_MISSING");
    usedReports.add(reportName);
    const report = object(reports[reportName]), seen = new Set<string>();
    runnerErrorCount += array(report.errors).length;
    function visit(suiteValue: unknown): void {
      const suite = object(suiteValue);
      for (const specValue of suite.specs === undefined ? [] : array(suite.specs)) {
        const spec = object(specValue);
        if (typeof spec.file !== "string" || typeof spec.title !== "string" || !Number.isSafeInteger(spec.line) || (spec.line as number) < 2) invalid("SPEC_STRUCTURE");
        // Отчёт может быть скопирован с Windows; basename не зависит от ОС аудитора.
        const filename = path.win32.basename(spec.file);
        const key = `${filename}:${(spec.line as number) - 1}:${spec.title}`;
        if (!expected.includes(key) || !cases.has(key)) invalid("FOREIGN_CASE_ID");
        if (seen.has(key)) invalid("DUPLICATE_REPORT_CASE");
        seen.add(key);
        const tests = array(spec.tests);
        if (tests.length !== 1) invalid("MULTIPLE_PROJECT_TESTS");
        const test = object(tests[0]), attempts = array(test.results);
        if (attempts.length > 1) invalid("RETRIES_NOT_SUPPORTED");
        if (!attempts.length) continue;
        const attempt = object(attempts[0]), status = typeof attempt.status === "string" && Object.hasOwn(statuses, attempt.status) ? statuses[attempt.status] : undefined;
        if (!status) invalid("ACTUAL_STATUS");
        if (attempt.errors !== undefined && !Array.isArray(attempt.errors)) invalid("ATTEMPT_ERRORS_STRUCTURE");
        if (status === "RAW_PASSED" && (attempt.error != null || (Array.isArray(attempt.errors) && attempt.errors.length))) invalid("PASSED_WITH_ERRORS");
        // Report-level errors are counted independently; they never discard these actual attempts.
        cases.set(key, { caseID: key, actualStatus: status, attemptCount: 1 });
      }
      for (const nested of suite.suites === undefined ? [] : array(suite.suites)) visit(nested);
    }
    for (const suite of array(report.suites)) visit(suite);
    if (seen.size !== expected.length) invalid("REPORT_DENOMINATOR");
  }
  if (Object.keys(reports).some(name => !usedReports.has(name))) invalid("UNREFERENCED_REPORT");
  const counts: Record<CandidateRawStatus, number> = { RAW_PASSED: 0, RAW_FAILED: 0, SKIPPED: 0, TIMED_OUT: 0, INTERRUPTED: 0, NOT_RUN: 0 };
  const rows = [...cases.values()];
  for (const row of rows) counts[row.actualStatus]++;
  return { auditStatus: "RAW_AUDIT" as const, total: rows.length, counts, remaining: counts.NOT_RUN,
    runnerErrorCount, collectionGroups, executionGroups, cases: rows };
}
