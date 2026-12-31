import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const result = await runSubprocess(process.execPath, [
  playwrightCli,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/bar-scale-break-decision.spec.ts"
], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_SCALE_BREAK_CHART_TYPE:
      process.env.SLIDER_SCALE_BREAK_CHART_TYPE ?? "bar",
    SLIDER_SCALE_BREAK_CHART_NAME:
      process.env.SLIDER_SCALE_BREAK_CHART_NAME ?? "Гистограмма с накоплением"
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});

if (result.code !== 0) process.exitCode = result.code ?? 1;
