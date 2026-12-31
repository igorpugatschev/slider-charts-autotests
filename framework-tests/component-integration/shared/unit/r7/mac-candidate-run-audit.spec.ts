
import { expect,test } from "@playwright/test";
import { execFile } from "node:child_process";
import { mkdir,mkdtemp,realpath,rm,symlink,writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { basis,manifest } from "../../../../../shared-tests/shared/unit/r7/mac-candidate-run-audit.support.js";
export function register09(){

test("Readonly CLI отклоняет symlink report и не выводит его содержимое", async () => {
  const temp = await realpath(os.tmpdir());
  const root = await mkdtemp(path.join(temp, "mac-candidate-audit-test-"));
  try {
    const actual = path.join(root, "actual"), linked = path.join(root, "linked");
    await mkdir(actual);
    await writeFile(path.join(actual, "collection-parity.json"), JSON.stringify(basis));
    await writeFile(path.join(actual, "run-manifest.json"), JSON.stringify(manifest()));
    await writeFile(path.join(actual, "group-0.json"), JSON.stringify({ message: "DUMMY_PRIVATE_SENTINEL" }));
    await symlink(actual, linked, process.platform === "win32" ? "junction" : "dir");
    const result = await promisify(execFile)(process.execPath, ["--import", "tsx", path.resolve("scripts/audit-r7-macos-run.ts"), linked]).then(value => ({ stdout: value.stdout, code: 0 }), (error: { stdout: string; code: number }) => ({ stdout: error.stdout, code: error.code }));
    expect(result.code).toBe(2);
    expect(JSON.parse(result.stdout)).toEqual({ auditStatus: "INVALID", code: "SYMLINK" });
    expect(result.stdout).not.toContain("DUMMY_PRIVATE_SENTINEL");
  } finally { await rm(root, { recursive: true, force: true }); }
});
}
