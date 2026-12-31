import { macResumeTitleGrep } from "../../../../../src/r7/macos/candidate-resume-plan.js";
import { expect, test } from "@playwright/test";
import { mergeMacCandidateAudits, planMacCandidateResume } from "../../../../../src/r7/macos/candidate-resume-plan.js";
const ids = ["a.spec.ts:10:формула: ноль ", "b.spec.ts:20:готово", "b.spec.ts:30:пропущено"];
const hashes = [{ file: "a.spec.ts", sourceSha256: "a".repeat(64) }, { file: "b.spec.ts", sourceSha256: "b".repeat(64) }];
function fixture() {
  return { previousBasis: { originalCases: 3, generatedCases: 3, mappedKeys: ids }, currentMappedKeys: [...ids], previousSourceHashes: hashes, currentSourceHashes: [...hashes], audit: {
    auditStatus: "RAW_AUDIT", total: 3, remaining: 1,
    counts: { RAW_PASSED: 1, RAW_FAILED: 0, SKIPPED: 1, TIMED_OUT: 0, INTERRUPTED: 0, NOT_RUN: 1 },
    cases: ids.map((caseID, index) => ({ caseID, actualStatus: ["NOT_RUN", "RAW_PASSED", "SKIPPED"][index], attemptCount: index ? 1 : 0 }))
  } };
}
test("Resume выбирает только NOT_RUN, сохраняет title и generated offset", () => {
  expect(planMacCandidateResume(fixture())).toEqual([{ caseID: ids[0], file: "a.spec.ts", line: 11 }]);
  const value = fixture(); value.currentMappedKeys.reverse(); value.currentSourceHashes.reverse();
  expect(planMacCandidateResume(value)).toEqual(planMacCandidateResume(fixture()));
});
test("Denominator336 сохраняет ровно308 непроведённых случаев", () => {
  const mappedKeys = Array.from({ length: 336 }, (_, index) => `a.spec.ts:${index + 1}:случай ${index}`);
  const cases = mappedKeys.map((caseID, index) => ({ caseID, actualStatus: index < 17 ? "RAW_PASSED" : index < 25 ? "RAW_FAILED" : index < 28 ? "SKIPPED" : "NOT_RUN", attemptCount: index < 28 ? 1 : 0 }));
  const plan = planMacCandidateResume({ previousBasis: { originalCases: 336, generatedCases: 336, mappedKeys }, currentMappedKeys: mappedKeys, previousSourceHashes: hashes, currentSourceHashes: hashes, audit: { auditStatus: "RAW_AUDIT", total: 336, remaining: 308, counts: { RAW_PASSED: 17, RAW_FAILED: 8, SKIPPED: 3, TIMED_OUT: 0, INTERRUPTED: 0, NOT_RUN: 308 }, cases } });
  expect(plan).toHaveLength(308); expect(plan[0]!.caseID).toBe(mappedKeys[28]);
});
test("Sources, collection, duplicates и непокрытые файлы отклоняются", () => {
  const changed = fixture(); changed.currentSourceHashes = [{ file: "a.spec.ts", sourceSha256: "c".repeat(64) }, hashes[1]!];
  expect(() => planMacCandidateResume(changed)).toThrow("SOURCE_CHANGED");
  const duplicate = fixture(); duplicate.currentMappedKeys[1] = ids[0]!;
  expect(() => planMacCandidateResume(duplicate)).toThrow("DUPLICATE_CASE_ID");
  const moved = fixture(); moved.currentMappedKeys[0] = "a.spec.ts:11:перенесено";
  expect(() => planMacCandidateResume(moved)).toThrow("COLLECTION_CHANGED");
  const missing = fixture(); missing.previousSourceHashes = [hashes[1]!]; missing.currentSourceHashes = [hashes[1]!];
  expect(() => planMacCandidateResume(missing)).toThrow("SOURCE_COVERAGE");
});
test("Поддельный или неполный audit не вызывает повторов", () => {
  const mutations = [
    (x: ReturnType<typeof fixture>) => { x.audit.cases[0]!.attemptCount = 1; },
    (x: ReturnType<typeof fixture>) => { x.audit.cases[0]!.actualStatus = "UNKNOWN"; },
    (x: ReturnType<typeof fixture>) => { x.audit.cases[0]!.caseID = ids[1]!; },
    (x: ReturnType<typeof fixture>) => { x.audit.cases[0]!.caseID = "foreign.spec.ts:1:чужой"; },
    (x: ReturnType<typeof fixture>) => { x.audit.counts.NOT_RUN = 2; },
    (x: ReturnType<typeof fixture>) => { x.audit.cases.pop(); },
    (x: ReturnType<typeof fixture>) => { x.audit.total = 2; }
  ];
  for (const mutate of mutations) { const value = fixture(); mutate(value); expect(() => planMacCandidateResume(value)).toThrow("MAC_CANDIDATE_RESUME_INVALID"); }
});
test("Повреждённые hash metadata и unsafe case IDs отклоняются", () => {
  for (const hash of ["", "z".repeat(64), "a".repeat(63)]) {
    const value = fixture(); value.currentSourceHashes = [{ file: "a.spec.ts", sourceSha256: hash }];
    expect(() => planMacCandidateResume(value)).toThrow("SOURCE_HASH");
  }
  const duplicate = fixture(); duplicate.previousSourceHashes = [hashes[0]!, hashes[0]!];
  expect(() => planMacCandidateResume(duplicate)).toThrow("DUPLICATE_SOURCE_FILE");
  for (const id of ["../a.spec.ts:1:чужой", "a.spec.ts:0:ноль", "a.spec.ts:9007199254740991:overflow"]) {
    const value = fixture(); value.currentMappedKeys[0] = id;
    expect(() => planMacCandidateResume(value)).toThrow("CASE_ID");
  }
});
test("Завершённый набор не разрешает повтор", () => {
  const value = fixture(); value.audit.cases[0]!.actualStatus = "RAW_FAILED"; value.audit.cases[0]!.attemptCount = 1;
  value.audit.counts.RAW_FAILED = 1; value.audit.counts.NOT_RUN = 0; value.audit.remaining = 0;
  expect(() => planMacCandidateResume(value)).toThrow("NO_NOT_RUN");
});

