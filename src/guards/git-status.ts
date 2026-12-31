import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const command = promisify(execFile);

export type GitStatusResult = {
  clean: boolean;
  entries: string[];
};

export function parseGitPorcelainStatus(output: string): GitStatusResult {
  const entries = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return {
    clean: entries.length === 0,
    entries
  };
}

export async function getGitPorcelainStatus(cwd: string): Promise<GitStatusResult> {
  const { stdout: output } = await command("git", buildGitStatusArgs(cwd), {
    cwd,
    encoding: "utf8"
  });

  return parseGitPorcelainStatus(output);
}

export function buildGitStatusArgs(cwd: string): string[] {
  const safeDirectory = path.resolve(cwd).replaceAll("\\", "/");
  return ["-c", `safe.directory=${safeDirectory}`, "status", "--porcelain"];
}
