import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from "node:fs";
import path from "node:path";

const CANDIDATE_NAMES = [
  "bar-enterprise-canonical-before-save.png",
  "bar-enterprise-canonical-after-restart.png",
  "bar-enterprise-data-boundaries-before-save.png",
  "bar-enterprise-data-boundaries-after-restart.png",
  "bar-enterprise-axes-legend-table-before-save.png",
  "bar-enterprise-axes-legend-table-after-restart.png"
] as const;

export function archiveEnterpriseVisualCandidates(root = process.cwd()):
{ directory?: string; count: number } {
  const created = CANDIDATE_NAMES.filter(name =>
    existsSync(path.join(root, "baselines", name))
  );
  if (created.length === 0) return { count: 0 };

  const runId = Date.now();
  const relativeDirectory = path.join(
    "docs", "qa", "visual-candidates", "enterprise", String(runId)
  );
  const directory = path.join(root, relativeDirectory);
  mkdirSync(directory, { recursive: true });
  const files = created.map(name => {
    const source = path.join(root, "baselines", name);
    const destination = path.join(directory, name);
    renameSync(source, destination);
    return {
      name,
      sha256: createHash("sha256").update(readFileSync(destination)).digest("hex")
    };
  });
  writeFileSync(path.join(directory, "manifest.json"), `${JSON.stringify({
    status: "REVIEW_REQUIRED",
    role: "ENTERPRISE",
    generatedAt: new Date().toISOString(),
    sourceCommand: "npm run test:r7:visual:enterprise:candidates",
    expectedCount: CANDIDATE_NAMES.length,
    files
  }, null, 2)}\n`, "utf8");
  return { directory: relativeDirectory, count: files.length };
}

if (process.argv.includes("--run")) {
  process.stdout.write(`${JSON.stringify(
    archiveEnterpriseVisualCandidates(), null, 2
  )}\n`);
}
