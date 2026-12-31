import { expect,test } from "@playwright/test";
import { mock } from "node:test";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { RecordingProcessBackend,RecordingTargetDiscovery,connector,options } from "../../../../../shared-tests/shared/unit/r7/r7-application.support.js";
import {
PortOwnerCdpNotReady,
R7Application,
WindowsTargetDiscovery,
parseNetstatListenerPid,
type CdpConnector,
type TargetDiscovery
} from "../../../../../src/r7/windows/r7-application.js";

export function register001() {
test('Native listener parser: exact local port, IPv4/IPv6 duplicate PID',()=>{
  const rows='TCP 0.0.0.0:8080 0.0.0.0:0 LISTENING 8000\nTCP [::]:8080 [::]:0 LISTENING 8000\nTCP 127.0.0.1:9000 127.0.0.1:8080 ESTABLISHED 9000';
  expect(parseNetstatListenerPid(rows,8080)).toBe(8000);
  expect(parseNetstatListenerPid(rows,9000)).toBeUndefined();
});
}

export function register002() {
test('Native listener parser: ambiguous, malformed and remote-only fail closed',()=>{
  expect(parseNetstatListenerPid('TCP 127.0.0.1:8080 0.0.0.0:0 LISTENING 1\nTCP [::1]:8080 [::]:0 LISTENING 2',8080)).toBeUndefined();
  for(const row of ['TCP 127.0.0.1:8 127.0.0.1:8080 ESTABLISHED 3','UDP 0.0.0.0:8080 *:* LISTENING 3','TCP 0.0.0.0:8080 0.0.0.0:0 LISTENING 0','TCP bogus:8080 0.0.0.0:0 LISTENING 3','TCP 0.0.0.0:8080 0.0.0.0:0 LISTENING 1.5'])expect(parseNetstatListenerPid(row,8080)).toBeUndefined();
  for(const port of [0,65536,1.5])expect(()=>parseNetstatListenerPid('',port)).toThrow();
});
}

export function register003() {
test('Discovery falls back after CIM error and verifies executable for exact PID',async()=>{
  const commands:string[]=[];const pids:number[]=[];
  const discovery=new WindowsTargetDiscovery(async(executable,args)=>{commands.push(executable+' '+args.join(' '));if(executable==='pwsh')throw new Error('No matching State2 CIM');return{stdout:'TCP 127.0.0.1:8080 0.0.0.0:0 LISTENING 8000'};},async pid=>{pids.push(pid);return'C:\\R7\\editors.exe';});
  expect(await discovery.owner(8080)).toEqual({pid:8000,executable:'C:\\R7\\editors.exe'});
  expect(commands).toHaveLength(2);expect(commands[1]).toBe('netstat.exe -ano -p tcp');expect(pids).toEqual([8000]);
});
}

export function register004() {
test('Discovery failed CIM fallback rejects unknown executable or ambiguous PID as busy UNKNOWN',async()=>{
  for(const stdout of ['TCP 0.0.0.0:8080 0.0.0.0:0 LISTENING 42','TCP 0.0.0.0:8080 0.0.0.0:0 LISTENING 42\nTCP [::]:8080 [::]:0 LISTENING 43']){
    const discovery=new WindowsTargetDiscovery(async executable=>{if(executable==='pwsh')throw new Error('CIM unavailable');return{stdout};},async()=>undefined);
    await expect(discovery.owner(8080)).rejects.toThrow('PORT_OWNER_UNKNOWN');
  }
});
}

export function register005() {
test('Discovery valid CIM owner retains primary and unrelated path for caller conflict guard',async()=>{
  const commands:string[]=[];const discovery=new WindowsTargetDiscovery(async executable=>{commands.push(executable);return{stdout:JSON.stringify([{LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:77,State:2}])};},async()=> 'C:\\Other\\app.exe');
  expect(await discovery.owner(8080)).toEqual({pid:77,executable:'C:\\Other\\app.exe'});expect(commands).toEqual(['pwsh']);
});
}

export function register006() {
test('State0 authoritative unique loopback PID requires live CDP and executable lookup',async()=>{
 const row={LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:8000,State:0};let probe=0;
 const discovery=new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\R7\\editors.exe',async port=>{expect(port).toBe(8080);probe++;return true;});
 expect(await discovery.owner(8080)).toEqual({pid:8000,executable:'C:\\R7\\editors.exe'});expect(probe).toBe(1);
 for(const rows of [[row,{...row,Pid:8001}],[{...row,LocalAddress:'0.0.0.0'}],[{...row,RemotePort:17}],[{...row,LocalPort:8081}]])await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify(rows)}),async()=> 'C:\\R7\\editors.exe',async()=>true).owner(8080)).rejects.toThrow('PORT_OWNER_UNKNOWN');
 await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=>undefined,async()=>true).owner(8080)).rejects.toThrow('PORT_OWNER_UNKNOWN');
 await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\R7\\editors.exe',async()=>false).owner(8080)).rejects.toThrow('PORT_OWNER_UNKNOWN');
 await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([{...row,State:null}])}),async()=> 'C:\\R7\\editors.exe',async()=>true).owner(8080)).rejects.toThrow('PORT_OWNER_UNKNOWN');
});
}

