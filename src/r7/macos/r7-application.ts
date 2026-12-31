import { currentMacWorkspace } from "../../macos/scenario-workspace.js";
import { createMacEvidenceWriter } from "../../macos/evidence-writer.js";
import { macGui, createAsyncQueue } from "../../macos/gui-resource.js";
import { execFile, spawn } from "node:child_process";
import { lstat, mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import { get } from "node:http";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import type { R7Options } from "../../config/r7-options.js";
import { CdpClient } from "../cdp/cdp-client.js";
import { selectPresentationTarget, type CdpTarget } from "../cdp/cdp-targets.js";
import { holdR7ApplicationRunLock } from "../license-run-lock.js";
import type { R7Session } from "../windows/r7-application.js";

import { createNativeTextSelectAllDispatcher, type NativeTextFocus } from "./native-text-select-all.js";
import { runNativeSaveWriteBarrier, type NativeSaveWriteDependencies, type NativeSaveWriteReceipt } from "./native-save-write-barrier.js";

const command = promisify(execFile);
export const macR7Executable = "/Applications/R7-Office.app/Contents/MacOS/R7-Office";

// comm сохраняет абсолютный путь с пробелами; args не используются как identity.
export function parseMacProcesses(stdout: string, executable: string): number[] {
  return stdout.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^\s*(\d+)\s+(.+?)\s*$/);
    const pid = Number(match?.[1]);
    return match?.[2] === executable && Number.isSafeInteger(pid) && pid > 0 ? [pid] : [];
  });
}

// Только один PID и только loopback listener. HTTP сам по себе не доказывает owner.
export function parseMacListener(stdout: string, port: number): number | undefined {
  const pids = new Set<number>();
  let pid: number | undefined;
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith("p")) {
      pid = /^p[1-9]\d*$/.test(line) ? Number(line.slice(1)) : undefined;
    } else if (line.startsWith("n")) {
      if (!pid || !Number.isSafeInteger(pid) ||
          ![`n127.0.0.1:${port}`, `n[::1]:${port}`].includes(line)) {
        throw new Error("CDP_OWNER_UNKNOWN: listener не является подтверждённым loopback");
      }
      pids.add(pid);
    }
  }
  if (pids.size > 1) throw new Error("CDP_OWNER_UNKNOWN: несколько владельцев listener");
  return [...pids][0];
}

export class MacConverterPending extends Error {}

// lsof/ps — два снимка: дочерний converter может исчезнуть между ними.
// Это основание повторить discovery, но не принять прежний список владельцев.
export function hasOnlyOwnedProcess(stdout: string, ownerPid: number): boolean {
  const rows = stdout.trim().split(/\r?\n/);
  const row = rows[0]?.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/);
  return rows.length === 1 && Number(row?.[1]) === ownerPid && row?.[4] === macR7Executable;
}

export function hasOnlyInheritedConverter(stdout: string, ownerPid: number): boolean {
  const rows = stdout.trim().split(/\r?\n/).map(line => line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/));
  return rows.length > 1 && rows.some(row => Number(row?.[1]) === ownerPid && row?.[4] === macR7Executable) &&
    rows.every(row => row && (Number(row[1]) === ownerPid ? row[4] === macR7Executable :
      Number(row[2]) === ownerPid && (row[4] === "/Applications/R7-Office.app/Contents/Resources/converter/x2t" ||
        // exec transition: это только причина ждать новый снимок, не принимать PID как owner.
        row[4] === "(x2t)" ||
        (row[3]?.startsWith("Z") && row[4] === "<defunct>"))));
}

/** Выбор по точному виду документа и title; произвольный page не принимается. */
export function selectMacDocumentTarget(targets: CdpTarget[], document: string): CdpTarget {
  const extension=path.extname(document).toLowerCase();
  if(extension===".pptx")return selectPresentationTarget(targets,path.basename(document));
  if(extension!==".xlsx")throw new Error("MAC_DOCUMENT_KIND_UNSUPPORTED");
  const matches=targets.filter(target=>{
    if(target.type!=="page"||!target.webSocketDebuggerUrl)return false;
    try { const url=new URL(target.url); return url.searchParams.get("doctype")==="spreadsheet"&&url.searchParams.get("title")===path.basename(document); }
    catch { return false; }
  });
  if(matches.length!==1)throw new Error("MAC_SPREADSHEET_TARGET_NOT_UNIQUE");
  return matches[0]!;
}

