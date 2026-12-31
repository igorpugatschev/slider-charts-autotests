import type {AccessibilityProcess} from '../../scripts/linux/run-with-accessibility.js';
import {test,expect} from '@playwright/test';
import {readFile,writeFile,readdir,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {runSubprocess} from '../../src/config/async-subprocess.js';
import {matchLinuxKnownNotice,handleKnownLinuxNotice,createLinuxNoticeObserver,type LinuxNoticeIdentity} from '../../src/r7/linux/known-notice.js';

const policy=JSON.parse(await readFile('configs/known-ui-notices.json','utf8')) as {notices:{id:string;title:string;message:string;button:string}[]};
const rule=policy.notices.find(item=>item.id==='R7_REGISTRATION_WARNING')!;
const identity:LinuxNoticeIdentity={pid:42,executable:'/opt/r7/DesktopEditors',startTicks:'100',display:':119'};
function snapshot(){return {schemaVersion:1,identity,treeRead:true,processes:[{...identity,parentPid:1}],dialogs:[{id:'0/0',pid:42,role:'dialog',modal:true,showing:true,title:rule.title,message:rule.message,buttons:[{id:'0/0/1',pid:42,role:'push button',name:rule.button,enabled:true,sensitive:true,showing:true,actions:['click']}]}]};}
const child=(value:unknown)=>({code:0,signal:null,pid:100,stdout:JSON.stringify(value),stderr:'',log:'',truncated:false,timedOut:false,aborted:false});

test('Linux notice matcher читает common policy и требует точный own dialog/button',()=>{
 const exact=snapshot();expect(matchLinuxKnownNotice(exact,identity,policy)).toMatchObject({status:'MATCHED',dialogId:'0/0',buttonId:'0/0/1'});
 exact.dialogs[0]!.message='  '+rule.message.replaceAll(' ','\r\n')+'  ';expect(matchLinuxKnownNotice(exact,identity,policy).status).toBe('MATCHED');
 const empty=snapshot();empty.dialogs=[];expect(matchLinuxKnownNotice(empty,identity,policy).status).toBe('NOT_OBSERVED');
});
test('Linux notice unknown/foreign/ambiguous/stale/no tree не разрешает действие',()=>{
 const cases:((value:ReturnType<typeof snapshot>)=>void)[]=[
  value=>{value.treeRead=false;},value=>{value.identity={...identity,startTicks:'101'};},value=>{value.identity={...identity,display:':120'};},
  value=>{value.dialogs[0]!.pid=43;},value=>{value.dialogs[0]!.message+=' Other';},value=>{value.dialogs[0]!.title=rule.title.toLowerCase();},
  value=>{value.dialogs.push(structuredClone(value.dialogs[0]!));},value=>{value.dialogs[0]!.buttons.push(structuredClone(value.dialogs[0]!.buttons[0]!));},
  value=>{value.dialogs[0]!.buttons[0]!.enabled=false;},value=>{value.dialogs[0]!.buttons[0]!.pid=43;},value=>{value.dialogs[0]!.buttons[0]!.name='Сохранить';},
  value=>{value.dialogs[0]!.buttons[0]!.actions=['click','other'];},value=>{value.dialogs[0]!.modal=false;}
 ];
 for(const change of cases){const value=snapshot();change(value);expect(matchLinuxKnownNotice(value,identity,policy).status).toBe('TESTABILITY_GAP');}
});
test('Linux notice принимает только доказанного child по lineage/executable/start/display',()=>{
 const value=snapshot();value.processes.push({...identity,pid:43,parentPid:42,startTicks:'105'});value.dialogs[0]!.pid=43;value.dialogs[0]!.buttons[0]!.pid=43;
 expect(matchLinuxKnownNotice(value,identity,policy).status).toBe('MATCHED');
 for(const patch of [{parentPid:1},{startTicks:'99'},{executable:'/foreign/app'},{display:':0'}]){const changed=structuredClone(value);Object.assign(changed.processes[1]!,patch);expect(matchLinuxKnownNotice(changed,identity,policy).status).toBe('TESTABILITY_GAP');}
});
test('Linux helper wrapper literal argv/timeout и ACK требует повторной identity/tree proof',async()=>{
 const calls:{command:string;args:readonly string[]}[]=[];
 const receipt={schemaVersion:1,status:'ACKNOWLEDGED',actionCount:1,snapshot:snapshot(),verifiedSnapshot:snapshot(),afterSnapshot:{...snapshot(),dialogs:[]}};
 const result=await handleKnownLinuxNotice(identity,{mode:'acknowledge'},async(command,args,options)=>{calls.push({command,args});expect(options?.timeoutMs).toBe(15_000);return child(receipt);});
 expect(result.status).toBe('ACKNOWLEDGED');expect(calls[0]!.command).toBe('python3');expect(calls[0]!.args.at(-1)).toBe(JSON.stringify(identity));
 const bad={...receipt,verifiedSnapshot:{...snapshot(),identity:{...identity,startTicks:'999'}}};
 expect((await handleKnownLinuxNotice(identity,{mode:'acknowledge'},async()=>child(bad))).status).toBe('TESTABILITY_GAP');
});
test('Linux helper transport failures не превращаются в NOT_OBSERVED и не повторяют действие',async()=>{
 for(const patch of [{code:7},{signal:'SIGTERM' as const},{truncated:true},{timedOut:true},{stdout:'bad JSON'}]){
  let calls=0;const result=await handleKnownLinuxNotice(identity,{mode:'snapshot'},async()=>{calls++;return {...child({status:'NOT_OBSERVED',actionCount:0,snapshot:{...snapshot(),dialogs:[]}}),...patch};});expect(result.status).toBe('TESTABILITY_GAP');expect(calls).toBe(1);
 }
 const error=Error('missing Python');expect((await handleKnownLinuxNotice(identity,{mode:'snapshot'},async()=>{throw error;})).status).toBe('TESTABILITY_GAP');
});
test('Linux notice observer разбирает /proc identity, ожидает handler и запись, сохраняет ошибку observer',async()=>{
 const events:string[]=[];
 const observer=createLinuxNoticeObserver(':119',async event=>{await Promise.resolve();expect(event.phase).toBe('startup');expect(event.notice.status).toBe('NOT_OBSERVED');events.push('record');},async(actual,options)=>{expect(actual).toEqual(identity);expect(options.mode).toBe('acknowledge');await Promise.resolve();events.push('handler');return {status:'NOT_OBSERVED'};});
 await observer({pid:42,processIdentity:JSON.stringify([identity.executable,identity.startTicks]),phase:'startup'});expect(events).toEqual(['handler','record']);
 const original=Error('evidence write failed');const bad=createLinuxNoticeObserver(':119',()=>{throw original;},async()=>({status:'NOT_OBSERVED'}));
 await expect(bad({pid:42,processIdentity:JSON.stringify([identity.executable,identity.startTicks]),phase:'cleanup'})).rejects.toBe(original);
 let calls=0;const safe=createLinuxNoticeObserver(':119',()=>{},async()=>{calls++;return {status:'NOT_OBSERVED'};});
 for(const processIdentity of ['broken','{}','[]',JSON.stringify(['relative','100']),JSON.stringify([identity.executable,100])])await expect(safe({pid:42,processIdentity,phase:'startup'})).rejects.toThrow('LINUX_NOTICE_PROCESS_IDENTITY_INVALID');
 expect(calls).toBe(0);
});
test('Linux observer не повторяет ack с неизвестным исходом в cleanup',async()=>{
 let calls=0;const statuses:string[]=[];
 const observer=createLinuxNoticeObserver(':119',event=>{statuses.push(event.notice.status);},async()=>{calls++;return {status:'TESTABILITY_GAP',reason:'HELPER_TRANSPORT_OR_ACTION_OUTCOME_UNKNOWN',actionOutcomeUnknown:true};});
 const own={pid:42,processIdentity:JSON.stringify([identity.executable,identity.startTicks])};
 await observer({...own,phase:'startup'});await observer({...own,phase:'cleanup'});expect(calls).toBe(1);expect(statuses).toEqual(['TESTABILITY_GAP','TESTABILITY_GAP']);
});
test('проектный Python binding выполняет15 synthetic matcher/reader controls без UI',async()=>{
 const testInfo=test.info();
 const python=process.env.CHARTS_PYTHON??(process.platform==='win32'?'python':'python3');
 const script=fileURLToPath(new URL('../../scripts/linux/known-r7-notice.controls.py',import.meta.url));
 const result=await runSubprocess(python,[script],{timeoutMs:15_000,maxOutputBytes:256*1024});
 await writeFile(testInfo.outputPath('python-controls.json'),JSON.stringify({code:result.code,stdout:result.stdout,stderr:result.stderr,truncated:result.truncated,timedOut:result.timedOut,aborted:result.aborted},null,2)+'\n');
 expect(result.code,result.stderr).toBe(0);expect(result.signal).toBeNull();expect(result.truncated||result.timedOut||result.aborted).toBe(false);
 const report=JSON.parse(result.stdout) as {status:string;count:number;cases:{status:string}[]};
 expect(report.status).toBe('PASS');expect(report.count).toBe(15);expect(report.cases).toHaveLength(15);expect(report.cases.every(item=>item.status==='PASS')).toBe(true);
});

test('Linux startup accessibility ждёт только безопасную readiness и записывает final proof',async()=>{
 let calls=0,now=0;const events:unknown[]=[];
 const observer=Reflect.apply(createLinuxNoticeObserver,undefined,[':119',(event:unknown)=>{events.push(event);},async()=>++calls===1?{status:'TESTABILITY_GAP',reason:'Gap: OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI'}:{status:'NOT_OBSERVED'},{now:()=>now,delay:async(ms:number)=>{now+=ms;}}]) as ReturnType<typeof createLinuxNoticeObserver>;
 await observer({pid:42,processIdentity:JSON.stringify([identity.executable,identity.startTicks]),phase:'startup'});
 expect(calls).toBe(2);expect(events).toMatchObject([{notice:{status:'NOT_OBSERVED'},readiness:{attempts:2}}]);
});

test('Linux accessibility readiness deadline и unknown outcome не повторяют действие',async()=>{
 const own={pid:42,processIdentity:JSON.stringify([identity.executable,identity.startTicks]),phase:'startup' as const};
 let now=0,calls=0;const outcomes:unknown[]=[];
 const observer=Reflect.apply(createLinuxNoticeObserver,undefined,[':119',(event:unknown)=>{outcomes.push(event);},async()=>{calls++;return{status:'TESTABILITY_GAP',reason:'OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI'};},{now:()=>now,delay:async(ms:number)=>{now+=ms;}}]) as ReturnType<typeof createLinuxNoticeObserver>;
 await observer(own);expect(now).toBe(3000);expect(calls).toBeGreaterThan(1);expect(outcomes).toMatchObject([{notice:{status:'TESTABILITY_GAP'},readiness:{elapsedMs:3000}}]);
 for(const gap of [{status:'TESTABILITY_GAP',reason:'UNKNOWN_DIALOG_OR_BUTTONS'},{status:'TESTABILITY_GAP',reason:'OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI',actionOutcomeUnknown:true}]){
  let attempts=0;const safe=createLinuxNoticeObserver(':119',()=>{},async()=>{attempts++;return gap as Awaited<ReturnType<typeof handleKnownLinuxNotice>>;});await safe(own);expect(attempts).toBe(1);
 }
 let cleanupCalls=0;const cleanup=createLinuxNoticeObserver(':119',()=>{},async()=>{cleanupCalls++;return{status:'TESTABILITY_GAP',reason:'OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI'};});await cleanup({...own,phase:'cleanup'});expect(cleanupCalls).toBe(1);
});

test('Linux accessibility launcher выполняет fixed profile через private bus и literal Node argv',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');
 let captured:Record<string,string|undefined>|undefined;
 const calls:{command:string;args:readonly string[]}[]=[];
 const code=await runLinuxAccessibilityProfile('lifecycle',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot:test.info().outputPath('accessibility-launch'),env:{DISPLAY:':121',PATH:process.env.PATH,CHARTS_TSX_IMPORT:'file:///runner/node_modules/tsx/dist/loader.mjs'},processes:async()=>[],terminate:async()=>{throw Error('no resource expected');},execute:async(command,args,options)=>{
  calls.push({command,args});captured=options?.env;
  return runSubprocess(process.execPath,['-e',"process.stdout.write('stub-output');process.stderr.write('stub-error');"],{maxOutputBytes:1024});
 }});
 expect(code).toBe(0);expect(calls[0]!.command).toBe('dbus-run-session');expect(calls[0]!.args.slice(0,4)).toEqual(['--',process.execPath,'--import','file:///runner/node_modules/tsx/dist/loader.mjs']);expect(calls[0]!.args.at(-1)).toMatch(/qualify-r7-linux-host\.ts$/);expect(captured?.QT_LINUX_ACCESSIBILITY_ALWAYS_ON).toBe('1');expect(captured?.XDG_RUNTIME_DIR).toContain('slider-linux-accessibility-');
});

