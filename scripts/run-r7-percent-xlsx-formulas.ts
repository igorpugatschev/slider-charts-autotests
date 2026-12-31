import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

process.env.SLIDER_R7_RUNNER_ENABLED = "true";
process.env.SLIDER_XLSX_FORMULA_CHART_TYPE = "100percent";
const cli = path.resolve("node_modules/@playwright/test/cli.js");
const result = await runSubprocess(process.execPath, [
  cli,
  "test",
  "tests/r7-desktop/bar-xlsx-formulas.spec.ts",
  "--project=r7-desktop",
  "--workers=1"
], { onOutput: ({ stream, text }) => { process[stream].write(text); }, env: process.env });

process.exitCode = result.code ?? 1;