/** Read-only exact CDP document guard; не меняет native focus. */
export async function assertMacDocumentIdentity(connection:Pick<CdpClient,"evaluate">,documentPath:string):Promise<void>{
  const extension=path.extname(documentPath).toLowerCase();
  const expected={title:path.basename(documentPath),doctype:extension===".pptx"?"presentation":extension===".xlsx"?"spreadsheet":null};
  if(!expected.doctype)throw new Error("MAC_SAVE_DOCUMENT_KIND_UNKNOWN");
  const actual=await connection.evaluate<{title:string|null;doctype:string|null}>(`(() => {const url=new URL(window.top.location.href);return{title:url.searchParams.get("title"),doctype:url.searchParams.get("doctype")};})()`);
  if(actual.title!==expected.title||actual.doctype!==expected.doctype)throw new Error("MAC_SAVE_CDP_DOCUMENT_MISMATCH");
}

/** Read-only identity до и после native Page bring-to-front; Save не подменяется SDK. */
export async function focusMacDocumentForSave(connection: Pick<CdpClient, "call"|"evaluate">, documentPath: string): Promise<void> {
  await assertMacDocumentIdentity(connection,documentPath);
  await connection.call("Page.bringToFront");
  await assertMacDocumentIdentity(connection,documentPath);
}

/** Сначала сохраняет FS receipt, затем сообщает timeout; native action никогда не повторяется. */
export async function observeMacNativeSaveWrite(options:{documentPath:string;artifactRoot:string},deps:NativeSaveWriteDependencies,writeReceipt:(receipt:NativeSaveWriteReceipt)=>Promise<void>):Promise<void>{
  const receipt=await runNativeSaveWriteBarrier(options,deps);
  await writeReceipt(receipt);
  if(receipt.status==="TIMED_OUT")throw new Error("MAC_NATIVE_SAVE_WRITE_TIMED_OUT");
}

type MacRawCall = CdpClient["call"];

