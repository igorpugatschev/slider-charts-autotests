import { runSubprocess } from "../src/config/async-subprocess.js";
import path from "node:path";

const result = await runSubprocess(process.execPath, [
  path.join(process.cwd(), "node_modules", "@playwright", "test", "cli.js"),
  "test", "--project=r7-desktop",
  "tests/r7-desktop/percent-xlsx-local-link.spec.ts",
  "tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts",
  "tests/r7-desktop/bar-xlsx-number-formats.spec.ts"
], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    SLIDER_R7_RUNNER_ENABLED: "true",
    SLIDER_LOCAL_LINK_CHART_TYPE: "groupedBar",
    SLIDER_LOCAL_LINK_CHART_NAME: "Гистограмма с группировкой",
    SLIDER_OPENED_WORKBOOK_CHART_TYPE: "groupedBar",
    SLIDER_OPENED_WORKBOOK_CHART_NAME: "Гистограмма с группировкой",
    SLIDER_XLSX_CHART_TYPE: "groupedBar",
    SLIDER_XLSX_CHART_NAME: "Гистограмма с группировкой"
  },
  onOutput: ({ stream, text }) => { process[stream].write(text); }
});

if (result.code !== 0) process.exitCode = result.code ?? 1;
