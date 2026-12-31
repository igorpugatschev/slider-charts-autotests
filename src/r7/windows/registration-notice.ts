import {win32} from 'node:path';
import {WindowsOwnedHostBackend} from '../../desktop-office/owned-windows-host.js';
import type {HostProcess,OwnedHostIdentity} from '../../desktop-office/owned-windows-host.js';
import {handleOwnedR7RegistrationNotice,inspectOwnedWindowsHost} from '../../desktop-office/windows-native-host-ui.js';

export interface R7RegistrationContext {documentPath:string;artifactRoot:string;executablePath:string;roots:number[];launchedAt:number}
export type R7RegistrationHook=()=>Promise<void>;
export type R7RegistrationFactory=(context:R7RegistrationContext)=>R7RegistrationHook;
interface Dependencies {running:(executable:string)=>Promise<HostProcess[]>;inspect:(pid:number)=>Promise<HostProcess|null>;acknowledge:(identity:OwnedHostIdentity)=>Promise<void>;now:()=>number}
const canonical=(value:string)=>win32.resolve(value).toLowerCase();
function mainExecutable(executable:string):string {
 return win32.basename(executable).toLowerCase()==='desktopeditors.exe'?win32.join(win32.dirname(executable),'editors.exe'):executable;
}
function newlyOwned(process:HostProcess,context:R7RegistrationContext,roots:Set<number>):boolean {
 return (roots.has(process.pid)||roots.has(process.parentPid??-1))&&Number.isFinite(Date.parse(process.startedAt))&&Date.parse(process.startedAt)>=context.launchedAt;
}
function normalizedStart(value:string):string {
 const match=/^(.*T\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?Z$/.exec(value);
 if(!match||!Number.isFinite(Date.parse(value)))throw Error('R7_NOTICE_INVALID_TIMESTAMP');
 return match[1]+'.'+(match[2]??'').padEnd(6,'0').slice(0,6)+'Z';
}
function assertSameNoticeProcess(actual:HostProcess,identity:OwnedHostIdentity):void {
 if(actual.pid!==identity.pid||canonical(actual.executable)!==canonical(identity.executable)||normalizedStart(actual.startedAt)!==normalizedStart(identity.startedAt))throw Error('R7_NOTICE_OWNERSHIP_CHANGED');
}
/** Только read-only диагностика неизвестного modal; никаких дополнительных UI действий. */
export async function withWindowsUiDiagnostics(identity:OwnedHostIdentity,action:(identity:OwnedHostIdentity)=>Promise<void>,inspect:typeof inspectOwnedWindowsHost=inspectOwnedWindowsHost):Promise<void> {
 try{await action(identity);}
 catch(error){
  if(!String(error).includes('own окно заблокировано неизвестным модальным диалогом'))throw error;
  let snapshot:Record<string,unknown>;
  try{snapshot=await inspect(identity);}
  catch(diagnosticError){throw new AggregateError([error,diagnosticError],'R7 notice failure и read-only diagnostic failure',{cause:diagnosticError});}
  throw Error(String(error)+'; read-only snapshot: '+String(snapshot.output),{cause:error});
 }
}
/** Только default dependency: injected factory hooks не запускают native диагностику. */
export async function acknowledgeDefaultNotice(identity:OwnedHostIdentity,dependencies={acknowledge:handleOwnedR7RegistrationNotice,inspect:inspectOwnedWindowsHost}):Promise<void> {
 await withWindowsUiDiagnostics(identity,dependencies.acknowledge,dependencies.inspect);
}
/** Только новый собственный Windows main/direct child; native helper повторно проверяет PID/path/start перед OK. */
export function createWindowsRegistrationNotice(context:R7RegistrationContext,overrides:Partial<Dependencies>={}):R7RegistrationHook {
 const backend=new WindowsOwnedHostBackend(),executable=mainExecutable(context.executablePath),roots=new Set(context.roots);
 const deps:Dependencies={running:exe=>backend.running(exe),inspect:pid=>backend.inspect(pid),acknowledge:acknowledgeDefaultNotice,now:()=>Date.now(),...overrides};
 let identity:OwnedHostIdentity|undefined,last=-Infinity,pending:Promise<void>|undefined,observed=false;
 const check=async()=>{
  if(identity){const actual=await deps.inspect(identity.pid);if(!actual){identity=undefined;return;}assertSameNoticeProcess(actual,identity);}
  if(!identity){
   const discovered=(await deps.running(executable)).filter(item=>canonical(item.executable)===canonical(executable)&&newlyOwned(item,context,roots));
   const direct=discovered.filter(item=>context.roots.includes(item.pid));
   const candidates=direct.length?direct:discovered;
   if(candidates.length>1)throw Error('R7_NOTICE_AMBIGUOUS_OWN_MAIN');
   const actual=candidates[0];if(!actual)return;
   identity={...actual,document:context.documentPath,runRoot:context.artifactRoot,host:context.documentPath.toLowerCase().endsWith('.xlsx')?'r7-sheet':'r7-presentation'};roots.add(actual.pid);
  }
  try{await deps.acknowledge(identity);observed=true;}catch(error){if(observed||!/NATIVE_UI_COMMAND_FAILED: NATIVE_UI: (own HWND отсутствует|окно другого документа)/.test(String(error)))throw error;}
 };
 return async()=>{
  if(pending){await pending;return;}
  if(deps.now()-last<1000)return;
  pending=check().finally(()=>{last=deps.now();pending=undefined;});
  await pending;
 };
}
