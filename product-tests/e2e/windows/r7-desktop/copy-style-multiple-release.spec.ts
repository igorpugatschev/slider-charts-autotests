import {createHash} from 'node:crypto';
import {mkdir,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {loadR7Options} from '../../../../src/config/r7-options.js';
import {createBlankPresentation} from '../../../../src/presentation/blank-presentation.js';
import {inspectSliderShapes} from '../../../../src/ooxml/pptx-inspector.js';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';
import {SliderDiagramDriver} from '../../../../src/r7/slider/slider-diagram-driver.js';
import {R7Application,type R7Session} from '../../../../src/r7/windows/r7-application.js';
// Fixture API только создаёт диаграммы и разносит их геометрию.
// Выделение — настоящий Ctrl+click, clipboard/confirm — toolbar и Dialog.
// Basis: 28180/1026354, Wiki1–10; core eb5c5c5, desktop8a987e1.
// SDK geometry — installed R7 2025.4.1; payload→sourcecommit UNKNOWN.
const host=`const outer=document.querySelector('iframe[name="frameEditor"]'),win=outer.contentWindow,doc=outer.contentDocument,api=win.Asc?.editor??win.editor,logic=api.WordControl.m_oLogicDocument,page=logic.CurPage??0,slide=logic.Slides[page];`;
type Model={id:string;chartType:string;dataLabels:unknown[];datasets:Array<{label:unknown;values:unknown[];options:Record<string,unknown>}>;dataLinks?:unknown[];dependencies?:unknown[];chartOptions:{plugins:{legend:{position:string;labels:{color:string;font:{size:number;family:string}}}}}};
type Ole={id:string;model:Model};
test('28180: native два получателя, пустой clipboard, отмена, mixed paste и restart',async()=>{
 test.setTimeout(360000);const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,`copy-style-multiple-${Date.now()}.pptx`);await createBlankPresentation(file);
 let session:R7Session|undefined;const evidence:Record<string,unknown>={task:28180,status:'running',layer:'native selection/clipboard; API fixture geometry'};
 try{
  session=await new R7Application(options).openPresentation(file);evidence.initialHostReady=await copyHostReady(session,file,[]);const slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
  for(const [index,type] of ['bar','bar','line','bar'].entries()){
   await slider.openCreateChart();await slider.selectChartType(type);await slider.createChart();await slider.setData([[null,'A','B'],[`Ряд ${index}`,11+index,-22-index]]);
   if(index===0)await session.cdp.evaluate(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]').contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),controller=f.contentWindow.SliderChartEditor.registry.getEditorController().getChartController(),data=controller.currentChartData;data.chartOptions.plugins??={};data.chartOptions.plugins.legend??={};Object.assign(data.chartOptions.plugins.legend,{display:true,position:'bottom',labels:{color:'#663399',font:{size:16,family:'Arial'}}});controller.update();})()`);
   await slider.saveChart();
  }
  await session.cdp.evaluate(`(()=>{${host}const objects=slide.cSld.spTree.filter(o=>o.isOleObject?.());if(objects.length!==4)throw new Error('FIXTURE_INVALID: нужны четыре OLE');objects.forEach((o,i)=>{const t=o.spPr?.xfrm;if(!t||!['setOffX','setOffY','setExtX','setExtY'].every(k=>typeof t[k]==='function'))throw new Error('TESTABILITY_GAP: SDK fixture geometry');t.setOffX(12+(i%2)*130);t.setOffY(12+Math.floor(i/2)*75);t.setExtX(105);t.setExtY(55);});logic.Recalculate();})()`);
  const initial=await oles(session);evidence.initial=initial;expect(initial).toHaveLength(4);evidence.fixtureHostReady=await copyHostReady(session,file,initial.map(o=>o.model));assertStyle(initial[0]!.model);
  const targets=[initial[1]!.id,initial[2]!.id],protectedTargets=initial.slice(1,3).map(o=>protectedModel(o.model));
  await select(session,targets);await toolbar(session);await dialog(session,/^(ОК|OK)$/i,/выделить.*диаграмм|выберите.*диаграмм|буфер/i);
  expect(await oles(session),'Пустой clipboard не изменяет ни один объект').toEqual(initial);
  await select(session,[initial[0]!.id]);await toolbar(session);await dialog(session,/^(ОК|OK)$/i,/скопирован/i);
  await select(session,targets);await toolbar(session);await dialog(session,/^(Нет|Отмена)$/i,/всем выделенным/i);
  expect(await oles(session),'Отмена нескольких получателей атомарна').toEqual(initial);
  await select(session,targets);await toolbar(session);await dialog(session,/^Да$/i,/всем выделенным/i);
  await expect.poll(async()=>{try{return(await oles(session!)).slice(1,3).map(o=>o.model.chartOptions.plugins.legend.labels.color);}catch{return [];}},{timeout:30000}).toEqual(['#663399','#663399']);
  // Окончание updateSelectedR7Charts наблюдаем по закрытию настоящего modal iframe.
  await expect.poll(()=>activeDialog(session!),{timeout:30000}).toBe(false);
  const after=await oles(session);evidence.after=after;expect(after.map(o=>o.id)).toEqual(initial.map(o=>o.id));
  expect(after[0]).toEqual(initial[0]);expect(after[3]).toEqual(initial[3]);
  for(let i=1;i<=2;i++){assertStyle(after[i]!.model);expect(protectedModel(after[i]!.model)).toEqual(protectedTargets[i-1]);}
  evidence.beforeFinalSaveHost=await copyHostReady(session,file,after.map(o=>o.model));const mtime=(await stat(file)).mtimeMs;await nativeSave(session);
  await expect.poll(async()=>{try{return{written:(await stat(file)).mtimeMs>mtime,models:(await inspectSliderShapes(file)).filter(o=>o.storage==='ole').map(o=>o.model)};}catch{return null;}},{timeout:30000}).toEqual({written:true,models:after.map(o=>o.model)});
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);evidence.restartHostReady=await copyHostReady(session,file,after.map(o=>o.model));
  await expect.poll(async()=>{try{return(await oles(session!)).map(o=>o.model);}catch{return [];}},{timeout:30000}).toEqual(after.map(o=>o.model));evidence.restored=await oles(session);evidence.status='passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);if(session)await captureHostFailure(session,file,evidence);if(session){try{evidence.actual=await oles(session);evidence.selection=await selectedIds(session);evidence.nativePoints=await session.cdp.evaluate(`(()=>{${host}return win.__qaMultiNativePoints??[];})()`);}catch(e){evidence.diagnosticError=String(e);}if(session.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,'-failure.png'),Buffer.from(shot.data,'base64'));}catch(e){evidence.screenshotError=String(e);}}throw error;
 }finally{try{await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
function assertStyle(model:Model){expect(model.chartOptions.plugins.legend).toMatchObject({position:'bottom',labels:{color:'#663399',font:{size:16,family:'Arial'}}});}
function protectedModel(model:Model){return{type:model.chartType,labels:model.dataLabels,datasets:model.datasets.map(d=>({label:d.label,values:d.values,data:d.options.data,type:d.options.type,stack:d.options.stack,indexAxis:d.options.indexAxis,order:d.options.order})),links:model.dataLinks,dependencies:model.dependencies};}
async function oles(session:R7Session){return session.cdp.evaluate<Ole[]>(`(()=>{${host}return slide.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>({id:String(o.Get_Id?.()??o.Id??o.id),model:JSON.parse(o.m_sData)}));})()`);}
async function selectedIds(session:R7Session){return session.cdp.evaluate<string[]>(`(()=>{${host}return(slide.graphicObjects?.selectedObjects??[]).filter(o=>o.isOleObject?.()).map(o=>String(o.Get_Id?.()??o.Id??o.id)).sort();})()`);}
async function select(session:R7Session,ids:string[]){if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP');await clearNativeSelection(session);for(const [index,id] of ids.entries()){
 let p:{x:number;y:number}|null=null;
 await expect.poll(async()=>{p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${host}const o=slide.cSld.spTree.find(o=>String(o.Get_Id?.()??o.Id??o.id)===${JSON.stringify(id)}),t=o?.spPr?.xfrm,drawing=api.WordControl.m_oDrawingDocument;if(!t||typeof drawing?.ConvertCoordsToCursorWR!=='function'||typeof drawing.ConvertCoordsFromCursor2!=='function')throw new Error('TESTABILITY_GAP: SDK readonly coordinate transform');const a=outer.getBoundingClientRect(),word=api.WordControl,controller=logic.GetCurrentController?.(),attempts=[];let chosen=null;for(const[fx,fy]of [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75],[.15,.5],[.85,.5],[.5,.15],[.5,.85]]){const mm={x:t.offX+t.extX*fx,y:t.offY+t.extY*fy},point=drawing.ConvertCoordsToCursorWR(mm.x,mm.y,page,null),x=point.X+word.X,y=point.Y+word.Y,back=drawing.ConvertCoordsFromCursor2(x,y),hit=doc.elementFromPoint(x,y),r=hit?.getBoundingClientRect(),valid=!point.Error&&[x,y].every(Number.isFinite)&&back.Page===page&&Math.abs(back.X-mm.x)<=1&&Math.abs(back.Y-mm.y)<=1&&x>=0&&y>=0&&x<win.innerWidth&&y<win.innerHeight&&hit?.tagName==='CANVAS'&&['id_viewer_overlay','id_viewer'].includes(hit.id)&&!!r?.width&&!!r.height;attempts.push({mm,p:point,word:{x:word.X,y:word.Y},native:{x:a.x+x,y:a.y+y},back,hit:hit?{tag:hit.tagName,id:hit.id,className:String(hit.className),rect:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null}:null,valid});if(valid){chosen={x:a.x+x,y:a.y+y};break;}}win.__qaMultiNativePoints??=[];win.__qaMultiNativePoints.push({id:${JSON.stringify(id)},attempts,dpr:win.devicePixelRatio,slideRect:drawing.SlideCurrectRect,viewport:{width:win.innerWidth,height:win.innerHeight},notes:logic.FocusOnNotes,controllerIsSlide:controller===slide.graphicObjects,selected:(controller?.selectedObjects??[]).map(o=>String(o.Get_Id?.()??o.Id??o.id))});win.__qaMultiNativePoints=win.__qaMultiNativePoints.slice(-40);return chosen;})()`);return p!==null;},{timeout:10000,message:'TESTABILITY_GAP: native OLE interior имеет видимый hit canvas и обратимые SDK координаты'}).toBe(true);
 await session.cdp.dispatchMouseClick(p!.x,p!.y,index===0?0:2);
 await expect.poll(()=>selectedIds(session),{timeout:10000,message:'Реальное host выделение соответствует native click'}).toEqual(ids.slice(0,index+1).sort());
}}
async function toolbar(session:R7Session){const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${host}const e=doc.querySelector('#btn-copy-style button'),r=e?.getBoundingClientRect(),a=outer.getBoundingClientRect();if(!r?.width||e.disabled)throw new Error('TESTABILITY_GAP: toolbar');return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(p.x,p.y);}
async function dialog(session:R7Session,button:RegExp,message:RegExp){let p:{x:number;y:number}|null=null;await expect.poll(async()=>{p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${host}for(const frame of doc.querySelectorAll('iframe')){const child=frame.contentDocument;if(!child)continue;const modal=child.querySelector('dialog[open]');if(!modal||!new RegExp(${JSON.stringify(message.source)},'i').test(modal.textContent))continue;if(modal.getAnimations({subtree:true}).some(a=>a.playState==='running'))continue;const e=[...modal.querySelectorAll('.dialog_buttons button')].find(e=>new RegExp(${JSON.stringify(button.source)},'i').test(e.textContent.trim()));if(!e)continue;const r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();if(r.width&&r.height&&e.contains(child.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};}return null;})()`);return !!p;},{timeout:10000,message:'Штатный диалог и кнопка соответствуют native действию'}).toBe(true);await session.cdp.dispatchMouseClick(p!.x,p!.y);await expect.poll(()=>activeDialog(session),{timeout:10000}).toBe(false);}
async function activeDialog(session:R7Session){return session.cdp.evaluate<boolean>(`(()=>{${host}return [...doc.querySelectorAll('iframe')].some(f=>!!f.contentDocument?.querySelector('dialog[open]'));})()`);}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error("TESTABILITY_GAP: native save");const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${host}const r=doc.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(p.x,p.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});}

