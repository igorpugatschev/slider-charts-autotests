import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const playwright = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const result = await runSubprocess(process.execPath, [
  playwright,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/bar-license-invalid-key.spec.ts"
], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_R7_CHART_TYPE: "100percent"
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});
process.exitCode = result.code ?? 1;
