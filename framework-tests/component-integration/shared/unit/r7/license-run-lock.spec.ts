import { mkdtemp, rm, writeFile, readFile, readdir, mkdir, rmdir } from "node:fs/promises";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { holdLicenseRunLock, holdR7ApplicationRunLock, withLicenseRunLock } from "../../../../../src/r7/license-run-lock.js";

async function temporary(action:(root:string)=>Promise<void>):Promise<void> {
  const root=await mkdtemp(path.join(os.tmpdir(),"async-run-lock-"));
  try {await action(root);} finally {await rm(root,{recursive:true,force:true});}
}
test("callback удерживает lock до resolve/reject, release ожидается",async()=>{
 await temporary(async root=>{
  let enter!:()=>void, finish!:()=>void;
  const entered=new Promise<void>(r=>enter=r), finished=new Promise<void>(r=>finish=r);
  const running=withLicenseRunLock(root,"first",async()=>{enter();await finished;return 42;});
  await entered;
  await expect(holdLicenseRunLock(root,"second")).rejects.toThrow("R7_LICENSE_RUN_CONFLICT");
  finish();expect(await running).toBe(42);expect(await readdir(root)).toEqual([]);
  await expect(withLicenseRunLock(root,"failed",async()=>{throw new Error("test");})).rejects.toThrow("test");
  expect(await readdir(root)).toEqual([]);
 });
});
for(const [kind,hold,file,conflict] of [
 ["license",holdLicenseRunLock,".r7-license-run.lock","R7_LICENSE_RUN_CONFLICT"],
 ["application Windows/Mac",holdR7ApplicationRunLock,".r7-application-run.lock","R7_APPLICATION_RUN_CONFLICT"]
] as const){
 test(`${kind}: живой владелец, stale PID и повторный release`,async()=>{
  await temporary(async root=>{
   const lock=path.join(root,file);
   await writeFile(lock,JSON.stringify({pid:process.pid,label:"live",startedAt:"test"}));
   await expect(hold(root,"second")).rejects.toThrow(conflict);
   await writeFile(lock,JSON.stringify({pid:2147483647,label:"stale",startedAt:"test"}));
   const release=await hold(root,"recovered");await Promise.all([release(),release()]);
   expect(await readdir(root)).toEqual([]);
  });
 });
 test(`${kind}: одновременные захваты, включая stale recovery`,async()=>{
  for(const stale of [false,true]) await temporary(async root=>{
   if(stale)await writeFile(path.join(root,file),JSON.stringify({pid:2147483647,label:"stale",startedAt:"test"}));
   const results=await Promise.allSettled(Array.from({length:16},(_,i)=>hold(root,`parallel-${i}`)));
   const acquired=results.filter(r=>r.status==="fulfilled");expect(acquired).toHaveLength(1);
   for(const result of results)if(result.status==="rejected")expect(String(result.reason)).toContain(conflict);
   for(const result of acquired)if(result.status==="fulfilled")await result.value();
   expect(await readdir(root)).toEqual([]);
  });
 });
 test(`${kind}: повреждённый/незавершённый lock не удаляется`,async()=>{
  for(const contents of ["","{}","not json"])await temporary(async root=>{
   const lock=path.join(root,file);await writeFile(lock,contents);
   await expect(hold(root,"other")).rejects.toThrow("R7_RUN_LOCK_INVALID_OWNER");
   expect(await readFile(lock,"utf8")).toBe(contents);
  });
 });
}
test("application и license независимы; старый release не удаляет нового владельца",async()=>{
 await temporary(async root=>{
  const app=await holdR7ApplicationRunLock(root,"mac"), license=await holdLicenseRunLock(root,"license");
  await app();const next=await holdR7ApplicationRunLock(root,"windows");await app();
  await expect(holdR7ApplicationRunLock(root,"third")).rejects.toThrow("R7_APPLICATION_RUN_CONFLICT");
  await next();await license();expect(await readdir(root)).toEqual([]);
 });
});
test("подмена token не позволяет удалить чужой lock",async()=>{
 await temporary(async root=>{
  const release=await holdR7ApplicationRunLock(root,"own");
  const file=path.join(root,".r7-application-run.lock");
  const owner=JSON.parse(await readFile(file,"utf8"));owner.token="replacement";await writeFile(file,JSON.stringify(owner));
  await expect(release()).rejects.toThrow("R7_RUN_LOCK_OWNER_CHANGED");
  expect(JSON.parse(await readFile(file,"utf8"))).toEqual(owner);
 });
});
test("оставшийся mutation guard блокирует захват; освобождение ждёт занятой guard",async()=>{
 await temporary(async root=>{
  const release=await holdLicenseRunLock(root,"own"), guard=path.join(root,".r7-license-run.lock.mutation");
  await mkdir(guard);await expect(holdLicenseRunLock(root,"other")).rejects.toThrow("R7_LICENSE_RUN_CONFLICT");
  // Немедленный rejection handler предотвращает лишь unhandled-rejection report;
  // ошибка release всё равно явно выбрасывается после исходного concurrent rmdir.
  const freeing=release().then(()=>({ok:true as const}),error=>({ok:false as const,error: error as unknown}));
  await rmdir(guard);const result=await freeing;if(!result.ok)throw result.error;expect(await readdir(root)).toEqual([]);
 });
});

