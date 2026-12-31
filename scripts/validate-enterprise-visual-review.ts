import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { compareWithApprovedFreeBaselines } from
  "./lib/enterprise-visual-comparison.js";

interface ReviewManifest {
  status?: string;
  reviewer?: string;
  reviewedAt?: string;
  expectedCount?: number;
  files?: { name?: string; sha256?: string }[];
}

const root = path.join(
  process.cwd(), "docs", "qa", "visual-candidates", "enterprise"
);
const latest = existsSync(root) ? readdirSync(root, { withFileTypes: true })
  .filter(item => item.isDirectory())
  .map(item => item.name)
  .sort((left, right) => right.localeCompare(left))[0] : undefined;
const manifestPath = latest ? path.join(root, latest, "manifest.json") : "";
const errors: string[] = [];
let baselineComparisons: ReturnType<
  typeof compareWithApprovedFreeBaselines
> = [];
if (!manifestPath || !existsSync(manifestPath)) {
  errors.push("manifest отсутствует");
} else {
  const manifest = JSON.parse(
    readFileSync(manifestPath, "utf8")
  ) as ReviewManifest;
  if (manifest.status !== "APPROVED") errors.push("status не APPROVED");
  if (!manifest.reviewer?.trim()) errors.push("reviewer отсутствует");
  if (!manifest.reviewedAt || Number.isNaN(Date.parse(manifest.reviewedAt))) {
    errors.push("reviewedAt отсутствует или невалиден");
  }
  if (manifest.files?.length !== manifest.expectedCount ||
      manifest.expectedCount !== 6) {
    errors.push("ожидаются 6 PNG");
  }
  for (const file of manifest.files ?? []) {
    const imagePath = path.join(path.dirname(manifestPath), file.name ?? "");
    if (!file.name || !existsSync(imagePath)) {
      errors.push(`PNG отсутствует: ${file.name ?? "<empty>"}`);
      continue;
    }
    const actual = createHash("sha256")
      .update(readFileSync(imagePath)).digest("hex");
    if (actual !== file.sha256) errors.push(`SHA-256 не совпал: ${file.name}`);
  }
  baselineComparisons = compareWithApprovedFreeBaselines(
    path.dirname(manifestPath),
    path.join(process.cwd(), "baselines"),
    manifest.files ?? []
  );
}

process.stdout.write(`${JSON.stringify({
  status: errors.length === 0 ? "ENTERPRISE_VISUAL_APPROVED" : "REVIEW_REQUIRED",
  manifestPath,
  baselineComparisons,
  identicalToApprovedFreeBaselines: baselineComparisons.length === 6 &&
    baselineComparisons.every(item => item.identicalToApprovedFreeBaseline),
  errors
}, null, 2)}\n`);
if (errors.length > 0) process.exitCode = 2;
