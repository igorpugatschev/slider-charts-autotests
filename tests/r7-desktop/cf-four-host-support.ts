// Новый изолированный adapter: exact reuse квалифицированных R7 save/open guards.
// Basis developer-refresh-comments-release + conditional-chart-colors-release; GUI NOT_RUN.
import {unzipArchive} from '../../src/ooxml/async-archive.js';
import {readFile,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect,test} from '@playwright/test';
import {loadR7Options} from '../../src/config/r7-options.js';
import {CdpClient} from '../../src/r7/cdp/cdp-client.js';
import type {CdpTarget} from '../../src/r7/cdp/cdp-targets.js';
import {SliderDiagramDriver} from '../../src/r7/slider/slider-diagram-driver.js';
import {R7Application,WindowsTargetDiscovery,type R7Session} from '../../src/r7/windows/r7-application.js';
export type Host='cell'|'slide';
type Model={chartType:string;datasets:Array<{values:unknown[];options:Record<string,unknown>}>;[key:string]:unknown};
function values(model:Model){return model.datasets.map(d=>d.values).filter(row=>row.some(v=>v!==null&&v!==undefined));}
export const frameContext = `const visible=e=>{if(!e)return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;};const outers=[...document.querySelectorAll('iframe[name="frameEditor"]')].filter(visible);if(outers.length===0)throw Error('TEST_TRANSIENT_FRAME: host opening');if(outers.length!==1)throw Error('TESTABILITY_GAP: unique visible host frame');const outer=outers[0],host=outer.contentWindow,hostDoc=outer.contentDocument;if(!hostDoc||!host)throw Error('TEST_TRANSIENT_FRAME: host document loading');const frames=[...hostDoc.querySelectorAll('iframe[name="pluginFrameEditor"]')].filter(visible);if(frames.length>1)throw Error('TESTABILITY_GAP: unique visible plugin frame');const frame=frames[0],doc=frame?.contentDocument,win=frame?.contentWindow;`;
export class SpreadsheetDiscovery extends WindowsTargetDiscovery {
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
export async function open(host:Host,file:string){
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
export async function models(session:R7Session):Promise<Model[]>{return session.cdp.evaluate(`(()=>{${frameContext}const api=host?.Asc?.editor??host?.editor,logic=api?.WordControl?.m_oLogicDocument;
 const objects=logic?.Slides?logic.Slides.flatMap(s=>s.cSld.spTree):api?.wb?.getWorksheet?.()?.objectRender?.getDrawingObjects?.().map(o=>o.graphicObject)??[];
 return objects.filter(o=>o?.m_sData&&o?.isOleObject?.()).map(o=>JSON.parse(o.m_sData));})()`);}
export async function nativePoint(session:R7Session,scope:'host'|'plugin',selector:string){
 let point:{x:number;y:number}|null=null;
 await expect.poll(async()=>{try{point=await session.cdp.evaluate(`(()=>{${frameContext}const d=${scope==='host'?'hostDoc':'doc'};if(!d||!d.body||d.readyState==='loading')return null;const e=${selector};if(!e)return null;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0||e.disabled)return null;
  const x=r.x+r.width/2,y=r.y+r.height/2,hit=d.elementFromPoint(x,y);if(!visible(e)||hit!==e&&!e.contains(hit))return null;
 const a=outer.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight;let hx=x,hy=y;
 if(${scope==='plugin'}){const b=frame.getBoundingClientRect();hx=b.x+(frame.clientLeft+x)*b.width/frame.offsetWidth;hy=b.y+(frame.clientTop+y)*b.height/frame.offsetHeight;if(hostDoc.elementFromPoint(hx,hy)!==frame)return null;}
 const q={x:a.x+(outer.clientLeft+hx)*sx,y:a.y+(outer.clientTop+hy)*sy};if(document.elementFromPoint(q.x,q.y)!==outer)return null;return q;})()`);return!!point;}catch(error){if(/TEST_TRANSIENT_FRAME:|Cannot find context with specified id|Execution context was destroyed/i.test(String(error))){point=null;return false;}throw error;}},{timeout:15000,message:`TESTABILITY_GAP: native ${scope} target ${selector}`}).toBe(true);
 return point!;
}
export async function click(session:R7Session,scope:'host'|'plugin',selector:string){const p=await nativePoint(session,scope,selector);await session.cdp.dispatchMouseClick(p.x,p.y);}
export async function saveEditor(session:R7Session,expectedValues?:number[]){
 const current=()=>session.cdp.evaluate<Model>(`(()=>{${frameContext}return JSON.parse(win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());})()`);
 // refreshDataLinks async: native click acknowledgement ещё не означает,
 // что данные источника применились. Ожидаем независимые числа fixture.
 if(expectedValues)await expect.poll(async()=>values(await current()),{timeout:20000,message:'Native editor refresh завершил применение ожидаемых данных внешнего источника перед Save'}).toEqual([expectedValues]);
 const before=await current();if(expectedValues)expect(values(before),'Save baseline соответствует независимому source expected').toEqual([expectedValues]);
 await click(session,'plugin',`[...d.querySelectorAll('button.wrapper')].find(e=>e.querySelector('svg path[d^="M4 4.8"]'))`);await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return!!frame;})()`)).toBe(false);await expect.poll(async()=>{const m=(await models(session))[0];return m?{chartType:m.chartType,datasets:m.datasets}:null;},{timeout:15000,message:'SDK commit завершён после закрытия plugin iframe'}).toEqual({chartType:before.chartType,datasets:before.datasets});
}
export async function saveHost(session:R7Session,file:string){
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
export async function sliderOpen(session:R7Session,diagnosticPrefix?:string,reopenRoute:'doubleclick'|'ribbon-selection'='doubleclick'){const s=new SliderDiagramDriver(session.cdp);await s.openSliderTab();const isCell=await session.cdp.evaluate<boolean>(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor;return!!api?.wb?.getWorksheet;})()`);if(isCell)await nativeCellOpen(session,diagnosticPrefix,reopenRoute);else await s.openExistingChart({allowModelMigration:true});}
export async function nativeCellOpen(session:R7Session,diagnosticPrefix=test.info().outputPath('native-cell-open'),reopenRoute:'doubleclick'|'ribbon-selection'='doubleclick'){
 const expectedModels=await models(session);expect(expectedModels,'Собственный единственный OLE до reopening').toHaveLength(1);const expected=expectedModels[0]!;
 const expectedIdentity={id:expected.id,chartType:expected.chartType,values:expected.datasets.map(d=>d.values),dataLinks:expected.dataLinks};
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native spreadsheet OLE input');
 let probe:{point:{x:number;y:number}|null;id:string;diagnostics:unknown}|undefined;
 await expect.poll(async()=>{probe=await session.cdp.evaluate(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor,worksheet=api?.wb?.getWorksheet?.(),render=worksheet?.objectRender,objects=render?.getDrawingObjects?.().map(o=>o.graphicObject).filter(o=>o?.isOleObject?.())??[];if(objects.length!==1)throw Error('TESTABILITY_GAP: unique worksheet OLE');const o=objects[0],base=o.drawingBase??render.getDrawingObjects().find(b=>b.graphicObject===o),metrics=base?.getGraphicObjectMetrics?.(),t=metrics?.extX>0&&metrics?.extY>0?{offX:metrics.x,offY:metrics.y,extX:metrics.extX,extY:metrics.extY}:{offX:o.x,offY:o.y,extX:o.extX,extY:o.extY},id=String(o.Get_Id?.()??o.Id??o.id),canvas=render.getDrawingCanvas?.().shapeCtx?.m_oContext?.canvas,ratio=host.AscCommon?.AscBrowser?.retinaPixelRatio??1,diagnostics={id,ratio,applicationId:o.m_sApplicationId,storedXfrm:o.spPr?.xfrm?{offX:o.spPr.xfrm.offX,offY:o.spPr.xfrm.offY,extX:o.spPr.xfrm.extX,extY:o.spPr.xfrm.extY}:null,xfrm:t?{offX:t.offX,offY:t.offY,extX:t.extX,extY:t.extY}:null,canvas:{id:canvas?.id,width:canvas?.clientWidth,height:canvas?.clientHeight},methods:{forward:typeof render.convertCoordsToCursorWR,inverse:typeof api.wb.ConvertXYToLogic},attempts:[]};host.__qaDevCellOpen=diagnostics;if(!t||!(t.extX>0&&t.extY>0)||!visible(canvas)||typeof render.convertCoordsToCursorWR!=='function'||typeof api.wb.ConvertXYToLogic!=='function')return{point:null,id,diagnostics};const cr=canvas.getBoundingClientRect(),a=outer.getBoundingClientRect();for(const[fx,fy]of [[.5,.5],[.25,.25],[.75,.75]]){const mm={x:t.offX+t.extX*fx,y:t.offY+t.extY*fy},p=render.convertCoordsToCursorWR(mm.x,mm.y),back=api.wb.ConvertXYToLogic(p.X*ratio,p.Y*ratio),x=cr.x+p.X*cr.width/canvas.clientWidth,y=cr.y+p.Y*cr.height/canvas.clientHeight,hit=hostDoc.elementFromPoint(x,y),q={x:a.x+(outer.clientLeft+x)*a.width/outer.offsetWidth,y:a.y+(outer.clientTop+y)*a.height/outer.offsetHeight},ok=!p.Error&&[x,y,back.X,back.Y].every(Number.isFinite)&&Math.abs(back.X-mm.x)<=1&&Math.abs(back.Y-mm.y)<=1&&x>=cr.left&&x<cr.right&&y>=cr.top&&y<cr.bottom&&hit?.tagName==='CANVAS'&&document.elementFromPoint(q.x,q.y)===outer;diagnostics.attempts.push({mm,p,back,hit:hit?.id,ok});if(ok)return{point:q,id,diagnostics};}return{point:null,id,diagnostics};})()`);return!!probe?.point;},{timeout:15000,message:'TESTABILITY_GAP: cell OLE SDK coordinate roundtrip и native canvas hit'}).toBe(true);
 const beforeSelectionProbe=probe;
 await session.cdp.dispatchMouseClick(probe!.point!.x,probe!.point!.y);
 await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor;return api.wb.getWorksheet().objectRender.controller.selectedObjects.map(o=>String(o.Get_Id?.()??o.Id??o.id));})()`),{timeout:5000,message:'Native click выбрал ожидаемый worksheet OLE'}).toEqual([probe!.id]);
 const selectedId=probe!.id;
 await expect.poll(async()=>{probe=await session.cdp.evaluate(`(()=>{${frameContext}const api=host.Asc?.editor??host.editor,worksheet=api?.wb?.getWorksheet?.(),render=worksheet?.objectRender,objects=render?.getDrawingObjects?.().map(o=>o.graphicObject).filter(o=>o?.isOleObject?.())??[];if(objects.length!==1)throw Error('TESTABILITY_GAP: unique worksheet OLE');const o=objects[0],base=o.drawingBase??render.getDrawingObjects().find(b=>b.graphicObject===o),metrics=base?.getGraphicObjectMetrics?.(),t=metrics?.extX>0&&metrics?.extY>0?{offX:metrics.x,offY:metrics.y,extX:metrics.extX,extY:metrics.extY}:{offX:o.x,offY:o.y,extX:o.extX,extY:o.extY},id=String(o.Get_Id?.()??o.Id??o.id),canvas=render.getDrawingCanvas?.().shapeCtx?.m_oContext?.canvas,ratio=host.AscCommon?.AscBrowser?.retinaPixelRatio??1,diagnostics={id,ratio,applicationId:o.m_sApplicationId,storedXfrm:o.spPr?.xfrm?{offX:o.spPr.xfrm.offX,offY:o.spPr.xfrm.offY,extX:o.spPr.xfrm.extX,extY:o.spPr.xfrm.extY}:null,xfrm:t?{offX:t.offX,offY:t.offY,extX:t.extX,extY:t.extY}:null,canvas:{id:canvas?.id,width:canvas?.clientWidth,height:canvas?.clientHeight},methods:{forward:typeof render.convertCoordsToCursorWR,inverse:typeof api.wb.ConvertXYToLogic},attempts:[]};host.__qaDevCellOpen=diagnostics;if(!t||!(t.extX>0&&t.extY>0)||!visible(canvas)||typeof render.convertCoordsToCursorWR!=='function'||typeof api.wb.ConvertXYToLogic!=='function')return{point:null,id,diagnostics};const cr=canvas.getBoundingClientRect(),a=outer.getBoundingClientRect();for(const[fx,fy]of [[.5,.5],[.25,.25],[.75,.75]]){const mm={x:t.offX+t.extX*fx,y:t.offY+t.extY*fy},p=render.convertCoordsToCursorWR(mm.x,mm.y),back=api.wb.ConvertXYToLogic(p.X*ratio,p.Y*ratio),x=cr.x+p.X*cr.width/canvas.clientWidth,y=cr.y+p.Y*cr.height/canvas.clientHeight,hit=hostDoc.elementFromPoint(x,y),q={x:a.x+(outer.clientLeft+x)*a.width/outer.offsetWidth,y:a.y+(outer.clientTop+y)*a.height/outer.offsetHeight},ok=!p.Error&&[x,y,back.X,back.Y].every(Number.isFinite)&&Math.abs(back.X-mm.x)<=1&&Math.abs(back.Y-mm.y)<=1&&x>=cr.left&&x<cr.right&&y>=cr.top&&y<cr.bottom&&hit?.tagName==='CANVAS'&&document.elementFromPoint(q.x,q.y)===outer;diagnostics.attempts.push({mm,p,back,hit:hit?.id,ok});if(ok)return{point:q,id,diagnostics};}return{point:null,id,diagnostics};})()`);return!!probe?.point;},{timeout:15000,message:'TESTABILITY_GAP: cell OLE SDK coordinate roundtrip и native canvas hit'}).toBe(true);
 expect(probe!.id,'Повторный probe относится к выбранному OLE').toBe(selectedId);
 await session.cdp.evaluate(`(()=>{${frameContext}host.__qaCfDoubleClickEvents=[];const observe=e=>{host.__qaCfDoubleClickEvents.push({type:e.type,trusted:e.isTrusted,x:e.clientX,y:e.clientY,detail:e.detail,target:{id:e.target?.id,tag:e.target?.tagName}});};for(const type of ['pointerdown','mousedown','mouseup','click','dblclick'])hostDoc.addEventListener(type,observe,{capture:true,passive:true});host.__qaCfDoubleClickCleanup=()=>{for(const type of ['pointerdown','mousedown','mouseup','click','dblclick'])hostDoc.removeEventListener(type,observe,true);};return true;})()`);
 try {
 // Явный opt-in: никакого автоматического fallback после double-click.
 // Source: r7-specific/plugins/loader/plugin.ts:122–130 createButton native
 // click→startEditor:421→asc_pluginRun(main.guid,0). Это запуск plugin на
 // selection, пока не доказанное Edit; palette/identity mismatch запрещает Save.
 if(reopenRoute==='ribbon-selection')await click(session,'host',`d.querySelector('#btn-create-chart button')`);
 else for(const type of ['mousePressed','mouseReleased'])await session.cdp.call('Input.dispatchMouseEvent',{type,x:probe!.point!.x,y:probe!.point!.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:2});
 if(reopenRoute==='ribbon-selection'){
  let current: {ready:boolean;palette:boolean;objectId:string|null;identity:unknown}|undefined;
  await expect.poll(async()=>{const state=await session.cdp.evaluate<{ready:boolean;palette:boolean;objectId:string|null;identity:unknown}>(`(()=>{${frameContext}const data=win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData,m=data?.serialize?JSON.parse(data.serialize()):null;return{ready:!!m,palette:!!doc?.querySelector('img[src*="_mono.svg"]'),objectId:win?.Asc?.plugin?.info?.objectId==null?null:String(win.Asc.plugin.info.objectId),identity:m?{id:m.id,chartType:m.chartType,values:m.datasets.map(d=>d.values),dataLinks:m.dataLinks}:null};})()`);current=state;if(state.palette&&!state.ready)throw Error('TESTABILITY_GAP: NOT_SUPPORTED ribbon-selection открыл создание новой диаграммы; Save запрещён');return state.ready;},{timeout:15000,message:'Ribbon selection: ожидается только существующий own chart, не палитра создания'}).toBe(true);
  await writeFile(diagnosticPrefix+'-ribbon-identity.json',JSON.stringify({route:reopenRoute,selectedId,expectedIdentity,actual:current},null,2));
  if(current?.objectId!==selectedId||JSON.stringify(canonical(current.identity))!==JSON.stringify(canonical(expectedIdentity)))throw Error('TESTABILITY_GAP: NOT_SUPPORTED ribbon-selection objectId/model identity mismatch; Save запрещён');
  const after=await models(session);expect(after,'Ribbon selection не создал второй OLE').toHaveLength(1);expect(canonical(after[0])).toEqual(canonical(expected));
 }else await expect.poll(()=>session.cdp.evaluate(`(()=>{${frameContext}return!!win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData;})()`),{timeout:30000,message:'Native double-click открыл cell chart editor'}).toBe(true);
 } finally {
  const diagnostic=await session.cdp.evaluate(`(()=>{${frameContext}const data=win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData,model=data?.serialize?JSON.parse(data.serialize()):null;const state={pluginObjectId:win?.Asc?.plugin?.info?.objectId??null,palette:!!doc?.querySelector('img[src*="_mono.svg"]'),currentIdentity:model?{id:model.id,chartType:model.chartType,values:model.datasets.map(d=>d.values),dataLinks:model.dataLinks}:null,cellOpen:host.__qaDevCellOpen??null,events:host.__qaCfDoubleClickEvents??[],frames:[...hostDoc.querySelectorAll('iframe')].map(f=>({name:f.name,id:f.id,src:f.src,visible:visible(f)})),dialogs:[...hostDoc.querySelectorAll('[role="dialog"],.modal,.modal-dlg,.slider-modal')].filter(visible).map(e=>({className:String(e.className),text:e.textContent?.trim().slice(0,1200)})),hostFocus:hostDoc.hasFocus(),pluginReady:!!win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData};host.__qaCfDoubleClickCleanup?.();delete host.__qaCfDoubleClickCleanup;return state;})()`);
  await writeFile(diagnosticPrefix+'-diagnostic.json',JSON.stringify({route:reopenRoute,expectedIdentity,beforeSelectionProbe,afterSelectionProbe:probe,state:diagnostic},null,2));await shot(session,diagnosticPrefix+'-diagnostic.png');await test.info().attach('Native cell open diagnostics',{path:diagnosticPrefix+'-diagnostic.json',contentType:'application/json'});
 }

}
export function embeddedModel(bytes:Uint8Array):Model|undefined{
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
export async function diskModels(file:string){try{return Object.entries((await unzipArchive(await readFile(file)))).filter(([name])=>/^(ppt|xl)\/embeddings\/.+\.bin$/.test(name)).map(([,bytes])=>embeddedModel(bytes));}catch{return[];}}
export function canonical(value:unknown):unknown{if(Array.isArray(value))return value.map(canonical);if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));return value;}
export async function shot(session:R7Session,file:string){if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: screenshot');const result=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file,Buffer.from(result.data,'base64'));await test.info().attach(path.basename(file),{path:file,contentType:'image/png'});}
const domCtx="const outer=document.querySelector('iframe[name=\"frameEditor\"]'),frame=outer.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]'),win=frame.contentWindow,doc=frame.contentDocument;";
export async function nativeTarget(session:R7Session,expression:string,acknowledgement:'click'|'pointerdown'='click'){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const cdp=session.cdp;let point:{x:number;y:number}|undefined,last:unknown,wheels=0;
 await expect.poll(async()=>{
  const state=await cdp.evaluate<{ready:boolean;point?:{x:number;y:number};wheel?:{x:number;y:number;deltaY:number};diagnostic:unknown}>(`(async()=>{${domCtx}${expression}
   if(!e)return{ready:false,diagnostic:{reason:'target absent'}};
   const r=e.getBoundingClientRect(),style=win.getComputedStyle(e),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
   for(const f of [outer,frame])for(let n=f;n;n=n.parentElement){const t=n.ownerDocument.defaultView.getComputedStyle(n).transform;if(t!=='none'){const m=new DOMMatrixReadOnly(t);if(!m.is2D||Math.abs(m.b)>1e-6||Math.abs(m.c)>1e-6||m.a<=0||m.d<=0)throw new Error('TESTABILITY_GAP: frame transform');}}
   const sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight;
   if(![sx,sy,px,py].every(v=>Number.isFinite(v)&&v>0))throw new Error('TESTABILITY_GAP: frame scale');
   const map=(x,y)=>{const hx=b.x+(frame.clientLeft+x)*px,hy=b.y+(frame.clientTop+y)*py;return{x:a.x+(outer.clientLeft+hx)*sx,y:a.y+(outer.clientTop+hy)*sy,hx,hy};};
   const actualHit=(x,y)=>{const q=map(x,y);return document.elementFromPoint(q.x,q.y)===outer&&outer.contentDocument.elementFromPoint(q.hx,q.hy)===frame;};
   const clip={left:Math.max(0,(-b.x-frame.clientLeft*px)/px,((-a.x)/sx-outer.clientLeft-b.x-frame.clientLeft*px)/px),top:Math.max(0,(-b.y-frame.clientTop*py)/py,((-a.y)/sy-outer.clientTop-b.y-frame.clientTop*py)/py),right:Math.min(win.innerWidth,frame.clientWidth,(outer.contentWindow.innerWidth-b.x-frame.clientLeft*px)/px,((document.defaultView.innerWidth-a.x)/sx-outer.clientLeft-b.x-frame.clientLeft*px)/px),bottom:Math.min(win.innerHeight,frame.clientHeight,(outer.contentWindow.innerHeight-b.y-frame.clientTop*py)/py,((document.defaultView.innerHeight-a.y)/sy-outer.clientTop-b.y-frame.clientTop*py)/py)};let scroller=null;
   const frameAncestors=[];
   for(const [f,level] of [[frame,'host'],[outer,'top']])for(let n=f.parentElement;n;n=n.parentElement){const w=n.ownerDocument.defaultView,st=w.getComputedStyle(n),q=n.getBoundingClientRect(),nx=n.offsetWidth?q.width/n.offsetWidth:1,ny=n.offsetHeight?q.height/n.offsetHeight:1,l=q.left+n.clientLeft*nx,t=q.top+n.clientTop*ny,rr=l+n.clientWidth*nx,bb=t+n.clientHeight*ny;
    const invX=v=>level==='host'?(v-b.x)/px-frame.clientLeft:(((v-a.x)/sx-outer.clientLeft)-b.x)/px-frame.clientLeft;
    const invY=v=>level==='host'?(v-b.y)/py-frame.clientTop:(((v-a.y)/sy-outer.clientTop)-b.y)/py-frame.clientTop;
    if(/auto|scroll|hidden|clip/.test(st.overflowX)){clip.left=Math.max(clip.left,invX(l));clip.right=Math.min(clip.right,invX(rr));}
    if(/auto|scroll|hidden|clip/.test(st.overflowY)){clip.top=Math.max(clip.top,invY(t));clip.bottom=Math.min(clip.bottom,invY(bb));}
    if(/auto|scroll|hidden|clip/.test(st.overflowX+' '+st.overflowY))frameAncestors.push({level,tag:n.tagName,id:n.id,overflowX:st.overflowX,overflowY:st.overflowY,rect:{left:l,top:t,right:rr,bottom:bb}});
   }
   for(let parent=e.parentElement;parent;parent=parent.parentElement){const st=win.getComputedStyle(parent),q=parent.getBoundingClientRect();
    if(/auto|scroll|hidden|clip/.test(st.overflowY)){clip.top=Math.max(clip.top,q.top);clip.bottom=Math.min(clip.bottom,q.bottom);}
    if(/auto|scroll|hidden|clip/.test(st.overflowX)){clip.left=Math.max(clip.left,q.left);clip.right=Math.min(clip.right,q.right);}
    if(!scroller&&/auto|scroll/.test(st.overflowY)&&parent.scrollHeight>parent.clientHeight+1)scroller=parent;
   }
   const x=r.x+r.width/2,y=r.y+r.height/2,left=Math.max(r.left,clip.left),top=Math.max(r.top,clip.top),right=Math.min(r.right,clip.right),bottom=Math.min(r.bottom,clip.bottom),candidates=[];
   if(right-left>4&&bottom-top>4)for(const cy of [top+2,top+(bottom-top)*.25,(top+bottom)/2,bottom-2])for(const cx of [(left+right)/2,left+(right-left)*.25,right-2]){const mapped=map(cx,cy),hit=doc.elementFromPoint(cx,cy),topHit=document.elementFromPoint(mapped.x,mapped.y),hostHit=outer.contentDocument.elementFromPoint(mapped.hx,mapped.hy);candidates.push({cx,cy,mapped,hit:{tag:hit?.tagName,id:hit?.id},topHit:{tag:topHit?.tagName,id:topHit?.id},hostHit:{tag:hostHit?.tagName,id:hostHit?.id},valid:(hit===e||e.contains(hit))&&topHit===outer&&hostHit===frame});}
   const diagnostic={rect:{x:r.x,y:r.y,width:r.width,height:r.height},clip,outerRect:{x:a.x,y:a.y,width:a.width,height:a.height},frameRect:{x:b.x,y:b.y,width:b.width,height:b.height},frameAncestors,candidates,target:{tag:e.tagName,disabled:e.disabled},scrollTop:scroller?.scrollTop};
   const selected=candidates.find(candidate=>candidate.valid);
   if(selected&&style.display!=='none'&&style.visibility!=='hidden'&&!e.disabled){
    await new Promise(resolve=>win.requestAnimationFrame(resolve));const next=e.getBoundingClientRect();
    if(Math.abs(next.x-r.x)<.5&&Math.abs(next.y-r.y)<.5)return{ready:true,point:selected.mapped,diagnostic};
   }
   scroller??=doc.scrollingElement;
   if(scroller&&scroller.scrollHeight>scroller.clientHeight+1){const q=scroller.getBoundingClientRect();
    const left=Math.max(clip.left,q.left),top=Math.max(clip.top,q.top),right=Math.min(clip.right,q.right),bottom=Math.min(clip.bottom,q.bottom);
    if(right>left+2&&bottom>top+2){const wx=(left+right)/2,wy=(top+bottom)/2,deltaY=r.bottom>clip.bottom?400:r.top<clip.top?-400:0;
     if(deltaY&&actualHit(wx,wy))return{ready:false,wheel:{...map(wx,wy),deltaY},diagnostic};}
   }
   return{ready:false,diagnostic};})()`);
  last=state.diagnostic;if(state.ready){point=state.point;return true;}
  if(state.wheel&&wheels<12){await cdp.call('Input.dispatchMouseEvent',{type:'mouseWheel',...state.wheel,deltaX:0,button:'none',buttons:0});wheels++;}
  return false;
 },{timeout:20000,intervals:[100,250,500],message:'Native target видим, не перекрыт и стабилен; реальное wheel прокручивание'}).toBe(true).catch(error=>{throw new Error(String(error)+'; nativeTargetDiagnostic='+JSON.stringify({last,wheels}),{cause:error});});
 if(!point)throw new Error('TESTABILITY_GAP: native point отсутствует');
 await cdp.evaluate(`(()=>{${domCtx}${expression}win.__qaCfTargetEvents=[];for(const type of ['pointerdown','pointerup','click'])e.addEventListener(type,event=>win.__qaCfTargetEvents.push({type,trusted:event.isTrusted,x:event.clientX,y:event.clientY}),{once:true});})()`);
 await cdp.dispatchMouseMove(point.x,point.y);
 const verified=await cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight,hx=(${point.x}-a.x)/sx-outer.clientLeft,hy=(${point.y}-a.y)/sy-outer.clientTop,x=(hx-b.x)/px-frame.clientLeft,y=(hy-b.y)/py-frame.clientTop,hit=doc.elementFromPoint(x,y);return document.elementFromPoint(${point.x},${point.y})===outer&&outer.contentDocument.elementFromPoint(hx,hy)===frame&&(hit===e||e.contains(hit));})()`);
 if(!verified)throw new Error('TESTABILITY_GAP: native target изменился после mouseMove');
 for(const type of ['mousePressed','mouseReleased'])await cdp.call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
 const events=await cdp.evaluate<Array<{type:string;trusted:boolean}>>(`(()=>{${domCtx}return win.__qaCfTargetEvents;})()`);
 await test.info().attach('CF-native-target',{body:Buffer.from(JSON.stringify({expression,point,last,wheels,events})),contentType:'application/json'});
 // Outside-close обрабатывает pointerdown и может заменить canvas до click.
 expect(events.some(event=>event.type===acknowledgement&&event.trusted),'Trusted '+acknowledgement+' получил целевой элемент').toBe(true);
}
export async function storedFileFill(session:R7Session){return session.cdp.evaluate<boolean>(`(()=>{${domCtx}const raw=win.SliderChartEditor.registry.getStorage().getItem('slider_theme');const theme=JSON.parse(raw);const value=theme?.colorScheme?.defaults?.solid?.colors?.[0]?.fromTable;if(typeof value!=='boolean')throw new Error('TESTABILITY_GAP: stored fromTable отсутствует');return value;})()`);}
export async function setFileFill(session:R7Session,value:boolean){const storedBefore=await storedFileFill(session);const settingsAlreadyOpen=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`);if(!settingsAlreadyOpen&&storedBefore===value){await test.info().attach('CF-settings-precondition',{body:Buffer.from(JSON.stringify({storedFromTable:storedBefore,requested:value,action:'ALREADY_SATISFIED'})),contentType:'application/json'});return storedBefore;}if(!settingsAlreadyOpen)await nativeTarget(session,`const e=doc.querySelector('img[src$="settings.svg"]')?.closest('button');`);
 const expression=`const e=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));`;
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return !!e?.querySelector('input');})()`)).toBe(true);
 const before=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return e.querySelector('input').checked;})()`);if(!settingsAlreadyOpen)expect(before,'UI настройка соответствует фактически сохранённой настройке до изменения').toBe(storedBefore);if(before!==value)await nativeTarget(session,expression);
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return e.querySelector('input').checked;})()`)).toBe(value);
 await nativeTarget(session,`const label=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));let panel=label;while(panel&&!panel.querySelector('.header_text'))panel=panel.parentElement;const saves=[...panel?.querySelectorAll('button')??[]].filter(e=>e.textContent.trim()==='Сохранить'&&e.getBoundingClientRect().width>0);if(saves.length!==1)throw new Error('TESTABILITY_GAP: Global settings Save не уникальна');const e=saves[0];`);
 await test.info().attach('CF-settings-after-save',{body:Buffer.from(JSON.stringify({storedFromTable:await storedFileFill(session),panelOpen:await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`)})),contentType:'application/json'});
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}return !!doc.querySelector('img[src$="settings.svg"]');})()`)).toBe(true);
 await expect.poll(()=>storedFileFill(session),{timeout:15000,message:"Global settings действительно сохранили fromTable"}).toBe(value);
 return storedBefore;}
