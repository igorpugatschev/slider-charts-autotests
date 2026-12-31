import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
const ctx = 'const outer=document.querySelector(\'iframe[name="frameEditor"]\'),frame=outer.contentDocument.querySelector(\'iframe[name="pluginFrameEditor"]\'),doc=frame.contentDocument,win=frame.contentWindow,c=win.SliderChartEditor.registry.getEditorController().getChartController(),chart=c.currentChart,d=c.currentChartData;';

// Дополнительный sampling/ESC regression. Apply/restart закрываются основным spec.
const domains=['gradient','alpha50','pattern','background','alpha0','outside'] as const;
for(const domain of domains)test('28234: домен '+domain+' native sampling/ESC',async()=>{
 test.setTimeout(180000);const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');
 await mkdir(options.artifactRoot,{recursive:true});const file=path.join(options.artifactRoot,'eyedropper-domain-'+domain+'-'+Date.now()+'.pptx');
 await createBlankPresentation(file);let session:R7Session|undefined;
 const evidence:Record<string,unknown>={domain,status:'running',scope:'sampling/ESC only; outside/alpha0 characterization'};
 try{
  session=await new R7Application(options).openPresentation(file);const slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();await slider.selectChartType('bar');await slider.createChart();
  await slider.setData([[null,'Получатель','Образец'],['Ряд',40,20]]);
  await session.cdp.evaluate(`(()=>{${ctx}
   d.contexts.style.useGradient=${domain==='gradient'};
   const fill=${JSON.stringify(domain==='gradient'?{type:'gradient',colors:[{value:'#1255aa',pattern:'none'},{value:'#efbb33',pattern:'none'}]}:{type:'solid',colors:[{value:'#1255aa',pattern:domain==='pattern'?'diagonallyUp':'none',alpha:domain==='alpha50'?50:domain==='alpha0'?0:100}]})};
   d.datasets[0].colors=[{type:'solid',colors:[{value:'#9955aa',pattern:'none'}]},fill];d.datasets[0].options.userColor=[true,true];
   chart.canvas.style.backgroundColor='#ffffff';c.update();})()`);
  await openPicker(session,slider);
  const before=await domainState(session,domain);evidence.before=before;
  if(domain==='gradient'||domain==='pattern')expect(before.sampleVariants,'fixture действительно показывает неоднородную заливку').toBeGreaterThan(1);
  expect(before.canvasBackground).toBe('rgb(255, 255, 255)');
  if(domain==='alpha50')expect(before.pixel[3],'fixture содержит реальную полупрозрачность').toBeGreaterThan(0);
  if(domain==='alpha50')expect(before.pixel[3],'fixture не непрозрачная').toBeLessThan(255);
  const expected=hex(compositeWhite(before.pixel));evidence.expected=expected;
  if(domain==='background')expect(compositeWhite(before.pixel),'контроль известного белого фона').toEqual([255,255,255]);
  await hover(session,before.point);
  if(domain!=='outside'&&domain!=='alpha0')await expect.poll(()=>pickerPreview(session!),{timeout:10000}).toBe(expected);
  else evidence.previewCharacterization=await pickerPreview(session);
  const during=await domainState(session,domain,before.point);evidence.during=during;
  expect(during.pixel,'наведение не меняет исходный backing pixel').toEqual(before.pixel);
  expect(during.model,'sampling не меняет исходную модель').toEqual(before.model);
  await key(session,'Escape','Escape',27);
  await expect.poll(()=>session!.cdp.evaluate<boolean>(`(()=>{${ctx}return !doc.querySelector('.eyedropper-overlay');})()`),{timeout:10000}).toBe(true);
  const after=await domainState(session,domain,before.point);evidence.after=after;
  expect(after.model,'ESC сохраняет все исходные данные/заливки').toEqual(before.model);
  expect(after.pixel).toEqual(before.pixel);evidence.status='passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);
  if(session?.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,'-failure.png'),Buffer.from(shot.data,'base64'));}catch{/* Вспомогательный снимок. */}
  throw error;
 }finally{try{await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
function compositeWhite(pixel:number[]){const alpha=pixel[3]!/255;return pixel.slice(0,3).map(v=>Math.round(v*alpha+255*(1-alpha)));}
function hex(rgb:number[]){return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');}
async function domainState(session:R7Session,domain:string,nativePoint?:{x:number;y:number}){
 return session.cdp.evaluate<{point:{x:number;y:number};pixel:number[];model:unknown;sampleVariants:number;canvasBackground:string}>(`(()=>{${ctx}
 const meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='bar'&&m.data.length>=2);if(!meta)throw new Error('FIXTURE_INVALID: нет образца');
 const element=meta.data[1],r=chart.canvas.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 const mode=${JSON.stringify(domain)};
 const local=mode==='outside'?{x:r.width+2,y:r.height/2}:mode==='background'?{x:r.width-3,y:3}:{x:element.x*r.width/chart.width,y:(element.y+element.base)/2*r.height/chart.height};
 const proposed={x:Math.round(a.x+b.x+r.x+local.x),y:Math.round(a.y+b.y+r.y+local.y)};
 const point=${JSON.stringify(nativePoint)??'proposed'};
 const bx=Math.floor((point.x-a.x-b.x-r.x)*chart.canvas.width/r.width),by=Math.floor((point.y-a.y-b.y-r.y)*chart.canvas.height/r.height);
 // Outside characterization читает ближайший внутренний контрольный пиксель;
 // expected цвета вне canvas не назначается.
 const sx=Math.max(0,Math.min(chart.canvas.width-1,bx)),sy=Math.max(0,Math.min(chart.canvas.height-1,by));
 const variants=new Set();for(let delta=-6;delta<=6;delta++){const px=Math.max(0,Math.min(chart.canvas.width-1,sx+delta)),py=Math.max(0,Math.min(chart.canvas.height-1,sy+delta));variants.add([...chart.ctx.getImageData(px,py,1,1).data].join(','));}
 return{sampleVariants:variants.size,point,pixel:[...chart.ctx.getImageData(sx,sy,1,1).data],model:JSON.parse(d.serialize()),backing:{x:bx,y:by},canvasBackground:win.getComputedStyle(chart.canvas).backgroundColor};})()`);
}
async function openPicker(session: R7Session, slider: SliderDiagramDriver) {
  await key(session,"Escape","Escape",27); await slider.openBarStyleMenu();
  await nativeElement(session, `const e=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList')?.children[0];`);
  await nativeElement(session, `const e=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList')?.children[0]?.querySelector('.select_readonly_input');`);
  await nativeElement(session, `const e=[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].find(e=>/Пипетка|Eyedropper/i.test(e.textContent??''));`);
  await expect.poll(()=>session.cdp.evaluate<boolean>(`(() => { ${ctx} return !!doc.querySelector('.eyedropper-overlay'); })()`), { timeout: 10_000, message: "пипетка Р-7 должна открыть штатный canvas picker; отсутствие определяется как testability gap до оценки контракта" }).toBe(true);
  await session.cdp.evaluate(`(() => { ${ctx} win.__qaEyePointer=null;
    if(!win.__qaEyePointerHandler){win.__qaEyePointerHandler=e=>{win.__qaEyePointer={x:e.clientX,y:e.clientY,type:e.type};};doc.addEventListener('mousemove',win.__qaEyePointerHandler,{capture:true});}
  })()`);
}
async function nativeElement(session: R7Session, expression: string) {
  const point = await session.cdp.evaluate<{x:number;y:number}>(`(() => { ${ctx} ${expression} if(!e)throw new Error('TESTABILITY_GAP: штатный пункт пипетки/цвета не найден');const r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();if(!r.width||!r.height)throw new Error('TESTABILITY_GAP: пункт не виден');return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2}; })()`);
  await session.cdp.dispatchMouseClick(point.x,point.y);
}
async function pickerPreview(session: R7Session) { const value=await session.cdp.evaluate<string>(`(() => { ${ctx} return doc.querySelector('.eyedropper-color-display')?.textContent?.trim().toLowerCase()??''; })()`);return /^#[0-9a-f]{3}$/.test(value)?'#'+value.slice(1).split('').map(x=>x+x).join(''):value; }
async function hover(session:R7Session,point:{x:number;y:number}) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native pointer'); await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y,button:'none',buttons:0}); }
async function key(session:R7Session,value:string,code:string,virtualKey:number) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native keyboard');for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:value,code,windowsVirtualKeyCode:virtualKey,modifiers:0}); }
