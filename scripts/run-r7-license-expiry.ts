import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";
import { loadR7Options } from "../src/config/r7-options.js";
import { holdLicenseRunLock } from "../src/r7/license-run-lock.js";

const releaseLicenseLock = await holdLicenseRunLock(loadR7Options().artifactRoot, "license-expiry");
try {

const phase = process.argv[2];
if (phase !== "arm" && phase !== "verify") {
  throw new Error("ожидается фаза arm или verify");
}
if (phase === "arm" && process.env.SLIDER_R7_ALLOW_EXPIRY_ARM !== "true") {
  throw new Error(
    "LICENSE_EXPIRY_ARM_NOT_APPROVED: задайте SLIDER_R7_ALLOW_EXPIRY_ARM=true"
  );
}
const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const result = await runSubprocess(process.execPath, [
  playwrightCli,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/bar-license-expiry.spec.ts"
], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_R7_LICENSE_EXPIRY_PHASE: phase
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});
if (result.code !== 0) process.exitCode = result.code ?? 1;

} finally { await releaseLicenseLock(); }
