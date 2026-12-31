import { captureMacEvidence, registerMacEvidence } from "./evidence-verifier.js";
import type { MacScenarioWorkspace } from "./scenario-workspace.js";
/** Immutable history плюс совместимый latest receipt внутри того же test workspace. */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createAsyncQueue } from "./gui-resource.js";
export function createMacEvidenceWriter(artifactRoot: string, run?: MacScenarioWorkspace) {
  const sessionId = randomUUID(), queue = createAsyncQueue();
  const history = path.join(artifactRoot, "sessions", sessionId);
  let sequence = 0;
  return async (file: string, data: string): Promise<void> => await queue.run(async () => {
    const relative = path.relative(artifactRoot, file);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("MAC_EVIDENCE_OUTSIDE_WORKSPACE");
    await mkdir(history, { recursive: true });
    const receiptPath=path.join(history, `${++sequence}-${path.basename(file)}`);
    await writeFile(receiptPath, data, { flag: "wx" });
    if (run) {
      if (run.artifactRoot!==artifactRoot) throw new Error("MAC_EVIDENCE_FOREIGN_IDENTITY");
      const documentPath=file.replace(/\.(startup|shutdown-registration|quit|native-save|native-save-write|native-text-select-all)\.json$/, "");
      if(documentPath===file)throw new Error("MAC_EVIDENCE_DOCUMENT_UNKNOWN");
      const expected={...run,host:"R7" as const,documentPath,phase:path.basename(file)};
      const reference=await captureMacEvidence(expected,receiptPath,/\.(native-save-write|native-text-select-all)\.json$/.test(file));
      registerMacEvidence(run,reference,expected);
    }
    await writeFile(file, data);
  });
}
