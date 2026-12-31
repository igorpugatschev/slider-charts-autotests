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
const context="const outer=document.querySelector('iframe[name=\"frameEditor\"]');"+
"const frame=outer.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]');"+
"const doc=frame.contentDocument,win=frame.contentWindow;"+
"const controller=win.SliderChartEditor.registry.getEditorController().getChartController();"+
"const chart=controller.currentChart,data=controller.currentChartData;";
type State={colors:string[];widths:number[];dashes:number[][];pixels:number[][];values:unknown;selection:{type:string;indices:number[]};legend:string[]};
for(const count of [2,3,4])test("28074: отдельные отрезки и Ctrl, "+count+" точки",async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"desktop R7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,"line-segment-"+count+"-"+Date.now()+".pptx");
 await createBlankPresentation(file);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={count,status:"running",steps:[]};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("line");
  await slider.setCreationOptions({direction:"up",rounded:false,gradient:false,axes:true,embedTheme:true});await slider.createChart();
  await slider.setData([[null,...Array.from({length:count},(_,i)=>"Категория "+i)],["Линия",...Array.from({length:count},(_,i)=>10+i*10)]]);
  await session.cdp.evaluate("(()=>{"+context+"data.contexts.style.useSmooth=false;controller.update();})()");
  await dismiss(session);
  const baseline=await readState(session);evidence.baseline=baseline;
  await clickSegment(session,count-1,false);
  await expect.poll(async()=> (await readState(session!)).selection.type).toBe("line");
  await clickSegment(session,1,false);
  await expect.poll(async()=> (await readState(session!)).selection.type).toBe("lineSegment");
  const selected=await readState(session);evidence.selected=selected;
  expect(selected.selection.type).toBe("lineSegment");expect(selected.selection.indices).toEqual([1]);
  const beforeCancel=await readState(session);await key(session,"Escape",27);
  evidence.afterCancel=await readState(session);expect((await readState(session)).colors).toEqual(beforeCancel.colors);
  await dismiss(session);await clickSegment(session,1,true);
  await expect.poll(async()=> (await readState(session!)).selection.indices).toEqual([1]);
  const chosen=await choosePalette(session,baseline.colors[0]!);
  await expect.poll(async()=> (await readState(session!)).colors[0]).toBe(chosen);
  const single=await readState(session);assertColors(single,[1],chosen,baseline);evidence.single=single;
  if(count>2){
  evidence.ctrlTarget=await clickSegment(session,count-1,true);
  await expect.poll(async()=> (await readState(session!)).selection.indices).toEqual([1,count-1]);
  const multi=await readState(session);expect(multi.selection.indices).toEqual([1,count-1]);evidence.multiSelection=multi.selection;
  evidence.toggleTarget=await clickSegment(session,count-1,true);
  await expect.poll(async()=> (await readState(session!)).selection.indices).toEqual([1]);
  await clickSegment(session,count-1,true);
  await expect.poll(async()=> (await readState(session!)).selection.indices).toEqual([1,count-1]);
  const multiColor=await choosePalette(session,baseline.colors[0]!);
  await expect.poll(async()=> (await readState(session!)).colors[count-2]).toBe(multiColor);
  const colored=await readState(session);assertColors(colored,[1,count-1],multiColor,baseline);evidence.multi=colored;
  }
  await chooseThickStyle(session);
  await key(session,"Escape",27);
  const styled=await readState(session);evidence.styled=styled;
  expect(styled.widths[0]).toBeGreaterThan(baseline.widths[0]!);
  expect(styled.widths[count-2]).toBeGreaterThan(baseline.widths[count-2]!);
  if(count===4)expect(styled.widths[1]).toBeCloseTo(baseline.widths[1]!,3);
  for(const index of [0,count-2])expect(styled.dashes[index]!.some(value=>value>0)).toBe(true);if(count===4)expect(styled.dashes[1]).toEqual(baseline.dashes[1]);
  expect(styled.values).toEqual(baseline.values);expect(styled.legend).toEqual(baseline.legend);
  await dismiss(session);
  await clickSegment(session,count-1,true);
  await expect.poll(async()=> (await readState(session!)).selection.type).toBe("lineSegment");
  await expect.poll(async()=> (await readState(session!)).selection.indices).toEqual([count-1]);
  await key(session,"Escape",27);
  const final=await readState(session);await slider.saveChart();await slider.savePresentation();
  await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;
  session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  const reopened=await readState(session);evidence.reopened=reopened;
  for(const index of [0,count-2])expect(reopened.dashes[index]!.some(value=>value>0)).toBe(true);if(count===4)expect(reopened.dashes[1]).toEqual(baseline.dashes[1]);
  expect(reopened.colors).toEqual(final.colors);expect(reopened.values).toEqual(baseline.values);expect(reopened.legend).toEqual(baseline.legend);
  // Масштаб сохранённого объекта меняет абсолютную толщину; сравниваем отношения.
  expect(reopened.widths[0]!/reopened.widths[count-2]!).toBeCloseTo(final.widths[0]!/final.widths[count-2]!,2);
  if(count===4)expect(reopened.widths[0]!/reopened.widths[1]!).toBeCloseTo(final.widths[0]!/final.widths[1]!,2);
  evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
function assertColors(state:State,selected:number[],color:string,baseline:State){
 expect(state.values).toEqual(baseline.values);
 state.colors.forEach((value,i)=>{
  expect(value).toBe(selected.includes(i+1)?color:baseline.colors[i]);
  const expected=value.match(/\d+/g)!.slice(0,3).map(Number);
  expected.forEach((v,c)=>expect(Math.abs(state.pixels[i]![c]!-v)).toBeLessThanOrEqual(28));
 });
}
async function key(session:R7Session,key:string,code:number){
 if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP keyboard отсутствует");
 await session.cdp.call("Input.dispatchKeyEvent",{type:"keyDown",key,windowsVirtualKeyCode:code});
 await session.cdp.call("Input.dispatchKeyEvent",{type:"keyUp",key,windowsVirtualKeyCode:code});
}
async function dismiss(session:R7Session){
 await key(session,"Escape",27);
 const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+
 "const r=chart.canvas.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+5,y:a.y+b.y+r.y+5};})()");
 await session.cdp.dispatchMouseClick(point.x,point.y);await key(session,"Escape",27);
}
async function clickSegment(session:R7Session,end:number,ctrl:boolean){
 const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+
 "const meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line'),p=meta.data["+end+"],q=meta.data["+(end-1)+"],r=chart.canvas.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();"+
 "const target=[0.5,0.2,0.8,0.1,0.9].map(f=>({x:r.x+(q.x+(p.x-q.x)*f)*r.width/chart.width,y:r.y+(q.y+(p.y-q.y)*f)*r.height/chart.height})).find(t=>doc.elementFromPoint(t.x,t.y)===chart.canvas);if(!target)throw new Error('TESTABILITY_GAP: отрезок перекрыт меню');const x=target.x,y=target.y,hit=doc.elementFromPoint(x,y);"+
 "win.__qaClick=null;doc.addEventListener('click',e=>{win.__qaClick={ctrl:e.ctrlKey,tag:e.target.tagName,classes:String(e.target.className)};},{capture:true,once:true});"+
 "return{x:a.x+b.x+x,y:a.y+b.y+y,tag:hit?.tagName,classes:String(hit?.className),menuCovered:!!hit?.closest('.contextMenu')};})()");
 await session.cdp.dispatchMouseClick(point.x,point.y,ctrl?2:0);
 const observed=await session.cdp.evaluate("(()=>{"+context+"return win.__qaClick;})()");return{point,observed};
}
async function choosePalette(session:R7Session,excluded:string):Promise<string>{
 await expect.poll(async()=>session.cdp.evaluate("(()=>{"+context+"return (doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList')?.children.length??0);})()")).toBeGreaterThanOrEqual(2);
 return session.cdp.evaluate("(async()=>{"+context+
 "const list=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList');"+
 "const fill=list?.children[0];if(!fill)throw new Error('Меню сегмента отсутствует');fill.click();"+
 "await new Promise(r=>win.requestAnimationFrame(r));"+
 "const selector=fill.querySelector('.select_readonly_input');if(!selector)throw new Error('Палитра сегмента отсутствует');"+
 "const current=selector.querySelector('.color')?.style.backgroundColor;selector.click();await new Promise(r=>win.requestAnimationFrame(r));"+
 "const options=[...fill.querySelectorAll('.select-dropdown_options .contextMenu-item')];"+
 "const option=options.find(e=>{const c=e.querySelector('.color')?.style.backgroundColor;return c&&c!=="+JSON.stringify(excluded)+"&&c!==current&&c!=='transparent'&&c!=='rgb(255, 255, 255)'&&c!=='rgb(0, 0, 0)';});"+
 "if(!option)throw new Error('Другой видимый цвет не найден');const color=option.querySelector('.color').style.backgroundColor;option.click();return color;})()");
}
async function chooseThickStyle(session:R7Session){
 expect(await session.cdp.evaluate("(async()=>{"+context+
 "const list=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList'),item=list?.children[1];"+
 "if(!item)throw new Error('Меню стиля сегмента отсутствует');item.click();await new Promise(r=>win.requestAnimationFrame(r));"+
 "const option=[...item.querySelectorAll('button.dropdown-item')].find(b=>b.textContent.trim()==='6 pt'&&b.querySelector('line')?.getAttribute('stroke-dasharray')!=='0 0'&&b.querySelector('line')?.getAttribute('stroke-dasharray'));"+
 "if(!option)return false;option.click();return true;})()")).toBe(true);
}
async function readState(session:R7Session):Promise<State>{
 return session.cdp.evaluate("(()=>{"+context+
 "const meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line'),line=meta.dataset,segments=line.segments;"+
 "const colors=meta.data.slice(1).map((_,i)=>segments.find(s=>s.start<=i&&s.end>=i+1)?.style?.borderColor??line.options.borderColor);"+
 "const widths=meta.data.slice(1).map((_,i)=>segments.find(s=>s.start<=i&&s.end>=i+1)?.style?.borderWidth??line.options.borderWidth);"+
 "const dashes=meta.data.slice(1).map((_,i)=>segments.find(s=>s.start<=i&&s.end>=i+1)?.style?.borderDash??line.options.borderDash??[]);"+
 "const ctx=chart.canvas.getContext('2d'),sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height;"+
 "const pixels=meta.data.slice(1).map((p,i)=>{const q=meta.data[i],x=Math.round((p.x+q.x)/2*sx),y=Math.round((p.y+q.y)/2*sy);return [...ctx.getImageData(x,y,1,1).data];});"+
 "const selection=chart.$selection.selection;return{colors,widths,dashes,pixels,values:data.getDatasets().map(d=>d.values),legend:chart.legend.legendItems.map(i=>i.text),"+
 "selection:{type:selection.type,indices:selection.getItems().map(i=>i.extras?.segmentIndex).filter(i=>i!=null).sort((a,b)=>a-b)}};})()");
}


