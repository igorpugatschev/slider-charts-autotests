import { expect, test } from "@playwright/test";
import { classifyMacCandidateResults, validateMacCandidateCli, planMacCandidateIsolatedSpecs, macCandidateExactSpecSelector, parseMacCandidateProcessPids, hasMacCandidateIsolationError } from "../../../../../src/r7/macos/windows-candidate-results.js";

const report = (...statuses: string[]) => ({ errors: [], suites: [{ specs: statuses.map(status => ({ tests: [{ expectedStatus: "passed", results: [{ status }] }] })) }] });
const classify = (value: unknown, expectedCases = 1, exitCode = 0) => classifyMacCandidateResults({ mode: "execution", enabled: true, expectedCases, exitCode, report: value });

test("Mac classifier требует actual passed и точный denominator", () => {
  expect(classify(report("passed", "passed"), 2).outcome).toBe("PASS");
  expect(classify(report("passed"), 2).outcome).toBe("INCOMPLETE");
  expect(classify(report(), 0).outcome).toBe("INCOMPLETE");
});

test("Mac classifier не объявляет collection и выключенный runner успешным execution", () => {
  expect(classifyMacCandidateResults({ mode: "collection", enabled: true, expectedCases: 20, exitCode: 0 }).outcome).toBe("COLLECTION_ONLY");
  expect(classifyMacCandidateResults({ mode: "execution", enabled: false, expectedCases: 1, exitCode: 0, report: report("skipped") }).outcome).toBe("BLOCKED_DISABLED");
});

for (const status of ["skipped", "timedOut", "interrupted"]) test(`Mac classifier ${status} не PASS при exit0`, () => {
  expect(classify(report("passed", status), 2).outcome).toBe("INCOMPLETE");
});

test("Mac classifier не наследует expected failure и учитывает exitCode", () => {
  const value = report("failed"); value.suites[0]!.specs[0]!.tests[0]!.expectedStatus = "failed";
  expect(classify(value).outcome).toBe("FAILED");
  expect(classify(report("passed"), 1, 1).outcome).toBe("FAILED");
});

test("Mac classifier rejects missing/errors/malformed/unexecuted/retried reports", () => {
  for (const value of [undefined, {}, { errors: [], suites: [{ specs: [null] }] }, { errors: [], suites: [{ specs: {} }] }, { ...report("passed"), errors: [{ message: "runner error" }] }, report("unknown"), { errors: [], suites: [{ specs: [{ tests: [{ results: [] }] }] }] }, { errors: [], suites: [{ specs: [{ tests: [{ results: [{ status: "passed" }, { status: "passed" }] }] }] }] }]) expect(classify(value).outcome).toBe("INCOMPLETE");
});

test("Mac classifier считает вложенные suites и не скрывает errors при actual passed", () => {
  expect(classify({ errors: [], suites: [{ suites: report("passed").suites }] }).counts).toEqual({ passed: 1, skipped: 0, failed: 0, timedOut: 0, interrupted: 0 });
  expect(classify({ errors: [], suites: [{ specs: [{ tests: [{ results: [{ status: "passed", errors: [{ message: "cleanup" }] }] }] }] }] }).outcome).toBe("INCOMPLETE");
});

test("Mac CLI допускает только filenames, grep argument и list", () => {
  expect(() => validateMacCandidateCli(["tests/r7-desktop/bar-axes-smoke.spec.ts", "--grep", "ось|scale", "--list"])).not.toThrow();
  expect(() => validateMacCandidateCli(["-g", "условие с пробелом"])).not.toThrow();
  for (const arg of ["--workers=2", "--retries=1", "--update-snapshots", "--reporter=json", "--output=/tmp/x", "file.spec.ts:20", "--unknown", "--disguised.spec.ts"]) expect(() => validateMacCandidateCli([arg])).toThrow("MAC_CANDIDATE_CLI_NOT_ALLOWED");
  expect(() => validateMacCandidateCli(["--grep"])).toThrow("MAC_CANDIDATE_GREP_ARGUMENT_REQUIRED");
  expect(() => validateMacCandidateCli(["--grep", "--reporter=json"])).toThrow("MAC_CANDIDATE_GREP_ARGUMENT_REQUIRED");
});

test("Mac isolation разделяет filenames и общие grep/list flags без OR leakage", () => {
  const files = ["a.spec.ts", "b.spec.ts"];
  expect(planMacCandidateIsolatedSpecs(["b.spec.ts", "a.spec.ts", "--grep", "a.spec.ts", "--list"], files)).toEqual({ groups: [["b.spec.ts"], ["a.spec.ts"]], commonArgs: ["--grep", "a.spec.ts", "--list"] });
  expect(planMacCandidateIsolatedSpecs([], [...files].reverse()).groups).toEqual([["a.spec.ts"], ["b.spec.ts"]]);
  for (const args of [["tests/a.spec.ts"], ["a.spec.ts:1"], ["missing.spec.ts"], ["a.spec.ts", "a.spec.ts"]]) expect(() => planMacCandidateIsolatedSpecs(args, files)).toThrow();
  expect(() => planMacCandidateIsolatedSpecs([], [])).toThrow("MAC_ISOLATED_SPECS_EMPTY");
});

test("Mac isolated selectors привязаны к полному filename, включая literal точки", () => {
  const selector = new RegExp(macCandidateExactSpecSelector("a.spec.ts"));
  expect(selector.test("/generated/a.spec.ts")).toBe(true);
  expect(selector.test("/generated/other-a.spec.ts")).toBe(false);
  expect(selector.test("/generated/aXspecYts")).toBe(false);
});

test("Mac process guard различает полный executable и похожие процессы", () => {
  const executable = "/Applications/R7-Office.app/Contents/MacOS/R7-Office";
  expect(parseMacCandidateProcessPids(` 123 ${executable}\n 124 ${executable}-other\n 125 /usr/bin/other\n 123 ${executable}\n`, executable)).toEqual([123]);
  expect(parseMacCandidateProcessPids(" 125 /usr/bin/other\n", executable)).toEqual([]);
  for (const snapshot of ["", "broken process snapshot"]) expect(() => parseMacCandidateProcessPids(snapshot, executable)).toThrow("MAC_PROCESS_SNAPSHOT_INVALID");
});

test("Mac isolation error обнаруживается только в actual error channels", () => {
  expect(hasMacCandidateIsolationError({ title: "R7_PROCESS_CONFLICT", annotations: [{ description: "CDP_OWNER_UNKNOWN" }] })).toBe(false);
  for (const message of ["R7_PROCESS_CONFLICT", "CDP_OWNER_UNKNOWN", "CDP_FOREIGN_OWNER", "CDP_LISTENER_METADATA", "CDP_PORT_OCCUPIED"]) expect(hasMacCandidateIsolationError({ suites: [{ specs: [{ tests: [{ results: [{ errors: [{ message }] }] }] }] }] })).toBe(true);
  expect(hasMacCandidateIsolationError({ errors: [{ message: "literal arithmetic mismatch" }] })).toBe(false);
});