async function clearNativeSelection(session:R7Session){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP');
 let p:{x:number;y:number}|null=null;
 await expect.poll(async()=>{p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${host}
 const drawing=api.WordControl.m_oDrawingDocument,word=api.WordControl,a=outer.getBoundingClientRect(),objects=slide.cSld.spTree.filter(o=>o.spPr?.xfrm),attempts=[];
 const candidates=[{x:5,y:5},{x:280,y:5},{x:5,y:160},{x:280,y:160},{x:130,y:75}];
 for(let y=5;y<=165;y+=10)for(let x=5;x<=295;x+=10)candidates.push({x,y});
 let chosen=null;
 for(const mm of candidates){if(objects.some(o=>{const t=o.spPr.xfrm;return mm.x>=t.offX-2&&mm.x<=t.offX+t.extX+2&&mm.y>=t.offY-2&&mm.y<=t.offY+t.extY+2;}))continue;
 const point=drawing.ConvertCoordsToCursorWR(mm.x,mm.y,page,null),x=point.X+word.X,y=point.Y+word.Y,back=drawing.ConvertCoordsFromCursor2(x,y),hit=doc.elementFromPoint(x,y);
 const valid=!point.Error&&[x,y].every(Number.isFinite)&&back.Page===page&&Math.abs(back.X-mm.x)<=1&&Math.abs(back.Y-mm.y)<=1&&x>=0&&y>=0&&x<win.innerWidth&&y<win.innerHeight&&hit?.tagName==='CANVAS'&&['id_viewer_overlay','id_viewer'].includes(hit.id)&&!objects.some(o=>{const t=o.spPr.xfrm;return back.X>=t.offX-2&&back.X<=t.offX+t.extX+2&&back.Y>=t.offY-2&&back.Y<=t.offY+t.extY+2;});
 if(attempts.length<20)attempts.push({mm,native:{x:a.x+x,y:a.y+y},back,hit:hit?{tag:hit.tagName,id:hit.id,className:String(hit.className)}:null,valid});
 if(valid){chosen={x:a.x+x,y:a.y+y};break;}}
 win.__qaMultiNativePoints??=[];win.__qaMultiNativePoints.push({phase:'clear',attempts,chosen,focus:doc.activeElement?.id,notes:logic.FocusOnNotes});win.__qaMultiNativePoints=win.__qaMultiNativePoints.slice(-40);return chosen;})()`);return p!==null;},{timeout:15000,message:'TESTABILITY_GAP: видимая пустая область слайда вне всех shapes после закрытия modal'}).toBe(true);
 await session.cdp.dispatchMouseClick(p!.x,p!.y,0);await expect.poll(()=>selectedIds(session),{timeout:10000,message:'Native blank click снял прежнее выделение до следующего выбора'}).toEqual([]);
}

function canonicalModelIdentity(value:unknown):unknown{if(Array.isArray(value))return value.map(canonicalModelIdentity);if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonicalModelIdentity(item)]));return value;}
async function copyHostReady(session:R7Session,file:string,models:unknown[]){
 const expected={title:path.basename(file),slides:1,count:models.length,types:models.map(m=>(m as {chartType?:string}).chartType),sha:createHash('sha256').update(JSON.stringify(canonicalModelIdentity(models))).digest('hex')};
 const read=()=>session.cdp.evaluate<{title:string|null;slides:number;models:unknown[];load:{kind:string;value:unknown;docInfo:Record<string,unknown>}}|null>(`(()=>{const visible=e=>{const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(n.hidden||s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;},frames=[...document.querySelectorAll('iframe[name="frameEditor"]')].filter(visible);if(frames.length!==1)return null;const f=frames[0],w=f?.contentWindow,api=w?.Asc?.editor??w?.editor,logic=api?.WordControl?.m_oLogicDocument;if(!logic?.Slides)return null;const scalar=v=>['boolean','number','string'].includes(typeof v)?v:v==null?null:'NON_SCALAR',kind=typeof api.isDocumentLoadComplete;let value=null;try{value=scalar(kind==='function'?api.isDocumentLoadComplete():api.isDocumentLoadComplete);}catch{value='READ_ERROR';}const docInfo=Object.fromEntries(['Format','OfflineApp','ViewMode','ReadOnly','IsLocalFile'].map(k=>[k,scalar(api.DocInfo?.[k])]));return{load:{kind,value,docInfo},title:new URL(location.href).searchParams.get('title'),slides:logic.Slides.length,models:logic.Slides.flatMap(s=>s.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>JSON.parse(o.m_sData)))};})()`);
 await expect.poll(async()=>{const observed=await read();return observed?.load??null;},{timeout:30000,message:'TEST_PRECONDITION: actual SDK isDocumentLoadComplete; missing method UNKNOWN'}).toMatchObject({value:true});
 let ready:Awaited<ReturnType<typeof read>>=null;
 await expect.poll(async()=>{ready=await read();return ready?{title:ready.title,slides:ready.slides,count:ready.models.length,types:ready.models.map(m=>(m as {chartType?:string}).chartType),sha:createHash('sha256').update(JSON.stringify(canonicalModelIdentity(ready.models))).digest('hex')}:null;},{timeout:30000,message:'TEST_PRECONDITION: filename/host slide/OLE count/type/SHA перед openExisting или disk save'}).toEqual(expected);
 const exact=await read();
 expect(exact&&{title:exact.title,slides:exact.slides,models:exact.models},'Полная SDK модель после подтверждения identity').toEqual({title:path.basename(file),slides:1,models});
}

async function captureHostFailure(session:R7Session,file:string,evidence:Record<string,unknown>){
 try{evidence.hostFailure=await session.cdp.evaluate(`(()=>({title:new URL(location.href).searchParams.get('title'),frames:[...document.querySelectorAll('iframe[name="frameEditor"]')].map(f=>{const r=f.getBoundingClientRect(),s=getComputedStyle(f),w=f.contentWindow,a=w?.Asc?.editor??w?.editor,l=a?.WordControl?.m_oLogicDocument,objects=l?.Slides?.flatMap(x=>x.cSld.spTree.filter(o=>o.isOleObject?.()))??[];let load=null;try{load=typeof a?.isDocumentLoadComplete==='function'?a.isDocumentLoadComplete():a?.isDocumentLoadComplete;}catch{}return{visible:r.width>0&&r.height>0&&!f.hidden&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0,rect:{x:r.x,y:r.y,width:r.width,height:r.height},srcPath:new URL(f.src,location.href).pathname,load:typeof load==='boolean'?load:null,slides:l?.Slides?.length??null,oleCount:objects.length,oles:objects.slice(0,20).map(o=>{let type=null;try{type=JSON.parse(o.m_sData)?.chartType??null;}catch{}return{id:String(o.Get_Id?.()??o.Id??''),type};}),thumbnailCount:'NO_KNOWN_SELECTOR'};})}))()`);}catch(error){evidence.hostFailureError=String(error);}
 if(session.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,'-failure.png'),Buffer.from(shot.data,'base64'));}catch(error){evidence.hostScreenshotError=String(error);}
}