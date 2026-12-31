import {createHash} from "node:crypto";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";

// Picker XLSX — интеграционная подготовка; перенос — только native mouse.
// Absolute refs/otherSheet не задаются как норма без утверждённого oracle.
const context=`const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;
const controller=win.SliderChartEditor.registry.getEditorController().getChartController();
const chart=controller.currentChart,data=controller.currentChartData;`;
const shifts={
 row:{row:1,column:0,formulas:["=10+5-7","=SUM(B4:C4)","=B4+C4"]},
 column:{row:0,column:1,formulas:["=10+5-7","=SUM(C3:D3)","=C3+D3"]},
 both:{row:1,column:1,formulas:["=10+5-7","=SUM(C4:D4)","=C4+D4"]}
} as const;
const types=(process.env.SLIDER_MOVE_TYPES??"bar").split(",");
const modes=(process.env.SLIDER_MOVE_SHIFTS??"both").split(",");
if(types.some(x=>!["bar","groupedBar"].includes(x)))throw new Error("SLIDER_MOVE_TYPES: bar или groupedBar");
if(modes.some(x=>!(x in shifts)))throw new Error("SLIDER_MOVE_SHIFTS: row,column,both");
for(const chartType of types)for(const mode of modes){
 const shift=shifts[mode as keyof typeof shifts];
 test(`28604: ${chartType}, native перенос формульной привязки ${mode}`,async()=>{
  test.setTimeout(300000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
  await mkdir(options.artifactRoot,{recursive:true});
  const source=path.resolve("data/common/xlsx/bar-xlsx-formulas.xlsx"),sourceHash=await hash(source);
  const file=path.join(options.artifactRoot,`linked-formula-move-${chartType}-${mode}-${Date.now()}.pptx`);
  await createBlankPresentation(file);let session:R7Session|undefined;
  const evidence:Record<string,unknown>={chartType,mode,sourceHash,status:"running",layer:"native-move"};
  try{
   session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);
   await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType(chartType);await slider.createChart();
   evidence.imported=await new XlsxPreviewDriver(session.cdp).importFile(source,"Формулы","A1:E4");
   const initial=await snapshot(session,source);evidence.initial=initial;
   expect(initial.numbers.length,"Непустые числовые данные диаграммы").toBeGreaterThan(0);
   assertTargets(initial,0,0);
   expect(initial.position,"Предпосылка: начальное размещение A1").toEqual({row:0,column:0});
   const check=async(stage:string,row:number,column:number,formulas:readonly string[])=>{
    const states=[];
    for(let i=0;i<3;i++){
     const state=await slider.readBarFormulaBar(row,column+i);states.push(state);
     expect.soft(normalize(state.formulaBar),stage+": выражение "+i).toBe(formulas[i]);
     expect.soft(Number(state.calculatedValue),stage+": число "+i).toBeCloseTo([8,15,15][i]!,8);
    }
    evidence[stage]=states;
   };
   await check("before",1,1,["=10+5-7","=SUM(B3:C3)","=B3+C3"]);
   if(!(session.cdp instanceof CdpClient))throw new Error("Требуется native CDP");
   const cdp=session.cdp;
   const toggle=await cdp.evaluate<{x:number;y:number;checked:string}>(`(()=>{${context}
    const button=[...doc.querySelectorAll('.toggle-wrapper button[role="switch"]')].find(x=>x.parentElement.textContent.includes("привязок"));
    if(!button||button.disabled)throw new Error("Переключатель переноса привязок недоступен");
    const r=button.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2,checked:button.getAttribute("aria-checked")};})()`);
   if(toggle.checked==="true")await cdp.dispatchMouseClick(toggle.x,toggle.y);
   await expect.poll(async()=>cdp.evaluate<string>(`(()=>{${context}return doc.querySelector('.toggle-wrapper button[role="switch"]')?.getAttribute("aria-checked");})()`)).toBe("false");
   const drag=await cdp.evaluate<{x:number;y:number;dx:number;dy:number}>(`(()=>{${context}
    const elements=[...doc.querySelectorAll(".selection-container")].filter(x=>x.getBoundingClientRect().width>0);
    if(elements.length!==1)throw new Error("Ожидалась ровно одна привязка");
    const element=elements[0],r=element.getBoundingClientRect();
    if(win.getComputedStyle(element).cursor!=="move")throw new Error("Перенос не включён");
    const sheet=win.luckysheet.getLuckysheetfile().find(x=>x.index===win.luckysheet.getSheet().index);
    const columns=sheet.visibledatacolumn,rows=sheet.visibledatarow;
    const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    return{x:a.x+b.x+r.x+Math.min(20,r.width/2),y:a.y+b.y+r.y+Math.min(10,r.height/2),
     dx:${shift.column}*(columns[1]-columns[0]),dy:${shift.row}*(rows[1]-rows[0])};})()`);
   evidence.drag=drag;expect([drag.x,drag.y,drag.dx,drag.dy].every(Number.isFinite)).toBe(true);
   await cdp.call("Input.dispatchMouseEvent",{type:"mousePressed",x:drag.x,y:drag.y,button:"left",buttons:1,clickCount:1});
   for(let step=1;step<=6;step++)await cdp.call("Input.dispatchMouseEvent",{type:"mouseMoved",x:drag.x+drag.dx*step/6,y:drag.y+drag.dy*step/6,button:"left",buttons:1});
   await cdp.call("Input.dispatchMouseEvent",{type:"mouseReleased",x:drag.x+drag.dx,y:drag.y+drag.dy,button:"left",buttons:0,clickCount:1});
   await expect.poll(async()=>(await snapshot(session!,source)).position).toEqual({row:shift.row,column:shift.column});
   await check("moved",1+shift.row,1+shift.column,shift.formulas);
   await expect.poll(async()=>{
    const state=await snapshot(session!,source);
    return [0,1,2].map(index=>state.modelValues[shift.row]?.[shift.column+index]);
   },{timeout:15000,message:"Диаграмма получила числа из перемещённых ячеек"}).toEqual([8,15,15]);
   const moved=await snapshot(session,source);evidence.moved=moved;
   // Перенос меняет расположение в общей таблице и может добавить ряд/категорию.
   // Норма — конкретные 8/15/15 в целевых ячейках, а не прежняя общая матрица.
   assertTargets(moved,shift.row,shift.column);expect(moved.finitePoints).toBe(true);expect(moved.canvasVisible).toBe(true);
   expect(moved.bounds.width).toBeGreaterThan(0);expect(moved.bounds.height).toBeGreaterThan(0);expect(await hash(source)).toBe(sourceHash);
   await slider.saveChart();await nativeSave(session);
   await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
   await session.close({save:false});session=undefined;
   session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
   await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
   const restored=await snapshot(session,source);evidence.restored=restored;
   expect(restored.position).toEqual({row:shift.row,column:shift.column});expect(restored.modelValues).toEqual(moved.modelValues);
   assertTargets(restored,shift.row,shift.column);
   expect(restored.finitePoints).toBe(true);expect(restored.canvasVisible).toBe(true);
   await new XlsxPreviewDriver(session.cdp).openDataEditor();await check("restart",1+shift.row,1+shift.column,shift.formulas);
   expect(await hash(source)).toBe(sourceHash);evidence.status=test.info().errors.length?"failed":"passed";
  }catch(error){
   evidence.status="failed";evidence.error=String(error);
   if(session){
    try{evidence.diagnostics=await snapshot(session,source);}catch(diagnostic){evidence.diagnosticError=String(diagnostic);}
    if(session.cdp instanceof CdpClient)try{
     const image=await session.cdp.call<{data:string}>("Page.captureScreenshot",{format:"png"});
     await writeFile(file.replace(/\.pptx$/,"-failure.png"),Buffer.from(image.data,"base64"));
    }catch(screenshot){evidence.screenshotError=String(screenshot);}
   }
   throw error;
  }finally{
   try{evidence.errors=test.info().errors.map(e=>e.message);await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));}
   finally{await session?.close({save:false});}
  }
 });
}
type Snapshot={position:{row:number;column:number}|undefined;numbers:number[];modelValues:unknown[][];runtime:Array<{datasetIndex:number;pointIndex:number;value:unknown}>;finitePoints:boolean;canvasVisible:boolean;bounds:{width:number;height:number}};
function assertTargets(state:Snapshot,datasetIndex:number,column:number){
 for(let index=0;index<3;index++){
  const expected=[8,15,15][index]!;
  expect.soft(Number(state.modelValues[datasetIndex]?.[column+index]),"Модель: целевая ячейка "+index).toBeCloseTo(expected,8);
  const runtime=state.runtime.filter(x=>x.datasetIndex===datasetIndex&&x.pointIndex===column+index);
  expect(runtime.length,"Runtime origin целевой ячейки "+index).toBe(1);
  expect.soft(Number(runtime[0]?.value),"Runtime: целевое число "+index).toBeCloseTo(expected,8);
 }
}
async function snapshot(session:R7Session,source:string):Promise<Snapshot>{
 return session.cdp.evaluate<Snapshot>(`(()=>{${context}
  const links=data.getDataLinks(),link=links.find(x=>x.path===${JSON.stringify(source)}),bounds=chart.canvas.getBoundingClientRect();
  const points=chart.data.datasets.flatMap((_,i)=>chart.getDatasetMeta(i).data).filter(x=>!x.skip);
  const runtime=chart.data.datasets.filter(x=>!x.origin?.isSystem).flatMap(x=>x.data)
   .filter(x=>x&&x.options?.origin&&!x.options.origin.isSystem)
   .map(x=>({datasetIndex:x.options.origin.datasetIndex,pointIndex:x.options.origin.pointIndex,value:x.value}));
  return{position:link?.position,numbers:runtime.map(x=>x.value).filter(x=>typeof x==="number"),
   modelValues:data.datasets.map(x=>x.values),runtime,rawSamples:chart.data.datasets.map(x=>({origin:x.origin,data:x.data.slice(0,5)})),
   finitePoints:points.length>0&&points.every(x=>Number.isFinite(x.x)&&Number.isFinite(x.y)),
   canvasVisible:bounds.width>0&&bounds.height>0,bounds:{width:bounds.width,height:bounds.height},
   links,model:JSON.parse(data.serialize()),cells:win.luckysheet?.getSheetData?.(),
   rects:[...doc.querySelectorAll(".selection-container")].map(x=>{const r=x.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,cursor:win.getComputedStyle(x).cursor};}),
   switches:[...doc.querySelectorAll('button[role="switch"]')].map(x=>({text:x.parentElement.textContent,checked:x.getAttribute("aria-checked")}))};})()`);
}
function normalize(value:string){return value.replace(/\s+/g,"").replace(/СУММ/gi,"SUM").toUpperCase();}
async function hash(file:string){return createHash("sha256").update(await readFile(file)).digest("hex");}
async function nativeSave(session:R7Session){
 if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP отсутствует");
 const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);
 await session.cdp.dispatchMouseClick(p.x,p.y);
 for(const type of ["keyDown","keyUp"])await session.cdp.call("Input.dispatchKeyEvent",{type,key:"s",code:"KeyS",windowsVirtualKeyCode:83,modifiers:2});
}
