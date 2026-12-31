import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runSubprocess } from "../src/config/async-subprocess.js";

if (process.argv.length > 2) throw new Error("CORE_HEADLESS_ARGUMENTS_UNSUPPORTED");
const runRoot = path.resolve("artifacts/core-headless", randomUUID());
await mkdir(runRoot, { recursive: true });
console.log(`Core source headless evidence: ${runRoot}`);
const result = await runSubprocess(process.execPath, [
  "node_modules/@playwright/test/cli.js", "test", "--project=core-headless", "--workers=2",
  `--output=${path.join(runRoot, "results")}`, "--reporter=line,json",
], {
  env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: path.join(runRoot, "report.json") },
  maxOutputBytes: 4 * 1024 * 1024,
  onOutput: item => { (item.stream === "stdout" ? process.stdout : process.stderr).write(item.text); },
});
await writeFile(path.join(runRoot, "console.log"), result.log, { flag: "wx" });
process.exitCode = result.code === 0 && !result.truncated ? 0 : 1;
