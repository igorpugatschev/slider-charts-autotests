import {mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {test,expect} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";
const context=String.raw`const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
const doc=frame.contentDocument,win=frame.contentWindow;
const controller=win.SliderChartEditor.registry.getEditorController().getChartController();
const data=controller.currentChartData;
const cells=[...doc.querySelectorAll('.table_container .cell[data-cell]')];`;
type CellState={tag:string;text:string;horizontal:string;vertical:string;x:number;y:number;width:number;height:number};
for(const count of [1,2,3])test(`28662: выравнивание ${count} ячеек таблицы`,async()=>{
 test.setTimeout(240000);
 const options=loadR7Options();test.skip(!options.enabled,'desktop R7 выключен');
 await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,`table-alignment-${count}-${Date.now()}.pptx`);
 await createBlankPresentation(file);
 let session:R7Session|undefined;const evidence:Record<string,unknown>={count,status:'running',steps:[]};
 try{
  session=await new R7Application(options).openPresentation(file);
  let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
  expect(await session.cdp.evaluate(`(()=>{const doc=document.querySelector('iframe[name="frameEditor"]').contentDocument;
  const button=doc.querySelector('#btn-create-table button');if(!button)return false;button.click();return true;})()`)).toBe(true);
  await expect.poll(async()=>{try{return(await readCells(session!)).length;}catch{return 0;}}).toBeGreaterThan(2);
  await session.cdp.evaluate(`(()=>{${context}
   data.data.values=Array.from({length:2},(_,r)=>Array.from({length:3},(_,i)=>({value:{v:i===2?'':'Ячейка '+(i+1),m:i===2?'':'Ячейка '+(i+1),ct:{t:'s',fa:'General'}}}))); data.data.columns={offset:0,sizes:[80,80,80],init:3,count:3}; data.data.rows={offset:0,sizes:[80,80],init:2,count:2};
   data.data.rows.sizes[0]=80;controller.service.clearCache();controller.update();
  })()`);
  const initial=await readCells(session);evidence.initial=initial;
  expect(initial[0]!.text).toBe('Ячейка 1');
  initial.slice(0,3).forEach(c=>{expect(c.horizontal).toBe('left');expect(c.vertical).toBe('flex-start');});
  const protectedValues=await readValues(session);
  for(const h of ['left','center','right'] as const)for(const v of ['top','center','bottom'] as const){
   await selectCells(session,count);
   await choose(session,'Выравнивание');await choose(session,'По горизонтали');
   await choose(session,({left:'По левому краю',center:'По центру',right:'По правому краю'})[h]);
   await selectCells(session,count);
   await choose(session,'Выравнивание');await choose(session,'По вертикали');
   await choose(session,({top:'По верхнему краю',center:'По центру',bottom:'По нижнему краю'})[v]);
   await expect.poll(async()=> (await readCells(session!)).slice(0,count).map(c=>[c.horizontal,c.vertical]))
    .toEqual(Array.from({length:count},()=>[h,({top:'flex-start',center:'center',bottom:'flex-end'})[v]]));
   const glyphs=await readGlyphs(session);glyphs.slice(0,count).filter(g=>g.text).forEach(g=>assertGlyph(g,h,v));
   const state=await readCells(session);expect(state[count]!.horizontal).toBe('left');expect(state[count]!.vertical).toBe('flex-start');
   expect(await readValues(session)).toEqual(protectedValues);
   (evidence.steps as unknown[]).push({h,v,state,glyphs});
  }
  const beforeCancel=await readCells(session);await selectCells(session,count);await choose(session,'Выравнивание');
  await key(session,'Escape',27);expect(await readCells(session)).toEqual(beforeCancel);
  await slider.saveChart();await slider.savePresentation();
  await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==='ole').length;}catch{return 0;}}).toBe(1);
  await session.close({save:false});session=undefined;
  session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});
  expect(await readValues(session)).toEqual(protectedValues);
  const reopened=await readCells(session);evidence.reopened=reopened;
  const reopenedGlyphs=await readGlyphs(session);evidence.reopenedGlyphs=reopenedGlyphs;
  reopenedGlyphs.slice(0,count).filter(g=>g.text).forEach(g=>assertGlyph(g,'right','bottom'));
  reopened.slice(0,count).forEach(c=>{expect(c.horizontal).toBe('right');expect(c.vertical).toBe('flex-end');});
  expect(reopened[count]!.horizontal).toBe('left');expect(reopened[count]!.vertical).toBe('flex-start');
  evidence.status='passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);throw error;}
 finally{await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
async function readCells(session:R7Session):Promise<CellState[]>{return session.cdp.evaluate(`(()=>{${context}
const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return cells.map(cell=>{
 const r=cell.getBoundingClientRect(),style=win.getComputedStyle(cell.querySelector('.cell-content'));
 return{tag:cell.dataset.cell,text:cell.textContent.trim(),horizontal:style.textAlign,vertical:style.justifyContent,
 x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2,width:r.width,height:r.height};});})()`);}
async function readValues(session:R7Session):Promise<unknown>{return session.cdp.evaluate(`(()=>{${context}return data.data.values.map(row=>row.map(c=>c.value));})()`);}
async function selectCells(session:R7Session,count:number){
 const cells=await readCells(session);await key(session,'Escape',27);
 if(count===1)await session.cdp.dispatchMouseClick(cells[0]!.x,cells[0]!.y);
 else{await session.cdp.dispatchMouseDown(cells[0]!.x,cells[0]!.y);await session.cdp.dispatchMouseMove(cells[count-1]!.x,cells[count-1]!.y);await session.cdp.dispatchMouseUp(cells[count-1]!.x,cells[count-1]!.y);}
}
async function choose(session:R7Session,text:string){
 const point=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${context}
 const names=[...doc.querySelectorAll('.contextMenu-item .menu-option_name')];
 const name=names.find(e=>e.textContent.trim()===${JSON.stringify(text)}&&e.getBoundingClientRect().width>0);
 const r=name?.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 return r?{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2}:null;})()`);
 expect(point,'Пункт меню '+text).not.toBeNull();await session.cdp.dispatchMouseClick(point!.x,point!.y);
}
async function key(session:R7Session,key:string,code:number){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP keyboard отсутствует');
 await session.cdp.call('Input.dispatchKeyEvent',{type:'keyDown',key,windowsVirtualKeyCode:code});
 await session.cdp.call('Input.dispatchKeyEvent',{type:'keyUp',key,windowsVirtualKeyCode:code});
}

type Glyph={text:string;left:number;right:number;top:number;bottom:number;tolerance:number};
async function readGlyphs(session:R7Session):Promise<Glyph[]>{return session.cdp.evaluate(`(()=>{${context}
return cells.map(cell=>{const content=cell.querySelector('.cell-content'),text=cell.querySelector('.cell-text');
 const cr=content.getBoundingClientRect(),range=doc.createRange();range.selectNodeContents(text);
 const r=range.getBoundingClientRect(),font=parseFloat(win.getComputedStyle(text).fontSize);
 const scale=cell.getBoundingClientRect().width/cell.offsetWidth;
 return{text:text.textContent.trim(),left:r.left-cr.left,right:cr.right-r.right,top:r.top-cr.top,bottom:cr.bottom-r.bottom,tolerance:Math.max(3,font*scale*.6)};
});})()`);}
function assertGlyph(g:Glyph,h:string,v:string){
 if(h==='left')expect(Math.abs(g.left),'текст у левого края').toBeLessThanOrEqual(g.tolerance);
 else if(h==='right')expect(Math.abs(g.right),'текст у правого края').toBeLessThanOrEqual(g.tolerance);
 else expect(Math.abs(g.left-g.right),'текст по горизонтальному центру').toBeLessThanOrEqual(g.tolerance);
 if(v==='top')expect(Math.abs(g.top),'текст у верхнего края').toBeLessThanOrEqual(g.tolerance);
 else if(v==='bottom')expect(Math.abs(g.bottom),'текст у нижнего края').toBeLessThanOrEqual(g.tolerance);
 else expect(Math.abs(g.top-g.bottom),'текст по вертикальному центру').toBeLessThanOrEqual(g.tolerance);
}
