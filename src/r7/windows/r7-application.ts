import { execFile } from "node:child_process";
import { get as httpGet } from "node:http";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import type { R7Options } from "../../config/r7-options.js";
import { createBlankPresentation } from "../../presentation/blank-presentation.js";
import { CdpClient } from "../cdp/cdp-client.js";
import { holdR7ApplicationRunLock } from "../license-run-lock.js";
import {
  findPresentationTarget,
  type CdpTarget
} from "../cdp/cdp-targets.js";
import { isR7Executable } from "./r7-paths.js";
import {
  WindowsProcessBackend,
  type ProcessBackend
} from "./process-backend.js";

import {createWindowsRegistrationNotice,type R7RegistrationFactory,type R7RegistrationHook} from './registration-notice.js';

const execFileAsync = promisify(execFile);

export interface CdpConnection {
  nativeDocumentSave?(): Promise<void>;
  evaluate<T>(expression: string): Promise<T>;
  dispatchMouseMove(x: number, y: number, modifiers?: number): Promise<void>;
  dispatchMouseDown(x: number, y: number): Promise<void>;
  dispatchMouseUp(x: number, y: number): Promise<void>;
  dispatchMouseClick(x: number, y: number, modifiers?: number): Promise<void>;
  dispatchMouseContextClick(x: number, y: number): Promise<void>;
  insertText(text: string): Promise<void>;
  close(): Promise<void>;
}

export type CdpConnector = (url: string) => Promise<CdpConnection>;

export interface PortOwner {
  pid: number;
  executable: string;
}

export interface TargetDiscovery {
  owner(port: number): Promise<PortOwner | undefined>;
  waitForPresentation(
    port: number,
    timeoutMs: number,
    expectedTitle?: string,
    notice?: R7RegistrationHook
  ): Promise<Pick<CdpTarget, "webSocketDebuggerUrl">>;
}

export interface R7Session {
  pid: number;
  cdp: CdpConnection;
  isolation: R7SessionIsolationEvidence;
  close(options: { save: boolean }): Promise<void>;
}

/** Второй документ в том же процессе Р-7: отдельный CDP-таргет, окно закрывается вместе с основным процессом. */
export interface R7SecondaryDocument {
  cdp: CdpConnection;
  bringToFront(): Promise<void>;
  close(): Promise<void>;
}

export class PortOwnerCdpNotReady extends Error {
  readonly reason = "CDP_NOT_READY";
  constructor(readonly owner: PortOwner, readonly probe?: CdpProbeOutcome) {
    super(`PORT_OWNER_UNKNOWN: State0 CDP_NOT_READY for PID ${owner.pid}${probe ? ` ${JSON.stringify(probe)}` : ""}`);
  }
}

export interface CdpProbeOutcome {
  ready:boolean;
  reason:"ready"|"deadline"|"requestError"|"responseError"|"json"|"status"|"browser"|"size";
  elapsedMs:number;
  bytes:number;
  status:number|null;
  complete:boolean|null;
  readableEnded:boolean|null;
  aborted:boolean|null;
  browser:string|null;
  headers:Record<string,string>;
  errorCode?:string;
}

export interface R7SessionIsolationEvidence {
  applicationLockHeld: true;
  preLaunchR7ProcessPids: number[];
  preLaunchDebugPortOwnerPid: null;
  ownedPids: number[];
}

export class R7Application {
  private readonly backend: ProcessBackend;
  private readonly noticeFactory?: R7RegistrationFactory;
  constructor(
    private readonly options: R7Options,
    backend?: ProcessBackend,
    private readonly discovery: TargetDiscovery = new WindowsTargetDiscovery(),
    private readonly connector: CdpConnector = url => CdpClient.connect(
      url,
      Math.max(30_000, options.startupTimeoutMs)
    ),
    noticeFactory?: R7RegistrationFactory
  ) {
    this.backend=backend??new WindowsProcessBackend();
    this.noticeFactory=noticeFactory??(backend===undefined&&process.platform==='win32'?createWindowsRegistrationNotice:undefined);
  }

  async launchNewPresentation(): Promise<R7Session> {
    // Новая презентация открывается файлом с уникальным именем: Р‑7 при старте
    // восстанавливает прежние несохранённые документы, и окно презентации без имени
    // выбирается неоднозначно ("Найдено несколько окон презентации").
    const file = path.join(
      this.options.artifactRoot,
      `r7-new-presentation-${Date.now()}.pptx`
    );
    await createBlankPresentation(file);
    return this.openPresentation(file);
  }

