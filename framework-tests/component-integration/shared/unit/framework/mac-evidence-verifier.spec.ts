
import { expect,test } from "@playwright/test";
import { execFile } from "node:child_process";
import { link,mkdir,readFile,unlink,utimes,writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fixture,hash,physicalBytesFixture,rewrite,workspace } from "../../../../../shared-tests/shared/unit/framework/mac-evidence-verifier.support.js";
import { captureMacEvidence,sealMacArtifactIndex,verifyMacEvidenceReceipt,verifyRecordedMacEvidence,type MacEvidenceExpected } from "../../../../../src/macos/evidence-verifier.js";
import { createMacEvidenceWriter } from "../../../../../src/macos/evidence-writer.js";
import { SAVE_RESTART_SCENARIOS,evaluateSaveRestart,type MacEvidenceScope } from "../../../../../src/scenarios/ms-macos-save-restart.js";
export function register01(){

test("реальные байты receipt и документа проверены независимым SHA256",async()=>{
  await workspace(async run=>{
    const f=await physicalBytesFixture(run), result=await verifyMacEvidenceReceipt(f.reference,f.expected);
    expect(result.status).toBe("VERIFIED");
    expect(result.files.find(file=>file.role==="document-snapshot")?.sha256).toBe(hash(Buffer.from([80,75,0,255,128])));
    expect(f.reference.sha256).toBe(hash(await readFile(f.reference.path)));
  });
});
}

export function register02(){
for(const mutation of ["bytes","stale","future"] as const)test(`независимый byte fixture: ${mutation} не обходит verifier`,async()=>{
  await workspace(async run=>{
    const f=await physicalBytesFixture(run),at=new Date(run.startedAt);
    if(mutation==="bytes"){await writeFile(f.snapshot,Buffer.from([80,75,0,255,129]));await utimes(f.snapshot,at,at);}
    else{const changed=new Date(Date.parse(run.startedAt)+(mutation==="stale"?-3600000:3600000));await utimes(f.snapshot,changed,changed);}
    await expect(verifyMacEvidenceReceipt(f.reference,f.expected)).rejects.toThrow(mutation==="bytes"?"FILE_SHA256_MISMATCH":"FILE_STALE_OR_FUTURE");
  });
});
}

export function register03(){
for(const mutation of ["raw","snapshot","proof","missing","empty","hardlink","directory","outside","stale-file","future-file"] as const) {
  test(`фактический файл: ${mutation} отклонён`,async()=>{
    await workspace(async run=>{
      const f=await fixture(run), snapshot=f.proof.files.find((file:{role:string})=>file.role==="document-snapshot").path;
      if(mutation==="raw")await writeFile(f.raw,"changed");
      if(mutation==="snapshot")await writeFile(snapshot,"changed");
      if(mutation==="proof")await writeFile(f.reference.path,"{}");
      if(mutation==="missing")await unlink(snapshot);
      if(mutation==="empty"){await writeFile(f.raw,"");f.proof.files[0].sha256=hash("");f.proof.files[0].size=0;await rewrite(f.reference,f.proof);}
      if(mutation==="hardlink")await link(f.raw,path.join(run.artifactRoot,"alias.json"));
      if(mutation==="directory"){await unlink(f.raw);await mkdir(f.raw);}
      if(mutation==="outside"){f.proof.files[0].path=path.resolve(run.artifactRoot,"../foreign.json");await rewrite(f.reference,f.proof);}
      if(mutation==="stale-file"||mutation==="future-file"){
        const time=new Date(Date.now()+(mutation==="stale-file"?-3600000:3600000));await utimes(f.raw,time,time);
      }
      await expect(verifyMacEvidenceReceipt(f.reference,f.expected)).rejects.toThrow();
    });
  });
}
}

export function register04(){
for(const mutation of ["run","scenario","host","phase","document","captured-old","captured-future","duplicate","hash","size"] as const) {
  test(`receipt с обновлённым хешем: ${mutation} не обходит identity/schema gate`,async()=>{
    await workspace(async run=>{
      const f=await fixture(run);
      if(mutation==="run")f.proof.runId="58fa3c6a-2d12-4d77-a7bf-2c0ed85c5ae4";
      if(mutation==="scenario")f.proof.scenarioId="OTHER";
      if(mutation==="host")f.proof.host="Excel";
      if(mutation==="phase")f.proof.phase="other";
      if(mutation==="document")f.proof.documentPath=path.join(run.artifactRoot,"other.pptx");
      if(mutation==="captured-old")f.proof.recordedAt=new Date(Date.parse(run.startedAt)-1000).toISOString();
      if(mutation==="captured-future")f.proof.recordedAt=new Date(Date.now()+3600000).toISOString();
      if(mutation==="duplicate")f.proof.files.push(f.proof.files[0]);
      if(mutation==="hash")f.proof.files[0].sha256="z".repeat(64);
      if(mutation==="size")f.proof.files[0].size++;
      await rewrite(f.reference,f.proof);
      await expect(verifyMacEvidenceReceipt(f.reference,f.expected)).rejects.toThrow();
    });
  });
}
}

export function register05(){

test("чужой case-identity и устаревший запуск отклонены",async()=>{
  await workspace(async run=>{
    const f=await fixture(run);
    await expect(verifyMacEvidenceReceipt(f.reference,{...f.expected,startedAt:new Date(Date.now()-25*3600000).toISOString()})).rejects.toThrow("RUN_STALE");
    await writeFile(path.join(run.artifactRoot,"case-identity.json"),JSON.stringify({...run,runId:"other"}));
    await expect(verifyMacEvidenceReceipt(f.reference,f.expected)).rejects.toThrow("FOREIGN_IDENTITY");
  });
});
}

