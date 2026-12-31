import { loadR7Options } from "../src/config/r7-options.js";
import { waitForR7Idle } from "./lib/wait-r7-idle.js";
import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const environment = {
  ...process.env,
  SLIDER_R7_RUNNER_ENABLED: "true",
  SLIDER_COLLISION_CHART_TYPE: "groupedBar",
  SLIDER_COLLISION_CHART_NAME: "Гистограмма с группировкой",
  SLIDER_EXTERNAL_LEGEND_CHART_TYPE: "groupedBar",
  SLIDER_EXTERNAL_LEGEND_CHART_NAME: "Гистограмма с группировкой"
};

for (const testPath of [
  "tests/r7-desktop/bar-label-collision.spec.ts",
  "tests/r7-desktop/grouped-bar-label-group-visibility.spec.ts",
  "tests/r7-desktop/percent-external-legend-regression.spec.ts"
]) {
  const result = await runSubprocess(process.execPath, [
    playwrightCli, "test", "--project=r7-desktop", testPath
  ], {
    cwd: process.cwd(), env: environment, onOutput: ({ stream, text }) => { process[stream].write(text); }
  });

  if (result.code !== 0) { process.exitCode = result.code ?? 1; break; }
  await waitForR7Idle(loadR7Options());
}
