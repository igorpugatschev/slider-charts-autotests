import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

export interface MacScenarioWorkspace {
  runId: string; scenarioId: string; artifactRoot: string; startedAt: string;
  retry: number; repeatEachIndex: number; project: string;
}
const scope = new AsyncLocalStorage<{ workspace: MacScenarioWorkspace; active: boolean }>();
let fixtureWorkspace: MacScenarioWorkspace | undefined;
/** Playwright test body возобновляется вне AsyncLocalStorage fixture. Один test на worker. */
export function bindMacFixtureWorkspace(workspace: MacScenarioWorkspace): () => void {
  if (fixtureWorkspace) throw new Error("MAC_FIXTURE_SCOPE_ALREADY_ACTIVE");
  fixtureWorkspace = workspace;
  return () => { if (fixtureWorkspace === workspace) fixtureWorkspace = undefined; };
}
export function currentMacWorkspace(): MacScenarioWorkspace {
  const current = scope.getStore();
  if (current) { if (!current.active) throw new Error("MAC_SCENARIO_WORKSPACE_REQUIRED"); return current.workspace; }
  if (!fixtureWorkspace) throw new Error("MAC_SCENARIO_WORKSPACE_REQUIRED");
  return fixtureWorkspace;
}
export async function withMacWorkspace<T>(parent: string,
  identity: Omit<MacScenarioWorkspace, "runId" | "artifactRoot" | "startedAt">,
  action: (workspace: MacScenarioWorkspace) => Promise<T>): Promise<T> {
  await mkdir(parent, { recursive: true });
  const artifactRoot = await realpath(await mkdtemp(path.join(parent, "case-")));
  const workspace: MacScenarioWorkspace = Object.freeze({ ...identity, runId: randomUUID(), artifactRoot, startedAt: new Date().toISOString() });
  // Не перезаписывается; status хранится отдельно от identity.
  await writeFile(path.join(artifactRoot, "case-identity.json"), JSON.stringify(workspace, null, 2), { flag: "wx" });
  const lifetime = { workspace, active: true };
  return await scope.run(lifetime, async () => {
    try {
      const result = await action(workspace);
      await writeFile(path.join(artifactRoot, "case-status.json"), JSON.stringify({ runId: workspace.runId, status: "completed" }));
      return result;
    } catch (error) {
      await writeFile(path.join(artifactRoot, "case-status.json"), JSON.stringify({ runId: workspace.runId, status: "failed" }));
      throw error;
    } finally { lifetime.active = false; }
  });
}