export function register007() {
test('State0 foreign executable remains busy; established is never server owner',async()=>{
 const row={LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:8000,State:0};
 expect(await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([row])}),async()=> 'C:\\Other\\app.exe',async()=>false).owner(8080)).toEqual({pid:8000,executable:'C:\\Other\\app.exe'});
 expect(await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([{...row,State:5}])}),async()=>{throw new Error('must not resolve established');},async()=>true).owner(8080)).toBeUndefined();
});
}

export function register008() {
test('Invalid server endpoint diagnostics ограничены8строками и address kind без IP/path/body',async()=>{
 const rows=Array.from({length:12},(_,i)=>({LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'10.20.30.40',RemotePort:17000+i,Pid:8000,State:0,privateField:'secret payload'}));
 try{await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify(rows)}),async()=> 'C:\\R7\\editors.exe',async()=>true).owner(8080);throw new Error('expected guard failure');}
 catch(error){const message=String(error);expect(message).toContain('invalid server endpoint');expect(message).not.toContain('10.20.30.40');expect(message).not.toContain('secret payload');expect(message).not.toContain('editors.exe');const diagnostics=JSON.parse(message.split(' rows=')[1]!) as {total:number;rows:unknown[]};expect(diagnostics.total).toBe(12);expect(diagnostics.rows).toHaveLength(8);expect(diagnostics.rows[0]).toMatchObject({state:0,pid:8000,localPort:8080,remotePort:17000,localKind:'loopback',remoteKind:'other'});}
});
}

export function register009() {
test('CIM State2/PID0 с loopback peer-port является unowned connection, не listener',async()=>{
 const stale={LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'127.0.0.1',RemotePort:50894,Pid:0,State:2};
 expect(await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([stale])}),async()=>{throw new Error('unowned PID must not lookup');},async()=>true).owner(8080)).toBeUndefined();
 const live={LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:8000,State:0};
 expect(await new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([stale,live])}),async()=> 'C:\\R7\\editors.exe',async()=>true).owner(8080)).toEqual({pid:8000,executable:'C:\\R7\\editors.exe'});
 for(const invalid of [{...stale,RemotePort:0},{...stale,Pid:8000},{...stale,RemoteAddress:'192.0.2.7'}])await expect(new WindowsTargetDiscovery(async()=>({stdout:JSON.stringify([invalid])}),async()=> 'C:\\R7\\editors.exe',async()=>true).owner(8080)).rejects.toThrow('PORT_OWNER_UNKNOWN');
});
}

export function register012() {
test("запускает режим отладки и новую презентацию одним вызовом", async () => {
  const backend = new RecordingProcessBackend();
  const app = new R7Application(
    options,
    backend,
    new RecordingTargetDiscovery(),
    connector
  );

  const session = await app.launchNewPresentation();

  // Презентация открывается файлом с уникальным именем: восстановленные прежние
  // документы Р‑7 иначе делают выбор окна презентации неоднозначным.
  expect(backend.launches).toHaveLength(1);
  expect(backend.launches[0]![0]).toBe("--ascdesktop-support-debug-info");
  expect(backend.launches[0]![1]).toMatch(/r7-new-presentation-\d+\.pptx$/);
  expect(existsSync(path.resolve(backend.launches[0]![1]!))).toBe(true);
  expect(session.isolation).toEqual({
    applicationLockHeld: true,
    preLaunchR7ProcessPids: [],
    preLaunchDebugPortOwnerPid: null,
    ownedPids: [84, 42]
  });
  await session.close({ save: false });
  expect(backend.killedPids).toEqual([84, 42]);
  await rm(path.resolve(backend.launches[0]![1]!), { force: true });
});
}

export function register013() {
test("не завершает чужой процесс на debug port", async () => {
  const backend = new RecordingProcessBackend();
  const discovery = new RecordingTargetDiscovery();
  discovery.ownerExecutable = "other.exe";
  const app = new R7Application(options, backend, discovery, connector);

  await expect(app.launchNewPresentation()).rejects.toThrow(
    "порт 8080 занят не Р‑7"
  );
  expect(backend.killedPids).toEqual([]);
});
}

