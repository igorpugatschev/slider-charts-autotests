import {createHash} from 'node:crypto';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

// INTEGRATION: actual Gantt menus/getContext, synthetic selection.
// Only generic CDP transport reused; no R7 host, bridge mock, native Save or launch.
const ctx=`const e=window.__msGanttEditor;if(!e?.chartEditor?.getChartController)throw Error('TEST_PRECONDITION: actual facade absent');const c=e.chartEditor.getChartController(),data=c.currentChartData;`;
let cleanupBroken=false;

test('MS Gantt:28304/28486/defaults, actual menu integration',async()=>{
 test.skip(process.env.MS_OFFICE_GANTT_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Нужна собственная isolated Gantt и явный opt-in');
 test.skip(cleanupBroken,'Предыдущая очистка не подтверждена');test.setTimeout(120000);
 const endpoint=process.env.MS_OFFICE_CDP_ENDPOINT,expectedPath=process.env.MS_OFFICE_INSTALLED_EDITOR_PATH,ownedHash=process.env.MS_OFFICE_OWNED_MODEL_SHA256?.toLowerCase();
 if(!endpoint||!expectedPath||!ownedHash||!/^[a-f0-9]{64}$/.test(ownedHash))throw Error('TEST_PRECONDITION: endpoint, exact installed editor path и owned model SHA256 обязательны');
 const url=new URL(endpoint);
 if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP endpoint');
 if(!path.win32.isAbsolute(expectedPath)||!/ChartEditorWeb[\\/]editor\.html$/i.test(expectedPath))throw Error('TEST_PRECONDITION: installed editor path');
 const cleanupMarker=path.join(test.info().project.outputDir,`ms-gantt-${ownedHash}.cleanup-failed`);
 try{await access(cleanupMarker);test.skip(true,'CLEANUP_FAIL marker требует проверки оператором');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 const targets=await(await fetch(new URL('json/list',url),{signal:AbortSignal.timeout(10000)})).json() as {url:string;webSocketDebuggerUrl:string;id:string}[];
 const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));
 if(editors.length!==1)throw Error('TEST_PRECONDITION: нужен ровно один actual editor target');
 const target=editors[0]!;
 if(!target.url.startsWith('file:')||canonical(fileURLToPath(target.url))!==canonical(expectedPath))throw Error('TEST_PRECONDITION: target path mismatch');
 const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000),out=test.info().outputPath('ms-gantt');await mkdir(out,{recursive:true});
 const evidence:Record<string,unknown>={scope:'INTEGRATION actual Gantt menu; synthetic selection; не native/E2E',target:target.id,url:target.url,ownedHash,status:'NOT_RUN',basis:'28304/28486/GANTT-001; no native E2E claim'};
 let original:string|undefined,mutated=false,bound=false;
 try{
  await bindActualFacade(cdp);bound=true;
  const ready=await cdp.evaluate<{model:string;chartType:string;links:number;dependencies:number;restore:string;rows:number;busy:unknown[];selected:number}>(`(()=>{${ctx}const busy=[...document.querySelectorAll('[contenteditable="true"],.label_input[contenteditable],dialog[open],#btBreakExternalRangeSelection,#btApplyRangeMerge')].filter(n=>{const r=n.getBoundingClientRect();if(!r.width||!r.height||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight)return false;for(let p=n;p;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;}return true;}).map(n=>({id:n.id,tag:n.tagName}));return{model:e.getSerializedData(),chartType:data.chartType,links:e.getDataLinks().length,dependencies:e.getDependencies().length,restore:typeof data.restore,rows:data.rows?.length||0,busy,selected:c.ganttController?.selectionManager?.selection?.items?.length??-1};})()`);
  evidence.ready=ready;
  if(ready.chartType!=='gantt'||ready.links!==0||ready.dependencies!==0||ready.restore!=='function'||ready.rows<1||ready.busy.length||ready.selected!==0)throw Error('TEST_PRECONDITION: own unlinked Gantt, actual restore, rows, no edit/selection required');
  if(createHash('sha256').update(ready.model).digest('hex')!==ownedHash)throw Error('TEST_PRECONDITION: own model hash mismatch');
  original=ready.model;await writeFile(path.join(out,'original-model.json'),original);
  mutated=true;
  evidence.fixture=await cdp.evaluate(`(()=>{${ctx}const from=data.dateRange.from,to=data.dateRange.to;if(!Number.isFinite(from)||!Number.isFinite(to)||to-from<10*86400000)throw Error('TEST_PRECONDITION: finite visible date range >=10 days');for(const t of [...data.tasks])c.removeTask(t.id);for(const m of [...data.milestones])c.removeMilestone(m.id);c.setDefaults('task',{dateLabel:{enabled:true,format:'yyyy',displayMode:'start',position:'bottom'}});c.setDefaults('milestone',{dateVisible:true,dateFormat:'yyyy'});const day=86400000,span=to-from;for(let i=0;i<3;i++){const f=from+span*(.15+.2*i);c.addTask({id:'qa-ms-task-'+i,rowId:data.rows[i%data.rows.length].id,from:f,to:f+day,label:'Task'+i,dateLabel:{enabled:true,format:'yyyy',displayMode:'start',position:'bottom'}});}for(let i=0;i<2;i++)c.addMilestone({id:'qa-ms-milestone-'+i,rowId:data.rows[i%data.rows.length].id,date:from+span*(.25+.3*i),label:'Milestone'+i,dateVisible:true,dateFormat:'yyyy',showLine:false,marker:{color:{type:'solid',colors:[{value:'#3264c8',alpha:100}]}}});return{from,to,seam:'public CRUD fixture before baseline'};})()`);
  await settle(cdp);const baseline=await state(cdp);evidence.baseline=baseline;
  if(baseline.milestones.length!==2||baseline.tasks.length!==3||baseline.milestones.some(m=>!m.visible||!m.text)||baseline.tasks.some(t=>!t.text))throw Error('TEST_PRECONDITION: actual visible2 milestones/3 date labels required');
  // 28304 marker actual option handler; no copied visibility implementation.
  await markerToggle(cdp,'qa-ms-milestone-0');await settle(cdp);let observed=await state(cdp);
  expect.soft(observed.milestones[0]?.text).toBeNull();expect.soft(observed.milestones[0]?.date).toBe(baseline.milestones[0]?.date);expect.soft(observed.milestones[1]).toEqual(baseline.milestones[1]);
  await markerToggle(cdp,'qa-ms-milestone-0');await settle(cdp);observed=await state(cdp);expect.soft(observed.milestones).toEqual(baseline.milestones);
  await cdp.evaluate(`(()=>{${ctx}${menuFind('sg-milestone-date')}const node=document.querySelector('[data-milestone-id="qa-ms-milestone-0"] .sg-milestone-date');if(!node)throw Error('TEST_PRECONDITION: actual milestone date absent');const context=menu.getContext({chartController:c},new MouseEvent('click'),node);if(typeof context.hideDate!=='function')throw Error('TEST_PRECONDITION: actual hideDate absent');context.hideDate();})()`);
  await settle(cdp);observed=await state(cdp);expect.soft(observed.milestones[0]?.text).toBeNull();expect.soft(observed.milestones[1]).toEqual(baseline.milestones[1]);evidence.hiddenByText=observed;expect.soft(observed.tasks).toEqual(baseline.tasks);
  // GANTT-001: actual color setter updates defaults; FIRST newly created milestone inherits.
  await cdp.evaluate(`(()=>{${ctx}${menuFind('sg-milestone-mark')}const node=document.querySelector('[data-milestone-id="qa-ms-milestone-0"].sg-milestone-mark');if(!node)throw Error('TEST_PRECONDITION: actual milestone marker absent');const context=menu.getContext({chartController:c},new MouseEvent('click'),node);if(typeof context.setColorFillProp!=='function')throw Error('TEST_PRECONDITION: actual marker color setter absent');context.setColorFillProp('colors',[{value:'#ff7d31',alpha:100}],undefined);const old=c.getMilestone('qa-ms-milestone-0').model;c.addMilestone({id:'qa-ms-first-inherited',rowId:old.resourceId,date:old.date+86400000,label:'Inherited',showLine:false});})()`);
  await settle(cdp);const inherited=await state(cdp);evidence.inherited=inherited;
  const m0=inherited.milestones.find(m=>m.id==='qa-ms-milestone-0')!,fresh=inherited.milestones.find(m=>m.id==='qa-ms-first-inherited')!;
  expect.soft(fresh.visible).toBe(false);expect.soft(fresh.marker).toEqual(m0.marker);expect.soft(fresh.markerCss).toBe('rgb(255, 125, 49)');expect.soft(m0.markerCss).toBe('rgb(255, 125, 49)');expect.soft(fresh.marker).not.toEqual(baseline.milestones[1]!.marker);expect.soft(inherited.milestones.find(m=>m.id==='qa-ms-milestone-1')).toEqual(baseline.milestones[1]);
  // 28486: actual getContext captures synthetic selection; native Ctrl hit-testing not claimed.
  const taskObservations=[];
  for(const ids of [[],['qa-ms-task-0'],['qa-ms-task-0','qa-ms-task-2']]){
   const selected=ids.length?ids:['qa-ms-task-0'];
   await taskAction(cdp,ids,'format');await settle(cdp);const s=await state(cdp);taskObservations.push({ids,actualEffective:selected,state:s});expect.soft(s.tasks.find(t=>t.id==='qa-ms-task-1')).toEqual(baseline.tasks.find(t=>t.id==='qa-ms-task-1'));
   for(const task of s.tasks){expect.soft({from:task.from,to:task.to}).toEqual({from:baseline.tasks.find(t=>t.id===task.id)!.from,to:baseline.tasks.find(t=>t.id===task.id)!.to});if(selected.includes(task.id))expect.soft(task.text).toBe(localDate(task.from));}
  }
  const beforeHide=await state(cdp);await taskAction(cdp,['qa-ms-task-0','qa-ms-task-2'],'hide');await settle(cdp);const hidden=await state(cdp);
  expect.soft(hidden.tasks.find(t=>t.id==='qa-ms-task-0')?.text).toBeNull();expect.soft(hidden.tasks.find(t=>t.id==='qa-ms-task-2')?.text).toBeNull();expect.soft(hidden.tasks.find(t=>t.id==='qa-ms-task-1')).toEqual(beforeHide.tasks.find(t=>t.id==='qa-ms-task-1'));
  evidence.taskCases=taskObservations;evidence.taskHidden=hidden;
  await taskAction(cdp,['qa-ms-task-0','qa-ms-task-1','qa-ms-task-2'],'hide');await settle(cdp);const allHidden=await state(cdp);expect.soft(allHidden.tasks.every(t=>t.text===null)).toBe(true);
  for(const id of ['qa-ms-task-0','qa-ms-task-1','qa-ms-task-2'])await taskToggle(cdp,id);await settle(cdp);const allShown=await state(cdp);expect.soft(allShown.tasks.every(t=>!!t.text)).toBe(true);evidence.allHidden=allHidden;evidence.allShown=allShown;
  for(const t of allShown.tasks){const old=baseline.tasks.find(x=>x.id===t.id)!;expect.soft({from:t.from,to:t.to}).toEqual({from:old.from,to:old.to});}
  // Zero-action actual context construction/no-op has no native Escape claim.
  const noopBefore=await cdp.evaluate<string>(`__msGanttEditor.getSerializedData()`);await markerRead(cdp,'qa-ms-milestone-1');expect.soft(stable(JSON.parse(await cdp.evaluate<string>(`__msGanttEditor.getSerializedData()`)))).toBe(stable(JSON.parse(noopBefore)));
  await shot(cdp,out,'gantt');evidence.status=test.info().errors.length?'FAIL_GANTT':'PASS';
 }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'INCONCLUSIVE';evidence.error=String(error);throw error;}
 finally{
  let cleanupError:unknown;
  try{if(mutated&&original){await cdp.evaluate(`(async()=>{${ctx}c.contextMenuController.close();c.ganttController.selectionManager.clear();data.restore(JSON.parse(${JSON.stringify(original)}),true);await c.update();})()`);await settle(cdp);const after=await cdp.evaluate<string>(`__msGanttEditor.getSerializedData()`);evidence.restored=stable(JSON.parse(after))===stable(JSON.parse(original));if(!evidence.restored)cleanupError='CLEANUP_FAIL: actual Gantt snapshot mismatch';}}catch(error){cleanupError=String(error);}
  try{if(cleanupError){cleanupBroken=true;evidence.cleanupError=String(cleanupError);await writeFile(cleanupMarker,String(cleanupError));}expect.soft(cleanupError,'CLEANUP_FAIL').toBeUndefined();await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));}finally{try{if(bound)await cdp.evaluate(`delete window.__msGanttEditor`);await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-gantt'});}finally{await cdp.close();}}
 }
});
type State={milestones:{id:string;date:number;visible:boolean;marker:unknown;markerCss:string|null;text:string|null}[];tasks:{id:string;from:number;to:number;text:string|null;label:unknown}[]};
function menuFind(parameter:string){return `const matches=c.contextMenuController.menus.filter(m=>[].concat(m.targetElementFilter||[]).some(f=>f.type==='class'&&f.parameter===${JSON.stringify(parameter)}));if(matches.length!==1||matches[0].chartController!==c)throw Error('TEST_PRECONDITION: unique actual Gantt menu required');const menu=matches[0];`;}
async function markerToggle(cdp:CdpClient,id:string){await cdp.evaluate(`(()=>{${ctx}${menuFind('sg-milestone-mark')}const node=document.querySelector('[data-milestone-id='+JSON.stringify(${JSON.stringify(id)})+'].sg-milestone-mark');if(!node)throw Error('TEST_PRECONDITION: milestone marker absent');const context=menu.getContext({chartController:c},new MouseEvent('click'),node),options=menu.options.click.filter(o=>o.type==='button'&&o.keepAfterAction===true&&typeof o.name==='function');if(options.length!==1)throw Error('TEST_PRECONDITION: actual marker date toggle ambiguous');options[0].action(context,()=>{});})()`);}
async function markerRead(cdp:CdpClient,id:string){await cdp.evaluate(`(()=>{${ctx}${menuFind('sg-milestone-mark')}const node=document.querySelector('[data-milestone-id='+JSON.stringify(${JSON.stringify(id)})+'].sg-milestone-mark');if(!node)throw Error('TEST_PRECONDITION: milestone marker absent');menu.getContext({chartController:c},new MouseEvent('click'),node);})()`);}
async function taskAction(cdp:CdpClient,ids:string[],action:'format'|'hide'){await cdp.evaluate(`(()=>{${ctx}${menuFind('sg-date-label')}const manager=c.ganttController.selectionManager,previous=manager.selection;manager.selection={type:'taskDateLabel',items:${JSON.stringify(ids)}.map(id=>({id,type:'taskDateLabel'}))};let context;try{const node=document.querySelector('[data-task-id] .sg-date-label');if(!node)throw Error('TEST_PRECONDITION: actual task date absent');context=menu.getContext({chartController:c},new MouseEvent('click'),node);}finally{manager.selection=previous;}if(!context||typeof context.setLabelFormat!=='function'||typeof context.offDateLabelVisibility!=='function')throw Error('TEST_PRECONDITION: actual task date context absent');if(${JSON.stringify(action)}==='format')context.setLabelFormat('yyyy-MM-dd');else context.offDateLabelVisibility();})()`);}
async function state(cdp:CdpClient):Promise<State>{return cdp.evaluate(`(()=>{${ctx}return{milestones:data.milestones.map(m=>({id:m.id,date:m.date,visible:m.dateVisible!==false,marker:m.marker,markerCss:(()=>{const node=document.querySelector('[data-milestone-id='+JSON.stringify(m.id)+'].sg-milestone-mark > div');return node?getComputedStyle(node).borderBottomColor:null;})(),text:document.querySelector('[data-milestone-id='+JSON.stringify(m.id)+'] .sg-milestone-date')?.textContent??null})),tasks:data.tasks.map(t=>({id:t.id,from:t.from,to:t.to,label:t.label,text:document.querySelector('[data-task-id='+JSON.stringify(t.id)+'] .sg-date-label')?.textContent??null}))};})()`);}
async function settle(cdp:CdpClient){await cdp.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`);}

async function bindActualFacade(cdp:CdpClient){
 const prototype=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-gantt'});
 if(!prototype.result.objectId)throw Error('TEST_PRECONDITION: actual SliderChartEditor prototype отсутствует');
 const objects=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId,objectGroup:'ms-gantt'});
 const binding=await cdp.call<{result:{value?:number};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`function(){if(this.length!==1)throw Error('TEST_PRECONDITION: expected one actual MS facade');if(window.__msGanttEditor)throw Error('TEST_PRECONDITION: occupied integration binding');window.__msGanttEditor=this[0];return this.length;}`,returnByValue:true});
 if(binding.exceptionDetails||binding.result.value!==1)throw Error('TEST_PRECONDITION: unique actual facade binding не подтверждён');
}
function canonical(p:string){return path.win32.normalize(p).toLowerCase();}
function stable(v:unknown):string{return JSON.stringify(sort(v));}
function sort(v:unknown):unknown{if(Array.isArray(v))return v.map(sort);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort((v as Record<string,unknown>)[k])]));return v;}
async function shot(cdp:CdpClient,out:string,stage:string){const image=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,stage+'.png'),Buffer.from(image.data,'base64'));}

function localDate(value:number){const d=new Date(value);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
async function taskToggle(cdp:CdpClient,id:string){await cdp.evaluate(`(()=>{${ctx}const matches=c.contextMenuController.menus.filter(m=>[].concat(m.targetElementFilter||[]).some(f=>f.type==='selection'&&f.parameter==='task'));if(matches.length!==1)throw Error('TEST_PRECONDITION: actual task menu absent');const menu=matches[0],node=document.querySelector('[data-task-id='+JSON.stringify(${JSON.stringify(id)})+']'),manager=c.ganttController.selectionManager,previous=manager.selection;let context;try{manager.selection={type:'task',items:[{id:${JSON.stringify(id)},type:'task',node}]};context=menu.getContext({chartController:c},new MouseEvent('click'),node);}finally{manager.selection=previous;}const options=menu.options.contextmenu.filter(o=>o.type==='button'&&typeof o.name==='function');if(options.length!==1)throw Error('TEST_PRECONDITION: actual date show/hide ambiguous');options[0].action(context,()=>{});})()`);}
