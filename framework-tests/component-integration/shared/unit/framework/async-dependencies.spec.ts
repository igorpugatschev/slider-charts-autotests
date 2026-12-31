
import { expect,test } from "@playwright/test";
import { mkdtemp,rm,writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { command } from "../../../../../shared-tests/shared/unit/framework/async-dependencies.support.js";
import { getGitPorcelainStatus } from "../../../../../src/guards/git-status.js";
export function register03(){

test("Git guard асинхронно различает чистый репозиторий, изменения и ошибку", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "slider-async-git-"));
  try {
    await command("git", ["init", root]);
    expect(await getGitPorcelainStatus(root)).toEqual({ clean: true, entries: [] });
    await writeFile(path.join(root, "diagram.txt"), "test");
    expect(await getGitPorcelainStatus(root)).toEqual({ clean: false, entries: ["?? diagram.txt"] });
    await expect(getGitPorcelainStatus(path.join(root, "missing"))).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
}
