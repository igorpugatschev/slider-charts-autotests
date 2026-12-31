import {spawn,execFile} from 'node:child_process';
import {platform} from 'node:os';
import {promisify} from 'node:util';
import {win32} from 'node:path';
import {acquireWindowsHostLease,type HostLease} from './owned-host-lease.js';
import {withResourceLifecycle} from './resource-lifecycle.js';

export type WindowsOfficeHost='powerpoint'|'excel'|'r7-presentation'|'r7-sheet';
export interface OwnedHostIdentity {pid:number;executable:string;startedAt:string;document:string;runRoot:string;host:WindowsOfficeHost}
export interface NativeHostUi {
 /** Sky: проверить окно именно PID и собственный документ; не менять чужой документ. */
 assertDocument(identity:OwnedHostIdentity):Promise<void>;
 /** Sky: штатное закрытие окна и явная обработка save prompt. Без kill/COM. */
 requestClose(identity:OwnedHostIdentity):Promise<void>;
}
export interface HostProcess {pid:number;executable:string;startedAt:string;parentPid?:number}
export interface OwnedHostBackend {
 running(executable:string):Promise<HostProcess[]>;
 launch(executable:string,args:readonly string[],env:NodeJS.ProcessEnv|undefined):Promise<number>;
 inspect(pid:number):Promise<HostProcess|null>;
 waitForExit(identity:OwnedHostIdentity,timeoutMs:number):Promise<void>;
}
export interface OwnedHostOptions {host:WindowsOfficeHost;executable:string;launcherExecutable?:string;document:string;runRoot:string;args?:readonly string[];env?:NodeJS.ProcessEnv;closeTimeoutMs?:number}
const normalized=(path:string)=>win32.resolve(path).toLowerCase();
function validate(options:OwnedHostOptions):void {
 const relative=win32.relative(options.runRoot,options.document);
 if(!win32.isAbsolute(options.executable)||!win32.isAbsolute(options.runRoot)||!win32.isAbsolute(options.document)||!relative||relative.startsWith('..')||win32.isAbsolute(relative))throw Error('TEST_PRECONDITION: документ должен принадлежать абсолютному runRoot');
 if(options.launcherExecutable&&(!options.host.startsWith('r7-')||!win32.isAbsolute(options.launcherExecutable)||win32.basename(options.launcherExecutable).toLowerCase()!=='desktopeditors.exe'||normalized(win32.dirname(options.launcherExecutable))!==normalized(win32.dirname(options.executable))))throw Error('TEST_PRECONDITION: R7 launcher должен быть DesktopEditors.exe из каталога main executable');
 const expected=options.host==='powerpoint'?'powerpnt.exe':options.host==='excel'?'excel.exe':'r7-office.exe';
 if(options.host.startsWith('r7-')){if(!/^(r7-office|editors)\.exe$/i.test(win32.basename(options.executable)))throw Error('TEST_PRECONDITION: неизвестный R7 executable');}
 else if(win32.basename(options.executable).toLowerCase()!==expected)throw Error('TEST_PRECONDITION: executable не соответствует host');
}
function assertSame(actual:HostProcess|null,identity:OwnedHostIdentity):void {
 if(!actual||actual.pid!==identity.pid||normalized(actual.executable)!==normalized(identity.executable)||actual.startedAt!==identity.startedAt)throw Error('TEST_PRECONDITION: ownership PID/executable/start изменился; закрытие запрещено');
}
/** Только непосредственный новый child собственного launcher, без adoption произвольного host. */
export function qualifyOwnedLauncherChild(candidates:readonly HostProcess[],parentPid:number,launchSnapshot:number):HostProcess|undefined {
 const matching=candidates.filter(candidate=>candidate.parentPid===parentPid&&Number.isFinite(Date.parse(candidate.startedAt))&&Date.parse(candidate.startedAt)>=launchSnapshot);
 if(matching.length>1)throw Error('TEST_PRECONDITION: неоднозначные main children R7 launcher');return matching[0];
}
/** CIM обрезает последний 100ns tick; сравнение остаётся точным до 1 микросекунды. */
function canonicalUtcMicroseconds(value:string):bigint {
 const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?Z$/.exec(value);
 if(!match)throw Error('TEST_PRECONDITION: неизвестный UTC start timestamp');
 const milliseconds=Date.parse(`${match[1]}Z`);if(!Number.isFinite(milliseconds))throw Error('TEST_PRECONDITION: invalid start timestamp');
 return BigInt(milliseconds)*1000n+BigInt((match[2]??'').padEnd(6,'0').slice(0,6));
}
export function assertOwnedWindowMetadata(identity:OwnedHostIdentity,window:{id:string|number},actual:HostProcess&{handle:string}):void {
 const raw=String(window.id);if(!/^(?:[1-9][0-9]*|0x[0-9a-f]+)$/i.test(raw))throw Error('TESTABILITY_GAP: Sky window id не является проверяемым HWND');
 if(actual.pid!==identity.pid||normalized(actual.executable)!==normalized(identity.executable)||canonicalUtcMicroseconds(actual.startedAt)!==canonicalUtcMicroseconds(identity.startedAt))throw Error('TEST_PRECONDITION: ownership PID/executable/start изменился; закрытие запрещено');if(!/^[1-9][0-9]*$/.test(actual.handle)||BigInt(actual.handle)!==BigInt(raw))throw Error('TEST_PRECONDITION: Sky window HWND не принадлежит owned PID');
}
/** Общая обвязка: приложение создаёт только этот запуск; borrowed host сюда не передаётся. */
export async function runOwnedWindowsHost<T>(options:OwnedHostOptions,ui:NativeHostUi,body:(identity:OwnedHostIdentity)=>Promise<T>,backend:OwnedHostBackend=new WindowsOwnedHostBackend(),leaseFactory:(family:string)=>Promise<HostLease>=acquireWindowsHostLease):Promise<T>{
 validate(options);
 const lease=await leaseFactory(options.host.startsWith('r7-')?'r7':options.host);
 let pid:number|undefined,identity:OwnedHostIdentity|undefined,launched=false,cleanupFailed=false,launchSnapshot=0;
 const qualify=async():Promise<OwnedHostIdentity>=>{
  const deadline=Date.now()+5000;let lastError:unknown;
  do{try{
   const direct=await backend.inspect(pid!);
   let actual:HostProcess|undefined;
   if(!options.launcherExecutable){if(direct&&normalized(direct.executable)===normalized(options.executable)&&Date.parse(direct.startedAt)>=launchSnapshot-100)actual=direct;}
   else {actual=qualifyOwnedLauncherChild(await backend.running(options.executable),pid!,launchSnapshot);}
   if(actual)return {...actual,host:options.host,document:options.document,runRoot:options.runRoot};
  }catch(error){lastError=error;}await new Promise(resolve=>setTimeout(resolve,50));}while(Date.now()<deadline);
  throw Error('TESTABILITY_GAP: PID запуска не подтверждён',{cause:lastError});
 };
 return withResourceLifecycle(async()=>{
  if((await backend.running(options.executable)).length)throw Error('TEST_PRECONDITION: host уже запущен; borrowed process не используется');
  const flags=options.host==='excel'?['/x']:[];
  launchSnapshot=Date.now();
  pid=await backend.launch(options.launcherExecutable??options.executable,[...flags,...(options.args??[]),options.document],options.env);launched=true;
  identity=await qualify();await ui.assertDocument(identity);return body(identity);
 },[async()=>{
  if(!launched)return;
  try{
   identity??=await qualify();
   const current=await backend.inspect(identity.pid);
   if(current){assertSame(current,identity);await ui.assertDocument(identity);await ui.requestClose(identity);
    await backend.waitForExit(identity,options.closeTimeoutMs??30_000);}
   const familyDeadline=Date.now()+(options.closeTimeoutMs??30_000);
   while((await backend.running(options.executable)).length){if(Date.now()>=familyDeadline)throw Error('CLEANUP_FAILED: дочерние процессы host ещё существуют');await new Promise(resolve=>setTimeout(resolve,100));}
   if(options.launcherExecutable&&pid!==identity.pid){const launcher=await backend.inspect(pid!);if(launcher)throw Error('CLEANUP_FAILED: launcher PID ещё существует; exit family не доказан');}
  }catch(error){cleanupFailed=true;try{await lease.quarantine(error);}catch(quarantineError){throw new AggregateError([error,quarantineError],'Ошибки cleanup и quarantine',{cause:quarantineError});}throw error;}
 },async()=>{if(!cleanupFailed)await lease.release();}]);
}
const execute=promisify(execFile);
/** Только запуск и read-only CIM. Все GUI-действия принадлежат NativeHostUi/Sky. */
export class WindowsOwnedHostBackend implements OwnedHostBackend {
 private async processes():Promise<HostProcess[]>{
  if(platform()!=='win32')throw Error('TEST_PRECONDITION: требуется Windows');
  const {stdout}=await execute('pwsh',['-NoProfile','-Command',"@(Get-CimInstance Win32_Process | Where-Object {$_.ExecutablePath} | ForEach-Object { @{pid=[int]$_.ProcessId;parentPid=[int]$_.ParentProcessId;executable=$_.ExecutablePath;startedAt=$_.CreationDate.ToUniversalTime().ToString('o')} }) | ConvertTo-Json -Compress"],{windowsHide:true,timeout:15_000,maxBuffer:4*1024*1024});
  const parsed:unknown=JSON.parse(stdout||'[]');return (Array.isArray(parsed)?parsed:[parsed]) as HostProcess[];
 }
 async assertWindowIdentity(identity:OwnedHostIdentity,window:{id:string|number}):Promise<void>{
  const raw=String(window.id);if(!/^(?:[1-9][0-9]*|0x[0-9a-f]+)$/i.test(raw))throw Error('TESTABILITY_GAP: Sky window id не является проверяемым HWND');
  if(!Number.isSafeInteger(identity.pid)||identity.pid<=0)throw Error('TEST_PRECONDITION: invalid PID');
  const {stdout}=await execute('pwsh',['-NoProfile','-Command',`$p=Get-Process -Id ${identity.pid} -ErrorAction Stop; @{pid=[int]$p.Id;executable=$p.Path;startedAt=$p.StartTime.ToUniversalTime().ToString('o');handle=$p.MainWindowHandle.ToInt64().ToString()} | ConvertTo-Json -Compress`],{windowsHide:true,timeout:15_000});
  const actual=JSON.parse(stdout) as HostProcess&{handle:string};assertOwnedWindowMetadata(identity,window,actual);
 }
 async running(executable:string):Promise<HostProcess[]>{return (await this.processes()).filter(item=>normalized(item.executable)===normalized(executable));}
 async inspect(pid:number):Promise<HostProcess|null>{return (await this.processes()).find(item=>item.pid===pid)??null;}
 async launch(executable:string,args:readonly string[],env:NodeJS.ProcessEnv|undefined):Promise<number>{return new Promise((resolve,reject)=>{const child=spawn(executable,[...args],{env,stdio:'ignore',windowsHide:false});child.once('error',reject);child.once('spawn',()=>{if(!child.pid)reject(Error('Нет PID'));else{child.unref();resolve(child.pid);}});});}
 async waitForExit(identity:OwnedHostIdentity,timeoutMs:number):Promise<void>{const deadline=Date.now()+timeoutMs;while(Date.now()<deadline){const current=await this.inspect(identity.pid);if(!current)return;assertSame(current,identity);await new Promise(resolve=>setTimeout(resolve,100));}throw Error('CLEANUP_FAILED: штатное закрытие не завершилось; принудительное завершение запрещено');}
}
