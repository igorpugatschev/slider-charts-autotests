import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import {createHash} from "node:crypto";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { strFromU8, strToU8 } from "fflate";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import type {CdpTarget} from "../../../../src/r7/cdp/cdp-targets.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {R7Application,WindowsTargetDiscovery,type R7Session} from "../../../../src/r7/windows/r7-application.js";
const context="const outer=document.querySelector('iframe[name=\"frameEditor\"]');const frame=outer?.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]');const doc=frame?.contentDocument,win=frame?.contentWindow;";
class SpreadsheetDiscovery extends WindowsTargetDiscovery{
 override async waitForPresentation(port:number,timeoutMs:number,expectedTitle?:string):Promise<CdpTarget>{
  const deadline=Date.now()+timeoutMs;let lastError:unknown;while(Date.now()<deadline){
   let targets:CdpTarget[]=[];try{const response=await fetch("http://127.0.0.1:"+port+"/json");if(response.ok)targets=await response.json() as CdpTarget[];else lastError="HTTP "+response.status;}catch(error){lastError=error;}
   const matching=targets.filter(t=>t.type==="page"&&t.url.includes("doctype=spreadsheet")&&t.webSocketDebuggerUrl&&(!expectedTitle||new URL(t.url).searchParams.get("title")===expectedTitle));
   if(matching.length>1)throw new Error("Несколько spreadsheet targets");if(matching[0])return matching[0];await new Promise(r=>setTimeout(r,200));
  }throw new Error("Spreadsheet target не готов",{cause:lastError});
 }
}
const skipUnavailableLinks=process.env.SLIDER_UNAVAILABLE_LINK_TASK==="29206";
for(const action of ["cancel","remove"] as const)test((skipUnavailableLinks?(action==="cancel"?"SD-29206-02":"SD-29206-03"):"28802")+": локальный лист Р-7 / "+action,async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,"local-sheet-unavailable-"+action+"-"+Date.now()+".xlsx");const book=new ExcelJS.Workbook();book.addWorksheet("Диаграмма");const source=book.addWorksheet("Источник");source.addRow([null,"A","B"]);source.addRow(["S",10,20]);await book.xlsx.writeFile(file);
 let session:R7Session|undefined;const evidence:Record<string,unknown>={action,status:"running"};
 try{
  session=await openBook(options,file);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("bar");await slider.createChart();await slider.setData([[null,"A","B"],["S",10,20]]);
  await session.cdp.evaluate("(()=>{"+context+"const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;data.getDataLinks().push({id:'qa-local-link',type:'file',path:'local',sheet:'Источник',range:'A1:C2',position:{row:0,column:0},updatable:true,hash:''});data.endChange('QA fixture');})()");
  await slider.saveChart();await nativeSave(session);
  await expect.poll(async()=>{try{return Object.keys((await unzipArchive(await readFile(file)))).filter(k=>k.startsWith('xl/embeddings/')&&k.endsWith('.bin')).length;}catch{return 0;}},{timeout:30000}).toBe(1);
  const original=await readLocalHost(session);evidence.original=original;const sourceBytes=await readFile(file);await session.close({save:false});session=undefined;
  const archive=(await unzipArchive(sourceBytes)),workbookXml=strFromU8(archive['xl/workbook.xml']!);expect(workbookXml).toContain('name="Источник"');archive['xl/workbook.xml']=strToU8(workbookXml.replace(/<sheet\b[^>]*name="Источник"[^>]*\/>/,''));await writeFile(file,(await zipArchive(archive)));
  const brokenHash=createHash('sha256').update(await readFile(file)).digest('hex');
  session=await openBook(options,file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await beginLocalOpen(session);
  await expect.poll(async()=>session!.cdp.evaluate("(()=>{"+context+"return doc?.body?.textContent?.includes("+JSON.stringify(skipUnavailableLinks?'Не удалось найти файл привязки':'Не удалось открыть диаграмму')+")??false;})()"),{timeout:15000}).toBe(true);
  const dialog=await session.cdp.evaluate<string>("(()=>{"+context+"return doc.querySelector('.dialog_window').textContent;})()");evidence.dialog=dialog;expect(dialog).toContain('Источник');expect(dialog).toContain('Удалить привязку');expect(dialog).toContain(skipUnavailableLinks?'Пропустить':'Отмена');
  await session.cdp.evaluate("(()=>{"+context+"const text="+JSON.stringify(action==='cancel'?(skipUnavailableLinks?'Пропустить':'Отмена'):'Удалить привязку')+";const button=[...doc.querySelectorAll('.dialog_window button')].find(b=>b.textContent.trim()===text);if(!button)throw new Error('Кнопка диалога отсутствует');button.click();})()");
  if(action==='cancel'&&skipUnavailableLinks){
   await waitEditor(session);const opened=await readLocalEditor(session);evidence.opened=opened;expect(opened.links.length).toBe(1);expect(opened.values[0]).toEqual([10,20]);expect(createHash('sha256').update(await readFile(file)).digest('hex')).toBe(brokenHash);
  }else if(action==='cancel'){
   await expect.poll(async()=>session!.cdp.evaluate("(()=>{"+context+"return !frame;})()")).toBe(true);expect(await readLocalHost(session)).toEqual(original);expect(createHash('sha256').update(await readFile(file)).digest('hex')).toBe(brokenHash);
   await session.close({save:false});session=undefined;await writeFile(file,sourceBytes);session=await openBook(options,file);await new SliderDiagramDriver(session.cdp).openSliderTab();await beginLocalOpen(session);await waitEditor(session);
   const restored=await readLocalEditor(session);evidence.restored=restored;expect(restored.links.length).toBe(1);expect(restored.values[0]).toEqual([10,20]);
  }else{
   await waitEditor(session);expect((await readLocalEditor(session)).links).toEqual([]);await slider.saveChart();await nativeSave(session);
   await expect.poll(async()=>createHash('sha256').update(await readFile(file)).digest('hex'),{timeout:30000}).not.toBe(brokenHash);expect((await readLocalHost(session)).dataLinks).toEqual([]);
   await session.close({save:false});session=undefined;session=await openBook(options,file);await new SliderDiagramDriver(session.cdp).openSliderTab();await beginLocalOpen(session);await waitEditor(session);const restarted=await readLocalEditor(session);evidence.restarted=restarted;expect(restarted.links).toEqual([]);
  }
  evidence.status='passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);throw error;}
 finally{try{await writeFile(file.replace(/\.xlsx$/,'.json'),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
function openBook(options:ReturnType<typeof loadR7Options>,file:string){return new R7Application(options,undefined,new SpreadsheetDiscovery()).openPresentation(file);}
async function readLocalHost(session:R7Session):Promise<{dataLinks:unknown[]}>{return session.cdp.evaluate("(()=>{"+context+"const editor=outer.contentWindow.Asc?.editor??outer.contentWindow.editor,worksheet=editor.wb.getWorksheet(),ole=worksheet.objectRender.getDrawingObjects().map(o=>o.graphicObject).find(o=>o.isOleObject?.());if(!ole)throw new Error('Spreadsheet OLE отсутствует');return JSON.parse(ole.m_sData);})()");}
async function beginLocalOpen(session:R7Session){await session.cdp.evaluate("(()=>{"+context+"const editor=outer.contentWindow.Asc?.editor??outer.contentWindow.editor,renderer=editor.wb.getWorksheet().objectRender,controller=renderer.controller,ole=renderer.getDrawingObjects().map(o=>o.graphicObject).find(o=>o.isOleObject?.());if(!ole||!controller)throw new Error('Spreadsheet OLE/controller отсутствует');controller.resetSelection?.();ole.select(controller,0);setTimeout(()=>editor.asc_startEditCurrentOleObject(),0);})()");}
async function waitEditor(session:R7Session){await expect.poll(async()=>session.cdp.evaluate("(()=>{"+context+"return !!win?.SliderChartEditor?.registry.getEditorController()?.getChartController()?.currentChartData;})()"),{timeout:15000}).toBe(true);}
async function readLocalEditor(session:R7Session):Promise<{links:unknown[];values:unknown[][]}>{return session.cdp.evaluate("(()=>{"+context+"const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;return{links:data.getDataLinks(),values:data.getDatasets().map(d=>d.values)};})()");}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error('Native keyboard отсутствует');const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+"const a=outer.getBoundingClientRect();return{x:a.x+300,y:a.y+300};})()");await session.cdp.dispatchMouseClick(point.x,point.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});}