  openPresentation(presentationPath: string): Promise<R7Session> {
    return this.launch([presentationPath], presentationPath);
  }

  /** Открывает второй документ в уже запущенном процессе Р-7 (мультидокументные сценарии).
   * Процесс остаётся собственным primary-сессии; порт и владелец сверяются до запуска. */
  async openAdditionalPresentation(primary: R7Session, presentationPath: string): Promise<R7SecondaryDocument> {
    const owner = await this.discovery.owner(this.options.debugPort);
    if (!owner || !primary.isolation.ownedPids.includes(owner.pid)) {
      throw new Error("R7_PRIMARY_OWNER_MISMATCH: отладочный порт принадлежит не собственной сессии");
    }
    await this.backend.launch(this.options.executablePath, [presentationPath]);
    const target = await this.discovery.waitForPresentation(
      this.options.debugPort,
      this.options.startupTimeoutMs,
      path.basename(presentationPath)
    );
    if (!target.webSocketDebuggerUrl) throw new Error("Presentation target не содержит WebSocket URL");
    const cdp = await this.connector(target.webSocketDebuggerUrl);
    await waitForDocumentComplete(cdp, this.options.startupTimeoutMs);
    return {
      cdp,
      bringToFront: async () => {
        if (cdp instanceof CdpClient) await cdp.call("Page.bringToFront", {});
      },
      close: async () => { await cdp.close(); }
    };
  }

  /** Новый владелец отладочного порта принимается, только если это процесс Р‑7,
   * порождённый нами: цепочка родителей должна дойти до подтверждённого owner или
   * до запущенного нами launcher. Чужой или не связанный процесс отклоняется. */
  private async isOwnedR7Descendant(owner: PortOwner | undefined, roots: number[]): Promise<boolean> {
    if (!owner || !isR7Executable(owner.executable)) return false;
    let current = owner.pid;
    const visited = new Set<number>();
    for (let depth = 0; depth < 8; depth += 1) {
      if (roots.includes(current)) return true;
      if (visited.has(current)) return false;
      visited.add(current);
      const parent = await this.backend.parentPidForPid(current);
      if (!parent) return false;
      current = parent;
    }
    return false;
  }

  private async assertUnusedHost():Promise<void> {
    const preexisting=await this.backend.runningR7Processes();
    if(preexisting.length)throw new Error(`R7_PROCESS_CONFLICT: до запуска уже существуют процессы Р‑7: ${preexisting.map(item=>item.pid).join(', ')}`);
    const owner=await this.discovery.owner(this.options.debugPort);
    if(!owner)return;
    if(!isR7Executable(owner.executable))throw new Error(`порт ${this.options.debugPort} занят не Р‑7`);
    throw new Error(`порт ${this.options.debugPort} уже занят процессом Р‑7`);
  }

  private async connectedOwner(debugOwner:PortOwner,launchers:readonly {pid:number}[]):Promise<PortOwner|undefined>{
    let mainProcess:PortOwner|undefined;
    try{mainProcess=await this.discovery.owner(this.options.debugPort);}
    catch(error){
      if(!(error instanceof PortOwnerCdpNotReady)||error.owner.pid!==debugOwner.pid||error.owner.executable!==debugOwner.executable)throw error;
      mainProcess=debugOwner;
    }
    if(!mainProcess||mainProcess.pid!==debugOwner.pid||mainProcess.executable!==debugOwner.executable){
      const owned=await this.isOwnedR7Descendant(mainProcess,[debugOwner.pid,...launchers.map(item=>item.pid)]);
      if(!owned)throw new Error('PORT_OWNER_UNKNOWN: owner changed after CDP connect');
    }
    return mainProcess;
  }

  private async cleanupFailedLaunch(cdp:CdpConnection|undefined,launchers:readonly {pid:number}[],verifiedDebugOwner:PortOwner|undefined):Promise<void>{
    await cdp?.close().catch(()=>undefined);
    const observedOwner=await this.discovery.owner(this.options.debugPort).catch(error=>error instanceof PortOwnerCdpNotReady?verifiedDebugOwner??error.owner:undefined);
    const mainProcess=observedOwner&&verifiedDebugOwner&&(observedOwner.pid!==verifiedDebugOwner.pid||observedOwner.executable!==verifiedDebugOwner.executable)?verifiedDebugOwner:observedOwner;
    const cleanupPids=mainProcess&&isR7Executable(mainProcess.executable)?[mainProcess.pid,...launchers.map(item=>item.pid)]:launchers.map(item=>item.pid);
    for(const pid of [...new Set(cleanupPids)])await this.backend.terminate(pid).catch(()=>undefined);
  }

