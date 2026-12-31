import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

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
  "tests/r7-desktop/bar-rounded-selection-regression.spec.ts"
], {
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true"
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});

process.exitCode = result.code ?? 1;
