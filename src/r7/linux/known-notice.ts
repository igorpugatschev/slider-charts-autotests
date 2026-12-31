import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {runSubprocess} from '../../config/async-subprocess.js';

const text=z.string().min(1).refine(value=>!value.includes('\0'));
const identitySchema=z.object({pid:z.number().int().positive().safe(),executable:text.refine(value=>path.posix.isAbsolute(value)),startTicks:z.string().regex(/^[1-9]\d*$/),display:z.string().regex(/^:\d+(?:\.\d+)?$/)}).strict();
export type LinuxNoticeIdentity=z.infer<typeof identitySchema>;
const processSchema=identitySchema.extend({parentPid:z.number().int().nonnegative().safe()});
const buttonSchema=z.object({id:text,pid:z.number().int().positive().safe(),role:text,name:text,enabled:z.boolean(),sensitive:z.boolean(),showing:z.boolean(),actions:z.array(text)}).strict();
const dialogSchema=z.object({id:text,pid:z.number().int().positive().safe(),role:text,modal:z.boolean(),showing:z.boolean(),title:z.string(),message:z.string(),buttons:z.array(buttonSchema)}).strict();
const snapshotSchema=z.object({schemaVersion:z.literal(1),identity:identitySchema,treeRead:z.boolean(),processes:z.array(processSchema).max(128),dialogs:z.array(dialogSchema).max(64)}).strict();
type Snapshot=z.infer<typeof snapshotSchema>;
const ruleSchema=z.object({id:text,platforms:z.array(text),title:text,message:text,button:text,action:z.literal('acknowledge-and-continue'),comparison:z.literal('trim-and-collapse-whitespace; case-sensitive'),basis:z.string().optional()}).strict();
const policySchema=z.object({version:z.literal(1),notices:z.array(ruleSchema)}).strict();
type NoticeGap={status:'TESTABILITY_GAP';reason:string;actionOutcomeUnknown?:boolean};
type Match={status:'MATCHED';dialogId:string;buttonId:string}|{status:'NOT_OBSERVED'}|NoticeGap;
const normalize=(value:string)=>value.trim().replace(/\s+/g,' ');
const gap=(reason:string,unknown=false):NoticeGap=>({status:'TESTABILITY_GAP',reason,...(unknown?{actionOutcomeUnknown:true}:{})});
function sameIdentity(actual:LinuxNoticeIdentity,expected:LinuxNoticeIdentity):boolean {
 return actual.pid===expected.pid&&actual.executable===expected.executable&&actual.startTicks===expected.startTicks&&actual.display===expected.display;
}
function ownsPid(pid:number,snapshot:Snapshot,identity:LinuxNoticeIdentity):boolean {
 const processes=new Map(snapshot.processes.map(item=>[item.pid,item]));
 if(processes.size!==snapshot.processes.length)return false;
 const main=processes.get(identity.pid);if(!main||!sameIdentity(main,identity))return false;
 const seen=new Set<number>(),directory=path.posix.dirname(identity.executable)+'/';
 while(pid!==identity.pid){
  const current=processes.get(pid);if(!current||seen.has(pid))return false;seen.add(pid);
  if(current.display!==identity.display||!current.executable.startsWith(directory)||BigInt(current.startTicks)<BigInt(identity.startTicks))return false;
  pid=current.parentPid;
 }
 return true;
}
function matchButton(dialog:Snapshot['dialogs'][number],rule:z.infer<typeof ruleSchema>):Match {
 const button=dialog.buttons[0]!;
 if(button.pid!==dialog.pid||button.role!=='push button'||normalize(button.name)!==normalize(rule.button)||!button.enabled||!button.sensitive||!button.showing)return gap('BUTTON_OWNERSHIP_OR_STATE');
 if(button.actions.length!==1||!['click','press','activate'].includes(button.actions[0]!.toLowerCase()))return gap('BUTTON_ACTION_UNKNOWN');
 return {status:'MATCHED',dialogId:dialog.id,buttonId:button.id};
}
function matchDialog(snapshot:Snapshot,identity:LinuxNoticeIdentity,rule:z.infer<typeof ruleSchema>):Match {
 if(snapshot.dialogs.length===0)return {status:'NOT_OBSERVED'};
 if(snapshot.dialogs.length!==1)return gap('AMBIGUOUS_DIALOGS');
 const dialog=snapshot.dialogs[0]!;
 if(!ownsPid(dialog.pid,snapshot,identity)||!['dialog','alert'].includes(dialog.role)||!dialog.modal||!dialog.showing)return gap('DIALOG_OWNERSHIP_OR_STATE');
 if(normalize(dialog.title)!==normalize(rule.title)||normalize(dialog.message)!==normalize(rule.message)||dialog.buttons.length!==1)return gap('UNKNOWN_DIALOG_OR_BUTTONS');
 return matchButton(dialog,rule);
}
/** Данные — snapshot ОС; текст/кнопка берутся только из общего contract JSON. */
export function matchLinuxKnownNotice(raw:unknown,expected:LinuxNoticeIdentity,policy:unknown):Match {
 const input=identitySchema.safeParse(expected),snapshot=snapshotSchema.safeParse(raw),contract=policySchema.safeParse(policy);
 if(!input.success||!snapshot.success||!contract.success)return gap('INVALID_IDENTITY_SNAPSHOT_OR_POLICY');
 if(!sameIdentity(snapshot.data.identity,input.data)||!snapshot.data.treeRead||!ownsPid(input.data.pid,snapshot.data,input.data))return gap('IDENTITY_OR_TREE_UNKNOWN');
 const rules=contract.data.notices.filter(item=>item.id==='R7_REGISTRATION_WARNING'&&item.platforms.includes('linux'));
 if(rules.length!==1)return gap('POLICY_MISSING_OR_AMBIGUOUS');
 return matchDialog(snapshot.data,input.data,rules[0]!);
}
function verifyAcknowledgement(data:Record<string,unknown>,identity:LinuxNoticeIdentity,policy:unknown,mode:string,first:Match):Match|{status:'ACKNOWLEDGED';actionCount:1} {
 const verified=matchLinuxKnownNotice(data.verifiedSnapshot,identity,policy),after=matchLinuxKnownNotice(data.afterSnapshot,identity,policy);
 if(mode!=='acknowledge'||data.actionCount!==1||first.status!=='MATCHED'||verified.status!=='MATCHED'||after.status!=='NOT_OBSERVED')return gap('ACTION_PROOF_MISSING',true);
 if(first.dialogId!==verified.dialogId||first.buttonId!==verified.buttonId)return gap('ACTION_TARGET_CHANGED',true);
 return {status:'ACKNOWLEDGED',actionCount:1};
}
function verifyReceipt(raw:unknown,identity:LinuxNoticeIdentity,policy:unknown,mode:string):Match|{status:'ACKNOWLEDGED';actionCount:1} {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return gap('INVALID_HELPER_RECEIPT',mode==='acknowledge');
 const data=raw as Record<string,unknown>;if(data.schemaVersion!==1)return gap('INVALID_HELPER_RECEIPT',mode==='acknowledge');
 if(data.status==='TESTABILITY_GAP')return gap(String(data.reason??'NATIVE_TREE_UNAVAILABLE'),mode==='acknowledge'&&data.actionCount!==0);
 const first=matchLinuxKnownNotice(data.snapshot,identity,policy);
 if(data.status==='ACKNOWLEDGED')return verifyAcknowledgement(data,identity,policy,mode,first);
 return data.actionCount===0&&data.status===first.status?first:gap('HELPER_VERDICT_MISMATCH',mode==='acknowledge');
}
/** Один helper-вызов; ошибку или неизвестный исход действия caller не повторяет автоматически. */
export async function handleKnownLinuxNotice(identity:LinuxNoticeIdentity,options:{mode:'snapshot'|'acknowledge';policyFile?:string;python?:string},execute:typeof runSubprocess=runSubprocess) {
 const valid=identitySchema.safeParse(identity);if(!valid.success)return gap('INVALID_IDENTITY');
 const policyFile=options.policyFile??fileURLToPath(new URL('../../../configs/known-ui-notices.json',import.meta.url));
 const policy:unknown=JSON.parse(await readFile(policyFile,'utf8'));
 const helper=fileURLToPath(new URL('../../../scripts/linux/known-r7-notice.py',import.meta.url));
 try{
  const result=await execute(options.python??'python3',[helper,'--mode',options.mode,'--policy',policyFile,'--identity-json',JSON.stringify(identity)],{env:{...process.env,DISPLAY:identity.display},timeoutMs:15_000,maxOutputBytes:256*1024});
  if(result.code!==0||result.signal||result.truncated||result.aborted||result.timedOut)return gap('HELPER_TRANSPORT_OR_ACTION_OUTCOME_UNKNOWN',options.mode==='acknowledge');
  return verifyReceipt(JSON.parse(result.stdout) as unknown,identity,policy,options.mode);
 }catch(error){return gap('HELPER_UNAVAILABLE: '+String(error),options.mode==='acknowledge');}
}