/** Только чтение фактического native input; DOM backend identity переживает CDP object handles. */
export async function readMacNativeTextFocus(rawCall: MacRawCall, documentPath: string): Promise<NativeTextFocus> {
  const expected = { title: path.basename(documentPath), doctype: path.extname(documentPath).toLowerCase() === ".pptx" ? "presentation" : "spreadsheet" };
  const locate = `function(topWindow){
    const topDocument=topWindow.document,topHref=topWindow.location.href;
    const expected=${JSON.stringify(expected)},url=new URL(topHref);
    if(url.searchParams.get('title')!==expected.title||url.searchParams.get('doctype')!==expected.doctype)throw new Error('MAC_NATIVE_TEXT_DOCUMENT_MISMATCH');
    const visible=e=>{if(!e)return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;};
    const outers=[...topDocument.querySelectorAll('iframe[name="frameEditor"]')].filter(visible);
    if(outers.length!==1)return null;const outer=outers[0],host=outer.contentDocument;
    const frames=[...host.querySelectorAll('iframe[name="pluginFrameEditor"]')].filter(visible);
    if(frames.length!==1)return null;const frame=frames[0],doc=frame.contentDocument,win=frame.contentWindow;
    if(topDocument.activeElement!==outer||host.activeElement!==frame||!doc.hasFocus())return null;
    const box=doc.querySelector('#luckysheet-input-box'),rich=doc.querySelector('#luckysheet-rich-text-editor'),active=doc.activeElement;
    if(!visible(box)||box.getBoundingClientRect().top<=0||!visible(active)||!box.contains(active))return null;
    const native=(active.tagName==='INPUT'&&/^(text|search|url|tel|password|email)$/.test(active.type)||active.tagName==='TEXTAREA');
    if(!native&&(!active.isContentEditable||!rich||!(rich===active||rich.contains(active))))return null;
    const range=win.luckysheet?.getRange?.(),sheet=win.luckysheet?.getSheet?.();
    if(!Array.isArray(range)||range.length!==1||!range.every(r=>['row','column'].every(k=>Array.isArray(r[k])&&r[k].length===2&&r[k].every(Number.isSafeInteger)))||!['string','number'].includes(typeof sheet?.index))throw new Error('MAC_NATIVE_TEXT_CELL_UNKNOWN');
    return {active,doc,frame,outer,native,topHref,cell:JSON.stringify({index:sheet.index,range:range.map(r=>({row:r.row,column:r.column}))})};
  }`;
  const result = await rawCall<{result:{objectId?:string;subtype?:string};exceptionDetails?:unknown}>("Runtime.evaluate", {expression:`(()=>{const context=(${locate})(window.top);return context?.active??null;})()`,returnByValue:false});
  if(result.exceptionDetails)throw new Error("MAC_NATIVE_TEXT_FOCUS_READ_FAILED");
  const objectId=result.result.objectId;
  if(!objectId)return {kind:"unknown",identity:"",textLength:0,selectedLength:0};
  try {
    const described=await rawCall<{node:{backendNodeId:number}}>("DOM.describeNode",{objectId});
    const backend=described.node.backendNodeId;
    if(!Number.isSafeInteger(backend)||backend<=0)throw new Error("MAC_NATIVE_TEXT_NODE_UNKNOWN");
    const snapshot=await rawCall<{result:{value?:Omit<NativeTextFocus,"identity">&{scope:string}};exceptionDetails?:unknown}>("Runtime.callFunctionOn",{objectId,returnByValue:true,functionDeclaration:`function(){
      const c=(${locate})(this.ownerDocument.defaultView.top);if(!c||c.active!==this)throw new Error('MAC_NATIVE_TEXT_FOCUS_CHANGED');
      let textLength,selectedLength;
      if(c.native){textLength=this.value.length;if(!Number.isSafeInteger(this.selectionStart)||!Number.isSafeInteger(this.selectionEnd))throw new Error('MAC_NATIVE_TEXT_SELECTION_UNKNOWN');selectedLength=this.selectionEnd-this.selectionStart;}
      else{const selection=c.doc.defaultView.getSelection();if(!selection||selection.rangeCount!==1)throw new Error('MAC_NATIVE_TEXT_SELECTION_UNKNOWN');const range=selection.getRangeAt(0),inside=n=>n===this||this.contains(n);if(!inside(range.startContainer)||!inside(range.endContainer)||!inside(selection.anchorNode)||!inside(selection.focusNode))throw new Error('MAC_NATIVE_TEXT_SELECTION_OUTSIDE_INPUT');const text=this.textContent??'',selected=range.toString();textLength=text.length;selectedLength=selected.length;if(selectedLength===textLength&&selected!==text)throw new Error('MAC_NATIVE_TEXT_SELECTION_CONTENT_MISMATCH');}
      return{kind:c.native?'native-input':'contenteditable',textLength,selectedLength,scope:JSON.stringify([c.topHref,c.outer.src,c.frame.src,c.cell])};
    }`});
    const value=snapshot.result.value;
    if(snapshot.exceptionDetails||!value||typeof value.scope!=="string")throw new Error("MAC_NATIVE_TEXT_FOCUS_READ_FAILED");
    return {kind:value.kind,identity:JSON.stringify([value.scope,backend]),textLength:value.textLength,selectedLength:value.selectedLength};
  } finally {await rawCall("Runtime.releaseObject",{objectId});}
}

/** Сохраняет instance/this/generic call; Runtime reader обходит только собственный interceptor. */
export function attachMacNativeTextSelectAll(connection: Pick<CdpClient,"call">, options:{documentPath:string;assertOwned:()=>Promise<void>;observe:(receipt:Record<string,unknown>)=>void;readFocus?:(rawCall:MacRawCall,documentPath:string)=>Promise<NativeTextFocus>}): void {
  const descriptor=Object.getOwnPropertyDescriptor(connection,"call");
  if(descriptor)throw new Error("MAC_NATIVE_TEXT_CALL_ALREADY_SCOPED");
  const rawCall:MacRawCall=connection.call.bind(connection);
  const dispatch=createNativeTextSelectAllDispatcher({originalDispatch:rawCall,assertOwned:options.assertOwned,readFocus:()=> (options.readFocus??readMacNativeTextFocus)(rawCall,options.documentPath),observe:options.observe});
  Object.defineProperty(connection,"call",{configurable:true,writable:true,value:function<TResult>(method:string,params:Record<string,unknown>={}):Promise<TResult>{return dispatch(method,params) as Promise<TResult>;}});
}

