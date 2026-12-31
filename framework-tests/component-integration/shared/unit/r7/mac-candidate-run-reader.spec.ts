import { expect, test } from "@playwright/test";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readMacCandidateRun, resolveMacCandidateResumeFolder } from "../../../../../src/r7/macos/candidate-run-reader.js";

const keys = ["sample.spec.ts:10:первый", "sample.spec.ts:20:второй"];
async function workspace(action: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(await realpath(os.tmpdir()), "mac-run-reader-"));
  try { await action(root); } finally { await rm(root, { recursive: true, force: true }); }
}
async function run(root: string, name: string, caseIndex: number, resumeFrom?: string, hash = "a".repeat(64)) {
  const folder = path.join(root, name); await mkdir(folder);
  const basis = { originalCases: 2, generatedCases: 2, mappedKeys: keys };
  const manifest = { resumeFrom: resumeFrom ?? null, groups: [{ group: 0, mode: "execution", cases: 1, mappedKeys: [keys[caseIndex]], report: "group-0.json" }] };
  const report = { errors: [], suites: [{ specs: [{ file: "sample.spec.ts", line: caseIndex ? 21 : 11, title: caseIndex ? "второй" : "первый", tests: [{ results: [{ status: "passed" }] }] }] }] };
  for (const [file, value] of Object.entries({ "collection-parity.json": basis, "run-manifest.json": manifest, "group-0.json": report, "transform-manifest.json": { files: [{ file: "sample.spec.ts", sourceSha256: hash }] } })) await writeFile(path.join(folder, file), JSON.stringify(value));
  return folder;
}
test("Reader объединяет absolute цепочку и сохраняет denominator", async () => {
  await workspace(async root => {
    const parent = await run(root, "parent", 0), child = await run(root, "child", 1, parent);
    const previous = await readMacCandidateRun(parent), combined = await readMacCandidateRun(child);
    expect(previous.audit.remaining).toBe(1);
    expect(combined.audit).toMatchObject({ total: 2, remaining: 0, executionGroups: 2, counts: { RAW_PASSED: 2, NOT_RUN: 0 } });
    expect(combined.audit.cases.map(row => row.attemptCount)).toEqual([1, 1]);
  });
});
test("Reader отклоняет изменение sources до объединения", async () => {
  await workspace(async root => {
    const parent = await run(root, "parent", 0), child = await run(root, "child", 1, parent, "b".repeat(64));
    await expect(readMacCandidateRun(child)).rejects.toThrow("SOURCE_CHANGED");
  });
});
test("Reader не считает повторную actual попытку новым покрытием", async () => {
  await workspace(async root => {
    const parent = await run(root, "parent", 0), child = await run(root, "child", 0, parent);
    await expect(readMacCandidateRun(child)).rejects.toThrow("DUPLICATE_ATTEMPT");
  });
});
test("Reader обнаруживает cycle и depth limit до рекурсии", async () => {
  await workspace(async root => {
    const parent = await run(root, "parent", 0), child = await run(root, "child", 1, parent);
    const manifestPath = path.join(parent, "run-manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")); manifest.resumeFrom = child;
    await writeFile(manifestPath, JSON.stringify(manifest));
    await expect(readMacCandidateRun(child)).rejects.toThrow("RESUME_CHAIN");
    await expect(readMacCandidateRun(parent, Array.from({ length: 16 }, (_, index) => path.join(root, `ancestor-${index}`)))).rejects.toThrow("RESUME_CHAIN");
  });
});
test("Reader отклоняет изменённый collection basis", async () => {
  await workspace(async root => {
    const parent = await run(root, "parent", 0), child = await run(root, "child", 1, parent);
    const basisPath = path.join(child, "collection-parity.json"), basis = JSON.parse(await readFile(basisPath, "utf8"));
    basis.mappedKeys[0] = "sample.spec.ts:10:переименован";
    await writeFile(basisPath, JSON.stringify(basis));
    await expect(readMacCandidateRun(child)).rejects.toThrow("COLLECTION_CHANGED");
  });
});
test("Legacy relative resume допускает только канонический artifact folder", () => {
  const relative = "artifacts/r7-macos/windows-candidate-specs-aB123";
  expect(resolveMacCandidateResumeFolder(relative)).toBe(path.resolve(relative));
  expect(resolveMacCandidateResumeFolder(path.resolve(relative))).toBe(path.resolve(relative));
  for (const value of [null, 12, "", "../artifacts/r7-macos/windows-candidate-specs-aB123", "artifacts/r7-macos/../windows-candidate-specs-aB123", "artifacts/r7-macos/windows-candidate-specs-aB123/", "other/windows-candidate-specs-aB123", "artifacts/r7-macos/windows-candidate-specs-aB123/secret.json"]) {
    expect(() => resolveMacCandidateResumeFolder(value)).toThrow("RESUME_PATH");
  }
});
