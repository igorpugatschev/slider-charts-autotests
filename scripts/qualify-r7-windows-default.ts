import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadR7Options, type R7Options } from "../src/config/r7-options.js";
import { runSubprocess } from "../src/config/async-subprocess.js";
import { withResourceLifecycle } from "../src/desktop-office/resource-lifecycle.js";
import { createBlankPresentation } from "../src/presentation/blank-presentation.js";
import { R7Application, WindowsTargetDiscovery, type R7Session } from "../src/r7/windows/r7-application.js";
import { WindowsProcessBackend } from "../src/r7/windows/process-backend.js";
import {WindowsOwnedHostBackend,type HostProcess,type OwnedHostIdentity} from '../src/desktop-office/owned-windows-host.js';
import {createWindowsNativeHostUi} from '../src/desktop-office/windows-native-host-ui.js';
import {withWindowsUiDiagnostics} from '../src/r7/windows/registration-notice.js';
import {approvedR7UpdateVersion,skipOwnedR7Update,type OwnedUpdaterReceipt} from '../src/desktop-office/windows-owned-updater.js';
import {legacyExecutionPassed,qualificationObservations} from '../src/qualification/legacy-qualification-adapter.js';
import type {QualificationObservation} from '../src/qualification/qualification-receipt.js';
import {emitLegacyQualificationReceiptV1} from '../src/qualification/qualification-emitter.js';
import type {LegacyQualificationSummary} from '../src/qualification/legacy-qualification-adapter.js';

type Mode="success"|"body-error";
interface CaseReceipt {mode:Mode;status:"PASS";pid:number;ownedPids:number[];document:string;bodyErrorObserved:boolean;processesAbsent:true;portFree:true}
interface ReadinessReceipt {mode:Mode;cdpReady:true;osMainWindowReady:boolean;updater?:OwnedUpdaterReceipt}
interface UiDependencies {inspectProcess:(pid:number)=>Promise<HostProcess|null>;assertDocument:(identity:OwnedHostIdentity)=>Promise<void>;skipUpdate?:typeof skipOwnedR7Update}
interface QualificationSource {head:string;dirty:boolean;files:readonly (string|{file:string})[]}
type DefaultWindowsLegacy=LegacyQualificationSummary&{platform?:unknown;cases?:unknown;readiness?:unknown};
const passedCase=(item:unknown):boolean=>Boolean(item)&&typeof item==='object'&&(item as {status?:unknown}).status==='PASS';
const readyCase=(item:unknown):boolean=>Boolean(item)&&typeof item==='object'&&(item as {cdpReady?:unknown}).cdpReady===true&&(item as {osMainWindowReady?:unknown}).osMainWindowReady===true;
const cleanedCase=(item:unknown):boolean=>Boolean(item)&&typeof item==='object'&&(item as {processesAbsent?:unknown}).processesAbsent===true&&(item as {portFree?:unknown}).portFree===true;
/** Legacy default factory наблюдает forced cleanup, но не normal Quit/save/reopen. */
export const defaultWindowsQualificationObservations=(legacy:DefaultWindowsLegacy,evidenceId:string):QualificationObservation[]=>{
 const cases=Array.isArray(legacy.cases)?legacy.cases:[],readiness=Array.isArray(legacy.readiness)?legacy.readiness:[];
 const runtime=legacyExecutionPassed(legacy)&&legacy.platform==='win32'&&cases.length===legacy.expected&&readiness.length===legacy.expected&&
  cases.every(passedCase)&&readiness.every(readyCase);
 const cleanup=runtime&&cases.every(cleanedCase);
 return qualificationObservations(evidenceId,[...(runtime?['ADAPTER_RUNTIME'] as const:[]),...(cleanup?['FORCED_CLEANUP'] as const:[])]);
};
export async function emitDefaultWindowsQualificationV1(input:{root:string;runRoot:string;legacyFile:string;legacy:LegacyQualificationSummary;source:QualificationSource;recordedAt?:string}){
 return emitLegacyQualificationReceiptV1({
  frameworkRoot:input.root,manifestFile:path.join(input.root,'configs/platform-parity-manifest.json'),outputFile:path.join(input.runRoot,'qualification-v1.json'),legacyFile:input.legacyFile,
  receiptId:`windows-default-${randomUUID()}`,recordedAt:input.recordedAt??new Date().toISOString(),producer:{platform:'windows'},
  target:{platform:'windows',profileId:'windows-r7-presentations',host:'r7-presentations',payloadKind:'r7-windows-installer'},
  capability:{id:'r7-native-application',adapter:{file:'src/r7/windows/r7-application.ts',symbol:'R7Application'}},
  framework:{sha:input.source.head,dirty:input.source.dirty,files:input.source.files.map(file=>typeof file==='string'?file:file.file)},legacy:input.legacy,
   observations:defaultWindowsQualificationObservations(input.legacy,'legacy'),limitations:[{claim:'NORMAL_QUIT',detail:'Legacy default factory применяет forced cleanup, а не штатный Quit'},{claim:'SAVE_BARRIER',detail:'Save barrier не входит в lifecycle qualification'},{claim:'REOPEN_NEW_PID',detail:'Reopen новым PID не входит в lifecycle qualification'}],
  payloadBinding:{status:'UNBOUND',reason:'TRUST_ANCHOR_MISSING',detail:'Runner не получил подтверждённый trusted payload provenance'}
 });
}
export function parseDefaultWindowsQualificationArgs(args:string[]):string|undefined {
 if(args.length===1&&args[0]==='--allow-native')return;
 if(args.length===2&&args[0]==='--allow-native'&&args[1]==='--skip-update-version='+approvedR7UpdateVersion)return approvedR7UpdateVersion;
 throw Error('Использование: tsx scripts/qualify-r7-windows-default.ts --allow-native [--skip-update-version='+approvedR7UpdateVersion+']');
}
/** CDP-ready и отсутствие blocking native modal — разные контракты. */
export async function verifyDefaultWindowsUi(pid:number,document:string,runRoot:string,dependencies:UiDependencies={inspectProcess:(value:number)=>new WindowsOwnedHostBackend().inspect(value),assertDocument:(identity:OwnedHostIdentity)=>withWindowsUiDiagnostics(identity,actual=>createWindowsNativeHostUi().assertDocument(actual))},skipUpdateVersion?:string):Promise<OwnedUpdaterReceipt|undefined> {
 const actual=await dependencies.inspectProcess(pid);if(!actual)throw Error('DEFAULT_FACTORY_UI_OWN_PROCESS_MISSING');
 const identity:OwnedHostIdentity={...actual,document,runRoot,host:'r7-presentation'};
 const updater=skipUpdateVersion?await (dependencies.skipUpdate??skipOwnedR7Update)(identity,skipUpdateVersion):undefined;
 await dependencies.assertDocument(identity);return updater;
}