async function latestScope(directory:string){const files=(await readdir(directory)).filter(file=>file.startsWith('scope-'));expect(files).toHaveLength(1);return JSON.parse(await readFile(path.join(directory,files[0]!),'utf8')) as {runtimeDir:string;runtimeRemoved:boolean;serviceCleanup:boolean;status:string;child:{code:number};stopped:{pid:number}[]};}
async function discardFakeRuntime(directory:string){if(path.dirname(directory)!==os.tmpdir()||!path.basename(directory).startsWith('slider-linux-accessibility-'))throw Error('fake runtime cleanup guard');await rm(directory,{recursive:true,force:true});}

test('Linux launcher fixed types сохраняет nonzero, isolated env и отсутствие native-tree timeout',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');
 const original={DISPLAY:':121',AT_SPI_BUS_ADDRESS:'foreign-a11y',DBUS_SESSION_BUS_ADDRESS:'foreign-session',CHARTS_TSX_IMPORT:'file:///runner/tsx.mjs'};const before={...original};
 const code=await runLinuxAccessibilityProfile('types',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot:test.info().outputPath('nonzero'),env:original,processes:async()=>[],terminate:async()=>{},execute:async(_command,args,options)=>{
  expect(args.at(-1)).toMatch(/run-r7-linux-chart-types\.ts$/);expect(args).not.toContain('--inspect');expect(options?.timeoutMs).toBeUndefined();expect(options?.env?.AT_SPI_BUS_ADDRESS).toBeUndefined();expect(options?.env?.DBUS_SESSION_BUS_ADDRESS).toBeUndefined();
  return runSubprocess(process.execPath,['-e','process.exitCode=7'],{maxOutputBytes:1024});
 }});
 expect(code).toBe(7);expect(original).toEqual(before);
});

