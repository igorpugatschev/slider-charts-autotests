import { createHash } from "node:crypto";
import { mkdtemp,readFile,rm,utimes,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type MacEvidenceExpected,type MacEvidenceReference } from "../../../../src/macos/evidence-verifier.js";
import { withMacWorkspace,type MacScenarioWorkspace } from "../../../../src/macos/scenario-workspace.js";


export const hash=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");
export async function workspace(action:(run:MacScenarioWorkspace)=>Promise<void>,scenarioId="R7-EVIDENCE-UNIT") {
  const parent=await mkdtemp(path.join(tmpdir(),"mac-physical-evidence-"));
  try {await withMacWorkspace(parent,{scenarioId,retry:0,repeatEachIndex:0,project:"unit"},action);}
  finally {await rm(parent,{recursive:true,force:true});}
}
export async function fixture(run:MacScenarioWorkspace) {
  const independent=await physicalBytesFixture(run);
  const proof=JSON.parse(await readFile(independent.reference.path,"utf8"));
  return {...independent,proof};
}
export async function rewrite(reference:MacEvidenceReference,value:unknown) {
  const data=JSON.stringify(value);await writeFile(reference.path,data);reference.sha256=hash(data);
}

/** Независимый byte-verifier fixture, не проверка capture producer.
 * Windows NTFS mtime может опережать Date.now на несколько миллисекунд.
 * Здесь времена входных данных заданы явно; producer freshness остаётся
 * отдельным Windows TESTABILITY_GAP, его политика и прочие тесты не меняются.
 */
export async function physicalBytesFixture(run:MacScenarioWorkspace) {
  const document=path.join(run.artifactRoot,"Диаграмма.pptx"),snapshot=path.join(run.artifactRoot,"snapshot.pptx"),raw=path.join(run.artifactRoot,"native.json"),proofPath=path.join(run.artifactRoot,"pinned-proof.json");
  const bytes=Buffer.from([80,75,0,255,128]),at=new Date(run.startedAt);
  const expected:MacEvidenceExpected={...run,host:"R7",documentPath:document,phase:"save"};
  const rawBytes=Buffer.from(JSON.stringify({runId:run.runId,scenarioId:run.scenarioId,capturedAt:run.startedAt}));
  await writeFile(document,bytes);await writeFile(snapshot,bytes);await writeFile(raw,rawBytes);
  const proof={...expected,schemaVersion:1,recordedAt:run.startedAt,files:[
    {role:"receipt",path:raw,sha256:hash(rawBytes),size:rawBytes.length},
    {role:"document-snapshot",path:snapshot,sha256:hash(bytes),size:bytes.length}
  ]};
  const encoded=Buffer.from(JSON.stringify(proof));await writeFile(proofPath,encoded);
  for(const file of [path.join(run.artifactRoot,"case-identity.json"),document,snapshot,raw,proofPath])await utimes(file,at,at);
  return {document,snapshot,raw,expected,reference:{path:proofPath,sha256:hash(encoded)}};
}