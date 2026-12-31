import {createHash} from "node:crypto";
import {mkdir,readFile,unlink,writeFile} from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import {expect,test} from "@playwright/test";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";
const skipUnavailableLinks=process.env.SLIDER_UNAVAILABLE_LINK_TASK === "29206";
const linkCount=skipUnavailableLinks?3:process.env.SLIDER_LINK_COUNT === "2"?2:1;
const context="const outer=document.querySelector('iframe[name=\"frameEditor\"]');const frame=outer?.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]');const doc=frame?.contentDocument,win=frame?.contentWindow;";
const unavailableCases = [
 {cause:"sheet",action:"cancel"}, {cause:"sheet",action:"remove"},
 {cause:"file",action:"cancel"}, {cause:"file",action:"remove"},
] as const;
const availableCase = {cause:"none",action:"open"} as const;
const cases = skipUnavailableLinks ? [...unavailableCases,availableCase] : unavailableCases;
for(const {cause,action} of cases)test((skipUnavailableLinks?"SD-29206-"+(action==="open"?"01":action==="cancel"?"02":"03"):"28802")+": "+cause+" / "+action,async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});const base=path.join(options.artifactRoot,"unavailable-link-"+cause+"-"+action+"-"+Date.now());
 const workbook=base+".xlsx",file=base+".pptx";await createBlankPresentation(file);
 await writeBook(workbook,"Источник");const sourceBytes=await readFile(workbook);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={cause,action,linkCount,status:"running"};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("bar");await slider.createChart();await slider.setData([[null,"A","B"],["S",1,2]]);
  await new XlsxPreviewDriver(session.cdp).importFile(workbook,"Источник","A1:C2");
  if(linkCount>1){
   await writeFile(base+"-good.xlsx",sourceBytes);
   await session.cdp.evaluate("(()=>{"+context+"const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData,link=data.getDataLinks()[0];link.range='A2:C2';link.position={row:1,column:0};data.getDataLinks().push({...link,id:'qa-good-link',path:"+JSON.stringify(base+"-good.xlsx")+",range:'A1:C1',position:{row:0,column:0}});if(" + JSON.stringify(skipUnavailableLinks && cause!=="none") + "){data.getDataLinks().push({...link,id:'qa-missing-second-link',path:" + JSON.stringify(base+"-missing.xlsx") + ",range:'A3:C3',position:{row:2,column:0}});}data.endChange('QA fixture');})()");
  }
  await slider.saveChart();await slider.savePresentation();
  await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  const before=(await inspectSliderShapes(file)).find(s=>s.storage==="ole")!;evidence.before=before.model;
  const hash=createHash("sha256").update(await readFile(file)).digest("hex");
  await session.close({save:false});session=undefined;
  if(cause==="file")await unlink(workbook);else if(cause==="sheet")await writeBook(workbook,"Другой лист");
  session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
  if(cause==="none"){
   await slider.openExistingChart({allowModelMigration:true});
   const opened=await readEditor(session);
   expect(opened.links).toEqual((before.model as {dataLinks?:unknown[]}).dataLinks);
   expect(opened.links).toHaveLength(2);
   expect(opened.values[0]).toEqual([10,20]);
   const dialogs=await session.cdp.evaluate<string[]>("(()=>{"+context+"return [...(doc?.querySelectorAll('.dialog_window')??[])].filter(node=>node.getBoundingClientRect().width).map(node=>node.textContent??'');})()");
   expect(dialogs.join("\n")).not.toContain("Не удалось найти файл привязки");
   evidence.afterOpen=opened;
   evidence.status="passed";
   return;
  }
  await beginOpen(session);
  await expect.poll(async()=>session!.cdp.evaluate("(()=>{"+context+"return doc?.body?.textContent?.includes(" + JSON.stringify(skipUnavailableLinks?"Не удалось найти файл привязки":"Не удалось открыть диаграмму") + ")??false;})()"),{timeout:15000}).toBe(true);
  const dialog=await session.cdp.evaluate<string>("(()=>{"+context+"return doc.querySelector('.dialog_window')?.textContent??doc.body.textContent;})()");evidence.dialog=dialog;
  expect(dialog).toContain("Источник");expect(dialog).toContain("Удалить привязку");const dismissLabel=skipUnavailableLinks?"Пропустить":"Отмена";expect(dialog).toContain(dismissLabel);
  if(skipUnavailableLinks){expect(dialog).toContain(path.basename(base+"-missing.xlsx"));expect(dialog).not.toContain(path.basename(base+"-good.xlsx"));}
  await session.cdp.evaluate("(()=>{"+context+"const text="+JSON.stringify(action==="cancel"?dismissLabel:"Удалить привязку")+";const button=[...doc.querySelectorAll('.dialog_window button')].find(b=>b.textContent.trim()===text);if(!button)throw new Error('Кнопка диалога не найдена');button.click();})()");
  if(action==="cancel"&&skipUnavailableLinks){
   await expect.poll(async()=>session!.cdp.evaluate("(()=>{"+context+"return !!win?.SliderChartEditor?.registry.getEditorController()?.getChartController()?.currentChartData;})()")).toBe(true);
   const kept=await readEditor(session);evidence.afterSkip=kept;expect(kept.links).toEqual((before.model as {dataLinks?:unknown[]}).dataLinks);
   expect(kept.values[0]).toEqual([10,20]);
   await slider.saveChart();
   await slider.savePresentation();
   await expect.poll(async()=>{try{const saved=(await inspectSliderShapes(file)).find(s=>s.storage==="ole");return (saved?.model as {dataLinks?:unknown[]})?.dataLinks;}catch{return null;}},{timeout:30000}).toEqual(kept.links);
   await session.close({save:false});session=undefined;
   await writeFile(workbook,sourceBytes);
   const restoredBook=new ExcelJS.Workbook();
   const restoredSheet=restoredBook.addWorksheet("Источник");
   restoredSheet.addRows([[null,"A","B"],["S",10,20],["T",30,40]]);
   await restoredBook.xlsx.writeFile(base+"-missing.xlsx");
   session=await new R7Application(options).openPresentation(file);
   slider=new SliderDiagramDriver(session.cdp);
   await slider.openSliderTab();
   await slider.openExistingChart({allowModelMigration:true});
   const restored=await readEditor(session);
   expect(restored.links).toEqual(kept.links);
   evidence.restoredAfterSkip=restored;
  }else if(action==="cancel"){
   await expect.poll(async()=>session!.cdp.evaluate("(()=>{"+context+"return !frame;})()")).toBe(true);
   expect(createHash("sha256").update(await readFile(file)).digest("hex")).toBe(hash);
   const host=await readHostModel(session);expect(host).toEqual(before.model);evidence.afterCancel=host;
   await writeFile(workbook,sourceBytes);await slider.openExistingChart({allowModelMigration:true});
   const restored=await readEditor(session);evidence.restored=restored;expect(restored.links.length).toBe(linkCount);expect(restored.values[0]).toEqual([10,20]);
  }else{
   await expect.poll(async()=>session!.cdp.evaluate("(()=>{"+context+"return !!win?.SliderChartEditor?.registry.getEditorController()?.getChartController()?.currentChartData;})()")).toBe(true);
   const removed=await readEditor(session);evidence.removed=removed;expect(removed.links.length).toBe(skipUnavailableLinks?1:linkCount-1);if(linkCount>1)expect(removed.links[0]).toMatchObject({id:"qa-good-link",path:base+"-good.xlsx",range:"A1:C1"});
   await slider.saveChart();evidence.hostAfterRemoveSave=await readHostModel(session);if(process.env.SLIDER_LINK_SAVE !== "api"){if(!(session.cdp instanceof CdpClient))throw new Error("Native keyboard недоступен");const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+"const r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()");await session.cdp.dispatchMouseClick(point.x,point.y);for(const type of ["keyDown","keyUp"])await session.cdp.call("Input.dispatchKeyEvent",{type,key:"s",code:"KeyS",windowsVirtualKeyCode:83,modifiers:2});}else await slider.savePresentation();
   await expect.poll(async()=>{try{const saved=(await inspectSliderShapes(file)).find(s=>s.storage==="ole");return (saved?.model as {dataLinks?:unknown[]})?.dataLinks?.length;}catch{return -1;}},{timeout:30000}).toBe(skipUnavailableLinks?1:linkCount-1);
   await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
   await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});const restarted=await readEditor(session);evidence.restarted=restarted;expect(restarted.links.length).toBe(skipUnavailableLinks?1:linkCount-1);if(linkCount>1)expect(restarted.links[0]).toMatchObject({id:"qa-good-link",path:base+"-good.xlsx"});
  }
  evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{try{await writeFile(base+".json",JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
async function writeBook(file:string,sheetName:string){const book=new ExcelJS.Workbook(),sheet=book.addWorksheet(sheetName);sheet.addRow([null,"A","B"]);sheet.addRow(["S",10,20]);await book.xlsx.writeFile(file);}
async function beginOpen(session:R7Session){
 await session.cdp.evaluate("(()=>{"+context+"const host=outer.contentWindow,api=host.Asc?.editor??host.editor,logic=api.WordControl.m_oLogicDocument,page=logic.CurPage??0,slide=logic.Slides[page],ole=slide.cSld.spTree.find(o=>o.isOleObject?.());if(!ole)throw new Error('OLE отсутствует');slide.graphicObjects.resetSelection?.();ole.select(slide.graphicObjects,page);setTimeout(()=>api.asc_startEditCurrentOleObject(),0);})()");
}
async function readHostModel(session:R7Session){return session.cdp.evaluate("(()=>{"+context+"const api=outer.contentWindow.Asc?.editor??outer.contentWindow.editor,logic=api.WordControl.m_oLogicDocument;return JSON.parse(logic.Slides[logic.CurPage??0].cSld.spTree.find(o=>o.isOleObject?.()).m_sData);})()");}
async function readEditor(session:R7Session):Promise<{links:unknown[];values:unknown[][]}>{return session.cdp.evaluate("(()=>{"+context+"const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;return {links:data.getDataLinks(),values:data.getDatasets().map(d=>d.values)};})()");}
