import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";
import type { BarRole } from "../src/scenarios/bar/bar-scenario.js";

const requested = process.argv.slice(2);
const roles = (requested.length > 0 ? requested : ["FREE", "ENTERPRISE"])
  .map(readRole);

for (const role of roles) {
  const playwrightCli = path.join(
    process.cwd(), "node_modules", "@playwright", "test", "cli.js"
  );
  const releaseLicenseLock = role === "ENTERPRISE" ? await holdLicenseRunLock(
    loadR7Options().artifactRoot,
    "enterprise-functional-active"
  ) : undefined;
  let result;
  try {
    result = await runSubprocess(process.execPath, [
      playwrightCli, "test", "--project=r7-desktop",
      "tests/r7-desktop/bar-regression-smoke.spec.ts"
    ], {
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
  if (result.code !== 0) { process.exitCode = result.code ?? 1; break; }
}

function readRole(value: string): BarRole {
  const role = value.toUpperCase();
  if (role === "FREE" || role === "ENTERPRISE") return role;
  throw new Error(`Неизвестная роль R7 regression: ${value}`);
}
