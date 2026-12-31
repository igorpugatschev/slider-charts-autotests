import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

for (const runner of [
  "scripts/run-r7-regression.ts",
  "scripts/run-r7-visual-regression.ts"
]) {
  test(`${runner} сериализует прямой ENTERPRISE-прогон`, async () => {
    const source = await readFile(path.resolve(runner), "utf8");
    expect(source).toContain("holdLicenseRunLock");
    expect(source).toContain('role === "ENTERPRISE"');
    expect(source).toContain("releaseLicenseLock?.()");
  });
}

test("ENTERPRISE candidates не становятся baseline без review", async () => {
  const runner = await readFile(
    path.resolve("scripts/run-r7-visual-regression.ts"), "utf8"
  );
  const archiver = await readFile(
    path.resolve("scripts/archive-enterprise-visual-candidates.ts"), "utf8"
  );
  expect(runner).toContain("archiveEnterpriseVisualCandidates");
  expect(archiver).toContain('status: "REVIEW_REQUIRED"');
  expect(archiver).toContain('"docs", "qa", "visual-candidates"');
  expect(archiver).toContain("sha256");
  expect(archiver).toContain("renameSync");
});
