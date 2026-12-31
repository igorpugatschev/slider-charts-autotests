import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runSubprocess} from '../../src/config/async-subprocess.js';
import type {SubprocessResult} from '../../src/config/async-subprocess.js';
import {createWindowsNativeHostUi,handleOwnedR7RegistrationNotice} from '../../src/desktop-office/windows-native-host-ui.js';
import type {OwnedHostIdentity} from '../../src/desktop-office/owned-windows-host.js';
if(process.platform!=='win32')throw Error('TOOL_UNSUPPORTED: Windows close control');
if(process.argv[3]!=='--allow-native'||process.argv.length!==4)throw Error('Использование: tsx scripts/windows/qualify-owned-close-control.ts output --allow-native');
const output=path.resolve(process.argv[2]!);
await mkdir(output,{recursive:true});
const fixture=fileURLToPath(new URL('./owned-close-control.ps1',import.meta.url));
async function waitIdentity(root:string):Promise<OwnedHostIdentity>{
 const deadline=Date.now()+5000;
 while(true){try{return JSON.parse(await readFile(path.join(root,'identity.json'),'utf8')) as OwnedHostIdentity;}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 if(Date.now()>=deadline)throw Error('control fixture identity missing');await new Promise(resolve=>setTimeout(resolve,50));}
}
function childPassed(child:SubprocessResult|undefined):boolean {
 return !!child&&child.code===0&&!child.signal&&!child.timedOut&&!child.aborted&&!child.truncated;
}
interface ModalProof {noticeNoMatch:boolean;strictAssertRejected:boolean;strictCloseRejected:boolean}
async function rejectsUnknownModal(action:()=>Promise<void>):Promise<boolean>{
 try{await action();return false;}
 catch(error){if(!String(error).includes('own окно заблокировано неизвестным модальным диалогом'))throw error;return true;}
}
async function exerciseControl(mode:string,identity:OwnedHostIdentity,runRoot:string):Promise<ModalProof|undefined>{
 const ui=createWindowsNativeHostUi();
 if(mode!=='unknown-modal'){await ui.assertDocument(identity);await ui.requestClose(identity);return;}
 await handleOwnedR7RegistrationNotice(identity);
 const events=(await readFile(path.join(runRoot,'native-ui-events.ndjson'),'utf8')).trim().split(/\r?\n/).map(line=>JSON.parse(line) as {operation:string;noticeStatus?:string;unhandledModals?:unknown[]});
 const noticeNoMatch=events.some(event=>event.operation==='notice'&&event.noticeStatus==='NO_MATCH'&&Array.isArray(event.unhandledModals)&&event.unhandledModals.length>0);
 const strictAssertRejected=await rejectsUnknownModal(()=>ui.assertDocument(identity));
 const strictCloseRejected=await rejectsUnknownModal(()=>ui.requestClose(identity));
 return {noticeNoMatch,strictAssertRejected,strictCloseRejected};
}
function fixtureBehavior(mode:string,proof:Record<string,unknown>|undefined,modal:ModalProof|undefined):boolean{
 if(proof?.auxClosedBeforeExit!==false)return false;
 if(mode!=='unknown-modal')return proof.closeRequested===true;
 return proof.closeRequested===false&&!!modal&&modal.noticeNoMatch&&modal.strictAssertRejected&&modal.strictCloseRejected;
}
async function qualify(mode:string):Promise<Record<string,unknown>>{
 const runRoot=path.join(output,mode+'-'+randomUUID());await mkdir(runRoot);
 // Handler ставится сразу: даже spawn rejection не становится потерянным Promise.
 const running=runSubprocess('pwsh',['-NoProfile','-STA','-File',fixture,'-RunRoot',runRoot,'-Mode',mode],{timeoutMs:20_000})
  .then(value=>({status:'fulfilled' as const,value}),reason=>({status:'rejected' as const,reason:reason as unknown}));
 const errors:string[]=[];let child:SubprocessResult|undefined,proof:Record<string,unknown>|undefined,modal:ModalProof|undefined;
 try{const identity=await waitIdentity(runRoot);modal=await exerciseControl(mode,identity,runRoot);}
 catch(error){errors.push(String(error));}
 finally{const outcome=await running;if(outcome.status==='fulfilled')child=outcome.value;else errors.push(String(outcome.reason));}
 try{proof=JSON.parse(await readFile(path.join(runRoot,'fixture-result.json'),'utf8')) as Record<string,unknown>;}
 catch(error){errors.push(String(error));}
 const passed=errors.length===0&&childPassed(child)&&fixtureBehavior(mode,proof,modal);
 return {mode,runRoot,errors,childCode:child?.code??null,status:passed?'PASS':'FAIL',proof,...modal};
}
const modes=['delayed-exit','extra-window','unknown-modal'];
const settled=await Promise.allSettled(modes.map(qualify));
const results=settled.map((entry,index)=>entry.status==='fulfilled'?entry.value:{mode:modes[index],status:'FAIL',error:String(entry.reason)});
await writeFile(path.join(output,'close-control.json'),JSON.stringify({scope:'SYNTHETIC_OWNED_WINFORMS; not Office release',results},null,2));
console.log(JSON.stringify(results,null,2));process.exitCode=results.every(result=>result.status==='PASS')?0:1;