async function assertUnused(options:R7Options):Promise<void> {
  if((await new WindowsProcessBackend().runningR7Processes()).length)throw Error("NOT_RUN: borrowed Р-7 уже запущен");
  if(await new WindowsTargetDiscovery().owner(options.debugPort))throw Error("NOT_RUN: debug port занят");
}
async function hashSources(root:string,files:string[]) {
  const settled=await Promise.allSettled(files.map(async file=>({file,sha256:createHash("sha256").update(await readFile(path.join(root,file))).digest("hex")})));
  const errors=settled.flatMap(result=>result.status==="rejected"?[result.reason as unknown]:[]);
  if(errors.length)throw new AggregateError(errors,"Default Windows source hashes incomplete");
  return settled.map(result=>{if(result.status!=="fulfilled")throw Error("Source hash missing",{cause:result.reason});return result.value;});
}
async function sourceAndHost(root:string,options:R7Options) {
  const sourceFiles=["scripts/qualify-r7-windows-default.ts","src/r7/windows/r7-application.ts","src/r7/windows/registration-notice.ts","src/r7/windows/process-backend.ts","src/desktop-office/windows-native-host-ui.ts","scripts/windows/owned-host-ui.ps1","scripts/windows/owned-r7-notice.ps1","configs/known-ui-notices.json","src/desktop-office/windows-owned-updater.ts","scripts/windows/owned-r7-updater.ps1","scripts/windows/inspect-owned-host.ps1","scripts/windows/owned-identity.ps1"];
  const settled=await Promise.allSettled([
    runSubprocess("git",["--no-optional-locks","-C",root,"rev-parse","HEAD"],{maxOutputBytes:64*1024}),
    runSubprocess("git",["--no-optional-locks","-C",root,"status","--porcelain=v1"],{maxOutputBytes:256*1024}),
    hashSources(root,sourceFiles),
    stat(options.executablePath),
    runSubprocess("pwsh",["-NoProfile","-Command",`(Get-Item -LiteralPath '${options.executablePath.replaceAll("'","''")}').VersionInfo | Select-Object FileVersion,ProductVersion | ConvertTo-Json -Compress`],{maxOutputBytes:64*1024})
  ] as const);
  const errors=settled.flatMap(result=>result.status==="rejected"?[result.reason as unknown]:[]);
  if(errors.length)throw new AggregateError(errors,"Default Windows factory preflight metadata failed");
  const [head,dirty,files,executable,version]=settled.map(result=>{if(result.status!=="fulfilled")throw Error("Metadata incomplete");return result.value;}) as [Awaited<ReturnType<typeof runSubprocess>>,Awaited<ReturnType<typeof runSubprocess>>,Array<{file:string;sha256:string}>,Awaited<ReturnType<typeof stat>>,Awaited<ReturnType<typeof runSubprocess>>];
  if(!executable)throw Error("Default Windows factory executable metadata missing");
  if([head,dirty,version].some(result=>result.code!==0||result.signal||result.truncated))throw Error("Default Windows factory metadata command failed");
  return {head:head.stdout.trim(),dirty:Boolean(dirty.stdout.trim()),statusSha256:createHash("sha256").update(dirty.stdout).digest("hex"),files,host:{executable:options.executablePath,bytes:executable.size,version:JSON.parse(version.stdout) as unknown}};
}
async function qualifyCase(mode:Mode,options:R7Options,runRoot:string,readiness:ReadinessReceipt[],skipUpdateVersion?:string):Promise<CaseReceipt> {
  await assertUnused(options);
  const document=path.join(runRoot,mode+".pptx");await createBlankPresentation(document);
  let session:R7Session|undefined,bodyErrorObserved=false;
  const expected=Error("EXPECTED_DEFAULT_WINDOWS_FACTORY_BODY_ERROR");
  try {
    await withResourceLifecycle(async()=>{
      // Все constructor dependencies остаются default: проверяется реальная фабрика.
      session=await new R7Application(options).openPresentation(document);
      const stage:ReadinessReceipt={mode,cdpReady:true,osMainWindowReady:false};readiness.push(stage);
      stage.updater=await verifyDefaultWindowsUi(session.pid,document,runRoot,undefined,skipUpdateVersion);stage.osMainWindowReady=true;
      const actual=await session.cdp.evaluate<{title:string|null;doctype:string|null;readyState:string}>("(()=>{const url=new URL(location.href);return {title:url.searchParams.get('title'),doctype:url.searchParams.get('doctype'),readyState:document.readyState};})()");
      if(actual.title!==path.basename(document)||actual.doctype!=="presentation"||actual.readyState!=="complete")throw Error("DEFAULT_FACTORY_DOCUMENT_OR_CDP_MISMATCH");
      if(mode==="body-error")throw expected;
    },[async()=>{await session?.close({save:false});}]);
  }catch(error){if(mode!=="body-error"||error!==expected)throw error;bodyErrorObserved=true;}
  if(!session||mode==="body-error"&&!bodyErrorObserved)throw Error("DEFAULT_FACTORY_CASE_NOT_EXECUTED");
  await assertUnused(options);
  return {mode,status:"PASS",pid:session.pid,ownedPids:session.isolation.ownedPids,document,bodyErrorObserved,processesAbsent:true,portFree:true};
}
async function main():Promise<void> {
  const skipUpdateVersion=parseDefaultWindowsQualificationArgs(process.argv.slice(2));
  if(process.platform!=="win32")throw Error("NOT_RUN: требуется настоящий Windows host");
  const root=fileURLToPath(new URL("../",import.meta.url)),options=loadR7Options();
  const runRoot=path.join(options.artifactRoot,`windows-default-factory-${randomUUID()}`);await mkdir(runRoot,{recursive:true});
   const cases:CaseReceipt[]=[],errors:string[]=[],readiness:ReadinessReceipt[]=[];let context:Awaited<ReturnType<typeof sourceAndHost>>|undefined,started=false;
  try {
    await assertUnused(options);context=await sourceAndHost(root,options);
    started=true;
    for(const mode of ["success","body-error"] as const)cases.push(await qualifyCase(mode,options,runRoot,readiness,skipUpdateVersion));
  }catch(error){errors.push(String(error));}
  let clean=false;
  try{await assertUnused(options);clean=true;}catch(error){errors.push(String(error));}
  const status=errors.length?started?"FAIL":"NOT_RUN":cases.length===2&&clean?"PASS":"FAIL";
   const receipt={status,expected:2,passed:cases.length,failed:status==="FAIL"?2-cases.length:0,skipped:0,cleanup:{status:clean?"PASS":"FAIL"},platform:process.platform,node:process.version,runRoot,context,cases,readiness,errors,skipUpdateVersion,
     scope:"WINDOWS_DEFAULT_R7_FACTORY_ONLY; CDP readiness + separate OS main-window readiness; notice NO_MATCH не GUI usability PASS; blank PPTX; legacy forced taskkill /PID /T /F cleanup, НЕ штатный Exit; продукт/PowerPoint/interop NOT_RUN"};
   const legacyFile=path.join(runRoot,"qualification.json");await writeFile(legacyFile,JSON.stringify(receipt,null,2)+"\n",{flag:"wx"});
   if(context)try{await emitDefaultWindowsQualificationV1({root,runRoot,legacyFile,legacy:receipt,source:context});}catch{console.error('QUALIFICATION_V1_NOT_WRITTEN');}
   console.log(JSON.stringify(receipt,null,2));process.exitCode=status==="PASS"?0:status==="NOT_RUN"?2:1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