type MacHostSaveTarget={selector:string;x:number;y:number;visible:boolean;enabled:boolean;hit:boolean;title:string|null;doctype:string|null};
export class MacHostSaveError extends Error {
  constructor(message:string,readonly targets:Array<{phase:string;selector:string;visible:boolean;enabled:boolean;hit:boolean;documentMatched:boolean}>,readonly toolbarUnavailableReason?:"disabled"|"absent"){super(message);}
}
/** Пользовательский Save внутри exact CDP host; без глобального меню, SDK save и изменения dirty state. */
export async function saveMacHostDocument(connection:Pick<CdpClient,"call"|"evaluate"|"dispatchMouseClick">,documentPath:string,assertOwned:()=>Promise<void>){
  await assertOwned();await focusMacDocumentForSave(connection,documentPath);
  const expected={title:path.basename(documentPath),doctype:path.extname(documentPath).toLowerCase()===".pptx"?"presentation":"spreadsheet"};
  const locate=(kind:"toolbar"|"file-tab"|"file-save")=>connection.evaluate<MacHostSaveTarget|null>(`(()=>{
    const dataSelector=${JSON.stringify(kind)},url=new URL(location.href),outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument;
    if(!doc||!outer)return null;
    const visible=e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;};
    let nodes=dataSelector==='toolbar'?[...doc.querySelectorAll('#slot-btn-dt-save .btn-save,#btn-save,#header-btn-save,#id-toolbar-btn-save')]:dataSelector==='file-save'?[...doc.querySelectorAll('#fm-btn-save')]:[...doc.querySelectorAll('a,button,li,div')].filter(e=>e.children.length<=1&&/^(Файл|File)$/.test(e.textContent.trim()));
    nodes=nodes.filter(visible);
    if(dataSelector==='file-tab')nodes=nodes.filter(node=>!nodes.some(other=>other!==node&&node.contains(other)));
    if(nodes.length!==1)return null;
    const e=nodes[0],r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),hit=doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2),topHit=document.elementFromPoint(a.x+r.x+r.width/2,a.y+r.y+r.height/2);
    return{selector:e.id?'#'+e.id:dataSelector==='toolbar'?'#slot-btn-dt-save .btn-save':'host-exact-file-tab',x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2,visible:visible(outer)&&visible(e),enabled:!e.disabled&&!e.closest('.disabled,[aria-disabled="true"],[disabled]'),hit:!!hit&&e.contains(hit)&&(topHit===outer||outer.contains(topHit)),title:url.searchParams.get('title'),doctype:url.searchParams.get('doctype')};
  })()`);
  const targets:MacHostSaveError["targets"]=[];
  const fail=(code:string):never=>{throw new MacHostSaveError(code,targets,toolbarUnavailableReason);};
  const qualify=(point:MacHostSaveTarget,phase:string,allowDisabled=false)=>{
    const documentMatched=point.title===expected.title&&point.doctype===expected.doctype;
    targets.push({phase,selector:point.selector,visible:point.visible,enabled:point.enabled,hit:point.hit,documentMatched});
    if(!documentMatched)fail("MAC_SAVE_CDP_DOCUMENT_MISMATCH");
    if(!point.visible||!point.hit||!Number.isFinite(point.x)||!Number.isFinite(point.y)||!allowDisabled&&!point.enabled)fail("MAC_HOST_SAVE_TARGET_NOT_ACTIONABLE");
  };
  const click=async(point:MacHostSaveTarget,phase:string)=>{
    qualify(point,phase);await assertOwned();await connection.dispatchMouseClick(point.x,point.y);
  };
  let target=await locate("toolbar");
  let toolbarUnavailableReason:"disabled"|"absent"|undefined;
  if(target){qualify(target,"toolbar",true);if(!target.enabled){toolbarUnavailableReason="disabled";target=null;}}
  else toolbarUnavailableReason="absent";
  if(!target){
    const tab=await locate("file-tab");if(!tab)fail("MAC_HOST_SAVE_FILE_TAB_NOT_FOUND");await click(tab!,"file-tab");
    const deadline=Date.now()+3000;
    while(Date.now()<deadline){target=await locate("file-save");if(target)break;await pause(100);}
  }
  if(!target)fail("MAC_HOST_SAVE_TARGET_NOT_FOUND");await click(target!,toolbarUnavailableReason?"file-save":"toolbar-save");
  return{action:"native-host-save",expectedDocument:expected.title,targetSelector:target!.selector,visible:target!.visible,enabled:target!.enabled,hit:target!.hit,toolbarUnavailableReason,targets,keyboardExecuted:false};
}