export function register014() {
test("открывает указанный pptx без изменения исходного пути", async () => {
  const backend = new RecordingProcessBackend();
  const app = new R7Application(
    options,
    backend,
    new RecordingTargetDiscovery(),
    connector
  );

  const session = await app.openPresentation("C:\\fixtures\\bar.pptx");

  expect(backend.launches).toEqual([
    ["--ascdesktop-support-debug-info", "C:\\fixtures\\bar.pptx"]
  ]);
  await session.close({ save: true });
});
}

export function register015() {
test("fail-closed отклоняет уже запущенный экземпляр Р-7 до launcher", async () => {
  const backend = new RecordingProcessBackend();
  backend.running = [{ pid: 777, executable: "C:\\R7\\editors.exe" }];
  const app = new R7Application(
    options,
    backend,
    new RecordingTargetDiscovery(),
    connector
  );

  await expect(app.launchNewPresentation()).rejects.toThrow(
    "R7_PROCESS_CONFLICT: до запуска уже существуют процессы Р‑7: 777"
  );
  expect(backend.launches).toEqual([]);
  expect(backend.killedPids).toEqual([]);
});
}

export function register018() {
test("закрывает launcher и основной editors process", async () => {
  const backend = new RecordingProcessBackend();
  const discovery = new RecordingTargetDiscovery();
  discovery.ownerAfterLaunch = {
    pid: 84,
    executable: "C:\\R7\\editors.exe"
  };
  const app = new R7Application(options, backend, discovery, connector);

  const session = await app.launchNewPresentation();
  await session.close({ save: false });

  expect(backend.killedPids).toEqual([84, 42]);
});
}

export function register019() {
test("ждёт complete перед возвратом desktop session", async () => {
  const backend = new RecordingProcessBackend();
  let evaluateCalls = 0;
  const loadingConnector: CdpConnector = async () => ({
    evaluate: async <T>() => {
      evaluateCalls += 1;
      // Логическое время не зависит от задержки worker под нагрузкой full unit.
      mock.timers.tick(50);
      return (evaluateCalls === 1 ? "loading" : "complete") as T;
    },
    dispatchMouseMove: async () => undefined,
    dispatchMouseDown: async () => undefined,
    dispatchMouseUp: async () => undefined,
    dispatchMouseClick: async () => undefined,
    dispatchMouseContextClick: async () => undefined,
    insertText: async () => undefined,
    close: async () => undefined
  });
  const app = new R7Application(
    { ...options, artifactRoot: test.info().outputPath("readiness-lock") },
    backend,
    new RecordingTargetDiscovery(),
    loadingConnector
  );

  // Подменяется только unit Date: product timeout100 и real poll50 не меняются.
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-20T00:00:00Z") });
  try {
    const session = await app.launchNewPresentation();
    try { expect(evaluateCalls).toBe(2); }
    finally { await session.close({ save: false }); }
  } finally {
    mock.timers.reset();
  }
});
}

export function register020() {
test("при startup failure закрывает launcher и editors process", async () => {
  const backend = new RecordingProcessBackend();
  const discovery = new RecordingTargetDiscovery();
  discovery.ownerAfterLaunch = {
    pid: 84,
    executable: "C:\\R7\\editors.exe"
  };
  const loadingConnector: CdpConnector = async () => ({
    evaluate: async <T>() => "loading" as T,
    dispatchMouseMove: async () => undefined,
    dispatchMouseDown: async () => undefined,
    dispatchMouseUp: async () => undefined,
    dispatchMouseClick: async () => undefined,
    dispatchMouseContextClick: async () => undefined,
    insertText: async () => undefined,
    close: async () => undefined
  });
  const app = new R7Application(
    { ...options, startupTimeoutMs: 20 },
    backend,
    discovery,
    loadingConnector
  );

  await expect(app.launchNewPresentation()).rejects.toThrow(
    "document.readyState не стал complete"
  );
  expect(backend.killedPids).toEqual([84, 42]);
});
}

