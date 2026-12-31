import {createHash} from "node:crypto";
import {copyFile,mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";
const context="const outer=document.querySelector('iframe[name=\"frameEditor\"]');const frame=outer.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]');const doc=frame.contentDocument,win=frame.contentWindow;const controller=win.SliderChartEditor.registry.getEditorController().getChartController(),data=controller.currentChartData;";
type State={tasks:Array<{id:string;from:number;to:number;label:unknown;text:string|null;fontSize:number|null;color:string|null;fontWeight:string|null;dateRect:{top:number;bottom:number;left:number;right:number}|null;taskRect:{top:number;bottom:number;left:number;right:number}|null}>;selected:string[];selectionTypes:string[]};
for(const count of [1,2,3])test("28486: "+count+" даты задачи — массовая позиция и формат",async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,"gantt-date-selection-"+count+"-"+Date.now()+".pptx");await createBlankPresentation(file);expect(await inspectSliderShapes(file)).toEqual([]);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={count,status:"running"};
 try{
  session=await new R7Application(options).openPresentation(file);await expect.poll(async()=>{try{await readPresentationOles(session!);return true;}catch{return false;}}).toBe(true);evidence.hostAtOpen=await readPresentationOles(session);expect(evidence.hostAtOpen).toEqual([]);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("gantt");await slider.createChart();
  await session.cdp.evaluate("(()=>{"+context+"for(const task of [...data.tasks].slice(3))controller.removeTask(task.id);for(const [i,task] of data.tasks.entries()){if("+count+"===3){task.from=data.dateRange.from+(45+i)*86400000;task.to=i===2?new Date(new Date(task.from).getFullYear()+1,0,1).getTime():task.from+10*86400000;}task.dateLabel={...data.defaults.task.dateLabel,enabled:true,position:'bottom',displayMode:'start-end',format:'dd.MM.yyyy',font:{...controller.defaultFont,size:i===2?16:20}};controller.updateTask(task);}return data.tasks.length;})()");
  await expect.poll(async()=>(await readState(session!)).tasks.filter(t=>t.text).length).toBe(3);
  const initial=await readState(session);evidence.initial=initial;const ids=initial.tasks.slice(0,count).map(t=>t.id);
  await selectIds(session,ids);await expect.poll(async()=>(await readState(session!)).selected).toEqual(ids.slice().sort());
  expect((await readState(session)).selectionTypes.every(type=>type==="taskDateLabel")).toBe(true);await escape(session);expect((await readState(session)).selected).toEqual([]);expect((await readState(session)).tasks.map(t=>t.label)).toEqual(initial.tasks.map(t=>t.label));
  await selectIds(session,ids);await clickDate(session,ids[0]!);await expect.poll(async()=>(await readState(session!)).selected).toEqual(ids.filter(id=>id!==ids[0]).sort());
  await clickDate(session,ids[0]!);await expect.poll(async()=>(await readState(session!)).selected).toEqual(ids.slice().sort());
  await menu(session,"Позиция");await menu(session,"Сверху");
  const positioned=await readState(session);evidence.positioned=positioned;
  for(let i=0;i<3;i++){const task=positioned.tasks[i]!;if(i<count){expect((task.label as {position:string}).position).toBe("top");expect(task.dateRect!.bottom).toBeLessThanOrEqual(task.taskRect!.top+3);}else expect(task.label).toEqual(initial.tasks[i]!.label);expect(task.from).toBe(initial.tasks[i]!.from);expect(task.to).toBe(initial.tasks[i]!.to);}
  await selectIds(session,ids);await menu(session,"Режим отображения");await menu(session,"Начало");
  await selectIds(session,ids);await menu(session,"dd.MM.yyyy");await menu(session,"yyyy",true);
  if(count===3){
   for(const [position,name] of [["bottom","Снизу"],["left","Слева"],["right","Справа"],["top","Сверху"]] as const){
    await selectIds(session,ids);await menu(session,"Позиция");await menu(session,name);
    const changed=await readState(session);evidence["position_"+position]=changed;
    changed.tasks.forEach(task=>{expect((task.label as {position:string}).position).toBe(position);if(position==="top")expect(task.dateRect!.bottom).toBeLessThanOrEqual(task.taskRect!.top+3);else if(position==="bottom")expect(task.dateRect!.top).toBeGreaterThanOrEqual(task.taskRect!.bottom-3);else if(position==="left")expect(task.dateRect!.right).toBeLessThanOrEqual(task.taskRect!.left+3);else expect(task.dateRect!.left).toBeGreaterThanOrEqual(task.taskRect!.right-3);});
   }
   for(const [mode,name] of [["end","Окончание"],["start-end","Начало - окончание"],["start","Начало"]] as const){
    await selectIds(session,ids);await menu(session,"Режим отображения");await menu(session,name);
    const changed=await readState(session);evidence["mode_"+mode]=changed;
    changed.tasks.forEach(task=>{const start=String(new Date(task.from).getFullYear()),end=String(new Date(task.to).getFullYear());expect(task.text).toBe(mode==="start"?start:mode==="end"?end:start+" - "+end);});
   }
   await selectIds(session,[ids[0]!]);await menu(session,"yyyy");await menu(session,"yy",true);
   await selectIds(session,ids);
   const mixedPoint=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+"const root=[...doc.querySelectorAll('.contextMenuItemsList')].find(e=>e.children.length===5&&e.getBoundingClientRect().width>0),el=root?.children[3];if(!el)throw new Error('Смешанный формат отсутствует');const r=el.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()");
   await session.cdp.dispatchMouseClick(mixedPoint.x,mixedPoint.y);await menu(session,"yyyy",true);
   await selectIds(session,ids);await menu(session,"Шрифт");
   expect(await session.cdp.evaluate("(async()=>{"+context+"const selector=[...doc.querySelectorAll('.contextMenu .select_readonly_input')].find(e=>e.getBoundingClientRect().width>0);if(!selector)return false;const toggle=selector.querySelector('.select-dropdown_toggle');if(toggle)toggle.click();else selector.click();await new Promise(r=>win.requestAnimationFrame(r));const option=[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].find(e=>e.textContent.trim()==='18'&&e.getBoundingClientRect().width>0);if(!option)return false;option.click();return true;})()")).toBe(true);
   await expect.poll(async()=>(await readState(session!)).tasks.every(t=>(t.label as {font?:{size:number}}).font?.size===24)).toBe(true);
   const enlarged=await readState(session);evidence.enlarged=enlarged;enlarged.tasks.forEach((task,i)=>expect(task.fontSize!).toBeGreaterThan(initial.tasks[i]!.fontSize!));
   await selectIds(session,ids);await menu(session,"Шрифт");await menu(session,"Обычный");await menu(session,"Полужирный");
   await expect.poll(async()=>(await readState(session!)).tasks.every(t=>(t.label as {font:{weight:string}}).font.weight==="bold")).toBe(true);
   await selectIds(session,ids);await menu(session,"Шрифт");
   await menu(session,"Цвет");
   const color=await session.cdp.evaluate<string>("(async()=>{"+context+"const selector=[...doc.querySelectorAll('.contextMenu .select_readonly_input')].find(e=>e.querySelector('.color')&&e.getBoundingClientRect().width>0);if(!selector)throw new Error('Цвет шрифта отсутствует');const current=selector.querySelector('.color').style.backgroundColor;selector.click();await new Promise(r=>win.requestAnimationFrame(r));const option=[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].find(e=>{const color=e.querySelector('.color')?.style.backgroundColor;return e.getBoundingClientRect().width>0&&color&&color!==current&&color!=='transparent'&&color!=='rgb(255, 255, 255)'&&color!=='rgb(0, 0, 0)';});if(!option)throw new Error('Другой цвет не найден');const color=option.querySelector('.color').style.backgroundColor;option.click();return color;})()");
   await expect.poll(async()=>(await readState(session!)).tasks.map(t=>t.color)).toEqual([color,color,color]);evidence.chosenColor=color;
  }
  if(count===2){
   await selectIds(session,ids);await menu(session,"Шрифт");await menu(session,"Обычный");await menu(session,"Полужирный");
   await expect.poll(async()=>(await readState(session!)).tasks.slice(0,2).every(t=>Number(t.fontWeight)>=600)).toBe(true);
   const subsetFont=await readState(session);evidence.subsetFont=subsetFont;
   expect(subsetFont.tasks[2]!.label).toEqual(initial.tasks[2]!.label);
   expect(subsetFont.tasks[2]!.fontWeight).toBe(initial.tasks[2]!.fontWeight);
   expect(subsetFont.tasks[2]!.fontSize).toBe(initial.tasks[2]!.fontSize);
   expect(subsetFont.tasks[2]!.color).toBe(initial.tasks[2]!.color);
  }
  let final=await readState(session);evidence.final=final;
  final.tasks.forEach((task,i)=>{expect(task.from).toBe(initial.tasks[i]!.from);expect(task.to).toBe(initial.tasks[i]!.to);if(i<count){expect(task.text).toBe(String(new Date(task.from).getFullYear()));expect((task.label as {displayMode:string}).displayMode).toBe("start");}else expect(task.label).toEqual(initial.tasks[i]!.label);});
  if(count===2){await selectIds(session,ids);await menu(session,"Скрыть");final=await readState(session);evidence.hidden=final;final.tasks.forEach((task,i)=>{if(i<count){expect(task.text).toBeNull();expect((task.label as {enabled:boolean}).enabled).toBe(false);}else expect(task.label).toEqual(initial.tasks[i]!.label);});}
  evidence.hostBeforeChartSave=await readPresentationOles(session);await slider.saveChart();evidence.hostAfterChartSave=await readPresentationOles(session);await nativeSave(session);
  await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  const reopened=await readState(session);evidence.reopened=reopened;
  expect(reopened.tasks.map(t=>({id:t.id,from:t.from,to:t.to,label:t.label,text:t.text}))).toEqual(final.tasks.map(t=>({id:t.id,from:t.from,to:t.to,label:t.label,text:t.text})));
  if(count===3)expect(reopened.tasks.map(t=>t.color)).toEqual(final.tasks.map(t=>t.color));
  evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);if(session?.cdp instanceof CdpClient){try{const capture=await session.cdp.call<{data:string}>("Page.captureScreenshot",{format:"png"});await writeFile(file.replace(/\.pptx$/,"-failure.png"),Buffer.from(capture.data,"base64"));}catch{ /* Снимок — дополнительная диагностика. */ }}throw error;}
 finally{try{await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
async function readState(session:R7Session):Promise<State>{return session.cdp.evaluate("(()=>{"+context+"return {tasks:data.tasks.map(t=>{const element=doc.querySelector('[data-task-id=\\\"'+t.id+'\\\"]'),label=element?.querySelector('.sg-date-label'),r=label?.getBoundingClientRect(),task=element?.querySelector('.sg-task')??element,q=task?.getBoundingClientRect();return{id:t.id,from:t.from,to:t.to,label:t.dateLabel,text:label?.textContent.trim()??null,fontSize:label?parseFloat(win.getComputedStyle(label).fontSize):null,color:label?win.getComputedStyle(label).color:null,fontWeight:label?win.getComputedStyle(label).fontWeight:null,dateRect:r?{top:r.top,bottom:r.bottom,left:r.left,right:r.right}:null,taskRect:q?{top:q.top,bottom:q.bottom,left:q.left,right:q.right}:null};}),selectionTypes:controller.ganttController.selectionManager.selection.items.map(i=>i.type),selected:controller.ganttController.selectionManager.selection.items.map(i=>i.id).sort()};})()");}
async function clickDate(session:R7Session,id:string){const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+"const el=doc.querySelector('[data-task-id=\\\"'+"+JSON.stringify(id)+"+'\\\"] .sg-date-label'),r=el.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();const probes=[.5,.05,.95].flatMap(f=>[.2,.5,.8].map(g=>({x:r.x+r.width*f,y:r.y+r.height*g})));const point=probes.find(p=>doc.elementFromPoint(p.x,p.y)?.closest('.sg-date-label')===el);if(!point)throw new Error('TESTABILITY_GAP: дата перекрыта '+JSON.stringify({id:"+JSON.stringify(id)+",rect:{x:r.x,y:r.y,width:r.width,height:r.height},hits:probes.map(p=>({p,tag:doc.elementFromPoint(p.x,p.y)?.tagName,classes:String(doc.elementFromPoint(p.x,p.y)?.className)}))}));return{x:a.x+b.x+point.x,y:a.y+b.y+point.y};})()");await session.cdp.dispatchMouseClick(point.x,point.y,2);}
async function selectIds(session:R7Session,ids:string[]){await escape(session);const blank=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+"const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+10,y:a.y+b.y+10};})()");await session.cdp.dispatchMouseClick(blank.x,blank.y);const state=await readState(session);for(const id of state.selected.filter(id=>!ids.includes(id)))await clickDate(session,id);for(const id of ids.filter(id=>!state.selected.includes(id)).reverse())await clickDate(session,id);}
async function escape(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error("Native keyboard отсутствует");for(const type of ["keyDown","keyUp"])await session.cdp.call("Input.dispatchKeyEvent",{type,key:"Escape",code:"Escape",windowsVirtualKeyCode:27});}
async function menu(session:R7Session,text:string,prefix=false){let point:{x:number;y:number}|null=null;await expect.poll(async()=>{point=await session.cdp.evaluate("(()=>{"+context+"const elements=[...doc.querySelectorAll('.contextMenu-item .menu-option_name')].filter(e=>e.children.length===0&&e.getBoundingClientRect().width>0);const el=elements.find(e=>"+(prefix?"e.textContent.trim().startsWith("+JSON.stringify(text+" |")+")":"e.textContent.trim()==="+JSON.stringify(text))+" )??[...doc.querySelectorAll('.contextMenu button,.contextMenu .select_readonly_input,.contextMenu .select-dropdown_options .contextMenu-item')].find(e=>e.textContent.trim()==="+JSON.stringify(text)+"&&e.getBoundingClientRect().width>0);if(!el)return null;el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()");return !!point;}).toBe(true);const p=point! as {x:number;y:number};await session.cdp.dispatchMouseClick(p.x,p.y);}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error("Native keyboard отсутствует");const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{const outer=document.querySelector('iframe[name=\"frameEditor\"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()");await session.cdp.dispatchMouseClick(point.x,point.y);for(const type of ["keyDown","keyUp"])await session.cdp.call("Input.dispatchKeyEvent",{type,key:"s",code:"KeyS",windowsVirtualKeyCode:83,modifiers:2});}

test("28486: старые выключенные даты editor 11.0.0 сохраняются",async()=>{
 test.setTimeout(180000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 const fixture=path.resolve("data/common/pptx/gantt-editor11-capture.pptx");
 expect(createHash("sha256").update(await readFile(fixture)).digest("hex")).toBe("0de857975cbe127ea6289f60190b6f4d634b7ae281a6bbf9bc6d4e110e406ddc");
 const old=(await inspectSliderShapes(fixture)).find(s=>s.storage==="ole"&&s.chartType==="gantt")!;expect(old.editorVersion).toBe("11.0.0");
 const expected=(old.model as {tasks:Array<{id:string;from:number;to:number}>}).tasks.map(t=>({id:t.id,from:t.from,to:t.to}));
 await mkdir(options.artifactRoot,{recursive:true});const file=path.join(options.artifactRoot,"gantt-legacy-"+Date.now()+".pptx");await copyFile(fixture,file);let session:R7Session|undefined;const evidence:Record<string,unknown>={status:"running",expected};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  await expect.poll(async()=>{try{return(await readState(session!)).tasks.length;}catch{return 0;}}).toBe(expected.length);const initial=await readState(session);assertRenderedTasks(initial);evidence.initial=initial;expect(initial.tasks.map(t=>({id:t.id,from:t.from,to:t.to}))).toEqual(expected);expect(initial.tasks.every(t=>t.text===null&&(t.label as {enabled:boolean}).enabled===false)).toBe(true);
  await slider.saveChart();await nativeSave(session);await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  await expect.poll(async()=>{try{return(await readState(session!)).tasks.length;}catch{return 0;}}).toBe(expected.length);const after=await readState(session);assertRenderedTasks(after);evidence.after=after;expect(after.tasks.map(t=>({id:t.id,from:t.from,to:t.to}))).toEqual(expected);expect(after.tasks.every(t=>t.text===null&&(t.label as {enabled:boolean}).enabled===false)).toBe(true);evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{try{await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});

async function readPresentationOles(session:R7Session){return session.cdp.evaluate("(()=>{const outer=document.querySelector('iframe[name=\"frameEditor\"]'),host=outer.contentWindow,api=host.Asc?.editor??host.editor,logic=api.WordControl.m_oLogicDocument;return logic.Slides.flatMap((slide,i)=>slide.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>{const data=JSON.parse(o.m_sData);return{slide:i+1,type:data.chartType,id:data.id};}));})()");}

function assertRenderedTasks(state:State){expect(state.tasks.length).toBeGreaterThan(0);for(const task of state.tasks){expect(task.taskRect).not.toBeNull();expect(task.taskRect!.right-task.taskRect!.left).toBeGreaterThan(0);expect(task.taskRect!.bottom-task.taskRect!.top).toBeGreaterThan(0);}}