type OwnedNoticePhase={pid:number;processIdentity:string;phase:'startup'|'cleanup'};
export type LinuxNoticeEvent={phase:OwnedNoticePhase['phase'];pid:number;notice:Awaited<ReturnType<typeof handleKnownLinuxNotice>>;readiness?:{attempts:number;elapsedMs:number}};
function processNoticeIdentity(owned:OwnedNoticePhase,display:string):LinuxNoticeIdentity {
 try{
  const value:unknown=JSON.parse(owned.processIdentity);
  if(!Array.isArray(value)||value.length!==2)throw Error('Ожидается [executable,startTicks]');
  return identitySchema.parse({pid:owned.pid,executable:value[0],startTicks:value[1],display});
 }catch(error){throw Error('LINUX_NOTICE_PROCESS_IDENTITY_INVALID',{cause:error});}
}
interface NoticeReadinessClock {now():number;delay(milliseconds:number):Promise<void>}
function pendingOwnTree(notice:Awaited<ReturnType<typeof handleKnownLinuxNotice>>):boolean {
 return notice.status==='TESTABILITY_GAP'&&!notice.actionOutcomeUnknown&&['OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI','Gap: OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI'].includes(notice.reason);
}
async function readStartupNotice(identity:LinuxNoticeIdentity,phase:OwnedNoticePhase['phase'],handler:typeof handleKnownLinuxNotice,clock:NoticeReadinessClock){
 const started=clock.now(),deadline=started+3000;let attempts=0;
 while(true){
  const notice=await handler(identity,{mode:'acknowledge'});attempts++;
  const remaining=deadline-clock.now();
  if(phase!=='startup'||!pendingOwnTree(notice)||remaining<=0)return{notice,...(attempts>1?{readiness:{attempts,elapsedMs:clock.now()-started}}:{})};
  await clock.delay(Math.min(100,remaining));
 }
}
/** Общий lifecycle callback: retry только доказанного NO_ACTION ожидания own tree, до3секунд. */
export function createLinuxNoticeObserver(display:string,record:(event:LinuxNoticeEvent)=>void|Promise<void>,handler:typeof handleKnownLinuxNotice=handleKnownLinuxNotice,clock:NoticeReadinessClock={now:()=>performance.now(),delay:ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
 const uncertain=new Map<string,NoticeGap>();
 return async(owned:OwnedNoticePhase):Promise<void>=>{
  const identity=processNoticeIdentity(owned,display),key=JSON.stringify(identity);
  const prior=uncertain.get(key);
  const result=prior?{notice:prior}:await readStartupNotice(identity,owned.phase,handler,clock);
  if(result.notice.status==='TESTABILITY_GAP'&&result.notice.actionOutcomeUnknown)uncertain.set(key,result.notice);
  await record({phase:owned.phase,pid:owned.pid,...result});
 };
}
