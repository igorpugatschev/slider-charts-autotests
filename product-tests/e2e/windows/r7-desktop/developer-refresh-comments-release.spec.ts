import { unzipArchive } from "../../../../src/ooxml/async-archive.js";
import {mkdir, readFile, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import ExcelJS from 'exceljs';

import {expect, test} from '@playwright/test';
import {loadR7Options} from '../../../../src/config/r7-options.js';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';
import type {CdpTarget} from '../../../../src/r7/cdp/cdp-targets.js';
import {SliderDiagramDriver} from '../../../../src/r7/slider/slider-diagram-driver.js';
import {XlsxPreviewDriver} from '../../../../src/r7/slider/xlsx-preview-driver.js';
import {R7Application, WindowsTargetDiscovery, type R7Session} from '../../../../src/r7/windows/r7-application.js';
import {createBlankPresentation} from '../../../../src/presentation/blank-presentation.js';

// DEV02/03: fixture API допустим только до baseline. Refresh/save — native UI.
// Требование: сообщения1041626/1041784; source36c00b5c, mapping payload UNKNOWN.
const frameContext = `const visible=e=>{if(!e)return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;};const outers=[...document.querySelectorAll('iframe[name="frameEditor"]')].filter(visible);if(outers.length===0)throw Error('TEST_TRANSIENT_FRAME: host opening');if(outers.length!==1)throw Error('TESTABILITY_GAP: unique visible host frame');const outer=outers[0],host=outer.contentWindow,hostDoc=outer.contentDocument;if(!hostDoc||!host)throw Error('TEST_TRANSIENT_FRAME: host document loading');const frames=[...hostDoc.querySelectorAll('iframe[name="pluginFrameEditor"]')].filter(visible);if(frames.length>1)throw Error('TESTABILITY_GAP: unique visible plugin frame');const frame=frames[0],doc=frame?.contentDocument,win=frame?.contentWindow;`;
type Host = 'cell'|'slide';
type Route = 'ribbon'|'manager'|'editor';
type Model = {chartType:string;datasets:Array<{values:unknown[];options:Record<string,unknown>}>;[key:string]:unknown};
class SpreadsheetDiscovery extends WindowsTargetDiscovery {
 override async waitForPresentation(port:number, timeoutMs:number, expectedTitle?:string):Promise<CdpTarget> {
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline) {
   const response=await fetch(`http://127.0.0.1:${port}/json`);
   if(response.ok) {
    const targets=(await response.json() as CdpTarget[]).filter(t=>t.type==='page'&&t.url.includes('doctype=spreadsheet')&&t.webSocketDebuggerUrl&&(!expectedTitle||new URL(t.url).searchParams.get('title')===expectedTitle));
    if(targets.length>1)throw new Error('TESTABILITY_GAP: несколько spreadsheet targets');
    if(targets[0])return targets[0];
   }
   await new Promise(r=>setTimeout(r,200));
  }
  throw new Error('TEST_PRECONDITION: spreadsheet target не готов');
 }
}

for(const [host,route] of [['cell','ribbon'],['cell','manager'],['cell','editor'],['slide','ribbon']] as const) {
 test(`DEV02: ${host}, внешний XLSX, native ${route}, no-change/restart`,async()=>{
  await runRefresh(host,route,false);
 });
}
test('DEV03: slide, populated→empty→restored, native ribbon, толщина и editor-control',async()=>{
 await runRefresh('slide','ribbon',true);
});
test('DEV03 exact1041784: удалить встроенные A1:D2, неизменный XLSX, ribbon→editor-control',async()=>{
 await runRefresh('slide','ribbon',true,true);
});

