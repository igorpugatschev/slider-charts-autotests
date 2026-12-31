import {chmod,lstat,mkdtemp,mkdir,readFile,readdir,readlink,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {runSubprocess} from '../../src/config/async-subprocess.js';
import type {SubprocessResult} from '../../src/config/async-subprocess.js';
import {withResourceLifecycle} from '../../src/desktop-office/resource-lifecycle.js';
import {LinuxProcessBackend,parseLinuxProcessIdentity} from '../../src/r7/linux/process-backend.js';
import {LocalLinuxHost} from '../../src/r7/linux/local-host.js';
import {resolveLinuxR7Config} from '../../src/r7/linux/linux-host.js';

export type AccessibilityProfile='types'|'lifecycle';
export interface AccessibilityProcess {pid:number;uid:number;executable:string;startTicks:string;runtimeDir?:string;display?:string;sessionBus?:string}
interface Options {
 platform?:NodeJS.Platform;uid?:number;env?:NodeJS.ProcessEnv;outputRoot?:string;parentStartTicks?:string;
 execute?:typeof runSubprocess;processes?:()=>Promise<AccessibilityProcess[]>;terminate?:(process:AccessibilityProcess)=>Promise<void>;
}
const root=fileURLToPath(new URL('../../',import.meta.url));
const profiles={types:'scripts/run-r7-linux-chart-types.ts',lifecycle:'scripts/qualify-r7-linux-host.ts'} as const;
const serviceExecutables=new Set(['/usr/bin/dbus-daemon','/bin/dbus-daemon','/usr/libexec/at-spi-bus-launcher','/usr/libexec/at-spi2-registryd','/usr/lib/at-spi2-core/at-spi-bus-launcher','/usr/lib/at-spi2-core/at-spi2-registryd']);
const identity=(value:AccessibilityProcess)=>JSON.stringify([value.pid,value.uid,value.executable,value.startTicks]);

export interface AccessibilityProcReader {
 list():Promise<string[]>;uid(pid:number):Promise<number>;comm(pid:number):Promise<string>;executable(pid:number):Promise<string>;stat(pid:number):Promise<string>;environment(pid:number):Promise<string>;
}
const procReader:AccessibilityProcReader={list:()=>readdir('/proc'),uid:async pid=>(await lstat(`/proc/${pid}`)).uid,comm:async pid=>(await readFile(`/proc/${pid}/comm`,'utf8')).trim(),executable:pid=>readlink(`/proc/${pid}/exe`),stat:pid=>readFile(`/proc/${pid}/stat`,'utf8'),environment:pid=>readFile(`/proc/${pid}/environ`,'utf8')};
const serviceComms=new Set([...serviceExecutables].map(value=>path.posix.basename(value).slice(0,15)));
async function readService(pid:number,uid:number,reader:AccessibilityProcReader):Promise<AccessibilityProcess|undefined>{
 try{
  if(await reader.uid(pid)!==uid||!serviceComms.has(await reader.comm(pid)))return;
  const executable=await reader.executable(pid);if(!serviceExecutables.has(executable))return;
  const record=parseLinuxProcessIdentity(executable+'\n'+await reader.stat(pid));if(!record)throw Error('LINUX_ACCESSIBILITY_IDENTITY_UNKNOWN');
  const [,startTicks]=JSON.parse(record) as [string,string];
  const allowed=new Set(['XDG_RUNTIME_DIR','DISPLAY','DBUS_SESSION_BUS_ADDRESS']);
  const environment=Object.fromEntries((await reader.environment(pid)).split('\0').flatMap(value=>{const index=value.indexOf('=');return index>0&&allowed.has(value.slice(0,index))?[[value.slice(0,index),value.slice(index+1)]]:[];}));
  return {pid,uid,executable,startTicks,runtimeDir:environment.XDG_RUNTIME_DIR,display:environment.DISPLAY,sessionBus:environment.DBUS_SESSION_BUS_ADDRESS};
 }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error;}
}
/** Comm ограничивает только чтение /proc; действие требует полного path/start/UID/private-scope proof. */
export async function readAccessibilityServices(uid:number,reader:AccessibilityProcReader=procReader):Promise<AccessibilityProcess[]>{
 const pids=(await reader.list()).filter(value=>/^[1-9]\d*$/.test(value)).map(Number),records:AccessibilityProcess[]=[];
 for(let offset=0;offset<pids.length;offset+=8){const settled=await Promise.allSettled(pids.slice(offset,offset+8).map(pid=>readService(pid,uid,reader)));for(const entry of settled){if(entry.status==='rejected')throw entry.reason;if(entry.value)records.push(entry.value);}}
 return records;
}

