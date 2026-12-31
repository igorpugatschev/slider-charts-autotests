import {mkdir,writeFile} from "node:fs/promises";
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
const CATEGORY_COUNT=Number(process.env.SLIDER_LINE_CATEGORY_COUNT??4);
if(!Number.isInteger(CATEGORY_COUNT)||CATEGORY_COUNT<3||CATEGORY_COUNT>8)throw new Error('SLIDER_LINE_CATEGORY_COUNT должен быть 3..8');
type ColorState={colors:string[];pixels:number[][];values:unknown;legend:string[]};
for(const count of [4,5,6])test("28434: последовательные цвета "+count+" линий через легенду",async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"desktop R7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,"line-legend-"+count+"-"+Date.now()+".pptx");
 await createBlankPresentation(file);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={count,categoryCount:CATEGORY_COUNT,status:"running",steps:[]};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("line");
  await slider.setCreationOptions({direction:"up",rounded:false,gradient:false,axes:true,embedTheme:true});await slider.createChart();
  await slider.setData([[null,...Array.from({length:CATEGORY_COUNT},(_,c)=>"Категория "+(c+1))],...Array.from({length:count},(_,i)=>["Линия "+(i+1),...Array.from({length:CATEGORY_COUNT},(_,c)=>10+i*10+c*3)])]);
  await session.cdp.evaluate("(()=>{"+context+"data.contexts.style.useSmooth=false;controller.update();})()");
  const baseline=await readState(session);evidence.baseline=baseline;
  expect(baseline.colors.length).toBe(count);expect(baseline.legend.length).toBe(count);
  const capture=(session.cdp as CdpClient).captureEvents("Runtime.exceptionThrown",100);
  await (session.cdp as CdpClient).call("Runtime.enable");
  try{
   for(let index=0;index<count;index++){
    await clickLegend(session,index,evidence);
    const beforeCancel=await readState(session);await key(session,"Escape",27);
    expect(await readState(session)).toEqual(beforeCancel);
    await clickLegend(session,index,evidence);
    const selected=await session.cdp.evaluate("(()=>{"+context+"const s=chart.$selection.selection;return{type:s.type,text:s.mainItem?.item?.legendItem?.text,origin:s.mainItem?.item?.legendItem?.origin};})()");
    evidence.lastAttempt={index,selected};
    expect((selected as {text:string}).text).toBe('Линия '+(index+1));
    const chosen=await choosePalette(session);
    evidence.lastAttempt={index,selected,chosen};
    await key(session,"Escape",27);
    await expect.poll(async()=> (await readState(session!)).colors[index]).toBe(chosen);
    const state=await readState(session);
    expect(state.values).toEqual(baseline.values);
    baseline.legend.forEach((name,i)=>expect(state.legend[i]).toBe(name));
    for(let other=0;other<count;other++)if(other!==index){
      const previous=(evidence.steps as Array<{state:ColorState}>).at(-1)?.state??baseline;
      expect(state.colors[other],"соседняя линия "+other).toBe(previous.colors[other]);
    }
    const expected=chosen.match(/\d+/g)!.slice(0,3).map(Number);
    const pixel=state.pixels[index]!;
    expected.forEach((value,i)=>expect(Math.abs(pixel[i]!-value),"пиксель линии "+index).toBeLessThanOrEqual(28));
    (evidence.steps as unknown[]).push({index,chosen,state});
   }
   expect(capture.dropped).toBe(0);expect(capture.events).toEqual([]);
  }finally{evidence.runtimeEvents=capture.events.map(e=>{const d=(e as {exceptionDetails?:{text?:string;exception?:{className?:string;description?:string}}})?.exceptionDetails;return{className:d?.exception?.className,text:(d?.exception?.description?.split('\n')[0]??d?.text??'').replace(/https?:\/\/\S+/g,'[URL]')};});evidence.dropped=capture.dropped;capture.stop();}
  const final=await readState(session);await slider.saveChart();await slider.savePresentation();
  await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;
  session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  const reopened=await readState(session);evidence.reopened=reopened;
  expect(reopened.colors).toEqual(final.colors);expect(reopened.values).toEqual(baseline.values);expect(reopened.legend).toEqual(baseline.legend);
  evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
async function key(session:R7Session,key:string,code:number){
 if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP keyboard отсутствует");
 await session.cdp.call("Input.dispatchKeyEvent",{type:"keyDown",key,code:key,windowsVirtualKeyCode:code});
 await session.cdp.call("Input.dispatchKeyEvent",{type:"keyUp",key,code:key,windowsVirtualKeyCode:code});
}
async function clickLegend(session:R7Session,index:number,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP mouse отсутствует");
 await key(session,"Escape",27);
 await expect.poll(()=>session.cdp.evaluate<boolean>("(()=>{"+context+"return chart.$selection.selection.type==='none';})()"),{timeout:5000,message:'Native Escape закрыл прежнюю selection/menu'}).toBe(true);
 const outside=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+
  "const r=chart.canvas.getBoundingClientRect(),x=r.left-4,y=r.top+r.height/2,a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();"+
  "if(x<0||y<0||x>=win.innerWidth||y>=win.innerHeight||doc.elementFromPoint(x,y)===chart.canvas)throw new Error('TESTABILITY_GAP: нет видимой точки вне canvas для mouseout');"+
  "return{x:a.x+b.x+x,y:a.y+b.y+y};})()");
 await session.cdp.dispatchMouseMove(outside.x,outside.y);
 const expected='Линия '+(index+1);
 let point:{x:number;y:number}|null=null;
 try{await expect.poll(async()=>{
  point=await session.cdp.evaluate<{x:number;y:number}|null>("(()=>{"+context+
   "const legend=chart.legend,item=legend.legendItems.find(i=>i.text==="+JSON.stringify(expected)+"&&i.origin?.datasetIndex==="+index+"),hit=legend.legendHitBoxes[legend.legendItems.indexOf(item)];"+
   "if(!hit||!legend.options.display)return null;const cx=hit.left+hit.width/2,cy=hit.top+hit.height/2;"+
   "const resolved=legend._getLegendItemAt(cx,cy);if(resolved?.text!==item.text||resolved?.origin?.datasetIndex!==item.origin.datasetIndex)return null;"+
   "const canvas=chart.canvas,r=canvas.getBoundingClientRect(),style=win.getComputedStyle(canvas),num=p=>parseFloat(style[p])||0;"+
   "const bx=num('borderLeftWidth'),by=num('borderTopWidth'),pl=num('paddingLeft'),pt=num('paddingTop');"+
   "const cw=canvas.clientWidth-pl-num('paddingRight'),ch=canvas.clientHeight-pt-num('paddingBottom'),sx=r.width/canvas.offsetWidth,sy=r.height/canvas.offsetHeight;"+
   "if(!cw||!ch||!Number.isFinite(sx)||!Number.isFinite(sy))return null;const x=r.x+(bx+pl+cx/chart.width*cw)*sx,y=r.y+(by+pt+cy/chart.height*ch)*sy;"+
   "if(doc.elementFromPoint(x,y)!==canvas)return null;const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),fx=b.x+x,fy=b.y+y,px=a.x+fx,py=a.y+fy;"+
   "if(outer.contentDocument.elementFromPoint(fx,fy)!==frame||document.elementFromPoint(px,py)!==outer)return null;return{x:px,y:py};})()");
  evidence.legendNativePoint=point;
  if(!point)return false;
  await session.cdp.dispatchMouseMove(point.x,point.y);
  // Chart.js обрабатывает mousemove через requestAnimationFrame; ждём очереди renderer.
  await session.cdp.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  return session.cdp.evaluate<boolean>("(()=>{"+context+"const h=chart.$selection.hovered;return h?.type==='legend'&&h.item?.legendItem?.text==="+JSON.stringify(expected)+"&&h.item?.legendItem?.origin?.datasetIndex==="+index+";})()");
 },{timeout:10000,message:'Native hover точного элемента легенды '+expected}).toBe(true);
 }catch(error){
  evidence.legendHitFailure=await session.cdp.evaluate("(()=>{"+context+
   "const h=chart.$selection.hovered,s=chart.$selection.selection,l=chart.legend,c=chart.canvas,r=c.getBoundingClientRect(),style=win.getComputedStyle(c),ev=chart._lastEvent;"+
   "const compact=x=>x?{type:x.type,baseType:x.baseType,legendItem:x.item?.legendItem?{text:x.item.legendItem.text,origin:x.item.legendItem.origin}:null}:null;"+
   "return{hovered:compact(h),selection:{type:s.type,mainItem:compact(s.mainItem)},lastEvent:ev?{type:ev.type,x:ev.x,y:ev.y,nativeType:ev.native?.type}:null,"+
   "chart:{width:chart.width,height:chart.height,dpr:chart.currentDevicePixelRatio},canvas:{rect:{x:r.x,y:r.y,width:r.width,height:r.height},clientWidth:c.clientWidth,clientHeight:c.clientHeight,offsetWidth:c.offsetWidth,offsetHeight:c.offsetHeight,width:c.width,height:c.height,boxSizing:style.boxSizing,padding:style.padding,border:style.border,transform:style.transform},"+
   "legend:{left:l.left,top:l.top,width:l.width,height:l.height,items:l.legendItems.map(i=>({text:i.text,origin:i.origin})),hitboxes:l.legendHitBoxes.map(b=>({...b}))}};})()");
  throw error;
 }
 await session.cdp.dispatchMouseClick(point!.x,point!.y);
 await expect.poll(()=>session.cdp.evaluate<boolean>("(()=>{"+context+"const s=chart.$selection.selection;return s?.type==='legend'&&s.mainItem?.item?.legendItem?.text==="+JSON.stringify(expected)+"&&s.mainItem?.item?.legendItem?.origin?.datasetIndex==="+index+";})()"),{timeout:5000,message:'Native selection точного элемента легенды '+expected}).toBe(true);
}
async function choosePalette(session:R7Session):Promise<string>{
 if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP mouse отсутствует");
 const locate=async(stage:'fill'|'palette'|'option')=>session.cdp.evaluate<{x:number;y:number;color:string}|null>("(()=>{"+context+"const stage="+JSON.stringify(stage)+";"+
 "const list=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList'),fill=list?.children[0];if(!fill)return null;"+
 "const selector=fill.querySelector('.select_readonly_input'),current=selector?.querySelector('.color')?.style.backgroundColor;"+
 "const options=[...fill.querySelectorAll('.select-dropdown_options .contextMenu-item')];"+
 "const target=stage==='fill'?fill:stage==='palette'?selector:options.find(e=>{const c=e.querySelector('.color')?.style.backgroundColor;return c&&c!==current&&c!=='transparent'&&c!=='rgb(255, 255, 255)'&&c!=='rgb(0, 0, 0)';});"+
 "if(!target)return null;const r=target.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;"+
 "if(!r.width||!r.height||x<0||y<0||x>=win.innerWidth||y>=win.innerHeight||!target.contains(doc.elementFromPoint(x,y)))return null;"+
 "const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),fx=b.x+x,fy=b.y+y,px=a.x+fx,py=a.y+fy;"+
 "if(outer.contentDocument.elementFromPoint(fx,fy)!==frame||document.elementFromPoint(px,py)!==outer)return null;"+
 "return{x:px,y:py,color:target.querySelector('.color')?.style.backgroundColor??''};})()");
 const clickStage=async(stage:'fill'|'palette'|'option')=>{
  let target:Awaited<ReturnType<typeof locate>>=null;
  await expect.poll(async()=>{target=await locate(stage);return target!==null;},{timeout:10000,message:'Видимый native palette hit: '+stage}).toBe(true);
  const point=target!;await (session.cdp as CdpClient).dispatchMouseClick(point.x,point.y);return point.color;
 };
 await clickStage('fill');await clickStage('palette');return clickStage('option');
}
async function readState(session:R7Session):Promise<ColorState>{
 return session.cdp.evaluate("(()=>{"+context+
 "const metas=chart.getSortedVisibleDatasetMetas().filter(m=>m.type==='line');"+
 "const colors=metas.map(meta=>{const line=meta.dataset;return line.segments.find(s=>s.style)?.style?.borderColor??line.options.borderColor;});"+
 "const ctx=chart.canvas.getContext('2d'),sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height;"+
 "const pixels=metas.map(meta=>{const a=meta.data[1],b=meta.data[2],x=Math.round((a.x+b.x)/2*sx),y=Math.round((a.y+b.y)/2*sy);return [...ctx.getImageData(x,y,1,1).data];});"+
 "return{colors,pixels,sourceCounts:data.getDatasets().map(d=>({name:d.label,values:d.values.length,colors:d.colors?.length})),values:data.getDatasets().map(d=>d.values),legend:chart.legend.legendItems.map(i=>i.text)};})()");
}
