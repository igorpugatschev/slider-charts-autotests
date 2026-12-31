import { runSubprocess } from '../src/config/async-subprocess.js';
import path from "node:path";

const result = await runSubprocess(process.execPath, [
  path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js"),
  "test", "--project=r7-desktop",
  "tests/r7-desktop/percent-annotation-lines-regression.spec.ts"
], {
  cwd: process.cwd(),
  env: { ...process.env, SLIDER_R7_RUNNER_ENABLED: "true" },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});
if (result.code !== 0) process.exitCode = result.code ?? 1;
