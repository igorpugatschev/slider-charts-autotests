import { win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSubprocess } from '../config/async-subprocess.js';
import type { NativeHostUi, OwnedHostIdentity } from './owned-windows-host.js';

type Operation = 'assert' | 'close' | 'notice';
type Execute = typeof runSubprocess;
const script = fileURLToPath(new URL('../../scripts/windows/owned-host-ui.ps1', import.meta.url));
const canonical = (value: string): string => win32.resolve(value).toLowerCase();
const stamp = (value: string): string => value.replace(/\.(\d{1,7})Z$/, (_all, digits: string) => `.${digits.padEnd(6,'0').slice(0,6)}Z`);

function validateIdentity(identity: OwnedHostIdentity, requireOwnedDocument = true): void {
  const hosts = ['powerpoint','excel','r7-presentation','r7-sheet'];
  const relative = win32.relative(identity.runRoot, identity.document);
  if (!Number.isSafeInteger(identity.pid) || identity.pid <= 0 || !hosts.includes(identity.host) ||
      !win32.isAbsolute(identity.executable) || !win32.isAbsolute(identity.runRoot) || !win32.isAbsolute(identity.document) ||
      requireOwnedDocument && (!relative || relative.startsWith('..') || win32.isAbsolute(relative)) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(identity.startedAt) || !Number.isFinite(Date.parse(identity.startedAt))) {
    throw Error('NATIVE_UI_INVALID_IDENTITY');
  }
}

export function buildWindowsNativeUiArgs(operation: Operation, identity: OwnedHostIdentity): string[] {
  validateIdentity(identity, operation !== 'notice');
  if (operation === 'notice' && !identity.host.startsWith('r7-')) throw Error('NATIVE_UI_INVALID_OPERATION');
  if (operation !== 'assert' && operation !== 'close' && operation !== 'notice') throw Error('NATIVE_UI_INVALID_OPERATION');
  return ['-NoProfile','-File',script,'-Operation',operation,'-IdentityJson',JSON.stringify(identity)];
}

function receiptWindowMatches(data:Record<string,unknown>,identity:OwnedHostIdentity):boolean {
  const basename=win32.basename(identity.document).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const titlePattern=new RegExp(`(?:^\\*?|[\\s\\[({])${basename}(?=$|[\\s\\])}*])`,'i');
  return typeof data.handle==='string'&&/[1-9]/.test(data.handle)&&/^\d+$/.test(data.handle)&&typeof data.title==='string'&&titlePattern.test(data.title);
}
function validateReceipt(raw: unknown, operation: Operation, identity: OwnedHostIdentity): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('NATIVE_UI_INVALID_RECEIPT');
  const data=raw as Record<string,unknown>;
  // notice не выполняет действий с документом: окно активного документа может быть другим
  // (мультидокументный/вкладочный режим), поэтому проверяется владение процессом, а не title.
  const windowMatches = operation === 'notice'
    ? typeof data.handle === 'string' && /^\d+$/.test(data.handle)
    : receiptWindowMatches(data, identity);
  if(data.status!=='PASS'||data.operation!==operation||data.pid!==identity.pid||!windowMatches||typeof data.startedAt!=='string'||stamp(data.startedAt)!==stamp(identity.startedAt)||
     (typeof data.executable!=='string'||canonical(data.executable)!==canonical(identity.executable)))throw Error('NATIVE_UI_IDENTITY_MISMATCH');
}

/** Обычный Windows terminal adapter: own PID/HWND, WM_CLOSE, без focus/kill/discard. */
async function invokeWindowsNativeUi(operation:Operation,identity:OwnedHostIdentity,execute:Execute):Promise<void>{
 const result=await execute('pwsh',buildWindowsNativeUiArgs(operation,identity),{maxOutputBytes:128*1024,timeoutMs:15_000});
 if(result.code!==0||result.signal||result.truncated||result.timedOut||result.aborted)throw Error(`NATIVE_UI_COMMAND_FAILED: ${result.stderr.trim()||'неполный результат OS adapter'}`);
 const raw:unknown=JSON.parse(result.stdout);validateReceipt(raw,operation,identity);
}
export function createWindowsNativeHostUi(options:{execute?:Execute}={}):NativeHostUi{
 const execute=options.execute??runSubprocess;
 return {assertDocument:identity=>invokeWindowsNativeUi('assert',identity,execute),requestClose:identity=>invokeWindowsNativeUi('close',identity,execute)};
}
/** Notice-only: внешний source fixture не сохраняется/закрывается; evidence остаётся в runRoot. */
export async function handleOwnedR7RegistrationNotice(identity:OwnedHostIdentity,options:{execute?:Execute}={}):Promise<void>{
 await invokeWindowsNativeUi('notice',identity,options.execute??runSubprocess);
}

function inspectionProcessMatches(data: Record<string, unknown>, identity: OwnedHostIdentity): boolean {
  return data.pid === identity.pid && typeof data.executable === 'string' &&
    canonical(data.executable) === canonical(identity.executable) && typeof data.startedAt === 'string' &&
    stamp(data.startedAt) === stamp(identity.startedAt);
}

function inspectionReceipt(raw: unknown, identity: OwnedHostIdentity): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('NATIVE_UI_INVALID_INSPECTION');
  const data = raw as Record<string, unknown>;
  const output = typeof data.output === 'string' ? win32.relative(identity.runRoot, data.output) : '';
  if (data.scope !== 'OWNED_READ_ONLY_INSPECTION' || !inspectionProcessMatches(data, identity) ||
      typeof data.document !== 'string' || canonical(data.document) !== canonical(identity.document)) throw Error('NATIVE_UI_IDENTITY_MISMATCH');
  if (!output || output.startsWith('..') || win32.isAbsolute(output) || !Array.isArray(data.windows)) throw Error('NATIVE_UI_IDENTITY_MISMATCH');
  return data;
}

/** Read-only UIA/PrintWindow snapshot до завершения qualifier; никаких close/input/COM. */
export async function inspectOwnedWindowsHost(identity: OwnedHostIdentity, options: {execute?: Execute} = {}): Promise<Record<string, unknown>> {
  validateIdentity(identity);
  const inspector = fileURLToPath(new URL('../../scripts/windows/inspect-owned-host.ps1', import.meta.url));
  const result = await (options.execute ?? runSubprocess)('pwsh', ['-NoProfile', '-File', inspector, '-IdentityJson', JSON.stringify(identity)], {maxOutputBytes: 1024 * 1024, timeoutMs: 25_000});
  if (result.code !== 0 || result.signal || result.truncated || result.timedOut || result.aborted) {
    throw Error(`NATIVE_UI_INSPECTION_FAILED: ${result.stderr.trim() || 'неполный snapshot'}`);
  }
  const raw: unknown = JSON.parse(result.stdout);
  return inspectionReceipt(raw, identity);
}
