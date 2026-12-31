import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const cli = path.resolve("node_modules/@playwright/test/cli.js");
const result = await runSubprocess(process.execPath, [
  cli, "test",
  "tests/r7-desktop/percent-axis-visibility-regression.spec.ts",
  "tests/r7-desktop/percent-scale-range-regression.spec.ts",
  "tests/r7-desktop/percent-grid-regression.spec.ts",
  "tests/r7-desktop/bar-axis-label-layout.spec.ts",
  "tests/r7-desktop/bar-scale-break-decision.spec.ts",
  "--project=r7-desktop", "--workers=1"
], {
  onOutput: ({ stream, text }) => { process[stream].write(text); },
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_AXES_CHART_TYPE: "groupedBar",
    SLIDER_AXIS_LAYOUT_CHART_TYPE: "groupedBar",
    SLIDER_AXIS_LAYOUT_CHART_NAME: "Гистограмма с группировкой",
    SLIDER_SCALE_BREAK_CHART_TYPE: "groupedBar",
    SLIDER_SCALE_BREAK_CHART_NAME: "Гистограмма с группировкой"
  }
});

process.exitCode = result.code ?? 1;