test("28074: существующая диаграмма редактора 11.0.0 сохраняет данные",async()=>{
 test.setTimeout(180000);const options=loadR7Options();test.skip(!options.enabled,"desktop R7 выключен");
 const fixture=path.resolve("data/common/pptx/line-editor11-capture.pptx");
 expect(createHash("sha256").update(await readFile(fixture)).digest("hex")).toBe("83533b43daa7d3aa4644cad73b12a75b59cae78630732ae5412a2c134a7b3e02");
 const original=(await inspectSliderShapes(fixture)).find(s=>s.storage==="ole"&&s.chartType==="line");
 expect(original).toBeTruthy();expect(original!.editorVersion).toBe("11.0.0");
 const model=original!.model as {datasets:Array<{values:unknown[];label:string}>};
 const expected=model.datasets.map(d=>d.values);
 await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,"line-legacy-"+Date.now()+".pptx");
 await copyFile(fixture,file);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={status:"running",oldEditor:original!.editorVersion,expectedValues:expected};
 try{
  session=await new R7Application(options).openPresentation(file);
  let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  const before=await session.cdp.evaluate("(()=>{"+context+
   "const metas=chart.getSortedVisibleDatasetMetas().filter(m=>m.type==='line');return{values:data.getDatasets().slice(0,"+expected.length+").map(d=>d.values),"+
   "points:metas.map(m=>m.data.map(p=>({x:p.x,y:p.y,skip:p.skip}))),legend:chart.legend.legendItems.map(i=>i.text)};})()") as {values:unknown;points:Array<Array<{x:number;y:number;skip:boolean}>>;legend:string[]};
  evidence.before=before;expect(before.values).toEqual(expected);
  expect(before.legend.length).toBe(expected.length);
  before.points.forEach(row=>{expect(row.length).toBe(6);row.forEach(p=>{expect(Number.isFinite(p.x)).toBe(true);expect(Number.isFinite(p.y)).toBe(true);expect(p.skip).toBeFalsy();});});
  await slider.saveChart();await slider.savePresentation();
  await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;
  session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  const after=await session.cdp.evaluate("(()=>{"+context+"return{values:data.getDatasets().slice(0,"+expected.length+").map(d=>d.values),legend:chart.legend.legendItems.map(i=>i.text)};})()");
  expect(after).toEqual({values:before.values,legend:before.legend});evidence.after=after;evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