export function register021() {
test('Owner diagnostic failure during startup cleanup preserves original error and closes owned launcher',async()=>{
 const backend=new RecordingProcessBackend();let calls=0;
 const discovery:TargetDiscovery={owner:async()=>{calls++;if(calls===1)return undefined;if(calls===2)return{pid:84,executable:'C:\\R7\\editors.exe'};throw new Error(calls===3?'original owner failure':'cleanup diagnostic failure');},waitForPresentation:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:8080/page/1'})};
 const connector:CdpConnector=async()=>({evaluate:async<T>()=>'complete' as T,dispatchMouseMove:async()=>undefined,dispatchMouseDown:async()=>undefined,dispatchMouseUp:async()=>undefined,dispatchMouseClick:async()=>undefined,dispatchMouseContextClick:async()=>undefined,insertText:async()=>undefined,close:async()=>undefined});
 await expect(new R7Application(options,backend,discovery,connector).launchNewPresentation()).rejects.toThrow('original owner failure');
 expect(backend.killedPids).toEqual([42]);
});
}

export function register022() {
test('Startup повторяет только CDP_NOT_READY с подтверждённым owner до готовности',async()=>{
 const backend=new RecordingProcessBackend();let calls=0;
 const owner={pid:84,executable:'C:\\R7\\editors.exe'};
 const discovery:TargetDiscovery={owner:async()=>{calls++;if(calls===1)return undefined;if(calls===2)throw new PortOwnerCdpNotReady(owner);return owner;},waitForPresentation:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:8080/page/1'})};
 const session=await new R7Application({...options,startupTimeoutMs:1000},backend,discovery,connector).launchNewPresentation();
 expect(session.pid).toBe(84);await session.close({save:false});expect(backend.killedPids).toEqual([84,42]);
});
}

export function register023() {
test('Startup CDP_NOT_READY timeout не attach и завершает только подтверждённые owned PID',async()=>{
 const backend=new RecordingProcessBackend();let calls=0,attached=0;
 const discovery:TargetDiscovery={owner:async()=>{calls++;if(calls===1)return undefined;throw new PortOwnerCdpNotReady({pid:84,executable:'C:\\R7\\editors.exe'});},waitForPresentation:async()=>{attached++;return{webSocketDebuggerUrl:'unused'};}};
 await expect(new R7Application({...options,startupTimeoutMs:20},backend,discovery,connector).launchNewPresentation()).rejects.toThrow('debug port 8080');expect(attached).toBe(0);expect(backend.killedPids).toEqual([84,42]);
});
}

export function register024() {
test('После CDP connect typed notready того же PID/path использует подтверждённого owner',async()=>{
 const backend=new RecordingProcessBackend();let calls=0;const owner={pid:84,executable:'C:\\R7\\editors.exe'};
 const discovery:TargetDiscovery={owner:async()=>{calls++;if(calls===1)return undefined;if(calls===2)return owner;throw new PortOwnerCdpNotReady(owner);},waitForPresentation:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:8080/page/1'})};
 const session=await new R7Application(options,backend,discovery,connector).launchNewPresentation();expect(session.pid).toBe(84);await session.close({save:false});expect(backend.killedPids).toEqual([84,42]);
});
}

export function register025() {
test('После CDP connect другой PID/path не принимается, cleanup не завершает чужой changed PID',async()=>{
 for(const changed of [{pid:99,executable:'C:\\R7\\editors.exe'},{pid:84,executable:'C:\\Other\\editors.exe'}]){
  const backend=new RecordingProcessBackend();let calls=0;const owner={pid:84,executable:'C:\\R7\\editors.exe'};
  const discovery:TargetDiscovery={owner:async()=>{calls++;if(calls===1)return undefined;if(calls===2)return owner;throw new PortOwnerCdpNotReady(changed);},waitForPresentation:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:8080/page/1'})};
  await expect(new R7Application(options,backend,discovery,connector).launchNewPresentation()).rejects.toThrow('CDP_NOT_READY');expect(backend.killedPids).toEqual([84,42]);
 }
});
}

export function register026() {
test('После CDP connect обычный owner mismatch отклоняется и не становится cleanup target',async()=>{
 const backend=new RecordingProcessBackend();let calls=0;
 const discovery:TargetDiscovery={owner:async()=>{calls++;if(calls===1)return undefined;return calls===2?{pid:84,executable:'C:\\R7\\editors.exe'}:{pid:99,executable:'C:\\R7\\editors.exe'};},waitForPresentation:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:8080/page/1'})};
 await expect(new R7Application(options,backend,discovery,connector).launchNewPresentation()).rejects.toThrow('owner changed');expect(backend.killedPids).toEqual([84,42]);
  // Исключение из правила: Р‑7 переподнимает процесс редактора, поэтому новый
  // владелец порта принимается, только если он порождён нами (цепочка родителей
  // доходит до подтверждённого owner или до launcher).
  const owned=new RecordingProcessBackend();owned.parents.set(99,84);let ownedCalls=0;
  const ownedDiscovery:TargetDiscovery={owner:async()=>{ownedCalls++;if(ownedCalls===1)return undefined;return ownedCalls===2?{pid:84,executable:'C:\\R7\\editors.exe'}:{pid:99,executable:'C:\\R7\\editors.exe'};},waitForPresentation:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:8080/page/1'})};
  const session=await new R7Application(options,owned,ownedDiscovery,connector).launchNewPresentation();expect(session.pid).toBe(99);await session.close({save:false});
});
}
