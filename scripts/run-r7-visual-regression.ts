import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";
import { archiveEnterpriseVisualCandidates } from
  "./archive-enterprise-visual-candidates.js";

const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const update = process.argv.includes("--update");
const addMissing = process.argv.includes("--missing");
const coreOnly = process.argv.includes("--core");
const role = readRoleArgument(process.argv.slice(2));
const args = [
  playwrightCli,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/bar-visual-baseline.spec.ts"
];
if (update) args.push("--update-snapshots=all");
if (addMissing) args.push("--update-snapshots=missing");
if (coreOnly) {
  args.push(
    "--grep",
    "канонический visual|visual baseline граничных|visual baseline осей"
  );
}

const releaseLicenseLock = role === "ENTERPRISE" ? await holdLicenseRunLock(
  loadR7Options().artifactRoot,
  "enterprise-visual-active"
) : undefined;
let result;
try {
  result = await runSubprocess(process.execPath, args, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      SLIDER_R7_RUNNER_ENABLED: "true",
      SLIDER_R7_ROLE: role
    },
    onOutput: ({ stream, text }) => { process[stream].write(text); }
  });
} finally {
  await releaseLicenseLock?.();
}
if (role === "ENTERPRISE" && coreOnly && addMissing) {
  const archived = archiveEnterpriseVisualCandidates();
  process.stdout.write(`[visual candidates] ${JSON.stringify(archived)}\n`);
}
if (result.code !== 0) process.exitCode = result.code ?? 1;

function readRoleArgument(args: string[]): "FREE" | "ENTERPRISE" {
  const roleIndex = args.indexOf("--role");
  const raw = roleIndex >= 0 ? args[roleIndex + 1] : process.env.SLIDER_R7_ROLE;
  const normalized = String(raw ?? "FREE").toUpperCase();
  if (normalized === "FREE" || normalized === "ENTERPRISE") {
    return normalized;
  }
  throw new Error(`Неизвестная роль visual regression: ${raw}`);
}
