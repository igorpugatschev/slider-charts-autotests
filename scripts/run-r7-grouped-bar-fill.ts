import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const cli = path.resolve("node_modules/@playwright/test/cli.js");
const result = await runSubprocess(process.execPath, [
  cli, "test",
  "tests/r7-desktop/bar-fill-persistence-regression.spec.ts",
  "tests/r7-desktop/bar-fill-pixel-oracle.spec.ts",
  "--project=r7-desktop", "--workers=1"
], {
  onOutput: ({ stream, text }) => { process[stream].write(text); },
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_FILL_CHART_TYPE: "groupedBar",
    SLIDER_FILL_CHART_NAME: "Гистограмма с группировкой"
  }
});

process.exitCode = result.code ?? 1;