  private async createSession(actionArgs:string[],presentationPath:string|undefined,releaseApplicationLock:()=>Promise<void>):Promise<R7Session>{
    const launchers:{pid:number}[]=[];
    let cdp:CdpConnection|undefined,verifiedDebugOwner:PortOwner|undefined,notice:R7RegistrationHook|undefined;
    const launchedAt=Date.now();
    try{
      launchers.push(await this.backend.launch(this.options.executablePath,['--ascdesktop-support-debug-info',...actionArgs]));
      if(presentationPath)notice=this.noticeFactory?.({documentPath:presentationPath,artifactRoot:this.options.artifactRoot,executablePath:this.options.executablePath,roots:launchers.map(item=>item.pid),launchedAt});
      await notice?.();
      const debugOwner=await waitForR7DebugOwner(this.discovery,this.options.debugPort,this.options.startupTimeoutMs,notice);
      verifiedDebugOwner=debugOwner;
      const target=await this.discovery.waitForPresentation(this.options.debugPort,this.options.startupTimeoutMs,presentationPath?path.basename(presentationPath):undefined,notice);
      if(!target.webSocketDebuggerUrl)throw new Error('Presentation target не содержит WebSocket URL');
      cdp=guardRegistrationNotices(await this.connector(target.webSocketDebuggerUrl),notice);
      await waitForDocumentComplete(cdp,this.options.startupTimeoutMs);
      const mainProcess=await this.connectedOwner(debugOwner,launchers);
      const ownedPids=[mainProcess&&isR7Executable(mainProcess.executable)?mainProcess.pid:debugOwner.pid,...launchers.map(item=>item.pid)];
      return new OwnedR7Session(ownedPids,cdp,this.backend,presentationPath?()=>removeArtifactPresentationLocks(presentationPath,this.options.artifactRoot):undefined,releaseApplicationLock,notice);
    }catch(error){await this.cleanupFailedLaunch(cdp,launchers,verifiedDebugOwner);throw error;}
  }

  private async launch(actionArgs:string[],presentationPath?:string):Promise<R7Session>{
    if(!await this.backend.exists(this.options.executablePath))throw new Error(`Исполняемый файл Р‑7 не найден: ${this.options.executablePath}`);
    const releaseApplicationLock=await holdR7ApplicationRunLock(this.options.artifactRoot,'r7-application-session');
    try{
      await this.assertUnusedHost();
      if(presentationPath)await removeArtifactPresentationLocks(presentationPath,this.options.artifactRoot);
      return await this.createSession(actionArgs,presentationPath,releaseApplicationLock);
    }catch(error){await releaseApplicationLock();throw error;}
  }

}

async function removeArtifactPresentationLocks(
  presentationPath: string,
  artifactRoot: string
): Promise<void> {
  const resolvedPresentation = path.resolve(presentationPath);
  const resolvedArtifactRoot = path.resolve(artifactRoot);
  const relative = path.relative(resolvedArtifactRoot, resolvedPresentation);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return;
  }

  const directory = path.dirname(resolvedPresentation);
  const filename = path.basename(resolvedPresentation);
  for (const lockName of [`.~lock.${filename}#`, `~$${filename}`]) {
    await unlink(path.join(directory, lockName)).catch(error => {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    });
  }
}

