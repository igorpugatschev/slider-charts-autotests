import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const result = await runSubprocess(process.execPath, [
  path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js"),
  "test", "--project=r7-desktop",
  "tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts",
  "tests/r7-desktop/bar-xlsx-formulas.spec.ts"
], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_XLSX_CHART_TYPE: "groupedBar",
    SLIDER_XLSX_CHART_NAME: "Гистограмма с группировкой",
    SLIDER_XLSX_FORMULA_CHART_TYPE: "groupedBar",
    SLIDER_XLSX_FORMULA_CHART_NAME: "Гистограмма с группировкой"
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});

if (result.code !== 0) process.exitCode = result.code ?? 1;
