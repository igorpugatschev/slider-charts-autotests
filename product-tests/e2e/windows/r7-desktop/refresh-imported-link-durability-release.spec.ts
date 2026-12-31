import { unzipArchive } from "../../../../src/ooxml/async-archive.js";
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';

import { expect, test } from '@playwright/test';
import { loadR7Options } from '../../../../src/config/r7-options.js';
import { CdpClient } from '../../../../src/r7/cdp/cdp-client.js';
import { SliderDiagramDriver } from '../../../../src/r7/slider/slider-diagram-driver.js';
import { XlsxPreviewDriver } from '../../../../src/r7/slider/xlsx-preview-driver.js';
import { R7Application, type R7Session } from '../../../../src/r7/windows/r7-application.js';
import { createBlankPresentation } from '../../../../src/presentation/blank-presentation.js';
const frameContext = `const visible=e=>{if(!e)return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;};const outers=[...document.querySelectorAll('iframe[name="frameEditor"]')].filter(visible);if(outers.length===0)throw Error('TEST_TRANSIENT_FRAME: host opening');if(outers.length!==1)throw Error('TESTABILITY_GAP: unique visible host frame');const outer=outers[0],host=outer.contentWindow,hostDoc=outer.contentDocument;if(!hostDoc||!host)throw Error('TEST_TRANSIENT_FRAME: host document loading');const frames=[...hostDoc.querySelectorAll('iframe[name="pluginFrameEditor"]')].filter(visible);if(frames.length>1)throw Error('TESTABILITY_GAP: unique visible plugin frame');const frame=frames[0],doc=frame?.contentDocument,win=frame?.contentWindow;`;
type Model = {chartType:string;datasets:Array<{values:unknown[];options:Record<string,unknown>}>;[key:string]:unknown};
async function sourceBook(file:string,numbers:(number|null)[]) {const b=new ExcelJS.Workbook(),s=b.addWorksheet('Data');s.addRow(['Ряд','Январь','Февраль','Март']);s.addRow(['Серия 1',...numbers]);await b.xlsx.writeFile(file);}
function values(model:Model){return model.datasets.map(d=>d.values).filter(row=>row.some(v=>v!==null&&v!==undefined));}
async function models(session:R7Session):Promise<Model[]>{return session.cdp.evaluate(`(()=>{${frameContext}const api=host?.Asc?.editor??host?.editor,logic=api?.WordControl?.m_oLogicDocument;
 const objects=logic?.Slides?logic.Slides.flatMap(s=>s.cSld.spTree):api?.wb?.getWorksheet?.()?.objectRender?.getDrawingObjects?.().map(o=>o.graphicObject)??[];
 return objects.filter(o=>o?.m_sData&&o?.isOleObject?.()).map(o=>JSON.parse(o.m_sData));})()`);}