async function waitForR7DebugOwner(
  discovery: TargetDiscovery,
  port: number,
  timeoutMs: number,
  notice?: R7RegistrationHook
): Promise<PortOwner> {
  const deadline = Date.now() + timeoutMs;
  let lastNotReady: PortOwnerCdpNotReady | undefined;
  while (Date.now() < deadline) {
    let owner: PortOwner | undefined;
    await notice?.();
    try { owner = await discovery.owner(port); }
    catch(error) {
      if (!(error instanceof PortOwnerCdpNotReady)) throw error;
      lastNotReady = error;
    }
    if (owner) {
      if (!isR7Executable(owner.executable)) {
        throw new Error(`порт ${port} после запуска занят не Р‑7`);
      }
      return owner;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`debug port ${port} не появился за ${timeoutMs}ms`, {cause:lastNotReady});
}

class OwnedR7Session implements R7Session {
  private closed = false;
  readonly pid: number;
  readonly isolation: R7SessionIsolationEvidence;

  constructor(
    private readonly ownedPids: number[],
    readonly cdp: CdpConnection,
    private readonly backend: ProcessBackend,
    private readonly cleanupPresentationLocks?: () => Promise<void>,
    private readonly releaseApplicationLock: () => Promise<void> = async () => undefined,
    private readonly notice?: R7RegistrationHook
  ) {
    const uniqueOwnedPids = [...new Set(ownedPids)];
    this.pid = uniqueOwnedPids[0]!;
    this.isolation = {
      applicationLockHeld: true,
      preLaunchR7ProcessPids: [],
      preLaunchDebugPortOwnerPid: null,
      ownedPids: uniqueOwnedPids
    };
  }

  async close(options: { save: boolean }): Promise<void> {
    void options.save;
    if (this.closed) {
      return;
    }
    this.closed = true;
    const errors: unknown[] = [];
    try { await this.notice?.(); } catch(error) { errors.push(error); }
    try {
      await this.cdp.close();
    } catch (error) {
      errors.push(error);
    }
    let processCleanupFailed = false;
    for (const pid of [...new Set(this.ownedPids)]) {
      try {
        await this.backend.terminate(pid);
      } catch (error) {
        processCleanupFailed = true;
        errors.push(error);
      }
    }
    if (!processCleanupFailed) {
      try {
        await this.cleanupPresentationLocks?.();
      } catch (error) {
        errors.push(error);
      }
    }
    try { await this.releaseApplicationLock(); } catch (error) { errors.push(error); }
    if (errors.length > 0) {
      throw new AggregateError(errors, "Не удалось полностью закрыть окна Р‑7");
    }
  }
}

export class WindowsTargetDiscovery implements TargetDiscovery {
  constructor(
    private readonly command: (executable: string, args: string[]) => Promise<{ stdout: string }> =
      async (executable, args) => execFileAsync(executable, args),
    private readonly executableForPid: (pid: number) => Promise<string | undefined> =
      pid => new WindowsProcessBackend().executableForPid(pid),
    private readonly liveCdp: (port: number) => Promise<boolean|CdpProbeOutcome> = directLoopbackCdp
  ) {}

  private async listener(port:number):Promise<NativeListener|undefined>{
    let stdout:string;
    try{
      const command=`@(Get-NetTCPConnection -LocalPort ${port} -ErrorAction Stop | `+
        "ForEach-Object { [pscustomobject]@{LocalAddress=$_.LocalAddress;LocalPort=$_.LocalPort;"+
        "RemoteAddress=$_.RemoteAddress;RemotePort=$_.RemotePort;Pid=$_.OwningProcess;"+
        "State=$_.CimInstanceProperties['State'].Value} }) | ConvertTo-Json -Compress";
      ({stdout}=await this.command('pwsh',['-NoProfile','-Command',command]));
    }catch{return readNetstatListener(this.command,port);}
    return readCimListener(stdout,port);
  }

  async owner(port:number):Promise<PortOwner|undefined>{
    assertPort(port);
    const listener=await this.listener(port);if(!listener)return undefined;
    const executable=await this.executableForPid(listener.pid);
    if(!executable)throw new Error(`PORT_OWNER_UNKNOWN: executable unavailable for PID ${listener.pid}`);
    if(listener.unknownState&&isR7Executable(executable)){
      const probe=await this.liveCdp(port);
      if(!(typeof probe==='boolean'?probe:probe.ready))throw new PortOwnerCdpNotReady({pid:listener.pid,executable},typeof probe==='boolean'?undefined:probe);
    }
    return{pid:listener.pid,executable};
  }

  async waitForPresentation(
    port: number,
    timeoutMs: number,
    expectedTitle?: string,
    notice?: R7RegistrationHook
  ): Promise<CdpTarget> {
    const deadline = Date.now() + timeoutMs;
    let lastError: unknown;
    while (Date.now() < deadline) {
      try {
        await notice?.();
        return await findPresentationTarget(port, fetch, expectedTitle);
      } catch (error) {
        lastError = error;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
    }
    throw new Error(
      `Presentation CDP target не появился за ${timeoutMs}ms`,
      { cause: lastError }
    );
  }
}

function boundedTcpRows(rows:unknown[]) {
  const addressKind=(value:unknown)=>["127.0.0.1","::1"].includes(String(value))?"loopback":["0.0.0.0","::"].includes(String(value))?"wildcard":"other";
  return {total:rows.length,rows:rows.slice(0,8).map(item=>{
    const row=item as Record<string,unknown>;
    const number=(key:string)=>typeof row[key]==="number"&&Number.isFinite(row[key])?row[key]:null;
    return{state:number("State"),pid:number("Pid"),localPort:number("LocalPort"),remotePort:number("RemotePort"),localKind:addressKind(row.LocalAddress),remoteKind:addressKind(row.RemoteAddress)};
  })};
}

// Только local LISTENING, не remote endpoint/HTTP. Разные PID — неоднозначность.
export function parseNetstatListenerPid(stdout: string, port: number): number | undefined {
  assertPort(port);
  const owners = new Set<number>();
  for (const line of stdout.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 5 || fields[0]?.toUpperCase() !== "TCP" ||
        fields[3]?.toUpperCase() !== "LISTENING") continue;
    const endpoint = fields[1]?.match(/^(?:\[[0-9a-fA-F:%.]+\]|[0-9.]+):(\d+)$/);
    if (!endpoint || Number(endpoint[1]) !== port || !/^\d+$/.test(fields[4]!)) continue;
    const pid = Number(fields[4]);
    if (Number.isSafeInteger(pid) && pid > 0) owners.add(pid);
  }
  return owners.size === 1 ? [...owners][0] : undefined;
}

async function directLoopbackCdp(port: number): Promise<CdpProbeOutcome> {
  return new Promise(resolve => {
    const started=Date.now();let bytes=0,settled=false;
    let status:number|null=null,complete:boolean|null=null,readableEnded:boolean|null=null,aborted:boolean|null=null;
    let browser:string|null=null;const headers:Record<string,string>={};
    let refreshFlags:()=>void=()=>undefined;
    const finish=(reason:CdpProbeOutcome['reason'],error?:unknown)=>{
      if(settled)return;settled=true;if(deadline)clearTimeout(deadline);
      refreshFlags();
      const code=error&&typeof error==='object'&&'code' in error?String(error.code):undefined;
      resolve({ready:reason==='ready',reason,elapsedMs:Date.now()-started,bytes,status,complete,readableEnded,aborted,browser,headers,
        ...(code?{errorCode:/^[A-Z0-9_]{1,40}$/.test(code)?code:'UNKNOWN'}:{})});
    };
    const request = httpGet({hostname:"127.0.0.1",port,path:"/json/version",agent:false},response=>{
      let body = "";
      status=response.statusCode??null;
      for(const key of ['content-length','transfer-encoding','connection','content-type']){
        const value=response.headers[key];if(value!==undefined)headers[key]=String(value).slice(0,120);
      }
      const responseFlags=()=>{complete=response.complete;readableEnded=response.readableEnded;aborted=response.aborted;};
      refreshFlags=responseFlags;
      response.setEncoding("utf8");
      response.on("data",chunk=>{const text=String(chunk);bytes+=Buffer.byteLength(text,'utf8');if(bytes>65536){responseFlags();finish('size');request.destroy();return;}body+=text;});
      response.on("end",()=>{
        responseFlags();
        try {
          const value = JSON.parse(body) as {Browser?:unknown};
          browser=typeof value.Browser==='string'?value.Browser.slice(0,80):null;
          finish(probeResponseReason(status,browser));
        } catch { finish('json'); }
      });
      response.on('aborted',()=>{responseFlags();finish('responseError');});
      response.on("error",error=>{responseFlags();finish('responseError',error);});
      response.on('close',responseFlags);
    });
    const deadline=setTimeout(()=>{finish('deadline');request.destroy();},1500);
    request.setTimeout(1500,()=>{finish('deadline');request.destroy();});
    request.on("error",error=>finish('requestError',error));
  });
}

function assertPort(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`Некорректный CDP port: ${port}`);
  }
}

