
import { expect,test } from "@playwright/test";
import path from "node:path";
import { basis,keys,manifest,spec } from "../../../../../shared-tests/shared/unit/r7/mac-candidate-run-audit.support.js";
import { auditMacCandidateRun,resolveCandidateReportPath } from "../../../../../src/r7/macos/candidate-run-audit.js";
export function register01(){

test("Аудит maxFailures сохраняет failed, пустые attempts — NOT_RUN, global errors отдельно", () => {
  const report = { suites: [{ specs: [spec(0, [{ status: "failed" }]), spec(1, [])] }], errors: [{ message: "секретное сообщение не должно выводиться" }], stats: { skipped: 1 } };
  const audit = auditMacCandidateRun(basis, manifest(), { "group-0.json": report });
  expect(audit.counts).toMatchObject({ RAW_FAILED: 1, NOT_RUN: 2, SKIPPED: 0 });
  expect(audit.runnerErrorCount).toBe(1);
  expect(audit.remaining).toBe(2);
  expect(JSON.stringify(audit)).not.toContain("секретное сообщение");
});
}

export function register02(){

test("Полный denominator336: один failure из19 и18 пустых attempts не становятся skipped", () => {
  const mappedKeys = Array.from({ length: 336 }, (_, index) => `sample.spec.ts:${index + 1}:случай ${index}`);
  const specs = mappedKeys.slice(0, 19).map((_, index) => ({ file: "sample.spec.ts", line: index + 2, title: `случай ${index}`, tests: [{ results: index === 0 ? [{ status: "failed" }] : [] }] }));
  const audit = auditMacCandidateRun({ originalCases: 336, generatedCases: 336, mappedKeys }, { groups: [{ group: 0, mode: "execution", cases: 19, mappedKeys: mappedKeys.slice(0, 19), report: "group-0.json" }] }, { "group-0.json": { errors: [{ message: "maxFailures" }], stats: { skipped: 18 }, suites: [{ specs }] } });
  expect(audit.counts).toEqual({ RAW_PASSED: 0, RAW_FAILED: 1, SKIPPED: 0, TIMED_OUT: 0, INTERRUPTED: 0, NOT_RUN: 335 });
  expect(audit.runnerErrorCount).toBe(1);
  expect(audit.cases.reduce((sum, row) => sum + row.attemptCount, 0)).toBe(1);
});
}

export function register03(){

test("Аудит отличает actual skipped и не выдаёт product PASS", () => {
  const report = { suites: [{ suites: [{ specs: [spec(0, [{ status: "passed" }]), spec(1, [{ status: "skipped" }])] }] }], errors: [] };
  const audit = auditMacCandidateRun(basis, manifest(), { "group-0.json": report });
  expect(audit.cases.map(row => [row.actualStatus, row.attemptCount])).toEqual([["RAW_PASSED", 1], ["SKIPPED", 1], ["NOT_RUN", 0]]);
  expect(audit.auditStatus).toBe("RAW_AUDIT");
});
}

export function register04(){

test("Windows generated paths сопоставляются с platform-independent case IDs", () => {
  const report = { errors: [], suites: [{ specs: [{ ...spec(0, [{ status: "passed", errors: [] }]), file: "C:\\artifacts\\windows-candidate-specs-test\\example.spec.ts" }] }] };
  const audit = auditMacCandidateRun(basis, manifest([keys[0]!]), { "group-0.json": report });
  expect(audit.cases[0]).toEqual({ caseID: keys[0], actualStatus: "RAW_PASSED", attemptCount: 1 });
});
}

export function register05(){

test("Collection и blocked group без report не создают попыток", () => {
  expect(auditMacCandidateRun(basis, { groups: [{ ...manifest().groups[0], mode: "collection", report: null }] }, {}).counts.NOT_RUN).toBe(3);
  expect(auditMacCandidateRun(basis, { groups: [{ ...manifest().groups[0], report: null }] }, {}).counts.NOT_RUN).toBe(3);
});
}

export function register06(){

for (const status of ["timedOut", "interrupted"]) test(`Аудит сохраняет actual ${status}`, () => {
  const audit = auditMacCandidateRun(basis, manifest([keys[0]!]), { "group-0.json": { errors: [], suites: [{ specs: [spec(0, [{ status }])] }] } });
  expect(audit.cases[0]!.actualStatus).toBe(status === "timedOut" ? "TIMED_OUT" : "INTERRUPTED");
});
}

export function register07(){

test("Повторы, чужие IDs, неправильные offsets и incomplete структуры отклоняются", () => {
  const good = { errors: [], suites: [{ specs: [spec(0, [{ status: "passed" }]), spec(1, [])] }] };
  const variants = [
    { errors: [], suites: [{ specs: [spec(0, [{ status: "passed" }, { status: "passed" }]), spec(1, [])] }] },
    { errors: [], suites: [{ specs: [{ ...spec(0, []), title: "чужой" }, spec(1, [])] }] },
    { errors: [], suites: [{ specs: [{ ...spec(0, []), line: 10 }, spec(1, [])] }] },
    { errors: [], suites: [{ specs: [spec(0, [])] }] },
    { errors: [], suites: [{ specs: [spec(0, []), spec(0, [])] }] },
    { suites: [] },
    { errors: [], suites: [{ specs: [spec(0, [{ status: "unknown" }]), spec(1, [])] }] },
    { errors: [], suites: [{ specs: [spec(0, [{ status: "constructor" }]), spec(1, [])] }] },
    { errors: [], suites: [{ specs: [spec(0, [{ status: "passed", error: { message: "ошибка" } }]), spec(1, [])] }] },
    { errors: [], suites: [{ specs: [spec(0, [{ status: "passed", errors: [{ message: "ошибка" }] }]), spec(1, [])] }] },
    { errors: [], suites: [{ specs: [spec(0, [{ status: "passed", errors: {} }]), spec(1, [])] }] }
  ];
  for (const report of variants) expect(() => auditMacCandidateRun(basis, manifest(), { "group-0.json": report })).toThrow("MAC_CANDIDATE_AUDIT_INVALID");
  expect(() => auditMacCandidateRun(basis, manifest(), {})).toThrow("REPORT_MISSING");
  expect(() => auditMacCandidateRun({ ...basis, mappedKeys: [keys[0], keys[0], keys[2]] }, manifest(), { "group-0.json": good })).toThrow("DUPLICATE_CASE_ID");
  expect(() => auditMacCandidateRun(basis, { groups: [{ ...manifest().groups[0], mappedKeys: ["foreign.spec.ts:1:чужой"], cases: 1 }] }, {})).toThrow("FOREIGN_CASE_ID");
  expect(() => auditMacCandidateRun(basis, manifest(), { "group-0.json": good, "group-1.json": good })).toThrow("UNREFERENCED_REPORT");
});
}

export function register08(){

test("Report path не может уйти из явно указанного run folder", () => {
  const folder = path.resolve("synthetic-audit-run"), reportPath = path.join(folder, "group-0.json");
  expect(resolveCandidateReportPath(folder, "group-0.json", 0)).toBe(reportPath);
  expect(resolveCandidateReportPath(folder, reportPath, 0)).toBe(reportPath);
  for (const value of [path.join("..", "group-0.json"), path.resolve("synthetic-foreign-run", "group-0.json"), "secret.xlsx", path.join(folder, "group-1.json")]) expect(() => resolveCandidateReportPath(folder, value, 0)).toThrow("REPORT_PATH");
});
}