async function parentStart():Promise<string>{
 const record=parseLinuxProcessIdentity(await readlink('/proc/self/exe')+'\n'+await readFile('/proc/self/stat','utf8'));
 if(!record)throw Error('LINUX_ACCESSIBILITY_PARENT_IDENTITY_UNKNOWN');return (JSON.parse(record) as [string,string])[1];
}
function profilePath(profile:string):string {
 if(profile!=='types'&&profile!=='lifecycle')throw Error('LINUX_ACCESSIBILITY_UNKNOWN_PROFILE');return path.join(root,profiles[profile]);
}
function loaderPath(env:NodeJS.ProcessEnv):string {
 const loader=env.CHARTS_TSX_IMPORT??import.meta.resolve('tsx');
 if(!loader||loader.includes('\0')||!loader.startsWith('file:')&&!path.isAbsolute(loader))throw Error('LINUX_ACCESSIBILITY_INVALID_TSX_IMPORT');
 return loader;
}
function environmentFor(env:NodeJS.ProcessEnv,runtimeDir:string,display:string):NodeJS.ProcessEnv {
 const child:NodeJS.ProcessEnv={...env,DISPLAY:display,XDG_RUNTIME_DIR:runtimeDir,QT_LINUX_ACCESSIBILITY_ALWAYS_ON:'1'};
 delete child.DBUS_SESSION_BUS_ADDRESS;delete child.AT_SPI_BUS_ADDRESS;
 return child;
}
function assertOwnedService(current:AccessibilityProcess,expected:AccessibilityProcess,runtimeDir:string,display:string,uid:number,started:string,baseline:Set<string>,parentBus:string|undefined):void{
 if(identity(current)!==identity(expected)||current.uid!==uid||!serviceExecutables.has(current.executable)||baseline.has(identity(current)))throw Error('LINUX_ACCESSIBILITY_SERVICE_IDENTITY_CHANGED');
 if(current.runtimeDir!==runtimeDir||current.display!==display||BigInt(current.startTicks)<BigInt(started))throw Error('LINUX_ACCESSIBILITY_SERVICE_SCOPE_UNKNOWN');
 if(!current.sessionBus?.startsWith('unix:')||current.sessionBus===parentBus||current.sessionBus!==expected.sessionBus)throw Error('LINUX_ACCESSIBILITY_BUS_SCOPE_UNKNOWN');
}
async function stopServices(context:{capture:()=>Promise<AccessibilityProcess[]>;terminate:(process:AccessibilityProcess)=>Promise<void>;runtimeDir:string;display:string;uid:number;started:string;baseline:Set<string>;parentBus?:string},stopped:Record<string,unknown>[]):Promise<void>{
 const owned=(await context.capture()).filter(value=>value.runtimeDir===context.runtimeDir);
 for(const expected of owned){
  const actual=(await context.capture()).find(value=>value.pid===expected.pid);if(!actual)continue;
  assertOwnedService(actual,expected,context.runtimeDir,context.display,context.uid,context.started,context.baseline,context.parentBus);
  await context.terminate(actual);stopped.push({pid:actual.pid,executable:actual.executable,startTicks:actual.startTicks,uid:actual.uid,display:actual.display});
 }
 if((await context.capture()).some(value=>value.runtimeDir===context.runtimeDir))throw Error('LINUX_ACCESSIBILITY_SERVICE_REMAINS');
}
async function removeRuntime(directory:string):Promise<void>{
 const relative=path.relative(path.resolve(tmpdir()),path.resolve(directory));
 if(!relative||relative.startsWith('..')||path.isAbsolute(relative)||!path.basename(directory).startsWith('slider-linux-accessibility-'))throw Error('LINUX_ACCESSIBILITY_RUNTIME_SCOPE_UNKNOWN');
 await rm(directory,{recursive:true,force:true});
}
const exitCode=(result:SubprocessResult)=>result.code??1;
function completeExitCode(result:SubprocessResult):number {
 return exitCode(result)||(result.signal||result.truncated||result.timedOut||result.aborted?1:0);
}
interface RunScope {target:string;platform:NodeJS.Platform;uid:number;env:NodeJS.ProcessEnv;display:string;loader:string;runtimeDir:string;reportFile:string;capture:()=>Promise<AccessibilityProcess[]>;terminate:(process:AccessibilityProcess)=>Promise<void>;execute:typeof runSubprocess;parentStartTicks?:string}
interface RunState {result?:SubprocessResult;bodyError?:string;cleanupError?:string;serviceCleanup:boolean;runtimeRemoved:boolean;stopped:Record<string,unknown>[];cleanup:()=>Promise<void>}
function configuration(profile:AccessibilityProfile,options:Options){
 const target=profilePath(profile),platform=options.platform??process.platform,uid=options.uid??process.getuid?.();
 if(platform!=='linux'||uid===undefined||uid===0)throw Error('LINUX_ACCESSIBILITY_REQUIRES_NON_ROOT_LINUX');
 const env={...(options.env??process.env)},display=env.SLIDER_R7_LINUX_DISPLAY??env.DISPLAY??':99',loader=loaderPath(env);
 if(!/^:\d+(?:\.\d+)?$/.test(display))throw Error('LINUX_ACCESSIBILITY_INVALID_DISPLAY');
 return {target,platform,uid,env,display,loader};
}
async function prepareScope(profile:AccessibilityProfile,options:Options):Promise<RunScope>{
 const config=configuration(profile,options),runtimeDir=await mkdtemp(path.join(tmpdir(),'slider-linux-accessibility-'));
 try{
  await chmod(runtimeDir,0o700);
  const evidenceRoot=path.resolve(options.outputRoot??path.join(root,'artifacts/linux-accessibility'));await mkdir(evidenceRoot,{recursive:true});
  const backend=new LinuxProcessBackend(new LocalLinuxHost(),resolveLinuxR7Config({env:config.env}));
  return {...config,runtimeDir,reportFile:path.join(evidenceRoot,'scope-'+randomUUID()+'.json'),
   capture:options.processes??(()=>readAccessibilityServices(config.uid)),
   terminate:options.terminate??(async(value:AccessibilityProcess)=>{await backend.terminate(value.pid,JSON.stringify([value.executable,value.startTicks]));}),
   execute:options.execute??runSubprocess,parentStartTicks:options.parentStartTicks};
 }catch(error){return withResourceLifecycle(async()=>{throw error;},[()=>removeRuntime(runtimeDir)]); }
}
async function executeProfile(scope:RunScope,state:RunState):Promise<number>{
 try{
  const baseline=new Set((await scope.capture()).map(identity)),started=scope.parentStartTicks??await parentStart();
  state.cleanup=async()=>{await stopServices({...scope,started,baseline,parentBus:scope.env.DBUS_SESSION_BUS_ADDRESS},state.stopped);};
  state.result=await scope.execute('dbus-run-session',['--',process.execPath,'--import',scope.loader,scope.target],{env:environmentFor(scope.env,scope.runtimeDir,scope.display),maxOutputBytes:4*1024*1024,onOutput:({stream,text})=>{process[stream].write(text);}});
  return completeExitCode(state.result);
 }catch(error){state.bodyError=String(error);throw error;}
}
async function cleanupServices(state:RunState):Promise<void>{
 try{await state.cleanup();state.serviceCleanup=true;}catch(error){state.cleanupError=String(error);throw error;}
}
function runPassed(state:RunState):boolean {
 return !!state.result&&completeExitCode(state.result)===0&&!state.bodyError&&state.serviceCleanup&&state.runtimeRemoved;
}
async function writeScopeReceipt(profile:AccessibilityProfile,scope:RunScope,state:RunState):Promise<void>{
 const child=state.result?{code:state.result.code,signal:state.result.signal,truncated:state.result.truncated,timedOut:state.result.timedOut,aborted:state.result.aborted}:null;
 await writeFile(scope.reportFile,JSON.stringify({scope:'LINUX_ACCESSIBILITY_LAUNCHER; только own AT-SPI services, не Native process tree',profile,status:runPassed(state)?'PASS':'FAIL',platform:scope.platform,uid:scope.uid,display:scope.display,runtimeDir:scope.runtimeDir,runtimeRemoved:state.runtimeRemoved,serviceCleanup:state.serviceCleanup,stopped:state.stopped,child,bodyError:state.bodyError,cleanupError:state.cleanupError},null,2)+'\n',{flag:'wx'});
}
/** Обычный Linux CLI:2фиксированных profile, собственная DBus/XDG-сессия и адресная очистка её служб. */
export async function runLinuxAccessibilityProfile(profile:AccessibilityProfile,options:Options={}):Promise<number>{
 const scope=await prepareScope(profile,options);
 const state:RunState={serviceCleanup:false,runtimeRemoved:false,stopped:[],cleanup:async()=>undefined};
 return withResourceLifecycle(()=>executeProfile(scope,state),[
  ()=>cleanupServices(state),
  async()=>{if(state.serviceCleanup){await removeRuntime(scope.runtimeDir);state.runtimeRemoved=true;}},
  ()=>writeScopeReceipt(profile,scope,state)
 ]);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 if(process.argv.length!==3)throw Error('Использование: run-with-accessibility.ts types|lifecycle');
 process.exitCode=await runLinuxAccessibilityProfile(process.argv[2] as AccessibilityProfile);
}