test('Linux launcher отказывает неизвестному profile/platform до child',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');let calls=0;
 const execute:typeof runSubprocess=async()=>{calls++;return child({});};
 await expect(runLinuxAccessibilityProfile('unknown' as 'types',{platform:'linux',uid:1000,execute})).rejects.toThrow('UNKNOWN_PROFILE');
 await expect(runLinuxAccessibilityProfile('types',{platform:'win32',uid:1000,execute})).rejects.toThrow('NON_ROOT_LINUX');
 expect(calls).toBe(0);
});

test('Linux launcher настоящий ENOENT и неполный child не дают PASS',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');
 const outputRoot=test.info().outputPath('spawn-error');
 await expect(runLinuxAccessibilityProfile('lifecycle',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot,processes:async()=>[],terminate:async()=>{},execute:async()=>runSubprocess(path.join(outputRoot,'missing-command'),[])})).rejects.toMatchObject({code:'ENOENT'});
 const report=await latestScope(outputRoot);expect(report.status).toBe('FAIL');expect(report.runtimeRemoved).toBe(true);
 for(const patch of [{truncated:true},{timedOut:true},{aborted:true},{signal:'SIGTERM' as const}]){
  const code=await runLinuxAccessibilityProfile('lifecycle',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot:test.info().outputPath('partial-'+Object.keys(patch)[0]),processes:async()=>[],terminate:async()=>{},execute:async()=>({...child({}),...patch})});expect(code).toBe(1);
 }
});

