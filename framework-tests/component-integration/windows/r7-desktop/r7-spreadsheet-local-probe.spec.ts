import { unzipArchive } from "../../../../src/ooxml/async-archive.js";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";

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
test("28802: подготовка локальной привязки в Р-7 Spreadsheet",async()=>{
 test.setTimeout(180000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,"local-sheet-probe-"+Date.now()+".xlsx");const book=new ExcelJS.Workbook();book.addWorksheet("Диаграмма");const source=book.addWorksheet("Источник");source.addRow([null,"A","B"]);source.addRow(["S",10,20]);await book.xlsx.writeFile(file);
 let session:R7Session|undefined;const evidence:Record<string,unknown>={status:"running"};
 try{
  session=await new R7Application(options,undefined,new SpreadsheetDiscovery()).openPresentation(file);const slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("bar");await slider.createChart();await slider.setData([[null,"A","B"],["S",10,20]]);
  const local=await session.cdp.evaluate("(async()=>{"+context+"const adapter=win.SliderChartEditor.registry.getExcelAdapter();return {editorType:win.Asc.plugin.info.editorType,localAvailable:adapter.canAccessCurrentFile(),source:await adapter.getData('Источник','A1:C2')};})()");evidence.local=local;
  expect(local).toMatchObject({editorType:"cell",localAvailable:true});
  await session.cdp.evaluate("(()=>{"+context+"const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;data.getDataLinks().push({id:'qa-local-link',type:'file',path:'local',sheet:'Источник',range:'A1:C2',position:{row:0,column:0},updatable:true,hash:''});data.endChange('QA fixture');})()");
  await slider.saveChart();if(!(session.cdp instanceof CdpClient))throw new Error("Native keyboard отсутствует");
  const point=await session.cdp.evaluate<{x:number;y:number}>("(()=>{"+context+"const a=outer.getBoundingClientRect();return{x:a.x+300,y:a.y+300};})()");await session.cdp.dispatchMouseClick(point.x,point.y);
  for(const type of ["keyDown","keyUp"])await session.cdp.call("Input.dispatchKeyEvent",{type,key:"s",code:"KeyS",windowsVirtualKeyCode:83,modifiers:2});
  await expect.poll(async()=>{try{return Object.keys((await unzipArchive(await readFile(file)))).filter(k=>k.startsWith('xl/embeddings/')&&k.endsWith('.bin')).length;}catch{return 0;}},{timeout:30000}).toBe(1);
  evidence.host=await session.cdp.evaluate("(()=>{"+context+"const host=outer.contentWindow,editor=host.Asc?.editor??host.editor,worksheet=editor.wb.getWorksheet(),objects=worksheet.objectRender?.getDrawingObjects?.()??[];return {editMethods:Object.getOwnPropertyNames(Object.getPrototypeOf(editor)).filter(k=>/ole/i.test(k)),drawings:objects.map(o=>({keys:Object.keys(o),graphicKeys:Object.keys(o.graphicObject??{}),data:o.graphicObject?.m_sData??o.graphicObject?.data??null}))};})()");
  evidence.status="passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{try{await writeFile(file.replace(/\.xlsx$/,".json"),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
