import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

import { loadR7Options } from "../src/config/r7-options.js";
import { withLicenseRunLock } from "../src/r7/license-run-lock.js";

const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const result = await withLicenseRunLock(
  loadR7Options().artifactRoot,
  "license-role-probe",
  async () => await runSubprocess(process.execPath, [
    playwrightCli,
    "test",
    "--project=r7-desktop",
    "tests/r7-desktop/bar-license-role-probe.spec.ts",
    "--workers=1"
  ], {
    cwd: process.cwd(),
    env: { ...process.env, SLIDER_R7_RUNNER_ENABLED: "true" },
    onOutput: ({ stream, text }) => { process[stream].write(text); }
  })
);

process.exitCode = result.code ?? 1;