async function nativePoint(session:R7Session,scope:'host'|'plugin',selector:string){
 let point:{x:number;y:number}|null=null;
 await expect.poll(async()=>{try{point=await session.cdp.evaluate(`(()=>{${frameContext}const d=${scope==='host'?'hostDoc':'doc'};if(!d||!d.body||d.readyState==='loading')return null;const e=${selector};if(!e)return null;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0||e.disabled)return null;
  const x=r.x+r.width/2,y=r.y+r.height/2,hit=d.elementFromPoint(x,y);if(!visible(e)||hit!==e&&!e.contains(hit))return null;
 const a=outer.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight;let hx=x,hy=y;
 if(${scope==='plugin'}){const b=frame.getBoundingClientRect();hx=b.x+(frame.clientLeft+x)*b.width/frame.offsetWidth;hy=b.y+(frame.clientTop+y)*b.height/frame.offsetHeight;if(hostDoc.elementFromPoint(hx,hy)!==frame)return null;}
 const q={x:a.x+(outer.clientLeft+hx)*sx,y:a.y+(outer.clientTop+hy)*sy};if(document.elementFromPoint(q.x,q.y)!==outer)return null;return q;})()`);return!!point;}catch(error){if(/TEST_TRANSIENT_FRAME:|Cannot find context with specified id|Execution context was destroyed/i.test(String(error))){point=null;return false;}throw error;}},{timeout:15000,message:`TESTABILITY_GAP: native ${scope} target ${selector}`}).toBe(true);
 return point!;
}
async function click(session:R7Session,scope:'host'|'plugin',selector:string){const p=await nativePoint(session,scope,selector);await session.cdp.dispatchMouseClick(p.x,p.y);}
async function saveEditor(session:R7Session,expectedValues?:number[]){
 const current=()=>session.cdp.evaluate<Model>(`(()=>{${frameContext}return JSON.parse(win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());})()`);
 // refreshDataLinks async: native click acknowledgement ещё не означает,
 // что данные источника применились. Ожидаем независимые числа fixture.
 if(expectedValues)await expect.poll(async()=>values(await current()),{timeout:20000,message:'Native editor refresh завершил применение ожидаемых данных внешнего источника перед Save'}).toEqual([expectedValues]);
 const before=await current();if(expectedValues)expect(values(before),'Save baseline соответствует независимому source expected').toEqual([expectedValues]);
 await click(session,'plugin',`[...d.querySelectorAll('button.wrapper')].find(e=>e.querySelector('svg path[d^="M4 4.8"]'))`);await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return!!frame;})()`)).toBe(false);await expect.poll(async()=>{const m=(await models(session))[0];return m?{chartType:m.chartType,datasets:m.datasets}:null;},{timeout:15000,message:'SDK commit завершён после закрытия plugin iframe'}).toEqual({chartType:before.chartType,datasets:before.datasets});
}
async function saveHost(session:R7Session,file:string){
 const sdk=await models(session);expect(sdk,'Ровно одна актуальная SDK OLE перед host Save').toHaveLength(1);const beforeMtime=(await stat(file)).mtimeMs;
 const alreadyCurrent=JSON.stringify(canonical(await diskModels(file)))===JSON.stringify(canonical(sdk));
 const logSave=async(action:string)=>session.cdp.evaluate(`(()=>{${frameContext}
  const api=host.Asc?.editor??host.editor,read=(o,k)=>{try{const value=o?.[k],result=typeof value==='function'?value.call(o):value;return ['boolean','number','string'].includes(typeof result)?{kind:typeof value,value:result}:{kind:typeof value,value:'UNKNOWN'};}catch(error){return{kind:'ERROR',value:String(error).slice(0,120)};}};
  const history=host.AscCommon?.History??api?.History,active=hostDoc.activeElement,descriptor=e=>{const r=e.getBoundingClientRect(),shown=visible(e),hit=r.width&&r.height?hostDoc.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;return{id:e.id,tag:e.tagName,className:String(e.className),title:e.getAttribute('title')??e.getAttribute('data-original-title'),text:e.textContent?.trim().slice(0,80),visible:shown,disabled:!!e.disabled||!!e.closest('.disabled,[aria-disabled="true"]'),hit:hit?{id:hit.id,tag:hit.tagName}:null,hitTarget:!!hit&&e.contains(hit),rect:{x:r.x,y:r.y,width:r.width,height:r.height}};};
  host.__qaDevNativeSaves??=[];host.__qaDevNativeSaves.push({action:${JSON.stringify(action)},beforeMtime:${beforeMtime},flags:Object.fromEntries(['isDocumentModified','asc_isDocumentModified','isDocumentCanSave','asc_isDocumentCanSave','canSave'].map(k=>[k,read(api,k)])),history:Object.fromEntries(['Have_Changes','Can_Undo','Index','SavedIndex','UserSavedIndex'].map(k=>[k,read(history,k)])),focus:{host:hostDoc.hasFocus(),outerActive:document.activeElement===outer,active:{id:active?.id,tag:active?.tagName},pluginOpen:!!frame},saveNodes:[...hostDoc.querySelectorAll('#slot-btn-dt-save .btn-save,#btn-save,#header-btn-save,#id-toolbar-btn-save,#fm-btn-save,button[title],button[data-original-title]')].filter(e=>/save|сохран/i.test(e.id+' '+e.getAttribute('title')+' '+e.getAttribute('data-original-title'))||e.closest('#slot-btn-dt-save')).map(descriptor),keys:host.__qaDevSaveKeys??[]});return true;})()`);
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return !frame;})()`),{timeout:15000,message:'TESTABILITY_GAP: editor/modal закрыт до host Save'}).toBe(true);
 await logSave('PRE_SAVE_READONLY_STATE');
 if(alreadyCurrent){await logSave('DISK_ALREADY_EXACT');return;}
 // Тот же публичный native Save seam, что уже проверен migration-size-release.
 const saveSelector=`[...d.querySelectorAll('#slot-btn-dt-save .btn-save,#btn-save,#header-btn-save,#id-toolbar-btn-save,button[title],button[data-original-title]')].find(e=>{const name=e.getAttribute('title')??e.getAttribute('data-original-title')??'';if(!e.matches('#slot-btn-dt-save .btn-save')&&!/^(btn-save|header-btn-save|id-toolbar-btn-save)$/.test(e.id)&&!/^сохранить$|^save$/i.test(name.trim()))return false;if(!visible(e)||e.disabled||e.closest('.disabled,[aria-disabled="true"]'))return false;const r=e.getBoundingClientRect();return e.contains(d.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})`;
 const available=await session.cdp.evaluate<boolean>(`(()=>{${frameContext}const d=hostDoc;return!!(${saveSelector});})()`);
 try {
  if(available){await logSave('NATIVE_BUTTON');await click(session,'host',saveSelector);}
  else {
   // File/Save локаторы ранее grounded в migration-size-release nativeFileSaveProbe.
   const fileSelector=`[...d.querySelectorAll('a,button,li,div')].find(e=>{if(!/^(Файл|File)$/.test(e.textContent.trim())||e.children.length>1||!visible(e))return false;const r=e.getBoundingClientRect();return e.contains(d.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})`;
   const hasFile=await session.cdp.evaluate(`(()=>{${frameContext}const d=hostDoc;return !!(${fileSelector});})()`);
   let fileSaved=false;
   if(hasFile){
    await click(session,'host',fileSelector);
    await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return visible(hostDoc.querySelector('#fm-btn-save'));})()`),{timeout:5000,message:'TESTABILITY_GAP: actual File Save видим после native File'}).toBe(true);
    await logSave('NATIVE_FILE_MENU_VISIBLE');
    const enabled=await session.cdp.evaluate(`(()=>{${frameContext}const e=hostDoc.querySelector('#fm-btn-save'),r=e.getBoundingClientRect();return !e.disabled&&!e.closest('.disabled,[aria-disabled="true"]')&&e.contains(hostDoc.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`);
    if(enabled){await click(session,'host',`d.querySelector('#fm-btn-save')`);fileSaved=true;await logSave('NATIVE_FILE_SAVE_CLICKED');}
    else{await logSave('NATIVE_FILE_SAVE_DISABLED_OR_BLOCKED');if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native Escape');for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});}
   }else await logSave('FILE_TAB_NOT_AVAILABLE');
   if(!fileSaved){
    await click(session,'host',`[...d.querySelectorAll('#id_viewer_overlay,#id_viewer,#ws-canvas-overlay,#ws-canvas,canvas')].find(e=>{if(!visible(e))return false;const r=e.getBoundingClientRect(),hit=d.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>200&&r.height>150&&e.contains(hit);})`);
    await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return hostDoc.hasFocus()&&document.activeElement===outer&&!frame;})()`),{timeout:5000,message:'TESTABILITY_GAP: actual host focus до CtrlS'}).toBe(true);
    if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CtrlS');
    // Только passive observation: не вызываем handlers/Save/dirty setters.
    await session.cdp.evaluate(`(()=>{${frameContext}host.__qaDevSaveKeys=[];const observe=e=>{if(e.code!=='KeyS'||!e.ctrlKey)return;const record={type:e.type,trusted:e.isTrusted,code:e.code,key:e.key,ctrl:e.ctrlKey,target:{id:e.target?.id,tag:e.target?.tagName},hostFocus:hostDoc.hasFocus(),defaultPrevented:e.defaultPrevented};host.__qaDevSaveKeys.push(record);host.queueMicrotask(()=>{record.defaultPrevented=e.defaultPrevented;});};for(const type of ['keydown','keyup'])hostDoc.addEventListener(type,observe,{capture:true,passive:true});host.__qaDevSaveKeyCleanup=()=>{for(const type of ['keydown','keyup'])hostDoc.removeEventListener(type,observe,true);delete host.__qaDevSaveKeyCleanup;};return true;})()`);
    await logSave('NATIVE_CTRL_S_FOCUSED');
    for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});
    await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return host.__qaDevSaveKeys.some(e=>e.type==='keydown'&&e.trusted&&e.ctrl&&e.hostFocus);})()`),{timeout:5000,message:'TESTABILITY_GAP: trusted CtrlS доставлен document host'}).toBe(true);
    await logSave('NATIVE_CTRL_S_HOST_DELIVERED');
   }
  }
  await logSave('POST_NATIVE_SAVE_STATE');
  await expect.poll(async()=>{try{const entries=(await unzipArchive(await readFile(file))),binaries=Object.entries(entries).filter(([name])=>/^(ppt|xl)\/embeddings\/.+\.bin$/.test(name));return{written:(await stat(file)).mtimeMs>beforeMtime,models:binaries.map(([,bytes])=>embeddedModel(bytes))};}catch{return null;}},{timeout:30000,message:'Native host Save записал новую полную SDK OLE model на диск'}).toEqual({written:true,models:sdk});
 }finally{try{await logSave('SAVE_FINAL_READONLY_STATE');}finally{await session.cdp.evaluate(`(()=>{${frameContext}host.__qaDevSaveKeyCleanup?.();return true;})()`);}}
}
function embeddedModel(bytes:Uint8Array):Model|undefined{
 const text=Buffer.from(bytes).toString('utf8');
 for(let start=text.indexOf('{');start>=0;start=text.indexOf('{',start+1)){
  let depth=0,quoted=false,escaped=false;
  for(let end=start;end<text.length;end++){
   const char=text[end];if(quoted){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
   if(char==='"')quoted=true;else if(char==='{')depth++;else if(char==='}'&&--depth===0){try{const model=JSON.parse(text.slice(start,end+1)) as Model;if(typeof model.chartType==='string'&&Array.isArray(model.datasets))return model;}catch{ /* Следующий JSON в OLE. */ }break;}
  }
 }
 return undefined;
}
async function diskModels(file:string){try{return Object.entries((await unzipArchive(await readFile(file)))).filter(([name])=>/^(ppt|xl)\/embeddings\/.+\.bin$/.test(name)).map(([,bytes])=>embeddedModel(bytes));}catch{return[];}}
function canonical(value:unknown):unknown{if(Array.isArray(value))return value.map(canonical);if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));return value;}

test('DEV02 imported-link: native ribbon и durable business change после настоящего XLSX import', async () => {
 test.setTimeout(240000);
 const options=loadR7Options();test.skip(!options.enabled,'Р‑7 выключен');
 await mkdir(options.artifactRoot,{recursive:true});
 const base=path.join(options.artifactRoot,`refresh-imported-link-durability-${Date.now()}`),file=base+'.pptx',source=base+'-source.xlsx';
 const evidence:Record<string,unknown>={task:28554,comment:1041626,phase:'fixture',status:'running',sourceBasis:'36c00b5c63e02a6f6a188bb069a2471e722a4423',payloadMapping:'UNKNOWN',scope:'XlsxPreviewDriver import integration seam; business link создан продуктом; native ribbon/save; точный disk/restart; OS picker NOT_ATTESTED'};
 let session:R7Session|undefined;
 try {
  await sourceBook(source,[10,20,30]);await createBlankPresentation(file);
  session=await openImported(file);const slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType('bar');await slider.createChart();
  // Только размер собственных данных до импорта; dataLinks вручную не создаётся.
  await slider.setData([[null,'Январь','Февраль','Март'],['Серия 1',10,20,30]]);
  evidence.phase='actual-xlsx-import';
  const imported=await new XlsxPreviewDriver(session.cdp).importFile(source,'Data','A1:D2');
  evidence.imported={path:imported.path,sheet:imported.sheet,range:imported.range,linkId:imported.linkId,links:imported.links,model:imported.model};
  expect(imported.path).toBe(source);expect(imported.sheet).toBe('Data');expect(imported.range).toBe('A1:D2');
  expect(imported.links).toHaveLength(1);expect(imported.linkId).toBeTruthy();
  // Исполняем штатный deferred panel update до Save; не вызываем controller.update.
  await click(session,'plugin',`d.querySelector('[data-is-chart]')`);
  await saveEditor(session);await saveHost(session,file);
  const baseline=(await models(session))[0]!;evidence.baseline=baseline;expect(values(baseline)).toEqual([[10,20,30]]);
  expect(await diskModels(file),'Baseline является реально сохранённым импортом').toEqual([baseline]);
  await session.close({save:false});session=undefined;session=await openImported(file);
  expect(values((await models(session))[0]!)).toEqual([[10,20,30]]);
  await sourceBook(source,[11,21,31]);const sourceHash=createHash('sha256').update(await readFile(source)).digest('hex');
  evidence.phase='native-ribbon-refresh';
  await click(session,'host',`d.querySelector('a[data-tab="slider-diagram"]')`);
  await click(session,'host',`d.querySelector('#btn-update-chart button')`);
  await click(session,'plugin',`[...d.querySelectorAll('button')].find(e=>e.textContent?.trim()==='Да')`);
  await expect.poll(()=>session!.cdp.evaluate(`(()=>{${frameContext}return !!frame;})()`),{timeout:30000}).toBe(false);
  await expect.poll(async()=>values((await models(session!))[0]!),{timeout:20000,message:'Native ribbon применил независимые числа обновлённого XLSX'}).toEqual([[11,21,31]]);
  const updated=(await models(session))[0]!;evidence.afterRefresh=updated;
  evidence.phase='native-host-save';await saveHost(session,file);
  expect(await diskModels(file),'Durable full OLE после native Save').toEqual([updated]);
  expect(createHash('sha256').update(await readFile(source)).digest('hex')).toBe(sourceHash);
  await session.close({save:false});session=undefined;evidence.phase='restart';session=await openImported(file);
  const restarted=(await models(session))[0]!;evidence.restart=restarted;expect(restarted).toEqual(updated);expect(values(restarted)).toEqual([[11,21,31]]);
  evidence.phase='complete';evidence.status='passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);if(session)try{evidence.actual=await models(session);evidence.disk=await diskModels(file);evidence.runtimeDiagnostics=await session.cdp.evaluate(`(()=>{${frameContext}return {hostSave:host.__qaDevNativeSaves??[]};})()`);}catch(probe){evidence.diagnosticError=String(probe);}throw error;}
 finally{await writeFile(base+'.json',JSON.stringify(evidence,null,2));await session?.close({save:false});}
});

async function openImported(file:string){
 const expected=await diskModels(file),session=await new R7Application(loadR7Options()).openPresentation(file);
 try{await expect.poll(async()=>{try{return await session.cdp.evaluate(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor,logic=api?.WordControl?.m_oLogicDocument;return {title:new URL(location.href).searchParams.get('title'),load:typeof api?.isDocumentLoadComplete==='function'?api.isDocumentLoadComplete():api?.isDocumentLoadComplete,count:logic?.Slides?.length,models:logic?.Slides?.flatMap(s=>s.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>JSON.parse(o.m_sData)))??[]};})()`);}catch(error){if(/TEST_TRANSIENT_FRAME:|Cannot find context|Execution context was destroyed/i.test(String(error)))return null;throw error;}},{timeout:30000,message:'Actual SDK title/load/one slide/full disk identity'}).toEqual({title:path.basename(file),load:true,count:1,models:expected});return session;}
 catch(error){await session.close({save:false});throw error;}
}
