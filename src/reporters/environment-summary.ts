import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { getWorkspacePaths } from "../config/paths.js";

const command = promisify(execFile);

async function getGitHead(cwd: string): Promise<string> {
  const { stdout } = await command("git", ["rev-parse", "--short", "HEAD"], {
    cwd,
    encoding: "utf8"
  });
  return stdout.trim();
}

export async function printEnvironmentSummary(): Promise<void> {
  const paths = getWorkspacePaths();

  console.log(`node=${process.version}`);
  console.log(`slider-charts-core=${paths.sliderChartsCore}#${await getGitHead(paths.sliderChartsCore)}`);
  console.log(
    `slider-charts-ms-office=${paths.sliderChartsMsOffice}#${await getGitHead(paths.sliderChartsMsOffice)}`
  );
}
