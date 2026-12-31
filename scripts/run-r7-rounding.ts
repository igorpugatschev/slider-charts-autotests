import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const phase = process.argv[2];
if (phase !== "legacy" && phase !== "current") {
  throw new Error("ожидается фаза legacy или current");
}
const legacyChartType = process.argv[3] === "100percent" ? "100percent" : "bar";

const playwrightCli = path.resolve(
  "node_modules",
  "@playwright",
  "test",
  "cli.js"
);
const result = await runSubprocess(process.execPath, [
  playwrightCli,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/bar-rounded-percent-regression.spec.ts"
], {
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_ROUNDING_PHASE: phase,
    SLIDER_ROUNDING_LEGACY_CHART_TYPE: legacyChartType
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});

process.exitCode = result.code ?? 1;