export interface MacR7Session extends R7Session {
  savePresentationThroughMenu(): Promise<void>;
}

export class MacR7Application {
  constructor(private readonly options: R7Options) {}

  async openPresentation(presentationPath: string): Promise<MacR7Session> {
    if (process.platform !== "darwin") throw new Error("MACOS_REQUIRED");
    if (!Number.isInteger(this.options.debugPort) || this.options.debugPort < 1 ||
        this.options.debugPort > 65535) throw new Error("Некорректный CDP port");
    const executable = await realpath(this.options.executablePath);
    const expected = await realpath(macR7Executable);
    if (executable !== expected) throw new Error("R7_EXECUTABLE_UNKNOWN");
    const documentPath = await realpath(presentationPath);
    const artifactRoot = await realpath(this.options.artifactRoot);
    const relative = path.relative(artifactRoot, documentPath);
    if (relative.startsWith("..") || path.isAbsolute(relative) || ![".pptx",".xlsx"].includes(path.extname(relative).toLowerCase())) {
      throw new Error("PRESENTATION_OUTSIDE_ARTIFACT_ROOT");
    }
    const workspace=currentMacWorkspace();
    const releaseGui = await macGui.hold("r7-macos");
    let releaseApplication;
    try { releaseApplication = await holdR7ApplicationRunLock(artifactRoot, "r7-macos"); }
    catch (error) { await releaseGui(); throw error; }
    const release = async () => { try { await releaseApplication(); } finally { await releaseGui(); } };
    let pid: number | undefined;
    let cdp: CdpClient | undefined;
    let identity: string | undefined;
    const helper = path.join(artifactRoot, "r7-registration-helper");
    const writeEvidence = createMacEvidenceWriter(artifactRoot, workspace);
    const stop = async (): Promise<void> => {
      if (!pid) return;
      const current = await processIdentity(pid);
      if (!current) return;
      if (current !== identity) throw new Error("R7_PROCESS_IDENTITY_CHANGED: процесс не завершён");
      const quit = await command(helper, [String(pid), "quit"], { timeout: 12_000 });
      await writeEvidence(`${documentPath}.quit.json`, JSON.stringify({pid,action:quit.stdout.trim()}));
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        if (!await processIdentity(pid)) return;
        await pause(100);
      }
      // Р-7 иногда повторно показывает регистрацию при завершении документа.
      // Повторяем только известное Continue и штатный quit того же PID/identity.
      if (await processIdentity(pid) !== identity) throw new Error("R7_PROCESS_IDENTITY_CHANGED");
      const registration = await command(helper, [String(pid)], { timeout: 15_000 });
      await writeEvidence(`${documentPath}.shutdown-registration.json`, registration.stdout);
      await command(helper, [String(pid), "quit"], { timeout: 12_000 });
      const retryUntil = Date.now() + 10_000;
      while (Date.now() < retryUntil) {
        if (!await processIdentity(pid)) return;
        await pause(100);
      }
      throw new Error("R7_PROCESS_DID_NOT_EXIT: принудительное завершение не выполнялось");
    };
    try {
      const processes = await command("/bin/ps", ["-axo", "pid=,comm="]);
      if (parseMacProcesses(processes.stdout, executable).length) throw new Error("R7_PROCESS_CONFLICT");
      if (await listener(this.options.debugPort)) throw new Error("CDP_PORT_OCCUPIED");
      const helperSource = fileURLToPath(new URL("../../../scripts/macos/r7-registration.swift", import.meta.url));
      await mkdir(artifactRoot, { recursive: true });
      await command("/usr/bin/xcrun", ["swiftc", helperSource, "-o", helper], { timeout: 60_000 });
      const child = spawn(executable, [
        "--ascdesktop-support-debug-info",
        `--remote-debugging-port=${this.options.debugPort}`,
        "--remote-debugging-address=127.0.0.1",
        documentPath
      ], { stdio: "ignore" });
      await new Promise<void>((resolve, reject) => { child.once("spawn", resolve); child.once("error", reject); });
      child.unref();
      pid = child.pid;
      if (!pid) throw new Error("R7_PID_MISSING");
      identity = await processIdentity(pid);
      if (!identity || !identity.startsWith(`${executable}\n`)) throw new Error("R7_PROCESS_IDENTITY_UNKNOWN");
      // Регистрационное окно вне CDP: нажимается только известная кнопка «Продолжить».
      const registration = await command(helper, [String(pid)], { timeout: 15_000 });
      await writeEvidence(`${documentPath}.startup.json`, JSON.stringify({ pid, executable, identity, documentPath, capturedAt:new Date().toISOString(), registration: registration.stdout.trim(), debugPort: this.options.debugPort }, null, 2));
      // macOS открывает документ через LaunchServices event; raw argv оставляет home target.
      await command("/usr/bin/open", ["-a", "/Applications/R7-Office.app", documentPath], { timeout: 5000 });
      const deadline = Date.now() + this.options.startupTimeoutMs;
      let lastError: unknown;
      let lastRegistrationProbe = 0;
      const lateRegistration: Array<{ at: string; result: string }> = [];
      while (Date.now() < deadline) {
        if (await processIdentity(pid) !== identity) throw new Error("R7_EXITED_DURING_STARTUP");
        // LaunchServices может показать регистрацию после начального десятисекундного ожидания.
        if (Date.now() - lastRegistrationProbe >= 1000) {
          lastRegistrationProbe = Date.now();
          const probe = await command(helper, [String(pid), "probe-continue"], { timeout: 3000 });
          if (probe.stdout.trim() === "registration-continued") {
            lateRegistration.push({ at: new Date().toISOString(), result: probe.stdout.trim() });
            await writeEvidence(`${documentPath}.startup.json`, JSON.stringify({ pid, executable, identity, documentPath, capturedAt:new Date().toISOString(),
              registration: registration.stdout.trim(), lateRegistration, debugPort: this.options.debugPort }, null, 2));
            if (await processIdentity(pid) !== identity) throw new Error("R7_PROCESS_IDENTITY_CHANGED");
            await command("/usr/bin/open", ["-a", "/Applications/R7-Office.app", documentPath], { timeout: 5000 });
          }
        }
        let owner: number | undefined;
        try { owner = await listener(this.options.debugPort, pid); }
        catch (error) {
          if (!(error instanceof MacConverterPending)) throw error;
          lastError = error; await pause(200); continue;
        }
        if (owner !== undefined && owner !== pid) throw new Error("CDP_FOREIGN_OWNER");
        if (owner === pid) {
          try {
            const targets = await readMacTargets(this.options.debugPort);
            const target = selectMacDocumentTarget(targets, documentPath);
            const websocket = new URL(target.webSocketDebuggerUrl!);
            if (websocket.protocol !== "ws:" || websocket.hostname !== "127.0.0.1" ||
                websocket.port !== String(this.options.debugPort)) throw new Error("CDP_ENDPOINT_UNKNOWN");
            cdp = await CdpClient.connect(websocket.href, this.options.startupTimeoutMs);
            break;
          } catch (error) { lastError = error; }
        }
        await pause(200);
      }
      if (!cdp) throw new Error("R7_MAC_CDP_NOT_READY", { cause: lastError });
      // Заголовок CDP target появляется раньше готового host API на Mac.
      let hostReady = false;
      while (Date.now() < deadline) {
        if (await processIdentity(pid) !== identity) throw new Error("R7_EXITED_DURING_HOST_STARTUP");
        try {
          hostReady = await cdp.evaluate<boolean>(`(() => {
            const win=document.querySelector('iframe[name="frameEditor"]')?.contentWindow;
            const api=win?.Asc?.editor??win?.editor;
            return ${path.extname(documentPath).toLowerCase()===".xlsx"
              ? 'typeof api?.asc_getWorksheetsCount === "function" && api.asc_getWorksheetsCount() > 0'
              : 'typeof api?.getCountPages === "function" && api.getCountPages() > 0'};
          })()`);
        } catch { /* frame ещё загружается; продолжаем в пределах startup deadline */ }
        if (hostReady) break;
        await pause(100);
      }
      if (!hostReady) throw new Error("R7_MAC_HOST_NOT_READY");
      const connection = cdp;
      let closed = false;
      const assertOwned = async (): Promise<void> => {
        await macGui.assertAvailable();
        if(closed||!pid||await processIdentity(pid)!==identity)throw new Error("R7_MAC_SESSION_NOT_OWNED");
        if(await realpath(artifactRoot)!==artifactRoot)throw new Error("MAC_SAVE_DOCUMENT_PATH_CHANGED");
        await assertMacDocumentIdentity(connection,documentPath);
      };
      const textReceipts:Record<string,unknown>[]=[];
      attachMacNativeTextSelectAll(connection,{documentPath,assertOwned:async()=>{await assertOwned();if(await realpath(documentPath)!==documentPath)throw new Error("MAC_NATIVE_TEXT_DOCUMENT_PATH_CHANGED");},observe:receipt=>{textReceipts.push(receipt);}});
      const nativeSaveAction = async (): Promise<void> => {
          if (closed || !pid || await processIdentity(pid) !== identity) throw new Error("R7_MAC_SESSION_NOT_OWNED");
          if(await realpath(documentPath)!==documentPath||await realpath(artifactRoot)!==artifactRoot)throw new Error("MAC_SAVE_DOCUMENT_PATH_CHANGED");
          await focusMacDocumentForSave(connection, documentPath);
          if(await processIdentity(pid)!==identity)throw new Error("R7_MAC_SESSION_NOT_OWNED");
          try {
            const result = await command(helper, [String(pid), "save", documentPath], { timeout: 7000 });
            await writeEvidence(`${documentPath}.native-save.json`, result.stdout);
          } catch(error) {
            const failure=error as {code?:number;stderr?:string};
            if(failure.code!==16||failure.stderr?.trim()!=="R7_SAVE_FOCUSED_DOCUMENT_MISMATCH")throw error;
            try {
              const receipt=await saveMacHostDocument(connection,documentPath,async()=>{
                if(closed||!pid||await processIdentity(pid)!==identity)throw new Error("R7_MAC_SESSION_NOT_OWNED");
              });
              await writeEvidence(`${documentPath}.native-save.json`,JSON.stringify({...receipt,axSaveRefused:"FOCUSED_DOCUMENT_MISMATCH"}));
            } catch(hostError) {
              if(hostError instanceof MacHostSaveError)await writeEvidence(`${documentPath}.native-save.json`,JSON.stringify({action:"native-host-save",status:"failed",expectedDocument:path.basename(documentPath),reason:hostError.message,targets:hostError.targets,toolbarUnavailableReason:hostError.toolbarUnavailableReason,axSaveRefused:"FOCUSED_DOCUMENT_MISMATCH"}));
              throw hostError;
            }
          }
      };
      const sessionQueue = createAsyncQueue();
      const nativeDocumentSave = async (): Promise<void> => await sessionQueue.run(async () => {
        await observeMacNativeSaveWrite({documentPath,artifactRoot},{
          assertOwner:assertOwned,
          readModified:()=>connection.evaluate(`(()=>{const win=document.querySelector('iframe[name="frameEditor"]')?.contentWindow,api=win?.Asc?.editor??win?.editor;return typeof api?.isDocumentModified==='function'?api.isDocumentModified():null;})()`),
          readMetadata:async file=>{const stat=await lstat(file,{bigint:true}),canonicalPath=await realpath(file);return{canonicalPath,isFile:stat.isFile(),isSymlink:stat.isSymbolicLink(),mtimeNs:stat.mtimeNs,size:stat.size};},
          action:async()=>{await nativeSaveAction();await assertOwned();},now:()=>performance.now(),sleep:pause
        },async receipt=>{await writeEvidence(`${documentPath}.native-save-write.json`,JSON.stringify(receipt));});
      });
      Object.assign(connection, { nativeDocumentSave });
      return {
        pid, cdp: connection,
        isolation: { applicationLockHeld: true, preLaunchR7ProcessPids: [], preLaunchDebugPortOwnerPid: null, ownedPids: [pid] },
        savePresentationThroughMenu: nativeDocumentSave,
        close: async ({ save }) => await sessionQueue.run(async () => {
          if (save) throw new Error("Сохраните презентацию и проверьте disk до close");
          if (closed) return;
          try { await cleanupMacSession(() => connection.close(), stop); closed = true; }
          catch (error) { await macGui.quarantine("R7_SESSION_CLEANUP_FAILED"); throw error; }
          finally { try { await writeEvidence(`${documentPath}.native-text-select-all.json`,JSON.stringify({events:textReceipts})); } finally { await release(); } }
        })
      };
    } catch (error) {
      try { await cleanupMacSession(async () => { await cdp?.close(); }, stop); }
      catch (cleanupError) { await macGui.quarantine("R7_STARTUP_CLEANUP_FAILED"); throw new AggregateError([error, cleanupError], "Ошибка запуска и cleanup Р‑7 Mac", { cause: cleanupError }); }
      finally { await release(); }
      throw error;
    }
  }
}