async function withMkdirError(guard:string,error:NodeJS.ErrnoException,failures:number,action:(calls:()=>number)=>Promise<void>){
 const original=fsPromises.mkdir;let count=0;
 fsPromises.mkdir=new Proxy(original,{apply(fn,receiver,args:unknown[]){
  if(String(args[0])===guard&&++count<=failures)return Promise.reject(error);
  return Reflect.apply(fn,receiver,args);
 }});
 syncBuiltinESMExports();
 try{await action(()=>count);}finally{fsPromises.mkdir=original;syncBuiltinESMExports();}
}
test('Windows release повторяет transient EPERM и входит только после успешного mkdir',async()=>{
 test.skip(process.platform!=='win32','NTFS pending-delete branch; Mac отдельно не квалифицирован');
 await temporary(async root=>{
  const release=await holdLicenseRunLock(root,'own'),guard=path.join(root,'.r7-license-run.lock.mutation');
  await withMkdirError(guard,Object.assign(new Error('transient pending delete'),{code:'EPERM'}),1,async calls=>{
   await release();expect(calls()).toBe(2);expect(await readdir(root)).toEqual([]);
  });
 });
});
for(const code of ['EPERM','EACCES'])test(`acquisition ${code} не повторяется и не создаёт владельца`,async()=>{
 await temporary(async root=>{
  const guard=path.join(root,'.r7-license-run.lock.mutation'),error=Object.assign(new Error('literal permission denial'),{code});
  await withMkdirError(guard,error,Infinity,async calls=>{
   await expect(holdLicenseRunLock(root,'other')).rejects.toBe(error);expect(calls()).toBe(1);expect(await readdir(root)).toEqual([]);
  });
 });
});
test('release EACCES не скрывается и сохраняет owner/token',async()=>{
 await temporary(async root=>{
  const release=await holdLicenseRunLock(root,'own'),file=path.join(root,'.r7-license-run.lock'),before=await readFile(file,'utf8'),error=Object.assign(new Error('literal EACCES'),{code:'EACCES'});
  await withMkdirError(file+'.mutation',error,Infinity,async calls=>{
   await expect(release()).rejects.toBe(error);expect(calls()).toBe(1);expect(await readFile(file,'utf8')).toBe(before);
  });
 });
});
test('Windows persistent EPERM ограничен прежними 100 ожиданиями и возвращает исходную ошибку',async()=>{
 test.skip(process.platform!=='win32','NTFS pending-delete branch; Mac отдельно не квалифицирован');
 await temporary(async root=>{
  const release=await holdLicenseRunLock(root,'own'),file=path.join(root,'.r7-license-run.lock'),before=await readFile(file,'utf8'),error=Object.assign(new Error('persistent EPERM'),{code:'EPERM'});
  await withMkdirError(file+'.mutation',error,Infinity,async calls=>{
   await expect(release()).rejects.toBe(error);expect(calls()).toBe(101);expect(await readFile(file,'utf8')).toBe(before);
  });
 });
});
for(const mode of ["license","application"] as const){
 test(`реальные Node процессы: ${mode}, один владелец до release`,async()=>{
  await temporary(async root=>{
   const moduleUrl=pathToFileURL(path.resolve("src/r7/license-run-lock.ts")).href;
   const children=Array.from({length:6},()=>spawn(process.execPath,["--import","tsx","--input-type=module","-e",`
import {holdLicenseRunLock,holdR7ApplicationRunLock} from ${JSON.stringify(moduleUrl)};
try {
 const release=await ${mode==="license"?"holdLicenseRunLock":"holdR7ApplicationRunLock"}(${JSON.stringify(root)},"child");
 console.log("acquired");await new Promise(resolve=>process.stdin.once("data",resolve));
 await release();process.stdin.destroy();
} catch(error) {console.log("rejected:"+String(error));}
`],{stdio:["pipe","pipe","pipe"]}));
   const exits=children.map(c=>once(c,"close"));
   try {
    const receipts=await Promise.all(children.map(async child=>{
     const lines=createInterface({input:child.stdout});
     const line=await Promise.race([once(lines,"line").then(([value])=>String(value)),once(child,"error").then(([error])=>{throw error;})]);
     lines.close();return line;
    }));
    expect(receipts.filter(r=>r==="acquired")).toHaveLength(1);
    for(const r of receipts.filter(r=>r!=="acquired"))expect(r).toContain("RUN_CONFLICT");
    children[receipts.indexOf("acquired")]!.stdin.end("release");await Promise.all(exits);
    expect(await readdir(root)).toEqual([]);
   } finally {children.forEach(c=>{c.stdin.destroy();if(c.exitCode===null)c.kill();});await Promise.allSettled(exits);}
  });
 });
}

test("lock завершённого Node-процесса восстанавливается без ручного удаления",async()=>{
 await temporary(async root=>{
  const url=pathToFileURL(path.resolve("src/r7/license-run-lock.ts")).href;
  const child=spawn(process.execPath,["--import","tsx","--input-type=module","-e",`import {holdLicenseRunLock} from ${JSON.stringify(url)}; await holdLicenseRunLock(${JSON.stringify(root)},"exited");`],{stdio:"ignore"});
  const [code]=await once(child,"close");expect(code).toBe(0);
  const release=await holdLicenseRunLock(root,"recovered");await release();expect(await readdir(root)).toEqual([]);
 });
});
