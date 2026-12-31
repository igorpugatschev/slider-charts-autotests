/** Общая GUI-сессия пользователя: Р-7, Excel и PowerPoint делят один ресурс. */
import { AsyncLocalStorage } from "node:async_hooks";
import { userInfo } from "node:os";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { holdR7ApplicationRunLock, type ReleaseRunLock } from "../r7/license-run-lock.js";

export function createAsyncQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    async run<T>(action: () => Promise<T>): Promise<T> {
      const result = tail.then(action);
      tail = result.catch(() => {});
      return await result;
    }
  };
}

/** root задаётся при создании координатора; production singleton не зависит от artifactRoot/env. */
export function createMacGuiCoordinator(root: string) {
  const context = new AsyncLocalStorage<{ active: boolean }>();
  let fixtureScope: { active: boolean } | undefined;
  const cases = createAsyncQueue(), operations = createAsyncQueue();
  const blockFile = path.join(root, "blocked.json");
  const assertClear = async () => {
    try { await readFile(blockFile); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
    throw new Error("MAC_GUI_RESOURCE_QUARANTINED");
  };
  const hold = async (label: string): Promise<ReleaseRunLock> => {
    await assertClear();
    const inherited = context.getStore() ?? fixtureScope;
    if (inherited) {
      if (!inherited.active) throw new Error("MAC_GUI_SCOPE_EXPIRED");
      return async () => {};
    }
    try { return await holdR7ApplicationRunLock(root, `mac-gui:${label}`); }
    catch (error) { throw new Error("MAC_GUI_RESOURCE_CONFLICT", { cause: error }); }
  };
  const run = async <T>(label: string, action: () => Promise<T>, fixture = false): Promise<T> => {
    if (context.getStore() || fixtureScope) throw new Error("MAC_GUI_NESTED_CASE");
    return await cases.run(async () => {
      const release = await hold(label), scope = { active: true };
      if (fixture) fixtureScope = scope;
      try { return await context.run(scope, action); }
      finally { scope.active = false; if (fixture) fixtureScope = undefined; await release(); }
    });
  };
  return {
    hold,
    run,
    assertAvailable: assertClear,
    async fixture<T>(label: string, action: () => Promise<T>): Promise<T> { return await run(label, action, true); },
    async quarantine(reason: string): Promise<void> {
      await mkdir(root, { recursive: true });
      try { await writeFile(blockFile, JSON.stringify({ reason, pid: process.pid, at: new Date().toISOString() }), { flag: "wx" }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    },
    async operation<T>(label: string, action: () => Promise<T>): Promise<T> {
      // Внешний запрос ждёт case lane, не занимая внутреннюю operation lane.
      // Иначе внешний запрос мог бы заблокировать helper активного case.
      const inherited = context.getStore() ?? fixtureScope;
      if (!inherited) return await run(label, action);
      return await operations.run(async () => {
        await assertClear();
        if (!inherited.active) throw new Error("MAC_GUI_SCOPE_EXPIRED");
        return await action();
      });
    }
  };
}

export const macGui = createMacGuiCoordinator(path.join(userInfo().homedir, "Library/Caches/SliderDiagramAutotests/gui-resource"));
