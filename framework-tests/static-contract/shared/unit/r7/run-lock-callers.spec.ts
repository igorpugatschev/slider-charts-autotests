import {test,expect} from "@playwright/test";
import {readFile,readdir} from "node:fs/promises";
import ts from "typescript";

test("все direct callers ожидают acquire/release и не используют exit для async cleanup",async()=>{
 const files=[...(await readdir("scripts")).filter(f=>/^run-r7-.*\.ts$/.test(f)).map(f=>`scripts/${f}`),
  "src/r7/windows/r7-application.ts","src/r7/macos/r7-application.ts"];
 let callers=0;
 for(const file of files){
  const source=await readFile(file,"utf8");if(!source.includes('license-run-lock.js'))continue;callers++;
  const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const unawaited:string[]=[];
  function walk(node:ts.Node){
   if(ts.isCallExpression(node)&&/^(holdLicenseRunLock|holdR7ApplicationRunLock|withLicenseRunLock|release|releaseLicenseLock|releaseApplicationLock|this\.releaseApplicationLock)$/.test(node.expression.getText(sf))){
    if(!ts.isAwaitExpression(node.parent))unawaited.push(node.getText(sf));
   }
   ts.forEachChild(node,walk);
  }
  walk(sf);expect(unawaited,file).toEqual([]);
  expect(source,file).not.toMatch(/process\.once\("exit",\s*(?:release|releaseLicenseLock)/);
 }
 expect(callers).toBe(13);
});
test("сам lock-модуль не содержит синхронного файлового IO",async()=>{
 const source=await readFile("src/r7/license-run-lock.ts","utf8");
 expect(source).toContain('from "node:fs/promises"');
 expect(source).not.toMatch(/\b(?:open|close|readFile|writeFile|mkdir|rmdir|unlink|stat)Sync\b/);
});
