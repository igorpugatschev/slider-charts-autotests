import {win32} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runSubprocess} from '../config/async-subprocess.js';
import type {OwnedHostIdentity} from './owned-windows-host.js';
import {buildWindowsNativeUiArgs} from './windows-native-host-ui.js';

/** Явное решение пользователя относится только к этой предложенной версии. */
export const approvedR7UpdateVersion='2026.3.1.3617';
interface UpdaterIdentity {pid:number;executable:string;startedAt:string;document:string;targetVersion:string;mainHandle:string}
export type OwnedUpdaterReceipt=UpdaterIdentity&({status:'SKIPPED_VERSION';action:'OWNED_BM_CLICK_SKIP_VERSION';dialogHandle:string;buttonHandle:string}|{status:'NOT_OBSERVED';action:'NONE'});
const canonical=(value:string)=>win32.resolve(value).toLowerCase();
const stamp=(value:string)=>value.replace(/\.(\d{1,7})Z$/,(_all,digits:string)=>'.'+digits.padEnd(6,'0').slice(0,6)+'Z');
const handle=(value:unknown):boolean=>typeof value==='string'&&/^\d+$/.test(value)&&/[1-9]/.test(value);

export function assertOwnedR7UpdateVersion(version:string):void {
  if(version!==approvedR7UpdateVersion)throw Error('UPDATER_INVALID_TARGET_VERSION');
}
function receiptIdentity(data:Record<string,unknown>,identity:OwnedHostIdentity,version:string):boolean {
  return data.pid===identity.pid&&typeof data.executable==='string'&&canonical(data.executable)===canonical(identity.executable)&&
    typeof data.startedAt==='string'&&stamp(data.startedAt)===stamp(identity.startedAt)&&typeof data.document==='string'&&canonical(data.document)===canonical(identity.document)&&data.targetVersion===version&&handle(data.mainHandle);
}
function receiptAction(data:Record<string,unknown>):boolean {
  if(data.status==='NOT_OBSERVED')return data.action==='NONE'&&data.dialogHandle===undefined&&data.buttonHandle===undefined;
  return data.status==='SKIPPED_VERSION'&&data.action==='OWNED_BM_CLICK_SKIP_VERSION'&&handle(data.dialogHandle)&&handle(data.buttonHandle)&&new Set([data.mainHandle,data.dialogHandle,data.buttonHandle]).size===3;
}
function parseReceipt(raw:unknown,identity:OwnedHostIdentity,version:string):OwnedUpdaterReceipt {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('UPDATER_INVALID_RECEIPT');
  const data=raw as Record<string,unknown>;
  if(!receiptIdentity(data,identity,version)||!receiptAction(data))throw Error('UPDATER_INVALID_RECEIPT');
  return data as unknown as OwnedUpdaterReceipt;
}
/** Отдельный opt-in; registration hook не вызывает это действие автоматически. */
export async function skipOwnedR7Update(identity:OwnedHostIdentity,targetVersion:string,options:{execute?:typeof runSubprocess}={}):Promise<OwnedUpdaterReceipt> {
  assertOwnedR7UpdateVersion(targetVersion);
  if(identity.host!=='r7-presentation'&&identity.host!=='r7-sheet')throw Error('UPDATER_INVALID_HOST');
  buildWindowsNativeUiArgs('assert',identity); // Общий project-owned identity validator, без выполнения assert.
  const script=fileURLToPath(new URL('../../scripts/windows/owned-r7-updater.ps1',import.meta.url));
  const result=await (options.execute??runSubprocess)('pwsh',['-NoProfile','-File',script,'-IdentityJson',JSON.stringify(identity),'-TargetVersion',targetVersion],{maxOutputBytes:128*1024,timeoutMs:30_000});
  if(result.code!==0||result.signal||result.truncated||result.timedOut||result.aborted)throw Error('UPDATER_ACTION_FAILED_OR_OUTCOME_UNKNOWN: '+result.stderr.trim());
  const raw:unknown=JSON.parse(result.stdout);return parseReceipt(raw,identity,targetVersion);
}