async function runRefresh(host:Host,route:Route,recovery:boolean,embeddedEmpty=false) {
 test.setTimeout(300000);
 const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');
 await mkdir(options.artifactRoot,{recursive:true});
 const base=path.join(options.artifactRoot,`developer-refresh-${host}-${route}-${embeddedEmpty?'embedded-empty':recovery?'empty':'change'}-${Date.now()}`),file=base+(host==='cell'?'.xlsx':'.pptx'),source=base+'-source.xlsx';
 await sourceBook(source,[10,20,30]);
 if(host==='cell'){const b=new ExcelJS.Workbook();b.addWorksheet('Диаграмма');await b.xlsx.writeFile(file);}else await createBlankPresentation(file);
 let session:R7Session|undefined;
 const evidence:Record<string,unknown>={task:28554,comment:recovery?1041784:1041626,host,route,status:'running',phase:'fixture',sourceBasis:'36c00b5c63e02a6f6a188bb069a2471e722a4423',payloadMapping:'UNKNOWN',primaryLayer:'E2E',limitations:['Внешняя ссылка подготовлена fixture API; refresh не вызывается через API','DEV03 автоматически сравнивает raster толщину при стабильных границах; segmentBorderWidth — supporting evidence, не обязательный инвариант после очистки']};
 try {
  session=await open(host,file);const slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType(recovery?'line':'bar');await slider.createChart();
  await slider.setData([[null,'Январь','Февраль','Март'],['Серия 1',10,20,30]]);
  await session.cdp.evaluate(`(()=>{${frameContext}const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;
   if(data.chartType==='line'){data.changeDataPointsCount(3,'QA fixture');data.resolve(true);}
   data.getDataLinks().push({id:'qa-dev-external',type:'file',path:${JSON.stringify(source)},sheet:'Data',range:'A1:D2',position:{row:0,column:0},updatable:true,hash:''});data.endChange('QA fixture');})()`);
  if(recovery)evidence.baselineRenderer=await session.cdp.evaluate(`(()=>{${frameContext}const chart=win.SliderChartEditor.registry.getEditorController().getChartController().currentChart;return{borderWidth:chart.data.datasets[0].borderWidth,lineWidth:chart.getDatasetMeta(0).dataset.options.borderWidth};})()`);
  await saveEditor(session);await expect.poll(()=>models(session!)).toHaveLength(1);await saveHost(session,file);
  const baseline=(await models(session))[0]!;evidence.baseline=baseline;expect(values(baseline)).toEqual([[10,20,30]]);await shot(session,base+'-baseline.png');
  if(recovery)evidence.baselineRaster=await rasterWidth(session,base+'-baseline.png');
  await session.close({save:false});session=await open(host,file);await expect.poll(()=>models(session!)).toHaveLength(1);
  const initial=(await models(session))[0]!;expect(values(initial),'Fixture сохранён после restart').toEqual([[10,20,30]]);
  const target=recovery?[10,20,30]:[11,21,31];
  const sourceHash=createHash('sha256').update(await readFile(source)).digest('hex');
  if(embeddedEmpty){evidence.phase='native-table-delete';await sliderOpen(session);await new XlsxPreviewDriver(session.cdp).openDataEditor();await clearEmbeddedRange(session);await saveEditor(session);await expect.poll(async()=>values((await models(session!))[0]!),{timeout:20000}).toEqual([]);await shot(session,base+'-empty.png');evidence.empty=await models(session);}
  else if(recovery){await sourceBook(source,[null,null,null]);evidence.phase='empty-refresh';await refresh(session,'ribbon');await expect.poll(async()=>values((await models(session!))[0]!),{timeout:20000}).toEqual([]).catch(()=>{});await shot(session,base+'-empty.png');evidence.empty=await models(session);expect.soft(values((evidence.empty as Model[])[0]!),'Пустой источник действительно применился перед recovery').toEqual([]);await saveHost(session,file);}
  if(!embeddedEmpty)await sourceBook(source,target);else expect(createHash('sha256').update(await readFile(source)).digest('hex'),'Источник неизменен после native очистки').toBe(sourceHash);
  evidence.phase='tested-refresh';await refresh(session,route,target);await shot(session,base+'-after-refresh.png');
  const actual=await observeValues(session,target);evidence.afterRefresh=actual;
  expect.soft(values(actual),'Заявленная native команда применила внешний источник').toEqual([target]);
  if(recovery){evidence.afterRefreshRaster=await rasterWidth(session,base+'-after-refresh.png');await assertRasterWidth(evidence.baselineRaster,evidence.afterRefreshRaster,'Native refresh сохраняет толщину default линии');const widths=actual.datasets[0]?.options.borderWidth,renderer=evidence.baselineRenderer as {borderWidth:unknown;lineWidth:unknown},expectedWidths=Array.isArray(renderer.borderWidth)?renderer.borderWidth.slice(0,3):typeof renderer.lineWidth==='number'?Array(3).fill(renderer.lineWidth):null;evidence.globalWidthOracle=expectedWidths??'UNKNOWN';if(Array.isArray(widths)&&expectedWidths)expect.soft(widths,'Global borderWidth соответствует исходному default renderer').toEqual(expectedWidths);}
  // Exact developer: сразу открыть/сохранить редактор, до host Save/restart.
  if(embeddedEmpty){evidence.phase='editor-control';await sliderOpen(session);await saveEditor(session);await shot(session,base+'-editor-control.png');evidence.afterEditor=(await models(session))[0];expect.soft(values(evidence.afterEditor as Model),'Editor-control не меняет восстановленные входы').toEqual([target]);evidence.afterEditorRaster=await rasterWidth(session,base+'-editor-control.png');await assertRasterWidth(evidence.baselineRaster,evidence.afterEditorRaster,'Editor-control оставляет исходную default толщину');}
  // Повтор без изменений: независимый metamorphic контроль идентичности данных.
  if(!embeddedEmpty){evidence.phase='no-change';await refresh(session,route,target);const repeat=(await models(session))[0]!;evidence.noChange=repeat;expect.soft(values(repeat)).toEqual(values(actual));}
  await saveHost(session,file);evidence.disk=await diskEvidence(file);
  await session.close({save:false});session=await open(host,file);await expect.poll(()=>models(session!)).toHaveLength(1);
  evidence.restart=(await models(session))[0];expect.soft(values(evidence.restart as Model),'Restart сохраняет обновлённые данные').toEqual([target]);await shot(session,base+'-restart.png');
  if(recovery&&!embeddedEmpty){evidence.phase='editor-control';await sliderOpen(session);await saveEditor(session);await shot(session,base+'-editor-control.png');evidence.afterEditor=(await models(session))[0];evidence.afterEditorRaster=await rasterWidth(session,base+'-editor-control.png');await assertRasterWidth(evidence.baselineRaster,evidence.afterEditorRaster,'Editor-control оставляет исходную default толщину');}
  evidence.phase='complete';evidence.status=test.info().errors.length?'failed':'passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);if(session){try{await shot(session,base+'-failure.png');evidence.actual=await models(session);evidence.runtimeDiagnostics=await session.cdp.evaluate(`(()=>{${frameContext}return{cellOpen:host.__qaDevCellOpen??null,hostSave:host.__qaDevNativeSaves??null};})()`);}catch(e){evidence.diagnosticError=String(e);}}throw error;}
 finally{try{await writeFile(base+'.json',JSON.stringify(evidence,null,2));await test.info().attach('DEV refresh evidence',{path:base+'.json',contentType:'application/json'});}finally{await session?.close({save:false});}}
}
async function sourceBook(file:string,numbers:(number|null)[]) {const b=new ExcelJS.Workbook(),s=b.addWorksheet('Data');s.addRow(['Ряд','Январь','Февраль','Март']);s.addRow(['Серия 1',...numbers]);await b.xlsx.writeFile(file);}
async function open(host:Host,file:string){
 const expectedModels=await diskModels(file);if(expectedModels.some(m=>!m))throw new Error('FIXTURE_INVALID: OLE model не прочитана перед open');
 const expected={title:path.basename(file),load:true,documentReady:true,count:expectedModels.length,sha:createHash('sha256').update(JSON.stringify(canonical(expectedModels))).digest('hex')};
 const session=await new R7Application(loadR7Options(),undefined,host==='cell'?new SpreadsheetDiscovery():undefined).openPresentation(file);
 let last:unknown;
 try{
  await expect.poll(async()=>{
   try{
    const state=await session.cdp.evaluate<{title:string;load:unknown;documentReady:boolean;models:Model[];details:unknown}>(`(()=>{${frameContext}const api=host?.Asc?.editor??host?.editor,logic=api?.WordControl?.m_oLogicDocument,worksheet=api?.wb?.getWorksheet?.(),kind=typeof api?.isDocumentLoadComplete;let load=null;try{load=kind==='function'?api.isDocumentLoadComplete():api?.isDocumentLoadComplete;}catch{}const objects=${host==='slide'?"logic?.Slides?.flatMap(s=>s.cSld.spTree)??[]":"worksheet?.objectRender?.getDrawingObjects?.().map(o=>o.graphicObject)??[]"};return{title:new URL(location.href).searchParams.get('title')??'',load:typeof load==='boolean'?load:null,documentReady:${host==='slide'?"Array.isArray(logic?.Slides)&&logic.Slides.length===1":"!!worksheet?.objectRender"},models:objects.filter(o=>o?.m_sData&&o.isOleObject?.()).map(o=>JSON.parse(o.m_sData)),details:{loadProbeKind:kind,host:${JSON.stringify(host)},slideCount:logic?.Slides?.length??null,worksheetName:worksheet?.model?.name??null,format:api?.DocInfo?.Format??null}};})()`);
    last=state;return{title:state.title,load:state.load,documentReady:state.documentReady,count:state.models.length,sha:createHash('sha256').update(JSON.stringify(canonical(state.models))).digest('hex')};
   }catch(error){if(/TEST_TRANSIENT_FRAME:|Cannot find context with specified id|Execution context was destroyed/i.test(String(error))){last={transient:String(error)};return null;}throw error;}
  },{timeout:30000,message:'TEST_PRECONDITION: exact title, SDK load, host document, OLE count/full disk identity перед fixture/restart'}).toEqual(expected);
  await test.info().attach('SDK open readiness',{body:JSON.stringify({expected,actual:last},null,2),contentType:'application/json'});
  return session;
 }catch(error){await test.info().attach('SDK open readiness error',{body:JSON.stringify({expected,actual:last,error:String(error)},null,2),contentType:'application/json'});await session.close({save:false});throw error;}
}
function values(model:Model){return model.datasets.map(d=>d.values).filter(row=>row.some(v=>v!==null&&v!==undefined));}
async function models(session:R7Session):Promise<Model[]>{return session.cdp.evaluate(`(()=>{${frameContext}const api=host?.Asc?.editor??host?.editor,logic=api?.WordControl?.m_oLogicDocument;
 const objects=logic?.Slides?logic.Slides.flatMap(s=>s.cSld.spTree):api?.wb?.getWorksheet?.()?.objectRender?.getDrawingObjects?.().map(o=>o.graphicObject)??[];
 return objects.filter(o=>o?.m_sData&&o?.isOleObject?.()).map(o=>JSON.parse(o.m_sData));})()`);}
async function observeValues(session:R7Session,expected:number[]){await expect.poll(async()=>values((await models(session))[0]!),{timeout:20000}).toEqual([expected]).catch(()=>{});return(await models(session))[0]!;}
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
async function sliderOpen(session:R7Session){const s=new SliderDiagramDriver(session.cdp);await s.openSliderTab();const isCell=await session.cdp.evaluate<boolean>(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor;return!!api?.wb?.getWorksheet;})()`);if(isCell)await nativeCellOpen(session);else await s.openExistingChart({allowModelMigration:true});}
async function nativeCellOpen(session:R7Session){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native spreadsheet OLE input');
 let probe:{point:{x:number;y:number}|null;id:string;diagnostics:unknown}|undefined;
 await expect.poll(async()=>{probe=await session.cdp.evaluate(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor,worksheet=api?.wb?.getWorksheet?.(),render=worksheet?.objectRender,objects=render?.getDrawingObjects?.().map(o=>o.graphicObject).filter(o=>o?.isOleObject?.())??[];if(objects.length!==1)throw Error('TESTABILITY_GAP: unique worksheet OLE');const o=objects[0],base=o.drawingBase??render.getDrawingObjects().find(b=>b.graphicObject===o),metrics=base?.getGraphicObjectMetrics?.(),t=metrics?.extX>0&&metrics?.extY>0?{offX:metrics.x,offY:metrics.y,extX:metrics.extX,extY:metrics.extY}:{offX:o.x,offY:o.y,extX:o.extX,extY:o.extY},id=String(o.Get_Id?.()??o.Id??o.id),canvas=render.getDrawingCanvas?.().shapeCtx?.m_oContext?.canvas,ratio=host.AscCommon?.AscBrowser?.retinaPixelRatio??1,diagnostics={id,ratio,applicationId:o.m_sApplicationId,storedXfrm:o.spPr?.xfrm?{offX:o.spPr.xfrm.offX,offY:o.spPr.xfrm.offY,extX:o.spPr.xfrm.extX,extY:o.spPr.xfrm.extY}:null,xfrm:t?{offX:t.offX,offY:t.offY,extX:t.extX,extY:t.extY}:null,canvas:{id:canvas?.id,width:canvas?.clientWidth,height:canvas?.clientHeight},methods:{forward:typeof render.convertCoordsToCursorWR,inverse:typeof api.wb.ConvertXYToLogic},attempts:[]};host.__qaDevCellOpen=diagnostics;if(!t||!(t.extX>0&&t.extY>0)||!visible(canvas)||typeof render.convertCoordsToCursorWR!=='function'||typeof api.wb.ConvertXYToLogic!=='function')return{point:null,id,diagnostics};const cr=canvas.getBoundingClientRect(),a=outer.getBoundingClientRect();for(const[fx,fy]of [[.5,.5],[.25,.25],[.75,.75]]){const mm={x:t.offX+t.extX*fx,y:t.offY+t.extY*fy},p=render.convertCoordsToCursorWR(mm.x,mm.y),back=api.wb.ConvertXYToLogic(p.X*ratio,p.Y*ratio),x=cr.x+p.X*cr.width/canvas.clientWidth,y=cr.y+p.Y*cr.height/canvas.clientHeight,hit=hostDoc.elementFromPoint(x,y),q={x:a.x+(outer.clientLeft+x)*a.width/outer.offsetWidth,y:a.y+(outer.clientTop+y)*a.height/outer.offsetHeight},ok=!p.Error&&[x,y,back.X,back.Y].every(Number.isFinite)&&Math.abs(back.X-mm.x)<=1&&Math.abs(back.Y-mm.y)<=1&&x>=cr.left&&x<cr.right&&y>=cr.top&&y<cr.bottom&&hit?.tagName==='CANVAS'&&document.elementFromPoint(q.x,q.y)===outer;diagnostics.attempts.push({mm,p,back,hit:hit?.id,ok});if(ok)return{point:q,id,diagnostics};}return{point:null,id,diagnostics};})()`);return!!probe?.point;},{timeout:15000,message:'TESTABILITY_GAP: cell OLE SDK coordinate roundtrip и native canvas hit'}).toBe(true);
 await session.cdp.dispatchMouseClick(probe!.point!.x,probe!.point!.y);
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor;return api.wb.getWorksheet().objectRender.controller.selectedObjects.map(o=>String(o.Get_Id?.()??o.Id??o.id));})()`),{timeout:5000,message:'Native click выбрал ожидаемый worksheet OLE'}).toEqual([probe!.id]);
 for(const type of ['mousePressed','mouseReleased'])await session.cdp.call('Input.dispatchMouseEvent',{type,x:probe!.point!.x,y:probe!.point!.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:2});
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return!!win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData;})()`),{timeout:30000,message:'Native double-click открыл cell chart editor'}).toBe(true);
}
async function clearEmbeddedRange(session:R7Session){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native table Delete');
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return visible(doc.querySelector('#luckysheet-cell-main'))&&win.luckysheet?.getSheetData?.().length>1;})()`),{timeout:15000,message:'Встроенная таблица открыта и отрисована перед native select'}).toBe(true);
 for(const [row,column,modifiers] of [[0,0,0],[1,3,8]]){
  const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${frameContext}const sheet=win.luckysheet,f=sheet.getLuckysheetfile().find(s=>String(s.index)===String(sheet.getSheet().index)),cols=f.visibledatacolumn,rows=f.visibledatarow,main=doc.querySelector('#luckysheet-cell-main'),r=main.getBoundingClientRect(),x=r.x+((cols[${column! - 1}]??0)+cols[${column}])/2-main.scrollLeft,y=r.y+((rows[${row! - 1}]??0)+rows[${row}])/2-main.scrollTop,hit=doc.elementFromPoint(x,y);if(!hit||(!main.contains(hit)&&hit.tagName!=='CANVAS')||x<r.left||x>r.right||y<r.top||y>r.bottom)throw new Error('TESTABILITY_GAP: native cell hit');const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),hx=b.x+(frame.clientLeft+x)*b.width/frame.offsetWidth,hy=b.y+(frame.clientTop+y)*b.height/frame.offsetHeight,q={x:a.x+(outer.clientLeft+hx)*a.width/outer.offsetWidth,y:a.y+(outer.clientTop+hy)*a.height/outer.offsetHeight};if(hostDoc.elementFromPoint(hx,hy)!==frame||document.elementFromPoint(q.x,q.y)!==outer)throw new Error('TESTABILITY_GAP: native cell blocked');return q;})()`);
  await session.cdp.dispatchMouseClick(p.x,p.y,modifiers);
 }
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return win.luckysheet.getRange().map(r=>({row:r.row,column:r.column}));})()`),{timeout:5000,message:'Native click/Shift-click выбрали точно A1:D2'}).toEqual([{row:[0,1],column:[0,3]}]);
 for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'Delete',code:'Delete',windowsVirtualKeyCode:46});
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}const sheet=win.luckysheet;return [0,1].flatMap(r=>[0,1,2,3].map(c=>sheet.getCellValue(r,c))).every(v=>v===null||v===undefined||v==='');})()`),{timeout:10000,message:'Native Delete очистил заголовки и числа A1:D2'}).toBe(true);
}
async function refresh(session:R7Session,route:Route,expectedValues?:number[]){
 const slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
 if(route==='editor'){if(!expectedValues)throw new Error('TEST_DESIGN_ERROR: editor refresh требует независимый expectedValues');await sliderOpen(session);await editorRefresh(session);await saveEditor(session,expectedValues);return;}
 await click(session,'host',`d.querySelector('${route==='ribbon'?'#btn-update-chart':'#btn-links'} button')`);
 if(route==='ribbon'){await click(session,'plugin',`[...d.querySelectorAll('button')].find(e=>e.textContent?.trim()==='Да')`);await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return!!frame;})()`),{timeout:30000}).toBe(false);}
 else {
  await click(session,'plugin',`[...d.querySelectorAll('button')].find(e=>e.textContent?.trim()==='Обновить')`);
  await new Promise(r=>setTimeout(r,1500));
  await click(session,'plugin',`d.querySelector('.window_header .control_close')`);await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return!!frame;})()`)).toBe(false);
 }
}
async function editorRefresh(session:R7Session){
 // Source-confirmed публичный icon refreshLink; tooltip controller использует
 // hidden, а не data-state, и не публикует _tippy. Никакого handler/API вызова.
 const selector=`[...d.querySelectorAll('button.wrapper')].filter(e=>visible(e)&&e.querySelector('svg path[d^="M1.64816 1.64816"]'))[0]`;
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}if(!doc)return 0;return[...doc.querySelectorAll('button.wrapper')].filter(e=>visible(e)&&e.querySelector('svg path[d^="M1.64816 1.64816"]')).length;})()`),{timeout:15000,message:'TESTABILITY_GAP: unique visible refreshLink icon'}).toBe(1);
 const point=await nativePoint(session,'plugin',selector);
 await session.cdp.dispatchMouseMove(point.x,point.y);
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return[...doc.querySelectorAll('.tippy-box')].filter(visible).some(e=>e.querySelector('.tippy-content')?.textContent?.trim()==='Обновить данные из привязок');})()`),{timeout:2000,message:'Trusted hover показал actual visible tooltip refreshLink'}).toBe(true);
 await click(session,'plugin',selector);
 const modal=await session.cdp.evaluate<boolean>(`(()=>{${frameContext}return!!doc.querySelector('.slider-modal[open] .bt_update');})()`);
 if(modal)await click(session,'plugin',`d.querySelector('.slider-modal[open] .bt_update')`);
}
async function shot(session:R7Session,file:string){if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: screenshot');const result=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file,Buffer.from(result.data,'base64'));await test.info().attach(path.basename(file),{path:file,contentType:'image/png'});}
async function diskEvidence(file:string){const entries=(await unzipArchive(await readFile(file)));return Object.entries(entries).filter(([name])=>/embeddings\/.+\.bin$|media\/.+\.png$/.test(name)).map(([name,data])=>({name,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}));}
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
type RasterWidth={bounds:{x:number;y:number;width:number;height:number};samples:Array<{fraction:number;blueCoverage:number;maxRun:number}>};
async function rasterWidth(session:R7Session,file:string):Promise<RasterWidth>{
 const bounds=await session.cdp.evaluate<RasterWidth['bounds']>(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor,logic=api.WordControl.m_oLogicDocument,page=api.getCurrentPage(),objects=logic.Slides[page].cSld.spTree.filter(o=>o.isOleObject?.());if(objects.length!==1)throw Error('TESTABILITY_GAP: raster sole OLE');const t=objects[0].spPr.xfrm,d=api.WordControl.m_oDrawingDocument,a=outer.getBoundingClientRect(),points=[[t.offX,t.offY],[t.offX+t.extX,t.offY+t.extY]].map(([x,y])=>{const p=d.ConvertCoordsToCursorWR(x,y,page,null);if(p.Error)throw Error('TESTABILITY_GAP: raster OLE bounds');return{x:a.x+(outer.clientLeft+p.X+api.WordControl.X)*a.width/outer.offsetWidth,y:a.y+(outer.clientTop+p.Y+api.WordControl.Y)*a.height/outer.offsetHeight};});return{x:points[0].x,y:points[0].y,width:points[1].x-points[0].x,height:points[1].y-points[0].y};})()`);
 const data=(await readFile(file)).toString('base64');
 return session.cdp.evaluate<RasterWidth>(`(async()=>{const image=new Image();image.src='data:image/png;base64,${data}';await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);const pixels=context.getImageData(0,0,image.width,image.height).data,bounds=${JSON.stringify(bounds)},sx=image.width/window.innerWidth,sy=image.height/window.innerHeight;
 const samples=[.3,.38,.7].map(fraction=>{const center=Math.round((bounds.x+bounds.width*fraction)*sx),top=Math.max(0,Math.ceil((bounds.y+bounds.height*.15)*sy)),bottom=Math.min(image.height-1,Math.floor((bounds.y+bounds.height*.87)*sy));let blueCoverage=0,maxRun=0;for(let x=center-1;x<=center+1;x++){let coverage=0,run=0,best=0;for(let y=top;y<=bottom;y++){const i=(y*image.width+x)*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2],alpha=(255-r)/164,blue=r<g-3&&g<b-3&&alpha>.05&&alpha<=1.08&&Math.abs(g-(255-100*alpha))<12&&Math.abs(b-(255-42*alpha))<12;coverage+=blue?Math.max(0,Math.min(1,alpha)):0;if(blue&&alpha>.25){run++;best=Math.max(best,run);}else run=0;}blueCoverage+=coverage/3;maxRun=Math.max(maxRun,best);}return{fraction,blueCoverage,maxRun};});return{bounds,samples};})()`);
}
async function assertRasterWidth(baseline:unknown,actual:unknown,message:string){const before=baseline as RasterWidth,after=actual as RasterWidth;for(const field of ['x','y','width','height'] as const)expect(Math.abs(after.bounds[field]-before.bounds[field]),'TEST_PRECONDITION: одинаковые OLE bounds для сравнения raster').toBeLessThanOrEqual(2);for(let i=0;i<before.samples.length;i++){expect(before.samples[i]!.blueCoverage,'TEST_PRECONDITION: baseline default blue линия видима вне markers/legend').toBeGreaterThan(.35);expect.soft(after.samples[i]!.blueCoverage,message+` x=${before.samples[i]!.fraction}`).toBeGreaterThanOrEqual(before.samples[i]!.blueCoverage*.7);}}
