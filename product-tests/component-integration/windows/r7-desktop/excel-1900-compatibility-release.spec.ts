import { unzipArchive } from "../../../../src/ooxml/async-archive.js";
import {createHash} from "node:crypto";
import {mkdir, readFile, stat, writeFile} from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { strFromU8 } from "fflate";
import {expect, test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application, type R7Session} from "../../../../src/r7/windows/r7-application.js";

// Oracle: принятое сообщение1043154 и Microsoft date systems/1900 compatibility.
// Golden literals независимы от formatter/SSF/Date продукта. Подготовка XLSX — API seam.
type Golden={source:number;target:number;format:string;display:string};
const daySerials=[0,1,59,60,61];
const dates1900=["00.01.1900","01.01.1900","28.02.1900","29.02.1900","01.03.1900"];
const dates1904=["01.01.1904","02.01.1904","29.02.1904","01.03.1904","02.03.1904"];
const weekdays1900=["Sat","Sun","Tue","Wed","Thu"],weekdays1904=["Fri","Sat","Mon","Tue","Wed"];
const target1904=[1462,1463,1521,1522,1523];
const fractions=[43199/86400,0.5,43201/86400,59+86399/86400,60,60+1/86400,14/24,60+14/24];
const targets1904=[1462+43199/86400,1462.5,1462+43201/86400,1521+86399/86400,1522,1522+1/86400,1462+14/24,1522+14/24];
const times=["11:59:59 AM","12:00:00 PM","12:00:01 PM","11:59:59 PM","12:00:00 AM","12:00:01 AM","14:00:00 AM/PM","14:00:00 AM/PM"];
const dom=`const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]'),win=frame?.contentWindow,doc=frame?.contentDocument;`;
const host=`const outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument,win=outer?.contentWindow,api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;`;
for(const system of [1900,1904] as const)for(const group of ["calendar","fractions"] as const)test(`Excel1900: ${system}, ${group}, serial calendar и disk/restart`,async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");await mkdir(options.artifactRoot,{recursive:true});
 const base=path.join(options.artifactRoot,`excel-1900-${system}-${group}-${Date.now()}`),file=base+".pptx",source=base+".xlsx";
 const dates=system===1900?dates1900:dates1904,weekdays=system===1900?weekdays1900:weekdays1904;
 const cells:Golden[]=group==="calendar"?[
  ...daySerials.map((value,i)=>({source:value,target:system===1900?value:target1904[i]!,format:"dd.mm.yyyy",display:dates[i]!})),
  ...daySerials.map((value,i)=>({source:value,target:system===1900?value:target1904[i]!,format:"[$-409]ddd dd.mm.yyyy",display:`${weekdays[i]} ${dates[i]}`}))
 ]:fractions.map((value,i)=>({source:value,target:system===1900?value:targets1904[i]!,format:i<6?"dd.mm.yyyy h:mm:ss AM/PM":'dd.mm.yyyy hh:mm:ss "AM/PM"',display:`${dates[i===3?2:i===4||i===5||i===7?3:0]} ${times[i]}`}));
 const evidence:Record<string,unknown>={system,group,cells,phase:"fixture",status:"running",sourceBasis:"core36c00b5c; desktop2855c837; payload→commit UNKNOWN",scope:"integration XLSX Preview; native host save; exact OLE disk/restart; native textual date input NOT_RUN"};let session:R7Session|undefined;
 try{
  evidence.xml=await fixture(source,system,cells);const sourceHash=await hash(source);evidence.sourceHash=sourceHash;await createBlankPresentation(file);
  session=await new R7Application(options).openPresentation(file);await expect.poll(async()=>{const state=await sdk(session!);evidence.blankBaseline=state;const paths=state.nativeSources.map(x=>x.path).filter((x):x is string=>typeof x==="string"&&x.length>0);const normalize=canonicalNativeFile;return{title:state.title,load:state.load,slides:state.slides,count:state.models.length,nativeFileBound:paths.length>0&&paths.every(x=>normalize(x)===normalize(file))};},{timeout:30000,message:"TEST_PRECONDITION: actual blank document has one slide and no OLE before create"}).toEqual({title:path.basename(file),load:true,slides:1,count:0,nativeFileBound:true});let driver=new SliderDiagramDriver(session.cdp);await driver.openSliderTab();await driver.openCreateChart();await driver.selectChartType("bar");await driver.createChart();evidence.afterCreateSdk=await sdk(session);evidence.createdEditorId=(await model(session)).id;
  evidence.phase="import";const imported=await new XlsxPreviewDriver(session.cdp).importFile(source,"Календарь",`A1:${String.fromCharCode(65+cells.length)}3`);
  const link=imported.links.find(x=>(x as {path?:string}).path===source) as {position?:{row:number;column:number}}|undefined;expect(link?.position,"TEST_PRECONDITION: actual imported link placement").toBeTruthy();const position=link!.position!;evidence.position=position;
  const check=async(stage:string)=>{const observed=[];for(let i=0;i<cells.length;i++){
   const actual=await driver.readBarFormulaBar(position.row+1,position.column+i+1),neighbor=await driver.readBarFormulaBar(position.row+2,position.column+i+1);observed.push({golden:cells[i],actual,neighbor});
   expect.soft(Math.abs(Number(actual.calculatedValue)-cells[i]!.target)*86400,`${stage}: raw serial ${i}, seconds tolerance`).toBeLessThan(0.01);
   expect.soft(actual.runtimeDisplay,`${stage}: exact golden display ${i}`).toBe(cells[i]!.display);
   expect.soft(Number(neighbor.calculatedValue),`${stage}: General negative control is not normalized`).toBe(-1);expect.soft(neighbor.runtimeDisplay,`${stage}: General negative display`).toBe("-1");
  }evidence[stage]=observed;await screenshot(session!,base,stage);expect(await hash(source),"Readonly source SHA").toBe(sourceHash);};
  await check("import");evidence.phase="save";const before=await model(session);evidence.beforeSave={sdk:await sdk(session),editorId:before.id,datasets:before.datasets};await driver.saveChart();evidence.afterSaveSdk=await sdk(session);
  await expect.poll(async()=>{const s=await sdk(session!);return{title:s.title,load:s.load,count:s.models.length,datasets:s.models[0]?.datasets};},{timeout:30000,message:"TEST_PRECONDITION: committed SDK dataset equals editor"}).toEqual({title:path.basename(file),load:true,count:1,datasets:before.datasets});
  const saved=(await sdk(session)).models[0]!;evidence.savedSdk=saved;const mtime=(await stat(file)).mtimeMs;await nativeSave(session);
  await expect.poll(async()=>{try{return{written:(await stat(file)).mtimeMs>mtime,models:(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").map(s=>s.model)};}catch{return null;}},{timeout:30000,message:"Native Ctrl+S writes exact full OLE"}).toEqual({written:true,models:[saved]});evidence.disk={model:saved,mtime:(await stat(file)).mtimeMs};
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);driver=new SliderDiagramDriver(session.cdp);
  evidence.phase="restart";await expect.poll(async()=>{const s=await sdk(session!);return{title:s.title,load:s.load,models:s.models};},{timeout:30000,message:"TEST_PRECONDITION: restarted SDK exact saved OLE"}).toEqual({title:path.basename(file),load:true,models:[saved]});
  await driver.openSliderTab();await driver.openExistingChart();await new XlsxPreviewDriver(session.cdp).openDataEditor();await check("restart");evidence.phase="complete";evidence.status=test.info().errors.length?"FAIL":"PASS";
 }catch(error){evidence.error=String(error);evidence.status=evidence.phase==="fixture"?"PRECONDITION_FAILED":"ERROR";throw error;}
 finally{evidence.errors=test.info().errors.map(e=>e.message);if(session)try{evidence.finalSdk=await sdk(session);await screenshot(session,base,"final");}catch(error){evidence.screenshotError=String(error);}await writeFile(base+".json",JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
async function fixture(file:string,system:number,cells:Golden[]){const book=new ExcelJS.Workbook();book.properties.date1904=system===1904;const sheet=book.addWorksheet("Календарь");sheet.getCell("A1").value="Категория";sheet.getCell("A2").value="Дата";sheet.getCell("A3").value="General контроль";cells.forEach((c,i)=>{sheet.getCell(1,i+2).value=`K${i+1}`;sheet.getCell(2,i+2).value=c.source;sheet.getCell(2,i+2).numFmt=c.format;sheet.getCell(3,i+2).value=-1;sheet.getCell(3,i+2).numFmt="General";});await book.xlsx.writeFile(file);
 const zip=(await unzipArchive(await readFile(file))),workbook=strFromU8(zip["xl/workbook.xml"]!),xml=strFromU8(zip["xl/worksheets/sheet1.xml"]!),styles=strFromU8(zip["xl/styles.xml"]!);expect(/date1904="(?:1|true)"/.test(workbook),"Fixture date system").toBe(system===1904);
 const raw=cells.map((c,i)=>{const address=String.fromCharCode(66+i)+"2",m=xml.match(new RegExp(`<c\\b[^>]*r="${address}"[^>]*>([\\s\\S]*?)<\\/c>`));expect(m,`Fixture numeric ${address}`).toBeTruthy();expect(m![0]).not.toMatch(/\bt="(?:d|s|str)"/);expect(Number(m![1]!.match(/<v>([^<]+)<\/v>/)?.[1]),`Fixture raw ${address}`).toBe(c.source);return{address,source:c.source,format:c.format};});expect(styles).toContain("dd.mm.yyyy");return{system,raw};}
async function model(s:R7Session){return s.cdp.evaluate<Record<string,unknown>>(`(()=>{${dom}return JSON.parse(win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());})()`);}
async function sdk(s:R7Session){return s.cdp.evaluate<{title:string;load:boolean;slides:number;currentPage:number;documentName:unknown;nativeSources:Array<{scope:string;available:boolean;path?:string;error?:string}>;models:Record<string,unknown>[]}>(`(()=>{${host}let name=null;try{name=api?.asc_getDocumentName?.()??null;}catch{}const nativeSources=[{scope:'top',w:window},{scope:'host',w:win}].map(x=>{const native=x.w?.AscDesktopEditor,available=typeof native?.LocalFileGetSourcePath==='function';try{return{scope:x.scope,available,path:available?native.LocalFileGetSourcePath():undefined};}catch(error){return{scope:x.scope,available,error:String(error)};}});return{nativeSources,title:new URL(location.href).searchParams.get('title'),slides:logic?.Slides?.length??0,currentPage:logic?.CurPage??-1,documentName:name,load:typeof api?.isDocumentLoadComplete==='function'?api.isDocumentLoadComplete():api?.isDocumentLoadComplete,models:(logic?.Slides??[]).flatMap(s=>s.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>JSON.parse(o.m_sData)))};})()`);}
async function hash(file:string){return createHash("sha256").update(await readFile(file)).digest("hex");}
async function screenshot(s:R7Session,base:string,stage:string){if(!(s.cdp instanceof CdpClient))throw Error("TESTABILITY_GAP: screenshot CDP absent");const shot=await s.cdp.call<{data:string}>("Page.captureScreenshot",{format:"png"});await writeFile(base+`-${stage}.png`,Buffer.from(shot.data,"base64"));}
async function nativeSave(s:R7Session){if(!(s.cdp instanceof CdpClient))throw Error("TESTABILITY_GAP: native CDP absent");const p=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${host}const e=doc.querySelector('#id_viewer_overlay')??doc.querySelector('#id_viewer'),r=e?.getBoundingClientRect();if(!r?.width||!r.height)throw Error('TEST_PRECONDITION: host viewer absent');const x=r.x+r.width/2,y=r.y+r.height/2,hit=doc.elementFromPoint(x,y);if(!e.contains(hit))throw Error('TEST_PRECONDITION: host viewer covered');const a=outer.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,p={x:a.x+(outer.clientLeft+x)*sx,y:a.y+(outer.clientTop+y)*sy};if(document.elementFromPoint(p.x,p.y)!==outer)throw Error('TEST_PRECONDITION: outer hit');return p;})()`);await s.cdp.dispatchMouseClick(p.x,p.y);for(const type of ["keyDown","keyUp"])await s.cdp.call("Input.dispatchKeyEvent",{type,key:"s",code:"KeyS",windowsVirtualKeyCode:83,modifiers:2});}

function canonicalNativeFile(value:string){let normalized=value.startsWith("file:///")?decodeURIComponent(value.slice(8)):value;const slash=String.fromCharCode(92),prefix=slash+slash+"?"+slash;if(normalized.startsWith(prefix))normalized=normalized.slice(prefix.length);return path.win32.normalize(normalized).toLowerCase();}
