import { unzipArchive } from "../../../../src/ooxml/async-archive.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { strFromU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";


// Research gate 28604: оригинальный example file94244 визуально прочитан основным
// агентом: C4 =B4, B4=C4=10. Customer image не копируется в git.
// Input numeric B4 + relative formula C4 -> actual XLSX Preview -> formula state
// -> recalculation -> dataset values -> OLE -> restart. Source eb5c5c51/8a987e15,
// payload mapping UNKNOWN; текущий driver/formula research подтверждён ранее.
// Независимый oracle: x=x для 10/0/-1/11, expression '=B4' сохраняется.
// EP positive/zero/negative; domain bar/groupedBar x import/refresh/restart;
// boundaries -1/0 — граница знака, 10/11 — исходное/соседнее значение.
// Positive: value/expression; invariants: unchanged refresh/сосед99/ряды/SHA.
// Negative cancel дополняет linked-formula-move-state-release.spec.ts;
// ошибочные формулы и негативные входы этим новым spec не покрываются.
const context='const outer=document.querySelector(\'iframe[name="frameEditor"]\'),frame=outer.contentDocument.querySelector(\'iframe[name="pluginFrameEditor"]\'),doc=frame.contentDocument,win=frame.contentWindow,data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;';
for(const chartType of ['bar','groupedBar'])test('28604: original C4=B4 '+chartType+' import/refresh/restart',async()=>{
 test.setTimeout(300000);const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');await mkdir(options.artifactRoot,{recursive:true});
 const base=path.join(options.artifactRoot,'formula-original-'+chartType+'-'+Date.now()),source=base+'.xlsx',file=base+'.pptx';let session:R7Session|undefined;
 const evidence:Record<string,unknown>={chartType,status:'running',basis:'file94244 C4=B4/B4=10, synthetic equivalent',scope:'actual Preview + refresh integration seam + native CtrlS/restart'};
 try{
  await workbook(source,10);evidence.initialXml=await verifyXml(source,10);let fixtureHash=await hash(source);await createBlankPresentation(file);
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType(chartType);await slider.createChart();
  evidence.imported=await new XlsxPreviewDriver(session.cdp).importFile(source,'Пример','A1:D5');
  const initial=await model(session);expect(initial.links[0]?.position).toEqual({row:0,column:0});const protectedRows=initial.datasets.filter(d=>d.label!=='Пример');evidence.initial=initial;
  await check('import',10);await closeDataEditor(session);evidence.unchangedRefresh=await slider.refreshBarDataLinkFromXlsx(source,'Пример','A1:D5');evidence.unchangedModelAfterRefresh=await model(session);await new XlsxPreviewDriver(session.cdp).openDataEditor();await check('unchanged',10);
  for(const value of [0,-1,11]){evidence['modelBeforeRefresh'+value]=await model(session);evidence['runtimeBeforeRefresh'+value]=await runtimeValues(session);await closeDataEditor(session);await workbook(source,value);evidence['xml'+value]=await verifyXml(source,value);fixtureHash=await hash(source);const refreshed=await slider.refreshBarDataLinkFromXlsx(source,'Пример','A1:D5');evidence['refreshReturn'+value]=refreshed;evidence['modelAfterRefresh'+value]=await model(session);evidence['runtimeAfterRefresh'+value]=await runtimeValues(session);if(refreshed.error){evidence.failureClassification='REFRESH_SEAM_ERROR; product verdict unavailable';throw new Error('TESTABILITY_GAP: refresh helper: '+refreshed.error);}await expect.poll(async()=>(await model(session!)).datasets.find(d=>d.label==='Пример')?.values.slice(0,3),{timeout:15000,message:'Модель получила исходное число, ссылочную формулу и независимого соседа'}).toEqual([value,value,99]);await new XlsxPreviewDriver(session.cdp).openDataEditor();evidence['modelAfterReopen'+value]=await model(session);evidence['runtimeAfterReopen'+value]=await runtimeValues(session);await check('refresh'+value,value);}
  const beforeSave=await model(session),beforeWrite=(await stat(file)).mtimeMs;evidence.beforeSave=beforeSave;expect(JSON.stringify(beforeSave.raw),'serialized model действительно содержит сохранённое выражение B4').toContain('B4');
  await slider.saveChart();await nativeSave(session);
  await expect.poll(async()=>{try{const shapes=(await inspectSliderShapes(file)).filter(s=>s.storage==='ole'),mtime=(await stat(file)).mtimeMs;evidence.diskLast={count:shapes.length,mtime,model:shapes[0]?.model};return shapes.length===1&&mtime>beforeWrite&&JSON.stringify(shapes[0]?.model)===JSON.stringify(beforeSave.raw);}catch(error){evidence.diskReadError=String(error);return false;}},{timeout:30000,message:'Диск сохранил точную модель с выражением и значениями'}).toBe(true);
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});await new XlsxPreviewDriver(session.cdp).openDataEditor();
  await expect.poll(async()=>{try{return(await model(session!)).datasets;}catch{return null;}},{timeout:30000}).toEqual(beforeSave.datasets);await check('restart',11);evidence.status='passed';
  async function check(stage:string,value:number){const sourceHash=fixtureHash;
   await expect.poll(async()=>{const input=await slider.readBarFormulaBar(3,1);evidence[stage+'InputLast']=input;return Number(input.calculatedValue);},{timeout:15000,intervals:[100,250,500],message:stage+': source B4 update arrived'}).toBe(value);
   await expect.poll(async()=>{const formula=await slider.readBarFormulaBar(3,2);evidence[stage+'FormulaLast']=formula;return{expression:formula.formulaBar.replace(/\s/g,'').toUpperCase(),value:Number(formula.calculatedValue)};},{timeout:15000,intervals:[100,250,500],message:stage+': formula C4 recomputed preserving expression'}).toEqual({expression:'=B4',value});
   const cell=await slider.readBarFormulaBar(3,2),input=await slider.readBarFormulaBar(3,1),neighbor=await slider.readBarFormulaBar(3,3);evidence[stage]={cell,input,neighbor,sourceHash};
   expect(cell.formulaBar.replace(/\s/g,'').toUpperCase()).toBe('=B4');expect(Number(cell.calculatedValue)).toBe(value);expect(Number(input.calculatedValue)).toBe(value);expect(Number(neighbor.calculatedValue)).toBe(99);
   expect((await model(session!)).datasets.filter(d=>d.label!=='Пример')).toEqual(protectedRows);expect(await hash(source)).toBe(sourceHash);
  }
 }catch(error){evidence.status='failed';evidence.error=String(error);if(session)try{evidence.actualModel=await model(session);evidence.actualRuntime=await runtimeValues(session);}catch(e){evidence.diagnosticError=String(e);}if(session?.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(base+'-failure.png',Buffer.from(shot.data,'base64'));}catch{/* Диагностика. */}throw error;
 }finally{try{await writeFile(base+'.json',JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
async function workbook(file:string,value:number){const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Пример');sheet.addRows([[null,'Исходное','Формула','Сосед'],['Ряд1',20,20,77],['Ряд2',30,30,88],['Пример',value,{formula:'B4',result:value},99],['Ряд4',40,40,111]]);await book.xlsx.writeFile(file);}
async function verifyXml(file:string,value:number){const zip=(await unzipArchive(new Uint8Array(await readFile(file)))),xml=strFromU8(zip['xl/worksheets/sheet1.xml']!);const b=xml.match(/<c[^>]*r="B4"[^>]*>([\s\S]*?)<\/c>/)?.[1],c=xml.match(/<c[^>]*r="C4"[^>]*>([\s\S]*?)<\/c>/)?.[1];expect(b).toContain('<v>'+value+'</v>');expect(c).toContain('<f>B4</f>');expect(c).toContain('<v>'+value+'</v>');return{B4:b,C4:c,hash:await hash(file)};}
async function model(session:R7Session){return session.cdp.evaluate<{raw:unknown;links:Array<{position:{row:number;column:number}}>;datasets:Array<{label:string;values:unknown[]}>}>(`(()=>{${context}return{raw:JSON.parse(data.serialize()),links:data.getDataLinks(),datasets:data.getDatasets().map(d=>({label:d.label,values:d.values}))};})()`);}
async function hash(file:string){return createHash('sha256').update(await readFile(file)).digest('hex');}
// Source: Panel38–46 closes on trusted chart pointerdown; Editor102–107
// executes deferred spreadsheet updates only on the next display=true.
// Clicking an already selected panel_button does not close this panel.
async function closeDataEditor(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP');let p:{x:number;y:number}|null=null;await expect.poll(async()=>{p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${context}if(!doc.querySelector('button.panel_button')?.classList.contains('selected'))return{x:-1,y:-1};const e=doc.querySelector('[data-is-chart]'),r=e?.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();if(!r?.width||!r?.height)return null;for(const ratio of [.15,.3,.5]){const x=r.x+r.width*ratio,y=r.y+Math.min(20,r.height*.15),hit=doc.elementFromPoint(x,y);if(hit?.closest('[data-is-chart]'))return{x:a.x+b.x+x,y:a.y+b.y+y};}return null;})()`);return !!p;},{timeout:10000,message:'Штатный chart target доступен для закрытия панели данных'}).toBe(true);if(p!.x>=0)await session.cdp.dispatchMouseClick(p!.x,p!.y);await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${context}return doc.querySelector('button.panel_button')?.classList.contains('selected')===true;})()`),{timeout:10000}).toBe(false);}
async function runtimeValues(session:R7Session){return session.cdp.evaluate(`(()=>{${context}const chart=win.SliderChartEditor.registry.getEditorController().getChartController().currentChart;return chart.data.datasets.map(d=>({label:d.label,points:d.data.map(p=>typeof p==='object'?{value:p.value,x:p.x,y:p.y,origin:p.options?.origin}:p)}));})()`);}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP отсутствует");const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(p.x,p.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});}
