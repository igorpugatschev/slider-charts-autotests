import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve, win32 } from 'node:path';
import { runOwnedWindowsHost, type NativeHostUi, type OwnedHostIdentity, type OwnedHostOptions } from '../src/desktop-office/owned-windows-host.js';
import { createWindowsNativeHostUi } from '../src/desktop-office/windows-native-host-ui.js';

type CliArguments={configFile:string;bridgeFile?:string;scenarioFile:string};
type HostRunner=(options:OwnedHostOptions,ui:NativeHostUi,body:(identity:OwnedHostIdentity)=>Promise<unknown>)=>Promise<unknown>;
export interface OwnedHostCliDependencies {
  readOptions?:(file:string)=>Promise<unknown>;
  importModule?:(file:string)=>Promise<unknown>;
  createUi?:()=>NativeHostUi;
  runHost?:HostRunner;
  reportFile?:string;
}
export function parseOwnedHostCli(args:readonly string[]):CliArguments {
  if(![2,3].includes(args.length)||args.some(arg=>!arg.trim()||arg.startsWith('-')))throw Error('Использование: tsx scripts/run-owned-windows-host.ts config.json [bridge.ts] scenario.ts');
  return args.length===2?{configFile:args[0]!,scenarioFile:args[1]!}:{configFile:args[0]!,bridgeFile:args[1]!,scenarioFile:args[2]!};
}
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('CONFIG: ожидается объект');return value as Record<string,unknown>;}
function validateHostPaths(value:Record<string,unknown>):void {
  if(!['powerpoint','excel','r7-presentation','r7-sheet'].includes(String(value.host))||['executable','document','runRoot'].some(key=>typeof value[key]!=='string'||!win32.isAbsolute(value[key] as string)))throw Error('CONFIG: host/absolute path');
  const relative=win32.relative(value.runRoot as string,value.document as string);
  if(!relative||relative.startsWith('..')||win32.isAbsolute(relative))throw Error('CONFIG: документ вне runRoot');
  if(['executable','document','runRoot'].some(key=>(value[key] as string).includes('\0')))throw Error('CONFIG: NUL path');
  const name=win32.basename(value.executable as string).toLowerCase();
  if(value.host==='excel'?name!=='excel.exe':value.host==='powerpoint'?name!=='powerpnt.exe':!['r7-office.exe','editors.exe'].includes(name))throw Error('CONFIG: executable не соответствует host');
}
function validateLauncher(value:Record<string,unknown>):void {
  if(value.launcherExecutable!==undefined&&(typeof value.launcherExecutable!=='string'||!win32.isAbsolute(value.launcherExecutable)||value.launcherExecutable.includes('\0')))throw Error('CONFIG: launcherExecutable');
  if(typeof value.launcherExecutable==='string'&&(!String(value.host).startsWith('r7-')||win32.basename(value.launcherExecutable).toLowerCase()!=='desktopeditors.exe'||win32.dirname(win32.resolve(value.launcherExecutable)).toLowerCase()!==win32.dirname(win32.resolve(value.executable as string)).toLowerCase()))throw Error('CONFIG: launcher не соответствует R7');
}
function invalidEnvironmentEntry([key,item]:[string,unknown]):boolean {
  return typeof item!=='string'||key.includes('=')||key.includes('\0')||String(item).includes('\0')||['__proto__','constructor','prototype'].includes(key);
}
function validateArgumentsAndEnvironment(value:Record<string,unknown>):void {
  if(value.args!==undefined&&(!Array.isArray(value.args)||value.args.some(arg=>typeof arg!=='string'||arg.includes('\0'))))throw Error('CONFIG: args');
  if(value.env!==undefined&&Object.entries(record(value.env)).some(invalidEnvironmentEntry))throw Error('CONFIG: env');
  if(value.closeTimeoutMs!==undefined&&(!Number.isSafeInteger(value.closeTimeoutMs)||Number(value.closeTimeoutMs)<=0))throw Error('CONFIG: closeTimeoutMs');
}
export function validateOwnedHostOptions(raw:unknown):OwnedHostOptions {
  const value=record(raw),allowed=['host','executable','launcherExecutable','document','runRoot','args','env','closeTimeoutMs'];
  if(Object.keys(value).some(key=>!allowed.includes(key)))throw Error('CONFIG: неизвестный ключ');
  validateHostPaths(value);validateLauncher(value);validateArgumentsAndEnvironment(value);
  return value as unknown as OwnedHostOptions;
}
function validatedUi(raw:unknown):NativeHostUi {
  const ui=record(raw);
  if(typeof ui.assertDocument!=='function'||typeof ui.requestClose!=='function')throw Error('TESTABILITY_GAP: требуется NativeHostUi adapter');
  return ui as unknown as NativeHostUi;
}
const defaultHostRunner:HostRunner=async(options,ui,body)=>await runOwnedWindowsHost(options,ui,body);

/** Сценарные модули — доверенный код проекта. Config не превращается в shell command. */
export async function runOwnedHostCli(args:readonly string[],dependencies:OwnedHostCliDependencies={}):Promise<unknown> {
  let bodyFailed=false,bodyError:unknown;
  const report=async(status:'PASS'|'FAIL',cleanup:'PASS'|'FAIL')=>{
    if(dependencies.reportFile)await writeFile(dependencies.reportFile,JSON.stringify({status,expected:1,passed:status==='PASS'?1:0,failed:status==='FAIL'?1:0,skipped:0,cleanup:{status:cleanup}})+'\n',{flag:'wx'});
  };
  try {
    const parsed=parseOwnedHostCli(args);
    const read=dependencies.readOptions??(async file=>JSON.parse(await readFile(file,'utf8')) as unknown);
    const load=dependencies.importModule??(async file=>await import(pathToFileURL(resolve(file)).href) as unknown);
    const options=validateOwnedHostOptions(await read(parsed.configFile));
    const ui=parsed.bridgeFile?validatedUi(record(await load(parsed.bridgeFile)).ui):(dependencies.createUi??createWindowsNativeHostUi)();
    const scenario=record(await load(parsed.scenarioFile));
    if(typeof scenario.run!=='function')throw Error('TESTABILITY_GAP: требуется scenario.run');
    const body=scenario.run as (identity:OwnedHostIdentity)=>Promise<unknown>;
    const result=await (dependencies.runHost??defaultHostRunner)(options,ui,async identity=>{try{return await body(identity);}catch(error){bodyFailed=true;bodyError=error;throw error;}});
    await report('PASS','PASS');return result;
  }catch(error){
    // Lifecycle возвращает исходную ошибку body только после успешных всех cleanup.
    try{await report('FAIL',bodyFailed&&error===bodyError?'PASS':'FAIL');}
    catch(reportError){throw new AggregateError([error,reportError],'Ошибка сценария и записи отчёта',{cause:reportError});}
    throw error;
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await runOwnedHostCli(process.argv.slice(2),{reportFile:process.env.CHARTS_JOB_REPORT});
