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
const types=(process.env.SLIDER_FORMULA_TYPES??"bar,groupedBar,100percent").split(",");
const totalRowMode=process.env.SLIDER_FORMULA_TOTAL_ROW??"off";
if(!["on","off"].includes(totalRowMode))throw new Error("SLIDER_FORMULA_TOTAL_ROW должен быть on или off");
const totalRow=totalRowMode==="on";
for(const chartType of types)test(`28200/28604: ${chartType}, штатный импорт формул XLSX, 100%=${totalRowMode}`,async()=>{
 test.setTimeout(300000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");await mkdir(options.artifactRoot,{recursive:true});
 const source=path.resolve("data/common/xlsx/bar-xlsx-formulas.xlsx"),sourceHash=await hash(source),file=path.join(options.artifactRoot,`formula-preview-${chartType}-${totalRowMode}-${Date.now()}.pptx`);await createBlankPresentation(file);let session:R7Session|undefined;
 const isNumericBoundary=chartType==="100percent"&&totalRow;
 const evidence:Record<string,unknown>={chartType,status:"running",sourceHash,
  contract:isNumericBoundary?"100%= — числовая граница, формулы не поддерживаются (уточнение пользователя08.10.2026)":"Обычные ячейки сохраняют поддерживаемые выражения"};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType(chartType);await slider.createChart();if(chartType==="100percent"){await slider.setTotalRow(totalRow);evidence.totalRow=totalRow;}
  const imported=await new XlsxPreviewDriver(session.cdp).importFile(source,"Формулы","A1:E4");evidence.imported=imported;
  const link=imported.links.find(x=>(x as {path?:string}).path===source) as {position?:{row:number;column:number}}|undefined;expect(link).toBeTruthy();const position=link?.position??{row:0,column:0};evidence.position=position;
  const row=position.row+1,column=position.column+1,refRow=position.row+3;
  const cases=[{column,formula:"=10+5-7",value:8},{column:column+1,formula:`=SUM(${columnName(column)}${refRow}:${columnName(column+1)}${refRow})`,value:15},{column:column+2,formula:`=${columnName(column)}${refRow}+${columnName(column+1)}${refRow}`,value:15}];
  const check=async(stage:string)=>{const states=[];for(const item of cases){const state=await slider.readBarFormulaBar(row,item.column);states.push(state);
   if(isNumericBoundary){
    // Строка100%= задаёт числовой знаменатель; выражения в ней вне поддерживаемого домена.
    const cell=await slider.readFormulaCellState(row,item.column);states.push({boundaryCell:cell});
    expect.soft(normalize(state.formulaBar),stage+": числовая граница без выражения").toBe(String(item.value));
    expect.soft(cell.formula,stage+": граница не сохраняет cell.f").toBeFalsy();
   }else expect.soft(normalize(state.formulaBar),stage+": формула").toBe(item.formula);
   expect.soft(Number(state.calculatedValue),stage+": значение").toBeCloseTo(item.value,8);
  }evidence[stage]=states;};
  await check("import");
  const outsideRow=position.row+6;
  const negative=await slider.editFormulaCellThroughUi(outsideRow,column,"=QA_UNSUPPORTED_FUNCTION(1)");evidence.negative=negative;expect.soft(String(negative.value),"Неизвестная введённая функция").toBe("#NAME?");
  const manual=await slider.editFormulaCellThroughUi(outsideRow,column,"=10+5-7");evidence.manual=manual;expect.soft(Number(manual.value)).toBe(8);
  await check("afterManual");expect(await hash(source)).toBe(sourceHash);
  await slider.saveChart();await nativeSave(session);await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});await new XlsxPreviewDriver(session.cdp).openDataEditor();await check("restart");
  const manualAfter=await slider.readBarFormulaBar(outsideRow,column);evidence.manualAfter=manualAfter;expect.soft(normalize(manualAfter.formulaBar)).toBe("=10+5-7");expect.soft(Number(manualAfter.calculatedValue)).toBe(8);expect(await hash(source)).toBe(sourceHash);
  evidence.status=test.info().errors.length?"failed":"passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);throw error;}
 finally{try{evidence.errors=test.info().errors.map(e=>e.message);await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
function normalize(value:string){return value.replace(/\s+/g,"").replace(/СУММ/gi,"SUM").toUpperCase();}
function columnName(index:number){let name="";for(let n=index+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name;}
async function hash(file:string){return createHash("sha256").update(await readFile(file)).digest("hex");}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP отсутствует");const p=await session.cdp.evaluate<{x:number;y:number}>("(()=>{const outer=document.querySelector('iframe[name=\"frameEditor\"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()");await session.cdp.dispatchMouseClick(p.x,p.y);for(const type of ["keyDown","keyUp"])await session.cdp.call("Input.dispatchKeyEvent",{type,key:"s",code:"KeyS",windowsVirtualKeyCode:83,modifiers:2});}