async function waitForDocumentComplete(
  cdp: CdpConnection,
  timeoutMs: number
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await cdp.evaluate<string>("document.readyState");
    if (state === "complete") {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`document.readyState не стал complete за ${timeoutMs}ms`);
}

function guardRegistrationNotices<T extends CdpConnection>(cdp:T,notice?:R7RegistrationHook):T {
  if(!notice)return cdp;
  const interactions=new Set(['evaluate','call','dispatchMouseMove','dispatchMouseDown','dispatchMouseUp','dispatchMouseClick','dispatchMouseContextClick','insertText','nativeDocumentSave']);
  const cached=new Map<PropertyKey,{original:unknown;bound:unknown}>();
  return new Proxy(cdp,{
    get(target,key){
      const value:unknown=Reflect.get(target,key,target);
      if(typeof value!=='function'||key==='constructor')return value;
      const prior=cached.get(key);if(prior?.original===value)return prior.bound;
      const bound=interactions.has(String(key))?async(...args:unknown[])=>{await notice();return Reflect.apply(value,target,args);}:value.bind(target);
      cached.set(key,{original:value,bound});return bound;
    }
  });
}

interface NativeListener {pid:number;unknownState:boolean}
interface TcpRow {LocalAddress:string;LocalPort:number;RemoteAddress:string;RemotePort:number;Pid:number;State:number}
type NativeQuery=(executable:string,args:string[])=>Promise<{stdout:string}>;
async function readNetstatListener(command:NativeQuery,port:number):Promise<NativeListener|undefined>{
  try{
    const{stdout}=await command('netstat.exe',['-ano','-p','tcp']);
    const pid=parseNetstatListenerPid(stdout,port);
    if(pid!==undefined)return{pid,unknownState:false};
    if(stdout.split(/\r?\n/).some(line=>{const fields=line.trim().split(/\s+/);return fields[1]?.endsWith(`:${port}`)&&fields[3]?.toUpperCase()==='LISTENING';}))throw new Error('ambiguous listener');
    return undefined;
  }catch{throw new Error(`PORT_OWNER_UNKNOWN: native discovery failed for port ${port}`);}
}
function unownedLoopbackConnection(row:TcpRow,port:number):boolean {
  return row.Pid===0&&row.LocalPort===port&&Number.isInteger(row.RemotePort)&&row.RemotePort>0&&row.RemotePort<=65535&&['127.0.0.1','::1'].includes(row.LocalAddress)&&['127.0.0.1','::1'].includes(row.RemoteAddress);
}
function invalidServerEndpoint(row:TcpRow,port:number):boolean {
  return row.LocalPort!==port||row.RemotePort!==0||!['0.0.0.0','::'].includes(row.RemoteAddress)||!Number.isSafeInteger(row.Pid)||row.Pid<=0;
}
function readCimRows(stdout:string,port:number):TcpRow[]{
  let rows:TcpRow[];
  try{const parsed:unknown=stdout.trim()?JSON.parse(stdout):[];rows=(Array.isArray(parsed)?parsed:[parsed]) as TcpRow[];}
  catch{throw new Error(`PORT_OWNER_UNKNOWN: invalid CIM metadata for port ${port}`);}
  if(rows.some(row=>!row||typeof row!=='object'||!Number.isInteger(row.State)||row.State<0||row.State>12))throw new Error(`PORT_OWNER_UNKNOWN: absent TCP state metadata for port ${port}`);
  return rows;
}
function readCimListener(stdout:string,port:number):NativeListener|undefined{
  const rows=readCimRows(stdout,port);
  const candidates=rows.filter(row=>row.State===0||row.State===2).filter(row=>!unownedLoopbackConnection(row,port));
  if(candidates.length===0)return undefined;
  if(candidates.some(row=>invalidServerEndpoint(row,port)))throw new Error(`PORT_OWNER_UNKNOWN: invalid server endpoint for port ${port} rows=${JSON.stringify(boundedTcpRows(candidates))}`);
  const owners=new Set(candidates.map(row=>row.Pid));
  if(owners.size!==1)throw new Error(`PORT_OWNER_UNKNOWN: ambiguous PID for port ${port}`);
  const unknownState=candidates.some(row=>row.State===0);
  if(unknownState&&candidates.some(row=>!['127.0.0.1','::1'].includes(row.LocalAddress)))throw new Error(`PORT_OWNER_UNKNOWN: non-loopback State0 for port ${port}`);
  return{pid:candidates[0]!.Pid,unknownState};
}
function probeResponseReason(status:number|null,browser:string|null):CdpProbeOutcome['reason']{
  if(status!==200)return'status';
  return browser===null||!/^(?:Chrome|Chromium)\/\d/.test(browser)?'browser':'ready';
}
