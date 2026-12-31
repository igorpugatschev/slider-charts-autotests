import { expect,test } from "@playwright/test";
import { access,mkdtemp,rm,writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { RecordingProcessBackend,RecordingTargetDiscovery,connector,options } from "../../../../../shared-tests/shared/unit/r7/r7-application.support.js";
import {
PortOwnerCdpNotReady,
R7Application,
WindowsTargetDiscovery
} from "../../../../../src/r7/windows/r7-application.js";

export function register010() {
test('Прямой CDP probe дополняет kernel PID, HTTP без PID не даёт владельца',async()=>{
 let body=JSON.stringify({Browser:'Chrome/109.0.0.0'});
 const server=createServer((_request,response)=>{response.writeHead(200,{'Content-Type':'application/json'});response.end(body);});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const address=server.address();if(!address||typeof address==='string')throw new Error('unit server address');const port=address.port;
  const row={LocalAddress:'127.0.0.1',LocalPort:port,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:8000,State:0};
  expect(await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\R7\\editors.exe').owner(port)).toEqual({pid:8000,executable:'C:\\R7\\editors.exe'});
  expect(await new WindowsTargetDiscovery(async()=>({stdout:'[]'}),async()=> 'C:\\R7\\editors.exe').owner(port)).toBeUndefined();
  body=JSON.stringify({Browser:'ordinary HTTP server'});
  await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\R7\\editors.exe').owner(port)).rejects.toMatchObject({reason:'CDP_NOT_READY',probe:{reason:'browser',ready:false,status:200,complete:true,browser:'ordinary HTTP server'}});
  body='not JSON; private body must not enter diagnostics';
  try{await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\R7\\editors.exe').owner(port);throw new Error('expected probe failure');}
  catch(error){expect(error).toBeInstanceOf(PortOwnerCdpNotReady);expect((error as PortOwnerCdpNotReady).probe?.reason).toBe('json');expect(String(error)).not.toContain(body);}
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
}

export function register011() {
test('CDP deadline сохраняет bounded partial-response flags, не body',async()=>{
 const server=createServer((_request,response)=>{response.writeHead(200,{'Content-Type':'application/json'});response.write('{"Browser":');});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const address=server.address();if(!address||typeof address==='string')throw new Error('unit server address');const port=address.port;
  const row={LocalAddress:'127.0.0.1',LocalPort:port,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:8000,State:0};
  await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\R7\\editors.exe').owner(port)).rejects.toMatchObject({probe:{reason:'deadline',ready:false,status:200,bytes:11,complete:false,readableEnded:false,browser:null}});
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
}

export function register016() {
test("удаляет stale lock только у тестовой презентации из artifacts", async () => {
  const artifactRoot = await mkdtemp(path.join(os.tmpdir(), "r7-locks-"));
  const presentationPath = path.join(artifactRoot, "bar.pptx");
  const lockPaths = [
    path.join(artifactRoot, ".~lock.bar.pptx#"),
    path.join(artifactRoot, "~$bar.pptx")
  ];
  try {
    await writeFile(presentationPath, "fixture");
    await Promise.all(lockPaths.map(lockPath => writeFile(lockPath, "lock")));
    const backend = new RecordingProcessBackend();
    const app = new R7Application(
      { ...options, artifactRoot },
      backend,
      new RecordingTargetDiscovery(),
      connector
    );

    const session = await app.openPresentation(presentationPath);

    await Promise.all(lockPaths.map(async lockPath => {
      await expect(access(lockPath)).rejects.toMatchObject({ code: "ENOENT" });
    }));
    await Promise.all(lockPaths.map(lockPath => writeFile(lockPath, "lock")));
    await session.close({ save: false });
    await Promise.all(lockPaths.map(async lockPath => {
      await expect(access(lockPath)).rejects.toMatchObject({ code: "ENOENT" });
    }));
  } finally {
    await rm(artifactRoot, { recursive: true, force: true });
  }
});
}

export function register017() {
test("не удаляет lock, если owned PID не удалось завершить", async () => {
  const artifactRoot = await mkdtemp(path.join(os.tmpdir(), "r7-locks-"));
  const presentationPath = path.join(artifactRoot, "bar.pptx");
  const lockPath = path.join(artifactRoot, "~$bar.pptx");
  try {
    await writeFile(presentationPath, "fixture");
    const backend = new RecordingProcessBackend();
    const app = new R7Application(
      { ...options, artifactRoot },
      backend,
      new RecordingTargetDiscovery(),
      connector
    );
    const session = await app.openPresentation(presentationPath);
    await writeFile(lockPath, "lock");
    backend.failTerminate = true;

    await expect(session.close({ save: false })).rejects.toThrow(
      "Не удалось полностью закрыть окна Р‑7"
    );
    await expect(access(lockPath)).resolves.toBeUndefined();
  } finally {
    await rm(artifactRoot, { recursive: true, force: true });
  }
});
}
