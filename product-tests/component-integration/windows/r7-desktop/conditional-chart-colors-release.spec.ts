import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { strFromU8, strToU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
const domCtx="const outer=document.querySelector('iframe[name=\"frameEditor\"]'),frame=outer.contentDocument.querySelector('iframe[name=\"pluginFrameEditor\"]'),win=frame.contentWindow,doc=frame.contentDocument;";
const ctx=domCtx+"const c=win.SliderChartEditor.registry.getEditorController().getChartController(),data=c.currentChartData,chart=c.currentChart;";
const originalHash="7C646172686B1EE0A6942C24C3E1CE9A2CA0AE61DFABE9152C31FFB9F9E9ABF9";
const RED=[255,0,0],BLUE=[91,155,213],GREEN=[0,176,80];
const cases=[
 {id:"original",c4:3,e4:5,cColor:RED,eColor:BLUE,base:false,reverse:false,next:null},
 {id:"below",c4:1,e4:5,cColor:GREEN,eColor:BLUE,base:true,reverse:false,next:{c4:3,e4:7,cColor:RED,eColor:RED}},
 {id:"on",c4:2,e4:6,cColor:GREEN,eColor:RED,base:true,reverse:false,next:{c4:3,e4:5,cColor:RED,eColor:BLUE}},
 {id:"above",c4:3,e4:7,cColor:RED,eColor:RED,base:true,reverse:false,next:{c4:2,e4:5,cColor:GREEN,eColor:BLUE}},
 {id:"xml-order",c4:3,e4:5,cColor:RED,eColor:BLUE,base:true,reverse:true,next:{c4:1,e4:7,cColor:GREEN,eColor:RED}}
];
for(const item of cases)test(`28132: ${item.id}, actual chart CF colors и source refresh`,async()=>{
 test.setTimeout(300000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");
 await mkdir(options.artifactRoot,{recursive:true});const base=path.join(options.artifactRoot,`conditional-chart-${item.id}-${Date.now()}`),file=base+".pptx",source=base+".xlsx";
 const original=path.resolve("data/common/xlsx/release-28554-conditional-original.xlsx");expect((await hash(original)).toUpperCase()).toBe(originalHash);
 const evidence:Record<string,unknown>={case:item,status:"running",scope:"native checkbox/chart pixels; Preview и refresh — integration seam; CF UI/open source/scales NOT_RUN"};
 let session:R7Session|undefined,originalSetting:boolean|undefined;
 try{
  await createSource(original,source,item.c4,item.e4,item.base,item.reverse);evidence.xml=await verifyXml(source,item.c4,item.e4,item.base);let sourceHash=await hash(source);
  await createBlankPresentation(file);session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openCreateChart();originalSetting=await storedFileFill(session);evidence.originalSetting=originalSetting;await setFileFill(session,true);
  await slider.selectChartType("bar");await slider.createChart();
  await slider.setData([[null,"C","D","E"],...[0,1,2,3,4,5].map(i=>["Ряд"+i,3,3,3])]);
  await session.cdp.evaluate(`(()=>{${ctx}data.contexts.style.useGradient=false;c.update();})()`);
  evidence.imported=await new XlsxPreviewDriver(session.cdp).importFile(source,"Лист1","B3:E9");
  const position=await session.cdp.evaluate(`(()=>{${ctx}return data.getDataLinks()[0]?.position;})()`);expect(position).toEqual({row:0,column:0});
  const initial=await readState(session);evidence.initial=initial;
  await check(session,item.c4,item.e4,item.cColor,item.eColor,item.base,"import",evidence);
  expect(canonicalRules(initial.rules),"Два исходных правила: exact priority/operands/fill и объединённые области").toEqual(expectedCanonicalRules());
  const repeat=await slider.refreshBarDataLinkFromXlsx();evidence.sameSourceRefresh=repeat;expect(repeat.error).toBeUndefined();
  await check(session,item.c4,item.e4,item.cColor,item.eColor,item.base,"repeat",evidence);
  expect(canonicalRules((await readState(session)).rules),"Повторный refresh сохраняет полную семантику правил").toEqual(expectedCanonicalRules());
  expect((await readState(session)).values,"Повторный refresh не изменяет данные/соседей").toEqual(initial.values);
  expect(await hash(source)).toBe(sourceHash);
  let finalExpected={c4:item.c4,e4:item.e4,cColor:item.cColor,eColor:item.eColor};
  if(item.next){
   await changeValues(source,item.next.c4,item.next.e4);sourceHash=await hash(source);evidence.updatedXml=await verifyXml(source,item.next.c4,item.next.e4,true);
   const refresh=await slider.refreshBarDataLinkFromXlsx();evidence.sourceUpdate=refresh;expect(refresh.error).toBeUndefined();evidence.sourceUpdatePanelLifecycle=await reopenDataPanelAfterIntegrationRefresh(session);
   await check(session,item.next.c4,item.next.e4,item.next.cColor,item.next.eColor,true,"updated",evidence);
   expect(canonicalRules((await readState(session)).rules)).toEqual(expectedCanonicalRules());finalExpected=item.next;
  }
  const final=await readState(session);evidence.final=final;
  const expectedValues=structuredClone(initial.values);expectedValues[0]![0]=finalExpected.c4;expectedValues[0]![2]=finalExpected.e4;
  expect(final.values,"Меняются только две намеренно изменённые исходные ячейки").toEqual(expectedValues);expect(await hash(original)).toBe(originalHash.toLowerCase());expect(await hash(source)).toBe(sourceHash);
  await slider.saveChart();await nativeSave(session);await expect.poll(async()=>{try{return(await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length;}catch{return 0;}},{timeout:30000}).toBe(1);
  await slider.openCreateChart();await setFileFill(session,originalSetting);originalSetting=undefined;evidence.settingRestored=true;
  await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});await new XlsxPreviewDriver(session.cdp).openDataEditor();
  await check(session,finalExpected.c4,finalExpected.e4,finalExpected.cColor,finalExpected.eColor,item.base,"restart",evidence);
  const restored=await readState(session);evidence.restored=restored;expect(restored.values).toEqual(final.values);expect(canonicalRules(restored.rules)).toEqual(expectedCanonicalRules());
  expect(await hash(source)).toBe(sourceHash);evidence.status=test.info().errors.length?"failed":"passed";
 }catch(error){evidence.status="failed";evidence.error=String(error);if(session){try{evidence.failureState=await readState(session);}catch(diag){evidence.diagnosticError=String(diag);}if(session.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>("Page.captureScreenshot",{format:"png"});await writeFile(base+"-failure.png",Buffer.from(shot.data,"base64"));}catch(diag){evidence.screenshotError=String(diag);}}throw error;}
 finally{
  if(session&&originalSetting!==undefined)try{const slider=new SliderDiagramDriver(session.cdp);const settingsOpen=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`);if(!settingsOpen){await slider.saveChart();await slider.openCreateChart();}await setFileFill(session,originalSetting);evidence.settingRestored=true;}catch(error){evidence.restoreError=String(error);}
  try{await writeFile(base+".json",JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}expect(evidence.restoreError).toBeUndefined();
 }
});
type Rule={type:string;conditionName?:string;conditionValue?:unknown[];priority?:number;stopIfTrue?:boolean;format?:{cellColor?:string};cellrange:Array<{row:number[];column:number[]}>};
type State={values:unknown[][];ruleCount:number;rules:Rule[];targets:Array<{dataset:number;point:number;value:unknown;pixel:number[];background:unknown;tableBackground:unknown;paintControl:null|{literalRGB:number[];candidateRGB:number[];literalCss:string;candidateCss:string;literalPixel:number[];candidatePixel:number[];roundTripPixel:number[]};modeCount:number;samples:Array<{x:number;y:number;pixel:number[]}>}>};
async function readState(session:R7Session):Promise<State>{return session.cdp.evaluate(`(()=>{${ctx}
 const current=win.luckysheet.getLuckysheetfile()[win.luckysheet.getWorkBookID()],runtime=win.luckysheet.getConditionFormatCells?.()??{},literalPalette=${JSON.stringify([RED,BLUE,GREEN])};
 const paintReference=background=>{const m=/^rgba?\\(\\s*(\\d+)[, ]+\\s*(\\d+)[, ]+\\s*(\\d+)(?:[, /]+([\\d.]+))?/.exec(background);if(!m)return null;const candidateRGB=m.slice(1,4).map(Number),alpha=m[4]==null?1:Number(m[4]),literalRGB=literalPalette.find(p=>p.every((v,i)=>Math.abs(v-candidateRGB[i])<=1));if(!literalRGB||!Number.isFinite(alpha)||alpha<=0||alpha>1)return null;const reference=doc.createElement('canvas');reference.width=2;reference.height=1;const c=reference.getContext('2d'),literalCss='rgba('+literalRGB.join(',')+','+alpha+')',candidateCss='rgba('+candidateRGB.join(',')+','+alpha+')';c.fillStyle=literalCss;c.fillRect(0,0,1,1);c.fillStyle=candidateCss;c.fillRect(1,0,1,1);const literalPixel=[...c.getImageData(0,0,1,1).data],candidatePixel=[...c.getImageData(1,0,1,1).data],copy=doc.createElement('canvas');copy.width=2;copy.height=1;const d=copy.getContext('2d');d.drawImage(reference,0,0);return{literalRGB,candidateRGB,literalCss,candidateCss,literalPixel,candidatePixel,roundTripPixel:[...d.getImageData(1,0,1,1).data]};};
 const targets=[[0,0],[0,2],[5,1]].map(([dataset,point])=>{
  const element=chart.getDatasetMeta(dataset)?.data[point];if(!element||element.skip||!Number.isFinite(element.x)||!Number.isFinite(element.y)||!Number.isFinite(element.base)||!Number.isFinite(element.width))throw new Error('TESTABILITY_GAP: целевой bar отсутствует '+dataset+':'+point);
  const left=element.x-element.width/2,top=Math.min(element.y,element.base),height=Math.abs(element.y-element.base),samples=[],counts=new Map();
  for(const fx of [.22,.35,.65,.78])for(const fy of [.22,.35,.65,.78]){const x=Math.floor((left+element.width*fx)*chart.canvas.width/chart.width),y=Math.floor((top+height*fy)*chart.canvas.height/chart.height);if(x<0||y<0||x>=chart.canvas.width||y>=chart.canvas.height)throw new Error('TESTABILITY_GAP: interior sample вне canvas');const pixel=[...chart.ctx.getImageData(x,y,1,1).data],key=pixel.join(',');samples.push({x,y,pixel});counts.set(key,(counts.get(key)??0)+1);}
  const [key,modeCount]=[...counts.entries()].sort((a,b)=>b[1]-a[1])[0],row=dataset+1,column=point+1;
  return{dataset,point,value:data.datasets[dataset]?.values[point],pixel:key.split(',').map(Number),modeCount,samples,background:element.options.backgroundColor,paintControl:paintReference(element.options.backgroundColor),tableBackground:runtime[row+'_'+column]?.cellColor??current?.data?.[row]?.[column]?.bg??null};
 });const rules=current?.luckysheet_conditionformat_save??[];return{values:data.datasets.map(d=>d.values),ruleCount:rules.length,rules,targets};})()`);}
function rgb(value:unknown):number[]{if(typeof value!=="string")throw new Error("TESTABILITY_GAP: color не строка "+String(value));const hex=/^#([0-9a-f]{6})$/i.exec(value);if(hex)return[0,2,4].map(i=>parseInt(hex[1]!.slice(i,i+2),16));const css=/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/i.exec(value);if(css)return css.slice(1,4).map(Number);throw new Error("TESTABILITY_GAP: неподдержанный color "+value);}
function maxRgbError(actual:number[],expected:number[]){return Math.max(...expected.map((v,i)=>Math.abs(actual[i]!-v)));}
function canonicalRules(rules:Rule[]){const groups=new Map<string,Set<string>>();for(const rule of rules){const key=JSON.stringify({type:rule.type,name:rule.conditionName,values:rule.conditionValue,fill:rgb(rule.format?.cellColor),priority:rule.priority??null,stopIfTrue:!!rule.stopIfTrue});const cells=groups.get(key)??new Set<string>();for(const range of rule.cellrange){if(![...range.row,...range.column].every(Number.isInteger)||range.row[1]!-range.row[0]!>100||range.column[1]!-range.column[0]!>100)throw new Error("TESTABILITY_GAP: CF range normalization");for(let row=range.row[0]!;row<=range.row[1]!;row++)for(let col=range.column[0]!;col<=range.column[1]!;col++)cells.add(row+","+col);}groups.set(key,cells);}return[...groups].map(([key,cells])=>({key,cells:[...cells].sort()})).sort((a,b)=>a.key.localeCompare(b.key));}
function expectedCanonicalRules(){return canonicalRules([{type:"default",conditionName:"lessThan",conditionValue:[6],priority:1,format:{cellColor:"#5B9BD5"},cellrange:[{row:[1,1],column:[3,3]}]},{type:"default",conditionName:"greaterThan",conditionValue:[2],priority:2,format:{cellColor:"#FF0000"},cellrange:[{row:[0,4],column:[0,3]},{row:[6,6],column:[3,3]},{row:[6,6],column:[1,1]}]}]);}
async function check(session:R7Session,c4:number,e4:number,cColor:number[],eColor:number[],base:boolean,stage:string,evidence:Record<string,unknown>){
 await expect.poll(async()=>{try{const s=await readState(session);return[s.targets[0]?.value,s.targets[1]?.value,s.targets[2]?.value];}catch{return[];}},{timeout:15000,message:stage+": chart получил numeric values"}).toEqual([c4,e4,3]);
 const expected=base?[cColor,eColor,GREEN]:[cColor,eColor];
 // RGB oracle остаётся независимым literal. Единственный LSB допускает доказанное
 // alpha/lighten(0) RGB→HSL→RGB. Отдельный canvas control ограничивает
 // paint/readback ещё одним LSB; ни один этап не получает общего допуска2RGB.
 await expect.poll(async()=>{const s=await readState(session);return s.targets.slice(0,expected.length).every((t,i)=>t.modeCount>=8&&t.pixel[3]!>0&&t.paintControl!==null&&maxRgbError(t.paintControl.literalRGB,expected[i]!)===0&&maxRgbError(t.pixel,t.paintControl.candidatePixel)<=1&&Math.abs(t.pixel[3]!-t.paintControl.candidatePixel[3]!)<=1&&maxRgbError(rgb(t.background),expected[i]!)<=1&&maxRgbError(rgb(t.tableBackground),expected[i]!)===0);},{timeout:10000,message:stage+": table exact RGB, chart CSS vs literal <=1 LSB; interior vs independent canvas reference <=1 LSB"}).toBe(true);
 const s=await readState(session);evidence[stage]=s;
 for(let i=0;i<expected.length;i++){const t=s.targets[i]!;expect.soft(t.modeCount,stage+": минимум половина независимой interior сетки совпадает").toBeGreaterThanOrEqual(8);expect.soft(rgb(t.tableBackground),stage+": exact CF/base color таблицы").toEqual(expected[i]);expect.soft(maxRgbError(rgb(t.background),expected[i]!),stage+": chart CSS отклоняется максимум на 1 LSB").toBeLessThanOrEqual(1);expect(t.paintControl,stage+": независимый literal canvas control существует").not.toBeNull();expect.soft(t.paintControl!.literalRGB,stage+": control принадлежит исходному literal цвету").toEqual(expected[i]);expect.soft(maxRgbError(t.pixel,t.paintControl!.candidatePixel),stage+": actual interior mode vs canvas readback максимум 1 LSB").toBeLessThanOrEqual(1);expect.soft(Math.abs(t.pixel[3]!-t.paintControl!.candidatePixel[3]!),stage+": alpha vs canvas control максимум 1 LSB").toBeLessThanOrEqual(1);}
 expect(canonicalRules(s.rules),stage+": exact семантика приоритетов и полная область правил").toEqual(expectedCanonicalRules());
}
async function reopenDataPanelAfterIntegrationRefresh(session:R7Session){
 const selected=()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}const e=doc.querySelector('button.panel_button');if(!e)throw new Error('TESTABILITY_GAP: native data panel button отсутствует');return e.classList.contains('selected');})()`);
 const before=await readState(session),wasOpen=await selected();
 if(wasOpen){await nativeTarget(session,`const e=win.SliderChartEditor.registry.getEditorController().getChartController().currentChart.canvas;`,'pointerdown');await expect.poll(selected,{message:'Public outside-click по chart canvas закрыл панель данных'}).toBe(false);}
 await nativeTarget(session,`const e=doc.querySelector('button.panel_button');`);await expect.poll(selected,{message:'Native open панели данных запускает deferred-update lifecycle'}).toBe(true);
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}const sheet=win.luckysheet.getSheet();return data.datasets.every((d,r)=>d.values.every((value,col)=>{const actual=sheet.data?.[r+1]?.[col+1]?.v??null;return actual===(value??null);}));})()`),{timeout:15000,message:'После public panel open реальные значения таблицы совпали с обновлённой моделью'}).toBe(true);
 return{scope:'Integration refresh + native public panel close/open; не pure E2E refresh',wasOpen,before,after:await readState(session)};
}
async function createSource(original:string,target:string,c4:number,e4:number,base:boolean,reverse:boolean){
 const zip=(await unzipArchive(await readFile(original)));let sheet=strFromU8(zip['xl/worksheets/sheet1.xml']!),styles=strFromU8(zip['xl/styles.xml']!);
 if(base){
  const fills=styles.match(/<fills count="(\d+)">/)!,xf=styles.match(/<cellXfs count="(\d+)">/)!;expect(fills).toBeTruthy();expect(xf).toBeTruthy();
  const fillId=Number(fills[1]),styleId=Number(xf[1]);styles=styles.replace(/<fills count="\d+">/,`<fills count="${fillId+1}">`).replace('</fills>','<fill><patternFill patternType="solid"><fgColor rgb="FF00B050"/><bgColor indexed="64"/></patternFill></fill></fills>');
  styles=styles.replace(/<cellXfs count="\d+">/,`<cellXfs count="${styleId+1}">`).replace('</cellXfs>',`<xf numFmtId="0" fontId="0" fillId="${fillId}" borderId="0" xfId="0" applyFill="1"/></cellXfs>`);
  for(const address of ['C4','E4','D9'])sheet=sheet.replace(new RegExp(`<c r="${address}"[^>]*>`),`<c r="${address}" s="${styleId}">`);
 }
 if(reverse){const blocks=sheet.match(/<conditionalFormatting\b[^>]*>[\s\S]*?<\/conditionalFormatting>/g)!;expect(blocks).toHaveLength(2);sheet=sheet.replace(blocks[0]!,'__QA_CF_FIRST__').replace(blocks[1]!,blocks[0]!).replace('__QA_CF_FIRST__',blocks[1]!);}
 zip['xl/styles.xml']=strToU8(styles);zip['xl/worksheets/sheet1.xml']=strToU8(sheet);await writeFile(target,(await zipArchive(zip)));await changeValues(target,c4,e4);
}
async function changeValues(file:string,c4:number,e4:number){const z=(await unzipArchive(await readFile(file)));let s=strFromU8(z['xl/worksheets/sheet1.xml']!);for(const[address,value]of[['C4',c4],['E4',e4]] as const)s=s.replace(new RegExp(`(<c r="${address}"[^>]*><v>)[^<]*(</v>)`),`$1${value}$2`);z['xl/worksheets/sheet1.xml']=strToU8(s);await writeFile(file,(await zipArchive(z)));}
async function verifyXml(file:string,c4:number,e4:number,base:boolean){const z=(await unzipArchive(await readFile(file))),s=strFromU8(z['xl/worksheets/sheet1.xml']!),styles=strFromU8(z['xl/styles.xml']!);
 for(const[address,value]of[['C4',c4],['E4',e4],['D9',3]] as const)expect(Number(s.match(new RegExp(`<c r="${address}"[^>]*><v>([^<]*)</v>`))?.[1]),'XML numeric '+address).toBe(value);
 expect(s).toContain('sqref="B3:E7 E9 C9"');expect(s).toContain('sqref="E4"');expect(s).toContain('priority="1" operator="lessThan"><formula>6</formula>');expect(s).toContain('priority="2" operator="greaterThan"><formula>2</formula>');
 expect(styles).toContain('rgb="FF5B9BD5"');expect(styles).toContain('fgColor indexed="2"');if(base)expect(styles).toContain('rgb="FF00B050"');return{c4,e4,d9:3,priorities:[...s.matchAll(/priority="(\d+)"/g)].map(m=>Number(m[1])),baseGreen:base};}
async function nativeTarget(session:R7Session,expression:string,acknowledgement:'click'|'pointerdown'='click'){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const cdp=session.cdp;let point:{x:number;y:number}|undefined,last:unknown,wheels=0;
 await expect.poll(async()=>{
  const state=await cdp.evaluate<{ready:boolean;point?:{x:number;y:number};wheel?:{x:number;y:number;deltaY:number};diagnostic:unknown}>(`(async()=>{${domCtx}${expression}
   if(!e)return{ready:false,diagnostic:{reason:'target absent'}};
   const r=e.getBoundingClientRect(),style=win.getComputedStyle(e),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
   for(const f of [outer,frame])for(let n=f;n;n=n.parentElement){const t=n.ownerDocument.defaultView.getComputedStyle(n).transform;if(t!=='none'){const m=new DOMMatrixReadOnly(t);if(!m.is2D||Math.abs(m.b)>1e-6||Math.abs(m.c)>1e-6||m.a<=0||m.d<=0)throw new Error('TESTABILITY_GAP: frame transform');}}
   const sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight;
   if(![sx,sy,px,py].every(v=>Number.isFinite(v)&&v>0))throw new Error('TESTABILITY_GAP: frame scale');
   const map=(x,y)=>{const hx=b.x+(frame.clientLeft+x)*px,hy=b.y+(frame.clientTop+y)*py;return{x:a.x+(outer.clientLeft+hx)*sx,y:a.y+(outer.clientTop+hy)*sy,hx,hy};};
   const actualHit=(x,y)=>{const q=map(x,y);return document.elementFromPoint(q.x,q.y)===outer&&outer.contentDocument.elementFromPoint(q.hx,q.hy)===frame;};
   const clip={left:Math.max(0,(-b.x-frame.clientLeft*px)/px,((-a.x)/sx-outer.clientLeft-b.x-frame.clientLeft*px)/px),top:Math.max(0,(-b.y-frame.clientTop*py)/py,((-a.y)/sy-outer.clientTop-b.y-frame.clientTop*py)/py),right:Math.min(win.innerWidth,frame.clientWidth,(outer.contentWindow.innerWidth-b.x-frame.clientLeft*px)/px,((document.defaultView.innerWidth-a.x)/sx-outer.clientLeft-b.x-frame.clientLeft*px)/px),bottom:Math.min(win.innerHeight,frame.clientHeight,(outer.contentWindow.innerHeight-b.y-frame.clientTop*py)/py,((document.defaultView.innerHeight-a.y)/sy-outer.clientTop-b.y-frame.clientTop*py)/py)};let scroller=null;
   const frameAncestors=[];
   for(const [f,level] of [[frame,'host'],[outer,'top']])for(let n=f.parentElement;n;n=n.parentElement){const w=n.ownerDocument.defaultView,st=w.getComputedStyle(n),q=n.getBoundingClientRect(),nx=n.offsetWidth?q.width/n.offsetWidth:1,ny=n.offsetHeight?q.height/n.offsetHeight:1,l=q.left+n.clientLeft*nx,t=q.top+n.clientTop*ny,rr=l+n.clientWidth*nx,bb=t+n.clientHeight*ny;
    const invX=v=>level==='host'?(v-b.x)/px-frame.clientLeft:(((v-a.x)/sx-outer.clientLeft)-b.x)/px-frame.clientLeft;
    const invY=v=>level==='host'?(v-b.y)/py-frame.clientTop:(((v-a.y)/sy-outer.clientTop)-b.y)/py-frame.clientTop;
    if(/auto|scroll|hidden|clip/.test(st.overflowX)){clip.left=Math.max(clip.left,invX(l));clip.right=Math.min(clip.right,invX(rr));}
    if(/auto|scroll|hidden|clip/.test(st.overflowY)){clip.top=Math.max(clip.top,invY(t));clip.bottom=Math.min(clip.bottom,invY(bb));}
    if(/auto|scroll|hidden|clip/.test(st.overflowX+' '+st.overflowY))frameAncestors.push({level,tag:n.tagName,id:n.id,overflowX:st.overflowX,overflowY:st.overflowY,rect:{left:l,top:t,right:rr,bottom:bb}});
   }
   for(let parent=e.parentElement;parent;parent=parent.parentElement){const st=win.getComputedStyle(parent),q=parent.getBoundingClientRect();
    if(/auto|scroll|hidden|clip/.test(st.overflowY)){clip.top=Math.max(clip.top,q.top);clip.bottom=Math.min(clip.bottom,q.bottom);}
    if(/auto|scroll|hidden|clip/.test(st.overflowX)){clip.left=Math.max(clip.left,q.left);clip.right=Math.min(clip.right,q.right);}
    if(!scroller&&/auto|scroll/.test(st.overflowY)&&parent.scrollHeight>parent.clientHeight+1)scroller=parent;
   }
   const x=r.x+r.width/2,y=r.y+r.height/2,left=Math.max(r.left,clip.left),top=Math.max(r.top,clip.top),right=Math.min(r.right,clip.right),bottom=Math.min(r.bottom,clip.bottom),candidates=[];
   if(right-left>4&&bottom-top>4)for(const cy of [top+2,top+(bottom-top)*.25,(top+bottom)/2,bottom-2])for(const cx of [(left+right)/2,left+(right-left)*.25,right-2]){const mapped=map(cx,cy),hit=doc.elementFromPoint(cx,cy),topHit=document.elementFromPoint(mapped.x,mapped.y),hostHit=outer.contentDocument.elementFromPoint(mapped.hx,mapped.hy);candidates.push({cx,cy,mapped,hit:{tag:hit?.tagName,id:hit?.id},topHit:{tag:topHit?.tagName,id:topHit?.id},hostHit:{tag:hostHit?.tagName,id:hostHit?.id},valid:(hit===e||e.contains(hit))&&topHit===outer&&hostHit===frame});}
   const diagnostic={rect:{x:r.x,y:r.y,width:r.width,height:r.height},clip,outerRect:{x:a.x,y:a.y,width:a.width,height:a.height},frameRect:{x:b.x,y:b.y,width:b.width,height:b.height},frameAncestors,candidates,target:{tag:e.tagName,disabled:e.disabled},scrollTop:scroller?.scrollTop};
   const selected=candidates.find(candidate=>candidate.valid);
   if(selected&&style.display!=='none'&&style.visibility!=='hidden'&&!e.disabled){
    await new Promise(resolve=>win.requestAnimationFrame(resolve));const next=e.getBoundingClientRect();
    if(Math.abs(next.x-r.x)<.5&&Math.abs(next.y-r.y)<.5)return{ready:true,point:selected.mapped,diagnostic};
   }
   scroller??=doc.scrollingElement;
   if(scroller&&scroller.scrollHeight>scroller.clientHeight+1){const q=scroller.getBoundingClientRect();
    const left=Math.max(clip.left,q.left),top=Math.max(clip.top,q.top),right=Math.min(clip.right,q.right),bottom=Math.min(clip.bottom,q.bottom);
    if(right>left+2&&bottom>top+2){const wx=(left+right)/2,wy=(top+bottom)/2,deltaY=r.bottom>clip.bottom?400:r.top<clip.top?-400:0;
     if(deltaY&&actualHit(wx,wy))return{ready:false,wheel:{...map(wx,wy),deltaY},diagnostic};}
   }
   return{ready:false,diagnostic};})()`);
  last=state.diagnostic;if(state.ready){point=state.point;return true;}
  if(state.wheel&&wheels<12){await cdp.call('Input.dispatchMouseEvent',{type:'mouseWheel',...state.wheel,deltaX:0,button:'none',buttons:0});wheels++;}
  return false;
 },{timeout:20000,intervals:[100,250,500],message:'Native target видим, не перекрыт и стабилен; реальное wheel прокручивание'}).toBe(true).catch(error=>{throw new Error(String(error)+'; nativeTargetDiagnostic='+JSON.stringify({last,wheels}),{cause:error});});
 if(!point)throw new Error('TESTABILITY_GAP: native point отсутствует');
 await cdp.evaluate(`(()=>{${domCtx}${expression}win.__qaCfTargetEvents=[];for(const type of ['pointerdown','pointerup','click'])e.addEventListener(type,event=>win.__qaCfTargetEvents.push({type,trusted:event.isTrusted,x:event.clientX,y:event.clientY}),{once:true});})()`);
 await cdp.dispatchMouseMove(point.x,point.y);
 const verified=await cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),sx=a.width/outer.offsetWidth,sy=a.height/outer.offsetHeight,px=b.width/frame.offsetWidth,py=b.height/frame.offsetHeight,hx=(${point.x}-a.x)/sx-outer.clientLeft,hy=(${point.y}-a.y)/sy-outer.clientTop,x=(hx-b.x)/px-frame.clientLeft,y=(hy-b.y)/py-frame.clientTop,hit=doc.elementFromPoint(x,y);return document.elementFromPoint(${point.x},${point.y})===outer&&outer.contentDocument.elementFromPoint(hx,hy)===frame&&(hit===e||e.contains(hit));})()`);
 if(!verified)throw new Error('TESTABILITY_GAP: native target изменился после mouseMove');
 for(const type of ['mousePressed','mouseReleased'])await cdp.call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
 const events=await cdp.evaluate<Array<{type:string;trusted:boolean}>>(`(()=>{${domCtx}return win.__qaCfTargetEvents;})()`);
 await test.info().attach('CF-native-target',{body:Buffer.from(JSON.stringify({expression,point,last,wheels,events})),contentType:'application/json'});
 // Outside-close обрабатывает pointerdown и может заменить canvas до click.
 expect(events.some(event=>event.type===acknowledgement&&event.trusted),'Trusted '+acknowledgement+' получил целевой элемент').toBe(true);
}
async function setFileFill(session:R7Session,value:boolean){const storedBefore=await storedFileFill(session);const settingsAlreadyOpen=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`);if(!settingsAlreadyOpen&&storedBefore===value){await test.info().attach('CF-settings-precondition',{body:Buffer.from(JSON.stringify({storedFromTable:storedBefore,requested:value,action:'ALREADY_SATISFIED'})),contentType:'application/json'});return storedBefore;}if(!settingsAlreadyOpen)await nativeTarget(session,`const e=doc.querySelector('img[src$="settings.svg"]')?.closest('button');`);
 const expression=`const e=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));`;
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return !!e?.querySelector('input');})()`)).toBe(true);
 const before=await session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return e.querySelector('input').checked;})()`);if(!settingsAlreadyOpen)expect(before,'UI настройка соответствует фактически сохранённой настройке до изменения').toBe(storedBefore);if(before!==value)await nativeTarget(session,expression);
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}${expression}return e.querySelector('input').checked;})()`)).toBe(value);
 await nativeTarget(session,`const label=[...doc.querySelectorAll('label.slider-checkbox')].find(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));let panel=label;while(panel&&!panel.querySelector('.header_text'))panel=panel.parentElement;const saves=[...panel?.querySelectorAll('button')??[]].filter(e=>e.textContent.trim()==='Сохранить'&&e.getBoundingClientRect().width>0);if(saves.length!==1)throw new Error('TESTABILITY_GAP: Global settings Save не уникальна');const e=saves[0];`);
 await test.info().attach('CF-settings-after-save',{body:Buffer.from(JSON.stringify({storedFromTable:await storedFileFill(session),panelOpen:await session.cdp.evaluate<boolean>(`(()=>{${domCtx}return [...doc.querySelectorAll('label.slider-checkbox')].some(e=>e.textContent.includes('Использовать заливку из прикрепленного файла'));})()`)})),contentType:'application/json'});
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${domCtx}return !!doc.querySelector('img[src$="settings.svg"]');})()`)).toBe(true);
 await expect.poll(()=>storedFileFill(session),{timeout:15000,message:"Global settings действительно сохранили fromTable"}).toBe(value);
 return storedBefore;}
async function storedFileFill(session:R7Session){return session.cdp.evaluate<boolean>(`(()=>{${domCtx}const raw=win.SliderChartEditor.registry.getStorage().getItem('slider_theme');const theme=JSON.parse(raw);const value=theme?.colorScheme?.defaults?.solid?.colors?.[0]?.fromTable;if(typeof value!=='boolean')throw new Error('TESTABILITY_GAP: stored fromTable отсутствует');return value;})()`);}
async function hash(file:string){return createHash('sha256').update(await readFile(file)).digest('hex');}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');const p=await session.cdp.evaluate<{x:number;y:number}>("(()=>{const o=document.querySelector('iframe[name=\"frameEditor\"]'),a=o.getBoundingClientRect(),r=o.contentDocument.querySelector('#id_main').getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()");await session.cdp.dispatchMouseClick(p.x,p.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});}
