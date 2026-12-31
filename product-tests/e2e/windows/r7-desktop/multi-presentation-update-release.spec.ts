import {mkdir,readFile,writeFile} from "node:fs/promises";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import path from "node:path";
import ExcelJS from "exceljs";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application,type R7SecondaryDocument,type R7Session} from "../../../../src/r7/windows/r7-application.js";

// B6 релиза 12.1.0 (29406): обновление диаграмм в одной презентации не должно
// создавать/двигать диаграммы во второй открытой презентации.
// Условие бага: вторая презентация активна во время обновления.
const context=`const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame?.contentDocument,win=frame?.contentWindow;`;

test("29182/B6: обновление привязки при активной второй презентации не перетекает в неё",async()=>{
 test.setTimeout(300000);
 const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});
 const stamp=Date.now();
 const fileA=path.join(options.artifactRoot,`b6-a-${stamp}.pptx`);
 const fileB=path.join(options.artifactRoot,`b6-b-${stamp}.pptx`);
 const xlsx=path.join(options.artifactRoot,`b6-source-${stamp}.xlsx`);
 await createBlankPresentation(fileA);await createBlankPresentation(fileB);
 await writeBook(xlsx);
 let session:R7Session|undefined,second:R7SecondaryDocument|undefined;
 try{
  const app=new R7Application(options);
  session=await app.openPresentation(fileA);
  const slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("bar");await slider.createChart();
  await slider.setData([[null,"K1","K2"],["S",-1,-2]]);
  await new XlsxPreviewDriver(session.cdp).importFile(xlsx,"Data","A1:C2");
  const initial=await readModel(session);
  expect(initial.values).toEqual([[1,2]]);

  second=await app.openAdditionalPresentation(session,fileB);
  await expect.poll(async()=>(await readDocumentState(second!)).slides,{timeout:30000,message:"Вторая презентация загрузила свой слайд"}).toBe(1);
  const before=await readDocumentState(second);
  const originalB=await readFile(fileB);
  expect(before.ole,"Вторая презентация изначально без диаграмм").toBe(0);

  await second.bringToFront();
  await writeBook(xlsx,{first:7,second:8});
  await slider.refreshBarDataLinkFromXlsx();

  await expect.poll(async()=>(await readModel(session!)).values[0]?.slice(0,2),{timeout:20000,message:"Диаграмма первой презентации получила новые значения"}).toEqual([7,8]);
  expect(await readDocumentState(second)).toEqual(before);
  if(!(session.cdp instanceof CdpClient))throw Error("TESTABILITY_GAP: CDP");
  await session.cdp.call("Page.bringToFront",{});
  await slider.saveChart();
  await expect.poll(()=>readSlideValues(session!)).toEqual([[[7,8]]]);
  await slider.savePresentation();
  await expect.poll(async()=>{try{return (await inspectSliderShapes(fileA)).map(s=>s.model.datasets);}catch{return null;}},
    {timeout:30000}).toMatchObject([[{values:[7,8]}]]);
  await writeBook(xlsx,{first:17,second:18});
  await slider.openSliderTab();
  await session.cdp.evaluate(`(()=>{${context}
   const buttons=[...outer.contentDocument.querySelectorAll('button,[role=button]')].filter(x=>
    x.getBoundingClientRect().width&&x.textContent.replace(/\\s/g,'')==='Ссылкинаданные');
   if(buttons.length!==1)throw Error('Не определена кнопка ссылок');buttons[0].click()})()`);
  await expect.poll(()=>session!.cdp.evaluate(`(()=>{${context}
   const b=[...doc?.querySelectorAll('button')??[]].find(x=>x.textContent.trim()==='Обновить все');
   return !!b&&!b.disabled&&!b.classList.contains('disabled')&&!doc.body.innerText.includes('Обработка')})()`),
   {timeout:30000}).toBe(true);
  await session.cdp.evaluate(`(()=>{${context}
   const b=[...doc.querySelectorAll('button')].filter(x=>x.textContent.trim()==='Обновить все');
   if(b.length!==1||b[0].disabled)throw Error('Обновить все недоступно');b[0].click()})()`);
  await second.bringToFront();
  const atSwitch=await readSlideValues(session);
  const focus=await second.cdp.evaluate<boolean>("document.hasFocus()");
  expect(focus,"TEST_PRECONDITION: фокус у второй презентации").toBe(true);
  expect(atSwitch,"TEST_PRECONDITION: переключение до завершения обновления").toEqual([[[7,8]]]);
  await expect.poll(()=>readSlideValues(session!),{timeout:30000}).toEqual([[[17,18]]]);
  const after=await readDocumentState(second);
  await writeFile(fileA+".json",JSON.stringify({before,atSwitch,focus,after,updated:await readSlideValues(session)}));
  expect(after).toEqual(before);
  expect(await readFile(fileB)).toEqual(originalB);
  expect(await inspectSliderShapes(fileB)).toEqual([]);
 }finally{
  try{await second?.close();}finally{await session?.close({save:false});}
 }
});

async function readSlideValues(session:R7Session){
 return session.cdp.evaluate<number[][][]>(`(()=>{
  const w=document.querySelector('iframe[name=frameEditor]').contentWindow;
  const slides=(w.Asc?.editor??w.editor).WordControl.m_oLogicDocument.Slides;
  return slides.flatMap(s=>s.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>
    JSON.parse(o.m_sData).datasets.map(v=>v.values)));})()`);
}

async function writeBook(file:string,values:{first:number;second:number}={first:1,second:2}):Promise<void>{
 const book=new ExcelJS.Workbook();const sheet=book.addWorksheet("Data");
 sheet.addRow([null,"K1","K2"]);
 sheet.addRow(["S",values.first,values.second]);
 await book.xlsx.writeFile(file);
}

async function readModel(s:R7Session):Promise<{values:unknown[][]}>{
 return s.cdp.evaluate<{values:unknown[][]}>(`(() => {${context}
  const data=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;
  return {values:data.datasets.map(dataset=>dataset.values)};})()`);
}

async function readDocumentState(document:R7SecondaryDocument):Promise<{slides:number;ole:number;shapes:number}>{
 return document.cdp.evaluate<{slides:number;ole:number;shapes:number}>(`(() => {
  const w=document.querySelector('iframe[name="frameEditor"]')?.contentWindow,api=w?.Asc?.editor??w?.editor,d=api?.WordControl?.m_oLogicDocument;
  const slides=[].concat(d?.Slides??[]);
  const trees=slides.map(s=>s?.cSld?.spTree??[]);
  return {slides:slides.length,ole:trees.reduce((n,tree)=>n+tree.filter(o=>o.isOleObject?.()).length,0),shapes:trees.reduce((n,tree)=>n+tree.length,0)};})()`);
}
