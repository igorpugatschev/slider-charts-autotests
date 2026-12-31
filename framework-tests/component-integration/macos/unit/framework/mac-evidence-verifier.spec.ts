
import { expect,test } from "@playwright/test";
import { execFile } from "node:child_process";
import { symlink,unlink } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fixture,rewrite,workspace } from "../../../../../shared-tests/shared/unit/framework/mac-evidence-verifier.support.js";
import { verifyMacEvidenceReceipt } from "../../../../../src/macos/evidence-verifier.js";
export function register07(){
for(const directory of [false,true])test(`symlink ${directory?"parent":"file"} отклонён`,async()=>{
  test.skip(process.platform==="win32","Эта проверка symlink выполняется на Mac без Windows privilege changes");
  await workspace(async run=>{
    const f=await fixture(run);
    if(directory){
      const folder=path.join(run.artifactRoot,"alias");await symlink(path.dirname(f.reference.path),folder,"dir");f.reference.path=path.join(folder,"receipt.json");
    }else{const alias=path.join(run.artifactRoot,"alias.json");await symlink(f.raw,alias);f.proof.files[0].path=alias;await rewrite(f.reference,f.proof);}
    await expect(verifyMacEvidenceReceipt(f.reference,f.expected)).rejects.toThrow("SYMLINK");
  });
});
}

export function register08(){
test("FIFO отклоняется до чтения, не блокирует event loop",async()=>{
  test.skip(process.platform!=="darwin","Mac filesystem boundary");
  await workspace(async run=>{
    const f=await fixture(run);await unlink(f.raw);await promisify(execFile)("mkfifo",[f.raw]);
    await expect(verifyMacEvidenceReceipt(f.reference,f.expected)).rejects.toThrow("NOT_PRIVATE_FILE");
  });
});
}