export function register06(){
test("копия старого/чужого raw receipt не становится новым доказательством",async()=>{
  await workspace(async run=>{
    const document=path.join(run.artifactRoot,"doc.pptx"), raw=path.join(run.artifactRoot,"old.json");
    await writeFile(document,"document");
    const expected:MacEvidenceExpected={...run,host:"R7",documentPath:document,phase:"save"};
    for(const value of [{runId:"other"},{capturedAt:new Date(Date.parse(run.startedAt)-1000).toISOString()}]) {
      await writeFile(raw,JSON.stringify(value));
      await expect(captureMacEvidence(expected,raw)).rejects.toThrow();
    }
  });
});
}

export function register09(){
test("R7 writer выдаёт проверяемую историю; teardown обнаруживает подмену",async()=>{
  await workspace(async run=>{
    const doc=path.join(run.artifactRoot,"doc.pptx");await writeFile(doc,"document");
    const writer=createMacEvidenceWriter(run.artifactRoot,run);
    await writer(`${doc}.native-save-write.json`,JSON.stringify({status:"SAVED"}));
    const result=await verifyRecordedMacEvidence(run);expect(result.status).toBe("VERIFIED");
    const proof=JSON.parse(await readFile(result.receipts[0]!.path,"utf8"));
    await writeFile(proof.files[0].path,"tampered");
    await utimes(proof.files[0].path,new Date(proof.recordedAt),new Date(proof.recordedAt));
    await expect(verifyRecordedMacEvidence(run)).rejects.toThrow("SHA256_MISMATCH");
  });
});
}

export function register10(){

for(const scenario of SAVE_RESTART_SCENARIOS)test(`${scenario.host}: PASS только с реальными phase snapshots; подмена live файла даёт FAIL`,async()=>{
  await workspace(async run=>{
    const document=path.join(run.artifactRoot,`document${scenario.suffix}`);
    const proofs={} as NonNullable<MacEvidenceScope["proofs"]>;
    await writeFile(document,"saved-v1");
    for(const phase of ["beforeRestart","afterRestart","secondSave"] as const) {
      if(phase==="secondSave")await writeFile(document,"saved-v2");
      const raw=path.join(run.artifactRoot,`${phase}.json`);await writeFile(raw,JSON.stringify({runId:run.runId}));
      proofs[phase]=await captureMacEvidence({...run,host:scenario.host,documentPath:document,phase},raw);
    }
    const scope:MacEvidenceScope={...run,proofs,documents:{Excel:path.join(run.artifactRoot,"document.xlsx"),PowerPoint:path.join(run.artifactRoot,"document.pptx")}};
    const receipt={evidence_binding:{runId:run.runId,scenarioId:scenario.id,artifactRoot:run.artifactRoot,documentBefore:document,documentAfter:document},
      host:scenario.host,native_input:true,before_cells:[87,178,76],edited_cells:[scenario.edited,178,76],edited_total:scenario.edited+254,
      host_after_save_value:scenario.edited,disk_write_before_quit:true,pid_before:100,pid_after:200,same_document:true,
      restored_value:scenario.edited,restored_total:scenario.edited+254,editable_after_restart:true,restored_cells:[scenario.edited,178,76],
      object_count_preserved:true,aspect_ratio_preserved:true,second_saved_value:scenario.edited_again,second_saved_total:scenario.edited_again+254,second_disk_write:true};
    expect((await evaluateSaveRestart(scenario,receipt,scope)).status).toBe("PASS");
    await writeFile(document,"changed-after-audit");
    expect((await evaluateSaveRestart(scenario,receipt,scope)).status).toBe("FAIL");
    await writeFile(document,"saved-v2");
    const swapped={...scope,proofs:{...proofs,afterRestart:proofs.beforeRestart}};
    expect((await evaluateSaveRestart(scenario,receipt,swapped)).status).toBe("FAIL");
  },scenario.id);
});
}

export function register11(){


test("CLI физического аудита проверяет pinned SHA, не объявляет product PASS",async()=>{
  await workspace(async run=>{
    const f=await fixture(run), input=path.join(run.artifactRoot,"expected-context.json");
    await writeFile(input,JSON.stringify({reference:f.reference,expected:f.expected}));
    const command=promisify(execFile), args=["--import","tsx","scripts/audit-mac-evidence.ts","--expected",input];
    const result=JSON.parse((await command(process.execPath,args)).stdout);
    expect(result).toMatchObject({layer:"PHYSICAL_INTEGRITY",status:"VERIFIED"});
    await writeFile(f.raw,"tampered");
    await expect(command(process.execPath,args)).rejects.toMatchObject({code:1});
  });
});
}

export function register12(){


test("R7 artifact index проверяет реальные PNG/custom JSON, их подмену и удаление",async()=>{
  await workspace(async run=>{
    const png=path.join(run.artifactRoot,"chart.png"), custom=path.join(run.artifactRoot,"model.json");
    await writeFile(png,Buffer.from([137,80,78,71]));await writeFile(custom,JSON.stringify({value:123}));
    const index=await sealMacArtifactIndex(run);
    expect((await verifyMacEvidenceReceipt(index.reference,index.expected)).status).toBe("VERIFIED");
    const original=await readFile(png);await writeFile(png,"tampered");
    await expect(verifyMacEvidenceReceipt(index.reference,index.expected)).rejects.toThrow();
    await writeFile(png,original);await utimes(png,new Date(index.expected.startedAt),new Date(index.expected.startedAt));
    await unlink(custom);
    await expect(verifyMacEvidenceReceipt(index.reference,index.expected)).rejects.toThrow();
  });
});
}
