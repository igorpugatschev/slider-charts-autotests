import { expect, test } from "@playwright/test";
import {
  buildGitStatusArgs,
  parseGitPorcelainStatus
} from "../../../../src/guards/git-status.js";

test("Даже один изменённый файл делает дерево грязным при LF и CRLF", async () => {
  for (const eol of ["\n", "\r\n"]) {
    for (const entry of [" M src/a.ts", "?? один файл.ts", "D  src/b.ts"])
      expect(parseGitPorcelainStatus(`${eol}${entry}${eol}`)).toEqual({ clean: false, entries: [entry.trim()] });
  }
});

test("empty porcelain status is clean", () => {
  expect(parseGitPorcelainStatus("")).toEqual({ clean: true, entries: [] });
});

test("non-empty porcelain status is dirty", () => {
  expect(parseGitPorcelainStatus(" M src/file.ts\n?? temp.txt\n")).toEqual({
    clean: false,
    entries: ["M src/file.ts", "?? temp.txt"]
  });
});

test("git status uses a command-local safe.directory for the inspected repository", () => {
  const directory = process.platform === "win32" ? "C:\\workspace\\slider-charts-core" : "/tmp/workspace/slider-charts-core";
  const expectedDirectory = process.platform === "win32" ? "C:/workspace/slider-charts-core" : "/tmp/workspace/slider-charts-core";
  expect(buildGitStatusArgs(directory)).toEqual([
    "-c",
    `safe.directory=${expectedDirectory}`,
    "status",
    "--porcelain"
  ]);
});