test('Linux launcher очищает только новые own private service identities',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');
 type Record=AccessibilityProcess;
 const foreign:Record={pid:88,uid:1000,executable:'/usr/bin/dbus-daemon',startTicks:'1',runtimeDir:'/foreign',display:':0',sessionBus:'unix:path=/foreign'};
 let records:Record[]=[foreign];const stopped:number[]=[];const outputRoot=test.info().outputPath('owned-service');
 const code=await runLinuxAccessibilityProfile('lifecycle',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot,env:{DISPLAY:':121'},processes:async()=>records,terminate:async record=>{stopped.push(record.pid);records=records.filter(value=>value.pid!==record.pid);},execute:async(_command,_args,options)=>{records.push({pid:99,uid:1000,executable:'/usr/bin/dbus-daemon',startTicks:'200',runtimeDir:options?.env?.XDG_RUNTIME_DIR,display:':121',sessionBus:'unix:path=/private'});return child({});}});
 expect(code).toBe(0);expect(stopped).toEqual([99]);expect(records).toEqual([foreign]);expect(await latestScope(outputRoot)).toMatchObject({status:'PASS',runtimeRemoved:true,serviceCleanup:true,stopped:[{pid:99}]});
});

test('Linux launcher PID reuse не сигналит чужой service и сохраняет quarantine runtime',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');
 type Record=AccessibilityProcess;
 let reads=0,record:Record|undefined,signals=0;const outputRoot=test.info().outputPath('pid-reuse');
 await expect(runLinuxAccessibilityProfile('lifecycle',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot,env:{DISPLAY:':121'},processes:async()=>{reads++;return record?[{...record,startTicks:reads===2?'200':'201'}]:[];},terminate:async()=>{signals++;},execute:async(_command,_args,options)=>{record={pid:99,uid:1000,executable:'/usr/bin/dbus-daemon',startTicks:'200',runtimeDir:options?.env?.XDG_RUNTIME_DIR,display:':121',sessionBus:'unix:path=/private'};return child({});}})).rejects.toThrow('IDENTITY_CHANGED');
 expect(signals).toBe(0);const report=await latestScope(outputRoot);expect(report.runtimeRemoved).toBe(false);expect(report.status).toBe('FAIL');await discardFakeRuntime(report.runtimeDir);
});

