import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { compareWithApprovedFreeBaselines } from
  "../../../../../scripts/lib/enterprise-visual-comparison.js";

test("сопоставляет ENTERPRISE candidate с утверждённым FREE baseline", async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  const candidates = testInfo.outputPath("candidates");
  const baselines = testInfo.outputPath("baselines");
  await Promise.all([
    mkdir(candidates, { recursive: true }),
    mkdir(baselines, { recursive: true })
  ]);
  const content = Buffer.from("stable-png-content");
  const candidateName = "bar-enterprise-canonical-before-save.png";
  await Promise.all([
    writeFile(`${candidates}/${candidateName}`, content),
    writeFile(`${baselines}/bar-free-canonical-before-save.png`, content)
  ]);

  const result = compareWithApprovedFreeBaselines(candidates, baselines, [{
    name: candidateName,
    sha256: createHash("sha256").update(content).digest("hex")
  }]);

  expect(result).toEqual([expect.objectContaining({
    candidateHashMatchesManifest: true,
    approvedFreeBaselineExists: true,
    identicalToApprovedFreeBaseline: true
  })]);
});

test("отличие candidate остаётся видимым и не подменяется manifest hash", async (
  // eslint-disable-next-line no-empty-pattern -- сигнатура Playwright fixture.
  {},
  testInfo
) => {
  const candidates = testInfo.outputPath("candidates");
  const baselines = testInfo.outputPath("baselines");
  await Promise.all([
    mkdir(candidates, { recursive: true }),
    mkdir(baselines, { recursive: true })
  ]);
  const candidate = Buffer.from("enterprise-content");
  await Promise.all([
    writeFile(`${candidates}/bar-enterprise-canonical-after-restart.png`, candidate),
    writeFile(`${baselines}/bar-free-canonical-after-restart.png`, "free-content")
  ]);

  const [result] = compareWithApprovedFreeBaselines(candidates, baselines, [{
    name: "bar-enterprise-canonical-after-restart.png",
    sha256: createHash("sha256").update(candidate).digest("hex")
  }]);

  expect(result).toMatchObject({
    candidateHashMatchesManifest: true,
    identicalToApprovedFreeBaseline: false
  });
});
