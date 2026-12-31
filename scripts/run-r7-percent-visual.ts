import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const playwrightCli = path.join(
  process.cwd(), "node_modules", "@playwright", "test", "cli.js"
);
const args = [
  playwrightCli,
  "test",
  "--project=r7-desktop",
  "tests/r7-desktop/percent-visual-baseline.spec.ts"
];
if (process.argv.includes("--missing")) args.push("--update-snapshots=missing");
const result = await runSubprocess(process.execPath, args, {
  cwd: process.cwd(),
  env: { ...process.env, SLIDER_R7_RUNNER_ENABLED: "true" },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});
if (result.code !== 0) process.exitCode = result.code ?? 1;