test('Linux launcher сохраняет обе ошибки child spawn и own service cleanup',async()=>{
 const {runLinuxAccessibilityProfile}=await import('../../scripts/linux/run-with-accessibility.js');
 type Record=AccessibilityProcess;
 const body=Error('controlled spawn failure'),cleanup=Error('controlled own cleanup failure');let record:Record|undefined;const outputRoot=test.info().outputPath('both-errors');
 try{await runLinuxAccessibilityProfile('lifecycle',{platform:'linux',uid:1000,parentStartTicks:'100',outputRoot,env:{DISPLAY:':121'},processes:async()=>record?[record]:[],terminate:async()=>{throw cleanup;},execute:async(_command,_args,options)=>{record={pid:99,uid:1000,executable:'/usr/bin/dbus-daemon',startTicks:'200',runtimeDir:options?.env?.XDG_RUNTIME_DIR,display:':121',sessionBus:'unix:path=/private'};throw body;}});throw Error('expected aggregate');}
 catch(error){expect(error).toBeInstanceOf(AggregateError);expect((error as AggregateError).errors).toEqual([body,cleanup]);}
 const report=await latestScope(outputRoot);expect(report.status).toBe('FAIL');await discardFakeRuntime(report.runtimeDir);
});

test('Linux service discovery не читает protected non-service и fail-closed на неизвестный own service',async()=>{
 const {readAccessibilityServices}=await import('../../scripts/linux/run-with-accessibility.js');
 const calls:number[]=[];const fields=Array(20).fill('0');fields[0]='S';fields[19]='200';
 const reader={list:async()=>['133','167'],uid:async()=>1000,comm:async(pid:number)=>pid===133?'node':'dbus-daemon',executable:async(pid:number)=>{calls.push(pid);if(pid===133)throw Object.assign(Error('protected unrelated process'),{code:'EACCES'});return'/usr/bin/dbus-daemon';},stat:async(pid:number)=>`${pid} (dbus-daemon) ${fields.join(' ')}`,environment:async()=>['XDG_RUNTIME_DIR=/tmp/own','DISPLAY=:121','DBUS_SESSION_BUS_ADDRESS=unix:path=/private'].join('\0')};
 expect(await readAccessibilityServices(1000,reader)).toEqual([{pid:167,uid:1000,executable:'/usr/bin/dbus-daemon',startTicks:'200',runtimeDir:'/tmp/own',display:':121',sessionBus:'unix:path=/private'}]);expect(calls).toEqual([167]);
 await expect(readAccessibilityServices(1000,{...reader,executable:async()=>{throw Object.assign(Error('service metadata denied'),{code:'EACCES'});}})).rejects.toMatchObject({code:'EACCES'});
});
