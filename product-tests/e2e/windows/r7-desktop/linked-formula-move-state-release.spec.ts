import {createHash} from "node:crypto";
import {mkdir,readFile,stat,writeFile} from "node:fs/promises";
import path from "node:path";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";

// Подготовка XLSX — существующий integration preview. Открытие fullscreen
// размещения — публичный editor seam; Apply/Cancel и drag — native UI.
// Не проверяет неизменность всей матрицы при переносе: меняются общие координаты.
const ctx=`const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;
const editor=win.SliderChartEditor.registry.getEditorController(),controller=editor.getChartController(),data=controller.currentChartData;`;
for(const scenario of ["cancel","return","edited","occupied"] as const)test(`28604: native состояние привязки ${scenario}`,async()=>{
 test.setTimeout(300000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});
 const source=path.resolve("data/common/xlsx/bar-xlsx-formulas.xlsx"),sourceHash=await hash(source);
 const file=path.join(options.artifactRoot,`linked-formula-state-${scenario}-${Date.now()}.pptx`);
 await createBlankPresentation(file);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={scenario,sourceHash,status:"running",scope:"integration-open/native-action"};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType("bar");await slider.createChart();
  evidence.imported=await new XlsxPreviewDriver(session.cdp).importFile(source,"Формулы","A1:E4");
  expect((await state(session)).position).toEqual({row:0,column:0});
  await check(slider,1,1,["=10+5-7","=SUM(B3:C3)","=B3+C3"],[8,15,15]);
  if(scenario==="edited"){
   // Естественная предпосылка редактирования существующей OLE: сохраняем
   // fixture до изменения привязки, затем открываем именно существующий объект.
   evidence.hostBeforeSeedSave=await inspectSliderShapes(file);
   const seedExpected=await state(session),seedMtime=(await stat(file)).mtimeMs;
   await slider.saveChart();await nativeSave(session);
   await waitDiskPayload(file,seedExpected,seedMtime,evidence,"seedDisk");
   evidence.hostBeforeEdit=await inspectSliderShapes(file);
   await slider.openExistingChart({allowModelMigration:true});
   await new XlsxPreviewDriver(session.cdp).openDataEditor();
   await check(slider,1,1,["=10+5-7","=SUM(B3:C3)","=B3+C3"],[8,15,15]);
  }
  if(scenario==="occupied"){
   evidence.destinationEdit=await editNative(session,4,5,"917");
   expect(Number((await slider.readBarFormulaBar(4,5)).calculatedValue)).toBe(917);
  }
  const initial=await state(session);evidence.initial=initial;
  if(scenario==="return"||scenario==="occupied"){
   await enableMove(session);await drag(session,1,1);
   await expect.poll(async()=>(await state(session!)).position).toEqual({row:1,column:1});
   await check(slider,2,2,["=10+5-7","=SUM(C4:D4)","=C4+D4"],[8,15,15]);
   if(scenario==="occupied")expect(Number((await slider.readBarFormulaBar(4,5)).calculatedValue)).toBe(6);
   await drag(session,-1,-1);
   await expect.poll(async()=>(await state(session!)).position).toEqual({row:0,column:0});
  }else{
   if(scenario==="edited"){
    // Внутренние ссылки B3/C3 и последняя ячейка E4; E4=6 в fixture.
    // Проверяем реальное значение E4 до ввода, чтобы не подогнать expected.
    const last=await slider.readBarFormulaBar(3,4);evidence.last=last;expect(Number(last.calculatedValue)).toBe(6);
    evidence.nativeEditFocus=await editNative(session,1,3,"=B3+C3+E4+1");
    const changed=await slider.readBarFormulaBar(1,3);expect(normalize(changed.formulaBar)).toBe("=B3+C3+E4+1");expect(Number(changed.calculatedValue)).toBe(22);
   }
   await session.cdp.evaluate<void>(`(()=>{${ctx}editor.openLinksMergeWindow(data);})()`);
   await expect.poll(async()=>session!.cdp.evaluate<boolean>(`(()=>{${ctx}return !!doc.querySelector('#btApplyRangeMerge');})()`)).toBe(true);
   await drag(session,1,1);
   await check(slider,2,2,["=10+5-7","=SUM(C4:D4)",scenario==="edited"?"=C4+D4+F5+1":"=C4+D4"],[8,15,scenario==="edited"?22:15]);
   await click(session,scenario==="cancel"?"#btBreakRangeMerge":"#btApplyRangeMerge");
   await expect.poll(async()=>session!.cdp.evaluate<boolean>(`(()=>{${ctx}return !doc.querySelector('#btApplyRangeMerge');})()`)).toBe(true);
   evidence.hostAfterMerge=await inspectSliderShapes(file);
   await new XlsxPreviewDriver(session.cdp).openDataEditor();
  }
  const target=scenario==="edited"?{row:1,column:1}:{row:0,column:0};
  await expect.poll(async()=>(await state(session!)).position).toEqual(target);
  const expressions=scenario==="edited"?["=10+5-7","=SUM(C4:D4)","=C4+D4+F5+1"]:["=10+5-7","=SUM(B3:C3)","=B3+C3"];
  const values=scenario==="edited"?[8,15,22]:[8,15,15];
  await check(slider,target.row+1,target.column+1,expressions,values);
  if(scenario==="occupied")expect(Number((await slider.readBarFormulaBar(4,5)).calculatedValue)).toBe(917);
  const beforeSave=await state(session);evidence.beforeSave=beforeSave;
  if(scenario==="cancel")expect(beforeSave.modelValues).toEqual(initial.modelValues);
  expect(await hash(source)).toBe(sourceHash);
  evidence.hostBeforeFinalSave=await inspectSliderShapes(file);
  const beforeWrite=(await stat(file)).mtimeMs;
  await slider.saveChart();await nativeSave(session);
  await waitDiskPayload(file,beforeSave,beforeWrite,evidence,"finalDisk");
  evidence.hostAfterFinalSave=await inspectSliderShapes(file);
  await session.close({save:false});session=undefined;
  session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});await new XlsxPreviewDriver(session.cdp).openDataEditor();
  await expect.poll(async()=>{try{const value=await state(session!);return{position:value.position,modelValues:value.modelValues};}catch{return null;}},
   {timeout:30000,message:"Restart восстановил именно записанные position/values"}).toEqual({position:target,modelValues:beforeSave.modelValues});
  const restored=await state(session);evidence.restored=restored;
  expect(restored.position).toEqual(target);expect(restored.modelValues).toEqual(beforeSave.modelValues);
  await check(slider,target.row+1,target.column+1,expressions,values);expect(await hash(source)).toBe(sourceHash);
  if(scenario==="occupied")expect(Number((await slider.readBarFormulaBar(4,5)).calculatedValue)).toBe(917);
  evidence.status=test.info().errors.length?"failed":"passed";
 }catch(error){
  evidence.status="failed";evidence.error=String(error);
  try{evidence.hostOnFailure=await inspectSliderShapes(file);}catch(hostError){evidence.hostDiagnosticError=String(hostError);}
  if(session){try{evidence.diagnostics=await state(session);}catch(e){evidence.diagnosticError=String(e);}
   if(session.cdp instanceof CdpClient)try{const image=await session.cdp.call<{data:string}>("Page.captureScreenshot",{format:"png"});await writeFile(file.replace(/\.pptx$/,"-failure.png"),Buffer.from(image.data,"base64"));}catch(e){evidence.screenshotError=String(e);}}
  throw error;
 }finally{try{evidence.errors=test.info().errors.map(e=>e.message);await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
async function diskPayload(file:string){
 const shapes=(await inspectSliderShapes(file)).filter(s=>s.storage==="ole");
 const model=shapes[0]?.model;
 const links=model?.dataLinks as Array<{position?:{row:number;column:number}}>|undefined;
 const datasets=model?.datasets as Array<{values:unknown[]}>|undefined;
 return{count:shapes.length,mtime:(await stat(file)).mtimeMs,position:links?.[0]?.position,modelValues:datasets?.map(d=>d.values)};
}
async function waitDiskPayload(file:string,expected:{position:{row:number;column:number};modelValues:unknown[][]},beforeWrite:number,evidence:Record<string,unknown>,stage:string){
 try{evidence[stage+"Before"]=await diskPayload(file);}catch(error){evidence[stage+"BeforeError"]=String(error);}
 evidence[stage+"Expected"]={position:expected.position,modelValues:expected.modelValues,beforeWrite};
 await expect.poll(async()=>{
  try{const disk=await diskPayload(file);evidence[stage+"Last"]=disk;
   return disk.count===1&&disk.mtime>beforeWrite&&JSON.stringify(disk.position)===JSON.stringify(expected.position)&&JSON.stringify(disk.modelValues)===JSON.stringify(expected.modelValues);
  }catch(error){evidence[stage+"ReadError"]=String(error);return false;}
 },{timeout:30000,intervals:[100,250,500],message:"Диск содержит новую одну OLE с фактическими position и всеми values"}).toBe(true);
 evidence[stage+"After"]=await diskPayload(file);
}
async function check(slider:SliderDiagramDriver,row:number,column:number,formulas:string[],values:number[]){
 for(let i=0;i<3;i++){const cell=await slider.readBarFormulaBar(row,column+i);expect.soft(normalize(cell.formulaBar)).toBe(formulas[i]);expect.soft(Number(cell.calculatedValue)).toBeCloseTo(values[i]!,8);}
}
async function state(session:R7Session){return session.cdp.evaluate<{position:{row:number;column:number};modelValues:unknown[][]}>(`(()=>{${ctx}
 return{position:data.getDataLinks()[0]?.position,modelValues:data.datasets.map(x=>x.values),model:JSON.parse(data.serialize()),cells:win.luckysheet?.getSheetData?.(),
 activeElement:{id:doc.activeElement?.id,className:doc.activeElement?.className,isContentEditable:doc.activeElement?.isContentEditable},
 rects:[...doc.querySelectorAll('.selection-container')].map(x=>{const r=x.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,cursor:win.getComputedStyle(x).cursor};})};})()`);}
async function click(session:R7Session,selector:string){
 if(!(session.cdp instanceof CdpClient))throw new Error("Требуется native CDP");
 const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${ctx}const button=doc.querySelector(${JSON.stringify(selector)}),r=button?.getBoundingClientRect();if(!r?.width||!r.height||button.disabled)throw new Error('Native target недоступен');const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);
 await session.cdp.dispatchMouseClick(p.x,p.y);
}
async function enableMove(session:R7Session){
 await click(session,'.toggle-wrapper button[role="switch"]');
 await expect.poll(async()=>session.cdp.evaluate<string>(`(()=>{${ctx}return doc.querySelector('.toggle-wrapper button[role="switch"]')?.getAttribute('aria-checked');})()`)).toBe("false");
}
async function drag(session:R7Session,row:number,column:number){
 if(!(session.cdp instanceof CdpClient))throw new Error("Требуется native CDP");
 await waitSpreadsheetReady(session,1,1,true);
 const p=await session.cdp.evaluate<{x:number;y:number;dx:number;dy:number}>(`(()=>{${ctx}
 const elements=[...doc.querySelectorAll('.selection-container')].filter(x=>x.getBoundingClientRect().width>0);if(elements.length!==1)throw new Error('Требуется один диапазон');
 const element=elements[0],r=element.getBoundingClientRect();if(win.getComputedStyle(element).cursor!=='move')throw new Error('Перенос не включён');
 const sheet=win.luckysheet.getLuckysheetfile().find(x=>x.index===win.luckysheet.getSheet().index),cols=sheet.visibledatacolumn,rows=sheet.visibledatarow;
 const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+20,y:a.y+b.y+r.y+10,dx:${column}*(cols[1]-cols[0]),dy:${row}*(rows[1]-rows[0])};})()`);
 expect(Object.values(p).every(Number.isFinite)).toBe(true);
 await session.cdp.call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});
 for(let step=1;step<=6;step++)await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+p.dx*step/6,y:p.y+p.dy*step/6,button:'left',buttons:1});
 await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+p.dx,y:p.y+p.dy,button:'left',buttons:0,clickCount:1});
}
async function editNative(session:R7Session,row:number,column:number,formula:string){
 if(!(session.cdp instanceof CdpClient))throw new Error("Требуется native CDP");
 await waitSpreadsheetReady(session,row,column,false);
 const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${ctx}
 const file=win.luckysheet.getLuckysheetfile().find(x=>x.index===win.luckysheet.getSheet().index),cols=file.visibledatacolumn,rows=file.visibledatarow;
 const main=doc.querySelector('#luckysheet-cell-main'),r=main.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 return{x:a.x+b.x+r.x+((cols[${column-1}]??0)+cols[${column}])/2-main.scrollLeft,y:a.y+b.y+r.y+((rows[${row-1}]??0)+rows[${row}])/2-main.scrollTop};})()`);
 for(const type of ['mousePressed','mouseReleased'])await session.cdp.call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:2});
 // Native double click уже открыл редактирование. После warning OK фокус
 // может остаться на dialog/body: видимость редактора и фокус — разные условия.
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}
 const ok=[...doc.querySelectorAll('dialog[open] button')].find(x=>/^(ок|ok)$/i.test(x.textContent.trim()));
 const input=doc.querySelector('#luckysheet-input-box'),r=input?.getBoundingClientRect();
 return !!ok||!!(r?.width&&r.height&&Number.parseFloat(input.style.top)>0);})()`),{timeout:15000}).toBe(true);
 const warning=await session.cdp.evaluate<boolean>(`(()=>{${ctx}return !![...doc.querySelectorAll('dialog[open] button')].find(x=>/^(ок|ok)$/i.test(x.textContent.trim()));})()`);
 if(warning){await click(session,'dialog[open] .dialog_buttons button');}
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}
 const input=doc.querySelector('#luckysheet-input-box'),rich=doc.querySelector('#luckysheet-rich-text-editor'),r=input?.getBoundingClientRect(),e=rich?.getBoundingClientRect();
 return !!(rich instanceof win.HTMLElement&&rich.isContentEditable&&input instanceof win.HTMLElement&&r?.width&&r.height&&e?.width&&e.height&&Number.parseFloat(input.style.top)>0);
 })()`),{timeout:15000,message:'Открытый native contenteditable видим после warning'}).toBe(true);
 const editPoint=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${ctx}
 const rich=doc.querySelector('#luckysheet-rich-text-editor'),r=rich.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);
 // Только native click/keyboard: не используем focus(), Range или DOM selection.
 await session.cdp.dispatchMouseClick(editPoint.x,editPoint.y);
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}return !!doc.activeElement?.isContentEditable;})()`),
 {timeout:10000,message:'Native click фокусирует contenteditable, без проверки конкретного id'}).toBe(true);
 const focus=await session.cdp.evaluate(`(()=>{${ctx}const active=doc.activeElement;return{id:active?.id,className:active?.className,isContentEditable:active?.isContentEditable};})()`);
 for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
 await session.cdp.insertText(formula);await session.cdp.dispatchEnter();
 return focus;
}
async function waitSpreadsheetReady(session:R7Session,row:number,column:number,overlay:boolean){
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}
 const sheet=win.luckysheet,current=sheet?.getSheet?.(),files=sheet?.getLuckysheetfile?.();
 const file=files?.find(x=>String(x.index)===String(current?.index))??files?.[0];
 const cols=file?.visibledatacolumn,rows=file?.visibledatarow;
 const main=doc.querySelector('#luckysheet-cell-main'),canvas=doc.querySelector('#luckysheetTableContent'),r=main?.getBoundingClientRect(),c=canvas?.getBoundingClientRect();
 if(!Array.isArray(cols)||!Array.isArray(rows)||cols.length<=${column}||rows.length<=${row})return false;
 if(![cols[0],cols[1],cols[${column}],rows[0],rows[1],rows[${row}]].every(Number.isFinite))return false;
 if(!(cols[1]>cols[0])||!(rows[1]>rows[0])||!r?.width||!r.height||!c?.width||!c.height)return false;
 const loader=[...doc.querySelectorAll('img[alt="ожидайте..."]')].some(x=>{const r=x.getBoundingClientRect(),s=win.getComputedStyle(x);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';});
 if(loader)return false;
 if(${overlay}){
  const visible=[...doc.querySelectorAll('.selection-container')].filter(x=>{const r=x.getBoundingClientRect();return r.width>0&&r.height>0;});
  if(visible.length!==1)return false;
  const element=visible[0],box=element.getBoundingClientRect();
  if(win.getComputedStyle(element).cursor!=='move')return false;
  const hit=doc.elementFromPoint(box.x+Math.min(20,box.width/2),box.y+Math.min(10,box.height/2));
  if(!hit||!element.contains(hit))return false;
 }
 return true;})()`),{timeout:20000,intervals:[100,250,500],message:'Luckysheet layout и доступный native overlay готовы'}).toBe(true);
}
function normalize(value:string){return value.replace(/\s+/g,"").replace(/СУММ/gi,"SUM").toUpperCase();}
async function hash(file:string){return createHash("sha256").update(await readFile(file)).digest("hex");}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error("Native CDP отсутствует");const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(p.x,p.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});}