function auditFor(statuses: string[], metadata = { runnerErrorCount: 0, collectionGroups: 0, executionGroups: 1 }) {
  const counts = { RAW_PASSED: 0, RAW_FAILED: 0, SKIPPED: 0, TIMED_OUT: 0, INTERRUPTED: 0, NOT_RUN: 0 };
  const cases = statuses.map((actualStatus, index) => {
    counts[actualStatus as keyof typeof counts]++;
    return { caseID: `sample.spec.ts:${index + 1}:случай ${index}`, actualStatus, attemptCount: actualStatus === "NOT_RUN" ? 0 : 1 };
  });
  return { auditStatus: "RAW_AUDIT", total: cases.length, remaining: counts.NOT_RUN, counts, cases, ...metadata };
}
test("Merge28+308 завершает336 без повторов и суммирует metadata", () => {
  const previous = auditFor(Array.from({ length: 336 }, (_, index) => index < 17 ? "RAW_PASSED" : index < 25 ? "RAW_FAILED" : index < 28 ? "SKIPPED" : "NOT_RUN"), { runnerErrorCount: 8, collectionGroups: 1, executionGroups: 27 });
  const current = auditFor(Array.from({ length: 336 }, (_, index) => index < 28 ? "NOT_RUN" : "RAW_PASSED"), { runnerErrorCount: 2, collectionGroups: 3, executionGroups: 308 });
  const result = mergeMacCandidateAudits(previous, current);
  expect(result.counts).toMatchObject({ RAW_PASSED: 325, RAW_FAILED: 8, SKIPPED: 3, NOT_RUN: 0 });
  expect(result).toMatchObject({ total: 336, remaining: 0, runnerErrorCount: 10, collectionGroups: 4, executionGroups: 335 });
  expect(previous.remaining).toBe(308); expect(current.remaining).toBe(28);
});
test("Partial resume сохраняет прогресс и остаток следующей цепочки", () => {
  const first = auditFor(["RAW_FAILED", "NOT_RUN", "NOT_RUN", "NOT_RUN"]);
  const second = auditFor(["NOT_RUN", "RAW_PASSED", "NOT_RUN", "NOT_RUN"]);
  const partial = mergeMacCandidateAudits(first, second);
  expect(partial.remaining).toBe(2);
  const final = mergeMacCandidateAudits(partial, auditFor(["NOT_RUN", "NOT_RUN", "TIMED_OUT", "INTERRUPTED"]));
  expect(final.counts).toEqual({ RAW_PASSED: 1, RAW_FAILED: 1, SKIPPED: 0, TIMED_OUT: 1, INTERRUPTED: 1, NOT_RUN: 0 });
});
test("Merge запрещает повторную попытку даже с тем же результатом", () => {
  for (const status of ["RAW_PASSED", "RAW_FAILED", "SKIPPED", "TIMED_OUT", "INTERRUPTED"]) {
    expect(() => mergeMacCandidateAudits(auditFor([status, "NOT_RUN"]), auditFor([status, "NOT_RUN"]))).toThrow("DUPLICATE_ATTEMPT");
  }
});
test("Merge отклоняет changed basis, duplicates, counters и invalid attempts", () => {
  const previous = auditFor(["RAW_PASSED", "NOT_RUN"]);
  const changed = auditFor(["NOT_RUN", "RAW_PASSED"]); changed.cases[1]!.caseID = "other.spec.ts:2:другой";
  expect(() => mergeMacCandidateAudits(previous, changed)).toThrow("AUDIT_BASIS_CHANGED");
  const reordered = auditFor(["NOT_RUN", "RAW_PASSED"]); reordered.cases.reverse();
  expect(() => mergeMacCandidateAudits(previous, reordered)).toThrow("AUDIT_BASIS_CHANGED");
  const duplicate = auditFor(["NOT_RUN", "RAW_PASSED"]); duplicate.cases[1]!.caseID = duplicate.cases[0]!.caseID;
  expect(() => mergeMacCandidateAudits(previous, duplicate)).toThrow("DUPLICATE_AUDIT_CASE");
  const badCount = auditFor(["NOT_RUN", "RAW_PASSED"]); badCount.counts.RAW_PASSED = 2;
  expect(() => mergeMacCandidateAudits(previous, badCount)).toThrow("AUDIT_COUNTS");
  const badAttempt = auditFor(["NOT_RUN", "RAW_PASSED"]); badAttempt.cases[0]!.attemptCount = 1;
  expect(() => mergeMacCandidateAudits(previous, badAttempt)).toThrow("ATTEMPT_COUNT");
  const negative = auditFor(["NOT_RUN", "RAW_PASSED"]); negative.runnerErrorCount = -1;
  expect(() => mergeMacCandidateAudits(previous, negative)).toThrow("AUDIT_METADATA");
  const overflow = auditFor(["NOT_RUN", "RAW_PASSED"]); overflow.executionGroups = Number.MAX_SAFE_INTEGER;
  expect(() => mergeMacCandidateAudits(previous, overflow)).toThrow("AUDIT_METADATA_OVERFLOW");
});


test("Resume title grep различает параметризованные tests одной строки", () => {
  const title="case [x] (1.5) + ? $: tail ";
  const match=new RegExp(macResumeTitleGrep(`same.spec.ts:17:${title}`));
  expect(match.test(`project file suite ${title}`)).toBe(true);
  expect(match.test(`project file suite ${title.trim()}`)).toBe(false);
  expect(match.test(`project file suite case x 1X5 + ? $: tail `)).toBe(false);
});
