import { writeFile } from "node:fs/promises";
import { verifyRecordedMacEvidence, sealMacArtifactIndex } from "../macos/evidence-verifier.js";
/** Test scope сохраняет GUI lease между quit/reopen и во время teardown. */
import { test as base } from "@playwright/test";
import path from "node:path";
import { macGui } from "../macos/gui-resource.js";
import { withMacWorkspace, bindMacFixtureWorkspace } from "../macos/scenario-workspace.js";
export * from "@playwright/test";

export function createMacGuiTest(options: {
  enabled?: () => boolean; parent?: () => string; coordinator?: typeof macGui;
} = {}) {
  const coordinator = options.coordinator ?? macGui;
  return base.extend<{ macGuiScope: void }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
  macGuiScope: [async ({}, use, info) => {
    if (!(options.enabled?.() ?? (process.platform === "darwin" && process.env.SLIDER_R7_MAC_ENABLED === "true"))) {
      await use(); return;
    }
    await withMacWorkspace(options.parent?.() ?? path.resolve(process.env.SLIDER_MAC_CASES_ROOT ?? "artifacts/r7-macos/cases"), {
      scenarioId: info.testId, retry: info.retry, repeatEachIndex: info.repeatEachIndex, project: info.project.name
    }, async workspace => {
      await info.attach("mac-case-identity", { path: path.join(workspace.artifactRoot, "case-identity.json"), contentType: "application/json" });
      const unbind = bindMacFixtureWorkspace(workspace);
      let operationError: unknown, evidenceError: unknown;
      try { await coordinator.fixture(workspace.runId, async () => { await use(); }); }
      catch(error) { operationError=error; }
      try {
        let result: unknown;
        try {
          const native=await verifyRecordedMacEvidence(workspace);
          const artifactIndex=await sealMacArtifactIndex(workspace);
          result={...native,artifactIndex};
        } catch(error) { evidenceError=error; result={status:"REJECTED",reason:"MAC_EVIDENCE_VERIFICATION_FAILED"}; }
        const file=path.join(workspace.artifactRoot,"evidence-verification.json");
        await writeFile(file,JSON.stringify(result,null,2),{flag:"wx"});
        await info.attach("mac-physical-evidence",{path:file,contentType:"application/json"});
      } catch(error) { evidenceError ??= error; }
      finally { unbind(); }
      if(operationError && evidenceError)throw new AggregateError([operationError,evidenceError],"Mac scenario и physical evidence завершились ошибкой");
      if(operationError)throw operationError;
      if(evidenceError)throw evidenceError;
    });
  }, { auto: true }]
  });
}
export const test = createMacGuiTest();
