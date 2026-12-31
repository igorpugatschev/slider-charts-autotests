import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";
import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";

const releaseLicenseLock = await holdLicenseRunLock(loadR7Options().artifactRoot, "license-deactivation");
try {

const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const result = await runSubprocess(process.execPath, [
  playwrightCli,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/bar-license-deactivation.spec.ts"
], {
  cwd: process.cwd(),
  env: { ...process.env, SLIDER_R7_RUNNER_ENABLED: "true" },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});
if (result.code !== 0) process.exitCode = result.code ?? 1;

} finally { await releaseLicenseLock(); }