async function processIdentity(pid: number): Promise<string | undefined> {
  try {
    const [executable, started] = await Promise.all([
      command("/bin/ps", ["-p", String(pid), "-o", "comm="]),
      command("/bin/ps", ["-p", String(pid), "-o", "lstart="])
    ]);
    return `${executable.stdout.trim()}\n${started.stdout.trim()}`;
  } catch (error) {
    if ((error as { code?: number }).code === 1) return undefined;
    throw error;
  }
}

async function listener(port: number, ownedPid?: number): Promise<number | undefined> {
  try {
    const { stdout } = await command("/usr/sbin/lsof", ["-nP", "-a", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fpn"]);
    try { return parseMacListener(stdout, port); }
    catch (error) {
      const pids = [...stdout.matchAll(/^p([1-9]\d*)$/gm)].map(match => match[1]);
      const details = pids.length ? (await command("/bin/ps", ["-p", pids.join(","), "-o", "pid=,ppid=,stat=,comm="])).stdout : "";
      // x2t унаследовал socket: ожидаем его завершения, owner не выбираем произвольно.
      if (ownedPid && (hasOnlyInheritedConverter(details, ownedPid) || hasOnlyOwnedProcess(details, ownedPid))) throw new MacConverterPending("R7_CONVERTER_PENDING", { cause: error });
      throw new Error(`CDP_LISTENER_METADATA: ${stdout.split(/\r?\n/).slice(0, 12).join(" | ")} processes=${details.trim()}`, { cause: error });
    }
  } catch (error) {
    if ((error as { code?: number; stdout?: string }).code === 1 && !(error as { stdout?: string }).stdout) return undefined;
    throw error;
  }
}

function pause(ms: number): Promise<void> { return new Promise(resolve => setTimeout(resolve, ms)); }

// Прямой loopback без proxy-dispatcher глобального fetch; response ограничен по размеру и времени.
export function readMacTargets(port: number): Promise<CdpTarget[]> {
  return new Promise((resolve, reject) => {
    const request = get({ hostname: "127.0.0.1", port, path: "/json", agent: false }, response => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      response.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 1_048_576) request.destroy(new Error("CDP_RESPONSE_TOO_LARGE"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        if (response.statusCode !== 200) { reject(new Error(`CDP_HTTP_${response.statusCode}`)); return; }
        try {
          const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!Array.isArray(parsed)) throw new Error("CDP_TARGETS_INVALID");
          resolve(parsed as CdpTarget[]);
        } catch (error) { reject(error); }
      });
    });
    const timer = setTimeout(() => request.destroy(new Error("CDP_DISCOVERY_TIMEOUT")), 1500);
    request.on("error", reject);
    request.on("close", () => clearTimeout(timer));
  });
}

// Ошибка CDP не должна оставлять принадлежащий тесту процесс запущенным.
export async function cleanupMacSession(closeConnection: () => Promise<void>, stopProcess: () => Promise<void>): Promise<void> {
  const errors: unknown[] = [];
  try { await closeConnection(); } catch (error) { errors.push(error); }
  try { await stopProcess(); } catch (error) { errors.push(error); }
  if (errors.length) throw new AggregateError(errors, "Не удалось полностью закрыть Р-7 Mac");
}
