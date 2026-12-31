import {mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";
const context="const outer=document.querySelector('iframe[name=\"frameEditor\"]');const frame=outer.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]');const doc=frame.contentDocument,win=frame.contentWindow;";
const cases:Array<{values:Array<number|null>;enabled:boolean}>=[{values:[10,20],enabled:true},{values:[10,20,30],enabled:true},{values:[-10,0,20],enabled:true},{values:[10,null,30],enabled:true},{values:[10,20,30],enabled:false}];
for(const {values,enabled} of cases)test("26926: заливка из файла "+enabled+" — "+values.join(","),async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});const base=path.join(options.artifactRoot,"line-cell-fill-"+Date.now());
 await createBlankPresentation(base+".pptx");const book=new ExcelJS.Workbook(),sheet=book.addWorksheet("Цвета");
 sheet.addRow([null,...values.map((_,i)=>"Категория "+i)]);sheet.addRow(["Линия",...values]);
 const colors=["FFFF0000","FF00FF00","FF0000FF"];
 values.forEach((_,i)=>{sheet.getCell(2,i+2).fill={type:"pattern",pattern:"solid",fgColor:{argb:colors[i]!}};});
 await book.xlsx.writeFile(base+".xlsx");let session:R7Session|undefined,original:boolean|undefined;
 const evidence:Record<string,unknown>={values,colors,status:"running"};
 try{
  session=await new R7Application(options).openPresentation(base+".pptx");let slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();
  original=await setFileFill(session,enabled);evidence.originalSetting=original;
  await slider.selectChartType("line");await slider.createChart();await slider.setData([[null,...values.map((_,i)=>"Категория "+i)],["Линия",...values]]);
  const baselineColor=await session.cdp.evaluate<string>("(()=>{"+context+"const chart=win.SliderChartEditor.registry.getEditorController().getChartController().currentChart;return chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line').dataset.options.borderColor;})()");evidence.baselineColor=baselineColor;evidence.enabled=enabled;
  const imported=await new XlsxPreviewDriver(session.cdp).importFile(base+".xlsx","Цвета","A1:"+String.fromCharCode(65+values.length)+"2");
  evidence.imported=imported;
  const state=await readState(session);evidence.state=state;
  assertState(state,values,enabled,baselineColor);
  await slider.saveChart();await slider.savePresentation();
  await expect.poll(async()=>{try{return(await inspectSliderShapes(base+".pptx")).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await slider.openCreateChart();await setFileFill(session,original!);evidence.settingRestored=true;original=undefined;
  await session.close({save:false});session=undefined;
  session=await new R7Application(options).openPresentation(base+".pptx");slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  const reopened=await readState(session);evidence.reopened=reopened;assertState(reopened,values,enabled,baselineColor);
  evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{
  if(session&&original!==undefined){try{const creation=await session.cdp.evaluate<boolean>("(()=>{"+context+"return !!doc.querySelector('img[src$=\"settings.svg\"]');})()");if(!creation){await new SliderDiagramDriver(session.cdp).saveChart();await new SliderDiagramDriver(session.cdp).openCreateChart();}await setFileFill(session,original);evidence.settingRestored=true;}catch(error){evidence.restoreError=String(error);}}
  try{await writeFile(base+".json",JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}expect(evidence.restoreError).toBeUndefined();
 }
});
async function setFileFill(session:R7Session,value:boolean):Promise<boolean>{
 await session.cdp.evaluate("(()=>{"+context+"const img=doc.querySelector('img[src$=\"settings.svg\"]');if(!img)throw new Error('Кнопка настроек отсутствует');img.closest('button').click();})()");
 await expect.poll(async()=>session.cdp.evaluate("(()=>{"+context+"return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()")).toBe(true);
 const original=await session.cdp.evaluate<boolean>("(()=>{"+context+"const label=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));const input=label.querySelector('input'),before=input.checked;if(before!=="+value+")label.click();return before;})()");
 await expect.poll(async()=>session.cdp.evaluate("(()=>{"+context+"const label=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));return label?.querySelector('input').checked;})()")).toBe(value);
 await session.cdp.evaluate("(()=>{"+context+"const button=[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()==='Сохранить'&&b.getBoundingClientRect().width>0);if(!button)throw new Error('Сохранить настройки отсутствует');button.click();})()");
 await expect.poll(async()=>session.cdp.evaluate("(()=>{"+context+"return !!doc.querySelector('img[src$=\"settings.svg\"]');})()")).toBe(true);
 await expect.poll(async()=>session.cdp.evaluate("(()=>{"+context+"const raw=win.SliderChartEditor.registry.getStorage().getItem('slider_theme');return JSON.parse(raw).colorScheme.defaults.solid.colors[0].fromTable;})()")).toBe(value);
 return original;
}

type LineState={values:Array<Array<number|null>>;points:Array<{x:number;y:number;skip:boolean;color:string}>;segments:Array<{start:number;end:number;color:string}>;pixels:number[][]};
async function readState(session:R7Session):Promise<LineState>{
 return session.cdp.evaluate("(()=>{"+context+"const controller=win.SliderChartEditor.registry.getEditorController().getChartController(),chart=controller.currentChart,meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line'),ctx=chart.canvas.getContext('2d');const sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height;return {values:controller.currentChartData.getDatasets().map(d=>d.values),points:meta.data.map(p=>({x:p.x,y:p.y,skip:p.skip,color:p.options.backgroundColor})),segments:meta.dataset.segments.map(s=>({start:s.start,end:s.end,color:s.style?.borderColor})),pixels:meta.data.slice(1).map((p,i)=>{const q=meta.data[i];return [...ctx.getImageData(Math.round((p.x+q.x)/2*sx),Math.round((p.y+q.y)/2*sy),1,1).data];})};})()");
}
function assertState(state:LineState,values:Array<number|null>,enabled:boolean,baselineColor:string){
 expect(state.values[0]).toEqual(values);expect(state.points.length).toBe(values.length);
 state.points.forEach((p,i)=>{if(values[i]===null){expect(p.skip).toBeTruthy();}else{expect(Number.isFinite(p.x)&&Number.isFinite(p.y)).toBe(true);expect(p.skip).toBeFalsy();if(enabled)expect(p.color).toBe(["rgb(255, 0, 0)","rgb(0, 255, 0)","rgb(0, 0, 255)"][i]);}});
 for(let end=1;end<values.length;end++){
  if(values[end]===null||values[end-1]===null)continue;
  const rgb=enabled?(end===1?[0,255,0]:[0,0,255]):baselineColor.match(/\d+/g)!.slice(0,3).map(Number);
  expect(state.segments.find(s=>s.start<=end-1&&s.end>=end)?.color).toBe('rgb('+rgb.join(', ')+')');
  rgb.forEach((v,c)=>expect(Math.abs(state.pixels[end-1]![c]!-v)).toBeLessThanOrEqual(28));
 }
}
