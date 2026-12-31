
import { expect,test } from "@playwright/test";
import { mkdtemp,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { complete,excel,execute,pp,scope } from "../../../../shared-tests/shared/unit/ms-macos-save-restart.support.js";
export function register03(){
test("CLI: list без GUI", async () => {
  const {stdout} = await execute(process.execPath,["--import","tsx","scripts/audit-ms-macos-save-restart.ts","--list"]);
  expect(JSON.parse(stdout)).toHaveLength(2);
});
}

export function register04(){
for (const [text, code] of [["{}",1],["[]",2]] as const) {
  test(`CLI: ${text} exit${code}`, async () => {
    const folder = await mkdtemp(path.join(tmpdir(),"ms-mac-audit-"));
    try {
      const input = path.join(folder,"receipt.json"); await writeFile(input,text);
      let result: unknown;
      try {await execute(process.execPath,["--import","tsx","scripts/audit-ms-macos-save-restart.ts","--receipts",input]);}
      catch(error) {result=error;}
      expect(result).toMatchObject({code});
    } finally {await rm(folder,{recursive:true,force:true});}
  });
}
}

export function register08(){


test("CLI: embedded _scope не является ожидаемым контекстом",async()=>{
  const folder=await mkdtemp(path.join(tmpdir(),"mac-untrusted-scope-"));
  try {
    const file=path.join(folder,"receipts.json");
    await writeFile(file,JSON.stringify({_scope:scope,PowerPoint:complete(pp),Excel:complete(excel)}));
    let output="";
    try {await execute(process.execPath,["--import","tsx","scripts/audit-ms-macos-save-restart.ts","--receipts",file]);}
    catch(error){expect(error).toMatchObject({code:1});output=(error as {stdout:string}).stdout;}
    expect(JSON.parse(output).map((row:{status:string})=>row.status)).toEqual(["NOT_TESTED","NOT_TESTED"]);
  }finally{await rm(folder,{recursive:true,force:true});}
});
}
