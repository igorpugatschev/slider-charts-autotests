import {mkdir} from "node:fs/promises";
import path from "node:path";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";

// Таблица данных диаграммы без значений столбцов: категории остаются видимыми
// (исправление core de0caded). Expected задан правилом, не реализацией.
const context=`const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;`;

test("29182: таблица без значений столбцов показывает категории в обоих layout",async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,`empty-datasets-table-${Date.now()}.pptx`);
 await createBlankPresentation(file);let session:R7Session|undefined;
 try{
  session=await new R7Application(options).openPresentation(file);
  const slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("bar");await slider.createChart();
  const read=async(layout:number|null,labels:string[])=>session!.cdp.evaluate<{layout:number|null;rows:Array<Array<string|null>>}>(`(() => {${context}
   const controller=win.SliderChartEditor.registry.getEditorController().getChartController();
   const data=controller.currentChartData;
   const model=JSON.parse(data.serialize());
   model.datasets=[];model.dataLabels=${JSON.stringify(labels)};
   if(${layout}!==null)model.contexts={...model.contexts,data:{...model.contexts?.data,layout:${layout}}};
   data.restore(model);
   return {layout:model.contexts?.data?.layout??null,
    rows:data.spreadsheetAdapter.getSpreadsheetData().map(row=>Array.from(row,cell=>cell?.v??null))};})()`);
  const rowLayout=await read(0,["January","February"]);
  expect(rowLayout.rows,"DATASET_IN_ROW: подписи категорий").toEqual([[null,"January","February"]]);
  const columnLayout=await read(1,["January","February"]);
  expect(columnLayout.rows,"DATASET_IN_COLUMN: подписи категорий").toEqual([[null],["January"],["February"]]);
  const empty=await read(0,[]);
  expect(empty.rows,"Без категорий и datasets таблица пустая").toEqual([[]]);
 }finally{await session?.close({save:false});}
});
