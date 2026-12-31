import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient, type CdpEventCapture } from "../../../../src/r7/cdp/cdp-client.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
const ctx = 'const outer=document.querySelector(\'iframe[name="frameEditor"]\'),frame=outer.contentDocument.querySelector(\'iframe[name="pluginFrameEditor"]\'),doc=frame.contentDocument,win=frame.contentWindow,c=win.SliderChartEditor.registry.getEditorController().getChartController(),d=c.currentChartData;';

type DomState={source:{x:number;y:number;css:string;selector:string};receiver:{x:number;y:number;css:string;selector:string};protectedValues:unknown;neighbors:string[];model:unknown};
for(const renderer of ['table','gantt'] as const)test('28234: '+renderer+' DOM native sampling/cancel/apply/restart',async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,'eyedropper-dom-'+renderer+'-'+Date.now()+'.pptx');await createBlankPresentation(file);let session:R7Session|undefined;const exceptionCaptures:CdpEventCapture[]=[];
 const evidence:Record<string,unknown>={renderer,status:'running',oracle:'known opaque fill + computed CSS + native CDP screenshot, not product domToCanvas'};
 try{
  session=await new R7Application(options).openPresentation(file);if(session.cdp instanceof CdpClient){await session.cdp.call('Runtime.enable');exceptionCaptures.push(session.cdp.captureEvents('Runtime.exceptionThrown',30));}let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
  if(renderer==='table')await nativeCreateTable(session);else{await slider.openCreateChart();await slider.selectChartType('gantt');await slider.createChart();}
  await session.cdp.evaluate(`(()=>{${ctx}
    const fill=value=>({type:'solid',colors:[{value,pattern:'none',alpha:100,...(${JSON.stringify(renderer)}==='table'?{fromTable:true}:{})}]});
    if(${JSON.stringify(renderer)}==='gantt'&&d.contexts.style)d.contexts.style.useGradient=false;
    if(${JSON.stringify(renderer)}==='table'){
      d.data.values=[[41,42,43].map((v,i)=>({value:{v,m:String(v),ct:{t:'n',fa:'General'}},customFormat:{background:fill(i===0?'#9955aa':i===1?'#1255aa':'#33aa55')},usedFormat:{background:true}}))];
      d.data.columns={offset:0,sizes:[100,100,100],init:3,count:3};d.data.rows={offset:0,sizes:[80],init:1,count:1};c.service.clearCache();c.update();
    }else{
      if(d.tasks.length<2)throw new Error('FIXTURE_INVALID: нужны две задачи');
      for(const [i,task] of d.tasks.entries()){task.color=fill(i===0?'#9955aa':i===1?'#1255aa':'#33aa55');task.amountDone=0;task.label='';task.border={...task.border,size:0};c.updateTask(task);}
    }
  })()`);
  await expect.poll(async()=>{try{return(await domState(session!,renderer)).source.css;}catch{return ''; }},{timeout:15000}).toBe('rgb(18, 85, 170)');
  const beforeInitialSelection=await domState(session,renderer);evidence.beforeInitialSelection=beforeInitialSelection;if(renderer==='table')evidence.fixtureBinding='Explicit fromTable:true — canonical inherited cellFill mode; cancel exact model';
  // Task construction нормализует order при первом native выборе. Cancel
  // сравнивается с состоянием после выбора, не с незавершённой fixture.
  await session.cdp.dispatchMouseClick(beforeInitialSelection.receiver.x,beforeInitialSelection.receiver.y);
  if(renderer==='gantt')await expect.poll(async()=>session!.cdp.evaluate<boolean>(`(()=>{${ctx}return d.tasks.every(t=>Number.isFinite(t.order));})()`),{timeout:15000,message:'Gantt task model завершил штатную нормализацию order'}).toBe(true);
  evidence.initialSelectionCleanup=await clearFloatingMenus(session);
  const baseline=await domState(session,renderer);evidence.baseline=baseline;expect(baseline.receiver.css).toBe('rgb(153, 85, 170)');
  expect(baseline.protectedValues,'Первый выбор не изменяет данные').toEqual(beforeInitialSelection.protectedValues);
  const rawBefore=await screenshotPixel(session,baseline.source);expect(rawBefore).toEqual([18,85,170,255]);evidence.originalPixel=rawBefore;
  await domPicker(session,renderer);let active=await domState(session,renderer);
  // Screenshot после открытия до hover ловит перекрытие source popup/overlay.
  expect(await screenshotPixel(session,active.source),'исходная точка действительно видна после открытия picker').toEqual(rawBefore);
  await hover(session,active.source);await expect.poll(()=>pickerPreview(session!),{timeout:10000}).toBe('#1255aa');
  expect(await screenshotPixel(session,active.source),'hover сохраняет исходный DOM RGB').toEqual(rawBefore);
  await key(session,'Escape','Escape',27);await expect.poll(()=>overlay(session!)).toBe(false);
  const cancelled=await domState(session,renderer);evidence.cancelled=cancelled;expect(cancelled.model).toEqual(baseline.model);expect(cancelled.protectedValues).toEqual(baseline.protectedValues);
  await domPicker(session,renderer);active=await domState(session,renderer);expect(await screenshotPixel(session,active.source)).toEqual(rawBefore);
  await hover(session,active.source);await expect.poll(()=>pickerPreview(session!),{timeout:10000}).toBe('#1255aa');
  await session.cdp.dispatchMouseClick(active.source.x,active.source.y);await key(session,'Escape','Escape',27);
  await expect.poll(async()=>(await domState(session!,renderer)).receiver.css).toBe('rgb(18, 85, 170)');
  evidence.afterApplyMenuCleanup=await clearFloatingMenus(session);
  const after=await domState(session,renderer);evidence.after=after;expect(after.source.css).toBe(baseline.source.css);expect(after.neighbors).toEqual(baseline.neighbors);expect(after.protectedValues).toEqual(baseline.protectedValues);
  expect(await screenshotPixel(session,after.receiver)).toEqual(rawBefore);expect(await screenshotPixel(session,after.source)).toEqual(rawBefore);
  try{evidence.nativePickerTraceBeforeRestart=await session.cdp.evaluate(`(()=>{${ctx}return (win.__qaEyeDomTrace??[]).slice(-128);})()`);}catch(error){evidence.traceCaptureError=String(error);}
  const beforeWrite=(await stat(file)).mtimeMs;evidence.saveExpected=after.model;await slider.saveChart();await nativeSave(session);
  await expect.poll(async()=>{try{const models=(await inspectSliderShapes(file)).filter(s=>s.storage==='ole'),mtime=(await stat(file)).mtimeMs;const match=savedModelMatches(after.model,models[0]?.model);evidence.diskLast={count:models.length,mtime,beforeWrite,match,model:models[0]?.model};return models.length===1&&mtime>beforeWrite&&match;}catch{return false;}},{timeout:30000}).toBe(true);
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});await clearFloatingMenus(session);
  await expect.poll(async()=>{try{return(await domState(session!,renderer)).receiver.css;}catch{return '';}},{timeout:15000}).toBe('rgb(18, 85, 170)');
  const restored=await domState(session,renderer);evidence.restored=restored;expect(restored.protectedValues).toEqual(baseline.protectedValues);expect(restored.source.css).toBe(baseline.source.css);expect(restored.neighbors).toEqual(baseline.neighbors);expect(await screenshotPixel(session,restored.receiver)).toEqual(rawBefore);evidence.status='passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);if(session?.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,'-failure.png'),Buffer.from(shot.data,'base64'));}catch{/* Диагностика. */}throw error;
 }finally{try{if(session)try{evidence.pickerLifecycle=await pickerSnapshot(session,'finally');evidence.nativePickerTrace=await session.cdp.evaluate(`(()=>{${ctx}return (win.__qaEyeDomTrace??[]).slice(-128);})()`);}catch(error){evidence.pickerDiagnosticError=String(error);}evidence.runtimeExceptions=exceptionCaptures.flatMap(capture=>capture.events.map(event=>{const details=event.exceptionDetails as {text?:string;exception?:{className?:string};stackTrace?:{callFrames?:Array<{functionName?:string;lineNumber?:number}>}}|undefined;return{timestamp:event.timestamp,text:details?.text?.slice(0,100),className:details?.exception?.className,frames:details?.stackTrace?.callFrames?.slice(0,8).map(frame=>({functionName:frame.functionName,lineNumber:frame.lineNumber}))};}));exceptionCaptures.forEach(capture=>capture.stop());await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
// Save добавляет только доказанную пустую spreadsheet metadata; прочие пути exact.
function savedModelMatches(expected:unknown,actual:unknown){
 if(!actual)return false;const before=structuredClone(expected) as {contexts?:{spreadsheet?:unknown}},after=structuredClone(actual) as {contexts?:{spreadsheet?:unknown}};
 if(before.contexts?.spreadsheet===undefined&&after.contexts?.spreadsheet!==undefined){
  if(JSON.stringify(after.contexts.spreadsheet)!==JSON.stringify({sizes:[],conditionFormats:[[]]}))return false;
  delete after.contexts.spreadsheet;
 }
 return JSON.stringify(before)===JSON.stringify(after);
}
async function domState(session:R7Session,renderer:string):Promise<DomState>{return session.cdp.evaluate(`(()=>{${ctx}
 const elements=${JSON.stringify(renderer)}==='table'?[...doc.querySelectorAll('.table_container .cell[data-cell]')]:d.tasks.map(t=>doc.querySelector('.sg-task[data-task-id="'+t.id+'"]'));
 const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 const point=e=>{if(!e)throw new Error('FIXTURE_INVALID: DOM отсутствует');const r=e.getBoundingClientRect();if(r.width<20||r.height<10)throw new Error('FIXTURE_INVALID: DOM не видим');return{x:Math.round(a.x+b.x+r.x+r.width*.25),y:Math.round(a.y+b.y+r.y+r.height*.25),css:win.getComputedStyle(e).backgroundColor,selector:e.matches('.cell[data-cell]')?'.cell[data-cell="'+e.dataset.cell+'"]':'.sg-task[data-task-id="'+e.dataset.taskId+'"]'};};
 const protectedValues=${JSON.stringify(renderer)}==='table'?d.data.values.map(row=>row.map(cell=>cell.value)):d.tasks.map(t=>({id:t.id,from:t.from,to:t.to,rowId:t.rowId,amountDone:t.amountDone}));
 return{neighbors:elements.slice(2).map(e=>win.getComputedStyle(e).backgroundColor),receiver:point(elements[0]),source:point(elements[1]),protectedValues,model:JSON.parse(d.serialize())};})()`);}
async function screenshotPixel(session:R7Session,p:{x:number;y:number;selector:string}){
 await pickerSnapshot(session,'before-screenshot');let diagnostic:unknown,pixel:number[]|undefined;
 try{await expect.poll(async()=>{
  const hit=await session.cdp.evaluate<{direct:boolean;disabledPicker:boolean;details:unknown}>(`(()=>{${ctx}
   const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),target=doc.querySelector(${JSON.stringify(p.selector)}),e=doc.elementFromPoint(${p.x}-a.x-b.x,${p.y}-a.y-b.y);
   const chain=[];for(let node=e;node&&chain.length<6;node=node.parentElement){const st=win.getComputedStyle(node);chain.push({tag:node.tagName,classes:String(node.className),background:st.backgroundColor,opacity:st.opacity,pointerEvents:st.pointerEvents});}
   const st=target?win.getComputedStyle(target):null;
   return{direct:!!e&&!!e.closest(${JSON.stringify(p.selector)}),disabledPicker:!!doc.querySelector('.eyedropper-overlay')&&c.container.classList.contains('no-events')&&!!target&&c.container.contains(target)&&st?.pointerEvents==='none',details:{chain,target:{selector:${JSON.stringify(p.selector)},css:st?.backgroundColor,pointerEvents:st?.pointerEvents},picker:!!doc.querySelector('.eyedropper-overlay'),noEvents:c.container.classList.contains('no-events')}};})()`);
  diagnostic=hit.details;if(hit.direct)return true;
  if(hit.disabledPicker){pixel=await rawScreenshotPixel(session,p);return JSON.stringify(pixel)===JSON.stringify([18,85,170,255]);}
  return false;
 },{timeout:10000,message:'DOM point либо real hit, либо штатный pointer-events:none picker с независимым видимым RGB'}).toBe(true);
 }catch(error){try{pixel=await rawScreenshotPixel(session,p);}catch{/* Диагностический pixel не заменяет исходную ошибку. */}throw new Error(String(error)+'; hitDiagnostic='+JSON.stringify({diagnostic,pixel}),{cause:error});}
 return pixel??rawScreenshotPixel(session,p);
}
async function rawScreenshotPixel(session:R7Session,p:{x:number;y:number}){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: screenshot CDP');
 const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png',clip:{x:p.x,y:p.y,width:1,height:1,scale:1},captureBeyondViewport:false});
 return session.cdp.evaluate<number[]>(`new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;const context=canvas.getContext('2d');context.drawImage(image,0,0,1,1);resolve([...context.getImageData(0,0,1,1).data]);};image.onerror=()=>reject(new Error('CDP screenshot decode'));image.src=${JSON.stringify('data:image/png;base64,'+shot.data)};})`);
}
async function nativeCreateTable(session:R7Session){const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const frame=document.querySelector('iframe[name="frameEditor"]'),doc=frame.contentDocument,r=doc.querySelector('#btn-create-table button')?.getBoundingClientRect(),a=frame.getBoundingClientRect();if(!r?.width)throw new Error('TESTABILITY_GAP: создать таблицу');return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(p.x,p.y);await expect.poll(async()=>{try{return(await domState(session,'table')).source.css;}catch{return '';}},{timeout:15000}).not.toBe('');}
async function domPicker(session:R7Session,renderer:string){await installPickerTrace(session);await pickerSnapshot(session,'before-picker-escape');await key(session,'Escape','Escape',27);const state=await domState(session,renderer);await session.cdp.dispatchMouseClick(state.receiver.x,state.receiver.y);
 await nativeElement(session,renderer==='table'?"const e=[...doc.querySelectorAll('.contextMenu-item')].find(e=>e.querySelector('.menu-option_name')?.textContent.trim()==='Цвет фона'&&e.getBoundingClientRect().width>0);":"const e=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList')?.children[0];");
 // FillColorSelect source: цвет первый, pattern второй; .color присутствует и в pattern.
 await nativeElement(session,"const e=[...doc.querySelectorAll('.contextMenu .select_readonly_input')].find(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&win.getComputedStyle(e).display!=='none'&&!/Без штриховки|По диагонали/.test(e.textContent??''));");
 await nativeElement(session,"const e=[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].find(e=>/Пипетка|Eyedropper/i.test(e.textContent??'')&&e.getBoundingClientRect().width>0);");await expect.poll(()=>overlay(session),{timeout:15000}).toBe(true);await pickerSnapshot(session,'picker-overlay-true-immediate');
}
async function clearFloatingMenus(session:R7Session){
 await key(session,'Escape','Escape',27);await expect.poll(()=>overlay(session),{timeout:10000}).toBe(false);
 const point=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${ctx}
 const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 const forbidden='.contextMenu,.select-dropdown_options,.radial-menu,.cell,.sg-task,.sg-milestone-mark,button,input,textarea,[contenteditable=true],.sg-table-cell';
 const probes=[.95,.05,.85,.15,.5].flatMap(x=>[.95,.9,.05,.15,.75].map(y=>({x:Math.round(win.innerWidth*x),y:Math.round(win.innerHeight*y)})));
 const local=probes.find(p=>{const e=doc.elementFromPoint(p.x,p.y);return e&&!e.closest(forbidden);});
 if(!local)throw new Error('TESTABILITY_GAP: blank editor point не найден');
 return{x:a.x+b.x+local.x,y:a.y+b.y+local.y};})()`);
 await session.cdp.dispatchMouseClick(point.x,point.y);await hover(session,point);await key(session,'Escape','Escape',27);return{point,method:'native blank click/move/ESC'};
}
async function pickerSnapshot(session:R7Session,stage:string){return session.cdp.evaluate(`(()=>{${ctx}
 const surfaces=[];const scan=(surface,name,depth)=>{if(!surface||depth>3)return;const nodes=[...surface.querySelectorAll('.eyedropper-overlay,.eyedropper-preview,.no-events,.pcr-app,.contextMenu')].slice(0,30).map(e=>{const view=surface.defaultView,st=view.getComputedStyle(e),r=e.getBoundingClientRect();return{tag:e.tagName,classes:String(e.className),hidden:e.hidden,pointerEvents:st.pointerEvents,opacity:st.opacity,display:st.display,visible:r.width>0&&r.height>0};});surfaces.push({name,nodes});for(const frame of [...surface.querySelectorAll('iframe')].slice(0,8)){try{scan(frame.contentDocument,frame.name||'iframe',depth+1);}catch{/* cross-origin не читается */}}};scan(document,'host',0);
 const result={stage:${JSON.stringify(stage)},time:Date.now(),surfaces,controller:{chartType:d.chartType,noEvents:c.container.classList.contains('no-events'),handleEvents:c.contextMenuController.handleEvents,activeMenuClass:c.contextMenuController.activeMenu?.constructor?.name}};
 const trace=win.__qaEyeDomTrace??(win.__qaEyeDomTrace=[]);trace.push(result);if(trace.length>128)trace.shift();return result;})()`);}
async function installPickerTrace(session:R7Session){await session.cdp.evaluate(`(()=>{${ctx}if(win.__qaEyeDomTraceInstalled)return;win.__qaEyeDomTraceInstalled=true;win.__qaEyeDomTrace=[];
 const append=value=>{const trace=win.__qaEyeDomTrace;trace.push(value);if(trace.length>128)trace.shift();};
 for(const type of ['mousedown','mouseup','click','keydown','keyup'])doc.addEventListener(type,event=>{const target=event.target;append({stage:'native-event',time:Date.now(),type,code:event.code,button:event.button,trusted:event.isTrusted,target:{tag:target?.tagName,classes:String(target?.className??'').slice(0,160)},picker:!!doc.querySelector('.eyedropper-overlay'),noEvents:c.container.classList.contains('no-events')});},{capture:true});
 const observer=new win.MutationObserver(records=>{for(const record of records)for(const[kind,nodes]of [['added',record.addedNodes],['removed',record.removedNodes]])for(const node of nodes){if(node instanceof win.Element&&(node.matches('.eyedropper-overlay,.eyedropper-preview')||node.querySelector('.eyedropper-overlay,.eyedropper-preview')))append({stage:'picker-dom-lifecycle',time:Date.now(),kind,tag:node.tagName,classes:String(node.className)});}});observer.observe(doc.body,{childList:true,subtree:true});})()`);}
async function overlay(session:R7Session){return session.cdp.evaluate<boolean>(`(()=>{${ctx}return !!doc.querySelector('.eyedropper-overlay');})()`);}
async function nativeElement(session: R7Session, expression: string) {
  let point:{x:number;y:number}|null=null;
  await expect.poll(async()=>{point=await session.cdp.evaluate<{x:number;y:number}|null>(`(async()=>{${ctx}${expression}
   const r=e?.getBoundingClientRect();if(!r?.width||!r.height)return null;
   const x=r.x+r.width/2,y=r.y+r.height/2,st=win.getComputedStyle(e),hit=doc.elementFromPoint(x,y);
   if(x<0||y<0||x>=win.innerWidth||y>=win.innerHeight||st.display==='none'||st.visibility==='hidden'||!(hit===e||e.contains(hit)))return null;
   await new Promise(resolve=>win.requestAnimationFrame(resolve));const next=e.getBoundingClientRect();if(Math.abs(next.x-r.x)>.5||Math.abs(next.y-r.y)>.5)return null;
   const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+x,y:a.y+b.y+y};})()`);return point!==null;},{timeout:15000,intervals:[100,250,500],message:'Native menu target готов: viewport/hit/stable rect'}).toBe(true);
  if(!point)throw new Error('TESTABILITY_GAP: menu native point отсутствует');const p=point as {x:number;y:number};
  if(/Пипетка|Eyedropper/.test(expression)){if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');await hover(session,p);await pickerSnapshot(session,'palette-hover-before-down');await session.cdp.call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});await pickerSnapshot(session,'palette-after-down');await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1});await pickerSnapshot(session,'palette-after-up');}else await session.cdp.dispatchMouseClick(p.x,p.y);
}
async function pickerPreview(session: R7Session) { const value=await session.cdp.evaluate<string>(`(() => { ${ctx} return doc.querySelector('.eyedropper-color-display')?.textContent?.trim().toLowerCase()??''; })()`);return /^#[0-9a-f]{3}$/.test(value)?'#'+value.slice(1).split('').map(x=>x+x).join(''):value; }
async function hover(session:R7Session,point:{x:number;y:number}) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native pointer'); await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y,button:'none',buttons:0}); }
async function key(session:R7Session,value:string,code:string,virtualKey:number) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native keyboard');for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:value,code,windowsVirtualKeyCode:virtualKey,modifiers:0}); }
async function nativeSave(session:R7Session) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native keyboard');const point=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),r=f.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=f.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(point.x,point.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2}); }
