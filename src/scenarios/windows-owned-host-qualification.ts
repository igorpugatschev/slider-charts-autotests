import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {runOwnedWindowsHost,WindowsOwnedHostBackend,type NativeHostUi,type OwnedHostOptions,type OwnedHostIdentity} from '../desktop-office/owned-windows-host.js';
import {legacyExecutionPassed,qualificationObservations} from '../qualification/legacy-qualification-adapter.js';
import type {QualificationObservation} from '../qualification/qualification-receipt.js';
import {emitLegacyQualificationReceiptV1} from '../qualification/qualification-emitter.js';
import type {LegacyQualificationSummary} from '../qualification/legacy-qualification-adapter.js';

export interface ShutdownCase extends OwnedHostOptions {mode:'success'|'body-error'}
type OwnedWindowsLegacy=LegacyQualificationSummary&{receipts?:unknown};
/** Owned-host path наблюдает штатный WM_CLOSE/exit; save barrier и reopen не входят в scope. */
export const ownedWindowsQualificationObservations=(legacy:OwnedWindowsLegacy,evidenceId:string):QualificationObservation[]=>{
 const receipts=Array.isArray(legacy.receipts)?legacy.receipts:[];
 const runtime=legacyExecutionPassed(legacy)&&receipts.length===legacy.expected&&receipts.every(item=>Boolean(item)&&typeof item==='object'&&(item as {status?:unknown}).status==='PASS');
 const normalQuit=runtime&&receipts.every(item=>{const post=(item as {postcondition?:unknown}).postcondition;return Boolean(post)&&typeof post==='object'&&(post as {samePid?:unknown}).samePid==null&&Array.isArray((post as {family?:unknown}).family)&&(post as {family:unknown[]}).family.length===0;});
 return qualificationObservations(evidenceId,[...(runtime?['ADAPTER_RUNTIME'] as const:[]),...(normalQuit?['NORMAL_QUIT'] as const:[])]);
};
interface QualificationSource {head:string;dirty:boolean;files:readonly (string|{file:string})[]}
const ownedTarget=(host:ShutdownCase['host'])=>{
 const targets={powerpoint:{profileId:'windows-powerpoint',host:'powerpoint',payloadKind:'ms-office-windows'},excel:{profileId:'windows-excel',host:'excel',payloadKind:'ms-office-windows'},'r7-presentation':{profileId:'windows-r7-presentations',host:'r7-presentations',payloadKind:'r7-windows-installer'},'r7-sheet':{profileId:'windows-r7-spreadsheets',host:'r7-spreadsheets',payloadKind:'r7-windows-installer'}} as const;
 return targets[host];
};
export async function emitOwnedWindowsQualificationV1(input:{root:string;runRoot:string;outputName:string;legacyFile:string;legacy:OwnedWindowsLegacy;source:QualificationSource;host:ShutdownCase['host'];recordedAt?:string}){
 const target=ownedTarget(input.host);
 return emitLegacyQualificationReceiptV1({frameworkRoot:input.root,manifestFile:join(input.root,'configs/platform-parity-manifest.json'),outputFile:join(input.runRoot,input.outputName),legacyFile:input.legacyFile,
  receiptId:`owned-${input.host}-${Date.now()}`,recordedAt:input.recordedAt??new Date().toISOString(),producer:{platform:'windows'},target:{platform:'windows',...target},
  capability:{id:'owned-windows-host',adapter:{file:'src/desktop-office/owned-windows-host.ts',symbol:'runOwnedWindowsHost'}},framework:{sha:input.source.head,dirty:input.source.dirty,files:input.source.files.map(file=>typeof file==='string'?file:file.file)},legacy:input.legacy,
   observations:ownedWindowsQualificationObservations(input.legacy,'legacy'),limitations:[{claim:'FORCED_CLEANUP',detail:'Owned-host qualification требует штатный close/exit, forced cleanup не является claim'},{claim:'SAVE_BARRIER',detail:'Save barrier не входит в shutdown qualification'},{claim:'REOPEN_NEW_PID',detail:'Reopen новым PID не входит в shutdown qualification'}],
  payloadBinding:{status:'UNBOUND',reason:'TRUST_ANCHOR_MISSING',detail:'Runner не получил подтверждённый trusted payload provenance'}});
}
/** Три независимые family выполняются параллельно; общий native ввод — короткая очередь. */
export async function qualifyWindowsShutdownMatrix(cases:readonly ShutdownCase[],ui:NativeHostUi,outputFile:string):Promise<unknown>{
 let lane:Promise<unknown>=Promise.resolve();
 const exclusive=<T>(action:()=>Promise<T>):Promise<T>=>{const next=lane.then(action);lane=next.catch(()=>undefined);return next;};
 const sharedUi:NativeHostUi={assertDocument:i=>exclusive(()=>ui.assertDocument(i)),requestClose:i=>exclusive(()=>ui.requestClose(i))};
 const groups=await Promise.allSettled([['excel'],['powerpoint'],['r7-presentation','r7-sheet']].map(async hosts=>{
  const receipts:Record<string,unknown>[]=[];
  for(const host of hosts)for(const mode of ['success','body-error']){
   const item=cases.find(c=>c.host===host&&c.mode===mode);if(!item)throw Error(`TEST_PRECONDITION: отсутствует ${host}/${mode}`);
   const receipt=await qualifyOwnedHostShutdown(item,sharedUi);receipts.push(receipt);if(receipt.status!=='PASS')return receipts;
  }return receipts;
 }));
 const receipts=groups.flatMap(g=>g.status==='fulfilled'?g.value:[]),summary={scope:'OWNED_HOST_SHUTDOWN_ONLY',expected:8,status:groups.every(g=>g.status==='fulfilled')&&receipts.length===8&&receipts.every(r=>r.status==='PASS')?'PASS':'INCOMPLETE_OR_FAIL',receipts,errors:groups.flatMap(g=>g.status==='rejected'?[String(g.reason)]:[])};
 await writeFile(outputFile,JSON.stringify(summary,null,2));return summary;
}
/** Native runtime передаёт настоящий Sky adapter. Ошибка тела намеренная, cleanup обязан завершиться. */
export async function qualifyOwnedHostShutdown(item:ShutdownCase,ui:NativeHostUi,diagnostic?:(identity:OwnedHostIdentity)=>Promise<unknown>):Promise<Record<string,unknown>>{
 const backend=new WindowsOwnedHostBackend(),injected=Error('INTENTIONAL_SCENARIO_ERROR: проверка finally');
 const receipt:Record<string,unknown>={host:item.host,mode:item.mode,startedAt:new Date().toISOString(),scope:'OWNED_HOST_SHUTDOWN_ONLY',status:'NOT_RUN'};
 let identity:OwnedHostIdentity|undefined;
 try{
  const observedUi:NativeHostUi={assertDocument:async own=>{identity=own;receipt.identity=own;await ui.assertDocument(own);},requestClose:own=>ui.requestClose(own)};
  await runOwnedWindowsHost(item,observedUi,async own=>{identity=own;receipt.identity=own;receipt.nativeDocumentObserved=true;if(item.mode==='body-error')throw injected;return true;},backend);
  if(item.mode==='body-error')throw Error('HARNESS_ERROR: ожидаемая ошибка тела потеряна');
  receipt.bodyOutcome='PASS';
 }catch(error){
  if(error===injected){receipt.bodyOutcome='EXPECTED_ERROR_PRESERVED';}
  else{receipt.status='FAIL';receipt.error=error instanceof AggregateError?{message:error.message,errors:error.errors.map(String)}:String(error);}
 }
 if(identity){const [samePid,family]=await Promise.all([backend.inspect(identity.pid),backend.running(item.executable)]);receipt.postcondition={samePid,family};if(samePid||family.length){receipt.status='FAIL';receipt.error??='CLEANUP_FAILED: остались процессы host';}else if(receipt.status!=='FAIL')receipt.status='PASS';}
 else{receipt.status='FAIL';receipt.error??='Собственный процесс не был квалифицирован';}
 if(receipt.status==='FAIL'&&identity&&diagnostic){try{receipt.diagnostic=await diagnostic(identity);}catch(error){receipt.diagnosticError=String(error);}}
 receipt.endedAt=new Date().toISOString();await writeFile(join(item.runRoot,'shutdown-receipt.json'),JSON.stringify(receipt,null,2));return receipt;
}
