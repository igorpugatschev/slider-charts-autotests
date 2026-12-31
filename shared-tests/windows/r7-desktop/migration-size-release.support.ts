import { unzipArchive } from "../../../src/ooxml/async-archive.js";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { strFromU8 } from "fflate";
import { expect } from "@playwright/test";
import { loadR7Options } from "../../../src/config/r7-options.js";
import { CdpClient } from "../../../src/r7/cdp/cdp-client.js";
import type { CdpTarget } from "../../../src/r7/cdp/cdp-targets.js";
import { R7Application, WindowsTargetDiscovery, type R7Session } from "../../../src/r7/windows/r7-application.js";
import { savedVmlGeometryMatches, migrationDataHash, type SyntheticMigrationFixture } from "../../../src/fixtures/synthetic-ms-migration-fixture.js";

export class SpreadsheetDiscovery extends WindowsTargetDiscovery {
 override async waitForPresentation(port:number,timeoutMs:number,expectedTitle?:string):Promise<CdpTarget>{const deadline=Date.now()+timeoutMs;let lastError:unknown;while(Date.now()<deadline){try{const response=await fetch(`http://127.0.0.1:${port}/json`);const targets=response.ok?await response.json() as CdpTarget[]:[];const matching=targets.filter(t=>t.type==='page'&&t.url.includes('doctype=spreadsheet')&&t.webSocketDebuggerUrl&&(!expectedTitle||new URL(t.url).searchParams.get('title')===expectedTitle));if(matching.length>1)throw new Error('Несколько spreadsheet targets');if(matching[0])return matching[0];}catch(error){lastError=error;}await new Promise(r=>setTimeout(r,200));}throw new Error('Spreadsheet target не готов',{cause:lastError});}
}

export const cases=[{host:'cell' as const,chartType:'line' as const,scale:1},{host:'slide' as const,chartType:'table' as const,scale:1},{host:'slide' as const,chartType:'table' as const,scale:2}];

export type Shape={id?:string;name:string;kind:string;shape:boolean;ole:boolean;title:string;width:number;height:number;x:number;y:number;model?:Record<string,unknown>;geometryDiagnostics?:Record<string,unknown>};

export async function open(file:string,fixture:SyntheticMigrationFixture){const options=loadR7Options();return new R7Application(options,undefined,fixture.host==='cell'?new SpreadsheetDiscovery():undefined).openPresentation(file);}

export async function hostShapes(session:R7Session,host:'cell'|'slide'):Promise<Shape[]>{return session.cdp.evaluate(`(()=>{const w=document.querySelector('iframe[name="frameEditor"]')?.contentWindow,a=w?.Asc?.editor??w?.editor;if(!a)return[];const objects=${host==='slide'?"a.WordControl?.m_oLogicDocument?.Slides?.flatMap(s=>s.cSld.spTree)??[]":"a.wb?.getWorksheet?.()?.objectRender?.getDrawingObjects?.()?.map(o=>o.graphicObject)??[]"};return objects.map(o=>{const t=o.spPr?.xfrm??{},json=o.m_sData??o.data,computed={width:o.extX,height:o.extY,x:o.x,y:o.y},raw={width:t.extX,height:t.extY,x:t.offX,y:t.offY},valid=g=>[g.width,g.height,g.x,g.y].every(Number.isFinite)&&g.width>0&&g.height>0;const geometry=${host==='cell'?'valid(computed)?computed:raw':'raw'};const wrappers=${host==='cell'?"a.GetSheets?.()?.flatMap(s=>s.GetAllDrawings?.()??[])??[]":'[]'},wrapper=wrappers.find(d=>(d.Drawing??d.graphicObject??d)===o),read=(key)=>{try{const value=wrapper?.[key]?.();return Number.isFinite(value)?value:undefined;}catch{return undefined;}};let model;try{if(typeof json==='string')model=JSON.parse(json);}catch{}return{id:String(o.Id??o.id??o.Get_Id?.()??''),name:o.nvSpPr?.cNvPr?.name??'',title:o.nvSpPr?.cNvPr?.title??'',kind:o.constructor?.name??'',shape:o.isShape?.()===true,ole:o.isOleObject?.()===true,width:geometry.width??o.extX,height:geometry.height??o.extY,x:geometry.x??o.x,y:geometry.y??o.y,geometryDiagnostics:{source:geometry===computed?'COMPUTED_MM':'RAW_XFRM_MM',raw,computed,api:{width:read('GetWidth'),height:read('GetHeight')},bounds:{x:o.bounds?.x,y:o.bounds?.y,width:o.bounds?.w,height:o.bounds?.h}},model};});})()`);}

export function assertOle(ole:Shape,fixture:SyntheticMigrationFixture){expect(ole.model,'OLE содержит редактируемый JSON').toBeTruthy();expect(migrationDataHash(ole.model!)).toBe(fixture.dataHash);expect(ole.width).toBeCloseTo(fixture.widthMm,1);expect(ole.height).toBeCloseTo(fixture.heightMm,1);expect(ole.x).toBeCloseTo(fixture.xMm,1);expect(ole.y).toBeCloseTo(fixture.yMm,1);}

export async function nativeConvert(session:R7Session,evidence:Record<string,unknown>){if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native converter CDP');const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),e=f.contentDocument.querySelector('#btn-convert-chart button');if(!e||e.disabled)throw new Error('TESTABILITY_GAP: converter button');const a=f.getBoundingClientRect(),r=e.getBoundingClientRect();if(!r.width||!r.height)throw new Error('TESTABILITY_GAP: converter hidden');return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y,button:'none',buttons:0});evidence.converterNativeTarget=p;await session.cdp.dispatchMouseClick(p.x,p.y);evidence.converterNativeClickAcknowledged=true;}

export async function nativeSave(session:R7Session,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native keyboard');
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{const doc=document.querySelector('iframe[name="frameEditor"]').contentDocument;return![...doc.querySelectorAll('iframe')].some(f=>{if(!String(f.getAttribute('src')).includes('migrate-from-ms-office'))return false;const r=f.getBoundingClientRect(),modal=f.closest('.modal'),s=doc.defaultView.getComputedStyle(modal??f);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';});})()`),{timeout:15000,message:'Штатный converter modal закрылся до host Save'}).toBe(true);
 evidence.saveBefore=await saveMetadata(session);
 const p=await session.cdp.evaluate<{x:number;y:number;toolbar:boolean;keyboard?:boolean;id:string;hit:string}>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),doc=f.contentDocument,a=f.getBoundingClientRect(),visible=e=>{const r=e.getBoundingClientRect(),s=doc.defaultView.getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&!e.disabled&&!e.closest('.disabled,[aria-disabled="true"]');};const save=[...doc.querySelectorAll('#slot-btn-dt-save .btn-save,#btn-save,#header-btn-save,#id-toolbar-btn-save,button[title],button[data-original-title]')].find(e=>{const name=e.getAttribute('title')??e.getAttribute('data-original-title')??'';if(!e.matches('#slot-btn-dt-save .btn-save')&&!e.id.match(/^(btn-save|header-btn-save|id-toolbar-btn-save)$/)&&!/^сохранить$|^save$/i.test(name.trim()))return false;if(!visible(e))return false;const r=e.getBoundingClientRect();return e.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});if(save){const r=save.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2,toolbar:true,id:save.id,hit:doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.tagName??''};}for(const canvas of doc.querySelectorAll('#id_viewer_overlay,#id_viewer')){if(!visible(canvas))continue;const r=canvas.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=doc.elementFromPoint(x,y);if(hit?.tagName==='CANVAS'&&['id_viewer_overlay','id_viewer'].includes(hit.id))return{x:a.x+x,y:a.y+y,toolbar:false,id:canvas.id,hit:hit.id};}if(doc.hasFocus()&&document.activeElement===f&&doc.activeElement?.id==='area_id'&&doc.activeElement?.tagName==='TEXTAREA')return{x:0,y:0,toolbar:false,keyboard:true,id:'area_id',hit:'HOST_FOCUSED_TEXTAREA'};throw new Error('TESTABILITY_GAP: ни видимый native Save, ни настоящий canvas focus не доступны');})()`);
 evidence.saveNativeTarget=p;if(!p.keyboard)await session.cdp.dispatchMouseClick(p.x,p.y);
 if(!p.toolbar)for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});
 evidence.saveNativeActionAcknowledged=true;evidence.saveAfter=await saveMetadata(session);
}

export async function saveMetadata(session:R7Session){return session.cdp.evaluate(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),w=f.contentWindow,doc=f.contentDocument,a=w.Asc?.editor??w.editor,h=w.AscCommon?.History??a.History,read=(object,key)=>{try{const value=object?.[key];return typeof value==='function'?value.call(object):['boolean','number','string'].includes(typeof value)?value:undefined;}catch(error){return{error:String(error).slice(0,160)};}};return{hostFocus:doc.hasFocus(),outerActive:document.activeElement?.tagName,activeId:doc.activeElement?.id,activeTag:doc.activeElement?.tagName,apiFlags:Object.fromEntries(['asc_isDocumentModified','isDocumentModified','asc_isDocumentCanSave','isDocumentCanSave','canSave'].map(key=>[key,read(a,key)])),history:Object.fromEntries(['Can_Undo','Can_Redo','Have_Changes','Index','SavedIndex','UserSavedIndex'].map(key=>[key,read(h,key)])),saveNodes:[...doc.querySelectorAll('[id*="save"],[id*="Save"],#slot-btn-dt-save *,button[title],button[data-original-title]')].filter(e=>e.closest('#slot-btn-dt-save')||/save|сохран/i.test(e.id+' '+e.getAttribute('title')+' '+e.getAttribute('data-original-title'))).slice(0,30).map(e=>{const r=e.getBoundingClientRect(),s=w.getComputedStyle(e),hit=doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{id:e.id,tag:e.tagName,title:e.getAttribute('title'),tooltip:e.getAttribute('data-original-title'),role:e.getAttribute('role'),disabled:!!e.disabled,ariaDisabled:e.getAttribute('aria-disabled'),className:String(e.className),visible:r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden',hit:hit?{tag:hit.tagName,id:hit.id}:null,rect:{x:r.x,y:r.y,width:r.width,height:r.height}};}),visibleModal:[...doc.querySelectorAll('.modal')].some(e=>{const r=e.getBoundingClientRect(),s=w.getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden';})};})()`);}


export async function dismissCompletedInfo(session:R7Session,evidence:Record<string,unknown>){
 const p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),doc=f.contentDocument,a=f.getBoundingClientRect();for(const modal of doc.querySelectorAll('iframe')){const d=modal.contentDocument;if(!d)continue;const text=d.body?.textContent??'';if(!/(конверт|преобраз|готово|заверш)/i.test(text))continue;const button=[...d.querySelectorAll('.dialog_buttons button')].find(e=>/^(ОК|OK)$/i.test(e.textContent.trim()));if(!button)continue;const r=button.getBoundingClientRect(),b=modal.getBoundingClientRect();if(r.width&&r.height)return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};}return null;})()`);
 if(p){await session.cdp.dispatchMouseClick(p.x,p.y);evidence.completedInfoDismissed=true;}
}

export async function converterMetadata(session:R7Session){return session.cdp.evaluate(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),doc=f.contentDocument,w=f.contentWindow,a=w.Asc?.editor??w.editor;const sheets=a.GetSheets?.()??[];return{buttonPresent:!!doc.querySelector('#btn-convert-chart button'),buttonDisabled:doc.querySelector('#btn-convert-chart button')?.disabled,sheets:sheets.map(s=>({index:s.GetIndex?.(),drawings:(s.GetAllDrawings?.()??[]).map(d=>{let serialized;try{serialized=typeof d.ToJSON==='function'?JSON.parse(d.ToJSON()):typeof d.toJSON==='function'?d.toJSON():d;}catch{}const seen=new Set;function find(o,depth=0){if(!o||typeof o!=='object'||seen.has(o)||depth>5)return null;seen.add(o);if(o.nvSpPr?.cNvPr)return o.nvSpPr.cNvPr;for(const key of Object.getOwnPropertyNames(o)){try{const found=find(o[key],depth+1);if(found)return found;}catch{}}return null;}const props=find(serialized);return{metadataFound:!!props,nameMatches:typeof props?.name==='string'&&props.name.startsWith('SLIDERAIWATERFALLCHART'),titlePresent:typeof props?.title==='string'&&!!props.title,toJSON:typeof d.ToJSON,parentAvailable:typeof d.GetParent==='function'};})})),frames:[...doc.querySelectorAll('iframe')].map(e=>({src:String(e.getAttribute('src')??'').startsWith('data:')?'data:frame':String(e.getAttribute('src')??'').split('?')[0].split('#')[0].slice(0,400),visible:e.getBoundingClientRect().width>0,progress:!!e.contentDocument?.querySelector('[role="progressbar"],.progress'),login:!!e.contentDocument?.querySelector('input[type="password"]')}))};})()`);}


export async function beginSpreadsheetEdit(session:R7Session){await session.cdp.evaluate(`(()=>{const w=document.querySelector('iframe[name="frameEditor"]').contentWindow,a=w.Asc?.editor??w.editor,r=a.wb.getWorksheet().objectRender,c=r.controller,o=r.getDrawingObjects().map(o=>o.graphicObject).find(o=>o.isOleObject?.());if(!o||!c)throw new Error('TESTABILITY_GAP: worksheet OLE');c.resetSelection?.();o.select(c,0);setTimeout(()=>a.asc_startEditCurrentOleObject(),0);})()`);}

export async function editorVisible(session:R7Session,fixture:SyntheticMigrationFixture){try{const model=await session.cdp.evaluate<Record<string,unknown>|null>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]'),data=f?.contentWindow?.SliderChartEditor?.registry.getEditorController()?.getChartController()?.currentChartData;if(!data)return null;return{chartType:data.chartType,data:data.chartType==='table'?data.data:undefined,dataLabels:data.dataLabels,datasets:data.datasets?.map(d=>({values:d.values}))};})()`);return !!model&&migrationDataHash(model)===fixture.dataHash;}catch{return false;}}




export function oleReady(ole:Shape,fixture:SyntheticMigrationFixture){try{return !!ole.model&&migrationDataHash(ole.model)===fixture.dataHash&&Math.abs(ole.width-fixture.widthMm)<.1&&Math.abs(ole.height-fixture.heightMm)<.1&&Math.abs(ole.x-fixture.xMm)<.1&&Math.abs(ole.y-fixture.yMm)<.1;}catch{return false;}}

export async function diskReady(file:string,fixture:SyntheticMigrationFixture,beforeMtime:number,evidence:Record<string,unknown>){
 try{
  if((await stat(file)).mtimeMs<=beforeMtime)return false;
  const zip=(await unzipArchive(await readFile(file))),prefix=fixture.host==='cell'?'xl':'ppt';
  const binaries=Object.entries(zip).filter(([name])=>name.startsWith(prefix+'/embeddings/')&&name.endsWith('.bin'));
  if(binaries.length!==1)return false;
  const model=readEmbeddedModel(binaries[0]![1]);if(!model||migrationDataHash(model)!==fixture.dataHash)return false;
  // Геометрия берётся из стандартного OOXML, независимо от продукта/model JSON.
  const drawings=Object.entries(zip).filter(([name])=>fixture.host==='cell'?/^xl\/drawings\/drawing\d+\.xml$/.test(name):/^ppt\/slides\/slide\d+\.xml$/.test(name));
  const xfrmReady=drawings.some(([,bytes])=>[...strFromU8(bytes).matchAll(/<(?:a|xdr|p):xfrm\b[^>]*>([\s\S]*?)<\/(?:a|xdr|p):xfrm>/g)].some(match=>{
   const off=match[1]!.match(/<(?:a|xdr):off\b[^>]*x="(\d+)"[^>]*y="(\d+)"/),ext=match[1]!.match(/<(?:a|xdr):ext\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
   return !!off&&!!ext&&Math.abs(Number(off[1])/36000-fixture.xMm)<.1&&Math.abs(Number(off[2])/36000-fixture.yMm)<.1&&Math.abs(Number(ext[1])/36000-fixture.widthMm)<.1&&Math.abs(Number(ext[2])/36000-fixture.heightMm)<.1;
  }));
  if(xfrmReady||fixture.host!=='cell')return xfrmReady;
  for(const[name,bytes]of Object.entries(zip).filter(([name])=>/^xl\/worksheets\/sheet\d+\.xml$/.test(name))){const sheet=strFromU8(bytes),legacy=sheet.match(/<legacyDrawing\b[^>]*r:id="([^"]+)"/)?.[1],rels=zip[name.replace(/([^/]+)$/,"_rels/$1.rels")];if(!legacy||!rels)continue;const relationship=[...strFromU8(rels).matchAll(/<Relationship\b([^>]*)>/g)].find(m=>m[1]!.match(/Id="([^"]+)"/)?.[1]===legacy&&m[1]!.includes('/vmlDrawing'));const target=relationship?.[1]?.match(/Target="([^"]+)"/)?.[1];if(!target||target.startsWith('/'))continue;const vml=zip[path.posix.normalize(path.posix.join(path.posix.dirname(name),target))];if(vml&&savedVmlGeometryMatches(sheet,strFromU8(vml),fixture))return true;}
  return false;
 }catch(error){evidence.diskReadinessError=String(error).slice(0,200);return false;}
}

export function readEmbeddedModel(bytes:Uint8Array):Record<string,unknown>|undefined{
 const text=Buffer.from(bytes).toString('utf8');
 for(let start=text.indexOf('{');start>=0;start=text.indexOf('{',start+1)){
  let depth=0,quoted=false,escaped=false;
  for(let end=start;end<text.length;end++){
   const char=text[end];if(quoted){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
   if(char==='"')quoted=true;else if(char==='{')depth++;else if(char==='}'&&--depth===0){try{const model=JSON.parse(text.slice(start,end+1)) as Record<string,unknown>;if(model.chartType==='line'||model.chartType==='table')return model;}catch{ /* Следующий JSON кандидат в compound OLE. */ }break;}
  }
 }
 return undefined;
}


export type ImageFit={rasterIdKind:string;rasterIdLength:number;width:number;height:number;bounds:{left:number;top:number;right:number;bottom:number};imageSource:'NEW_OLE_IMAGELOADER';};

export async function assertImageFit(session:R7Session,fixture:SyntheticMigrationFixture,evidence:Record<string,unknown>,stage:string){
 let state:ImageFit|undefined;
 await expect.poll(async()=>{try{state=await session.cdp.evaluate<ImageFit>(`(()=>{const w=document.querySelector('iframe[name="frameEditor"]').contentWindow,a=w.Asc?.editor??w.editor,objects=a.WordControl?.m_oLogicDocument?.Slides?.flatMap(s=>s.cSld.spTree)??[],oles=objects.filter(o=>o.isOleObject?.());if(oles.length!==1)throw new Error('TESTABILITY_GAP: image требует один новый OLE');const ole=oles[0],id=ole.blipFill?.RasterImageId;if(!id)throw new Error('TESTABILITY_GAP: новый OLE RasterImageId отсутствует');const loader=a.ImageLoader??w.AscCommon?.g_image_loader,map=loader?.map_image_index;if(!map)throw new Error('TESTABILITY_GAP: host ImageLoader отсутствует');const resolved=w.AscCommon?.getFullImageSrc2?.(id)??id;let image;for(const key of [id,resolved]){const entry=map[key];image=entry?.Image??entry?.image;if(image)break;}if(!image)for(const[key,entry]of Object.entries(map)){if(key===id||key.endsWith('/'+id)){image=entry.Image??entry.image;break;}}if(!image?.complete||!image.naturalWidth)throw new Error('TESTABILITY_GAP: новый OLE raster ещё не загружен');const width=image.naturalWidth,height=image.naturalHeight,canvas=w.document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d');context.drawImage(image,0,0);const rgba=context.getImageData(0,0,width,height).data;let left=width,top=height,right=-1,bottom=-1;for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;if(rgba[i+3]>=250&&Math.abs(rgba[i]-182)<=5&&Math.abs(rgba[i+1]-56)<=5&&Math.abs(rgba[i+2]-84)<=5){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}}return{rasterIdKind:String(id).startsWith('data:')?'dataUrl':'asset',rasterIdLength:String(id).length,width,height,bounds:{left,top,right,bottom},imageSource:'NEW_OLE_IMAGELOADER'};})()`);return true;}catch{return false;}},{timeout:15000,message:'TESTABILITY_GAP: привязка изображения к новому OLE ImageLoader'}).toBe(true);
 const fit=state!;evidence[stage]=fit;evidence.imageFitOracle='EXPLICIT_NO_BORDER_FIXTURE';expect(fit.width).toBeGreaterThan(0);expect(fit.height).toBeGreaterThan(0);
 expect(fit.bounds.right,'Собственная заливка видима в новом OLE').toBeGreaterThanOrEqual(0);
 // Собственная fixture явно задаёт null для всех сторон border: padding0.
 // Строгий независимый expected full frame ±1 raster pixel сохранён.
 expect(fit.bounds.left,'Явная no-border fixture: fill left/top').toBeLessThanOrEqual(1);expect(fit.bounds.top,'Явная no-border fixture: fill left/top').toBeLessThanOrEqual(1);
 expect(fit.width-1-fit.bounds.right,'Явная no-border fixture: fill right').toBeLessThanOrEqual(1);expect(fit.height-1-fit.bounds.bottom,'Явная no-border fixture: fill bottom').toBeLessThanOrEqual(1);
 expect(Math.abs(fit.width/fit.height-fixture.widthMm/fixture.heightMm)).toBeLessThanOrEqual(2/fit.height);
 return fit;
}

export async function assertTableCells(session:R7Session){
 const metrics=await session.cdp.evaluate<{width:number;height:number;cells:Array<{text:string;x:number;y:number;width:number;height:number;textInside:boolean}>}>(`(()=>{const doc=document.querySelector('iframe[name="frameEditor"]').contentDocument.querySelector('iframe[name="pluginFrameEditor"]').contentDocument,table=doc.querySelector('.table_container'),box=table.getBoundingClientRect();return{width:box.width,height:box.height,cells:[...table.querySelectorAll('.cell[data-cell]')].map(cell=>{const r=cell.getBoundingClientRect(),text=cell.querySelector('.cell-text')??cell.querySelector('.cell-content'),t=text?.getBoundingClientRect();let glyph;if(text){const range=doc.createRange();range.selectNodeContents(text);glyph=range.getBoundingClientRect();}return{text:text?.textContent?.trim()??'',x:r.x-box.x,y:r.y-box.y,width:r.width,height:r.height,textInside:!!t&&!!glyph&&glyph.width>0&&glyph.height>0&&glyph.left>=r.left-1&&glyph.right<=r.right+1&&glyph.top>=r.top-1&&glyph.bottom<=r.bottom+1};})};})()`);
 expect(metrics.cells.map(cell=>cell.text)).toEqual(['A','B','C','11','22','33']);expect(metrics.width).toBeGreaterThan(0);expect(metrics.height).toBeGreaterThan(0);
 metrics.cells.forEach((cell,index)=>{const column=index%3,row=Math.floor(index/3);expect(Math.abs(cell.x-metrics.width*column/3)).toBeLessThanOrEqual(1);expect(Math.abs(cell.y-metrics.height*row/2)).toBeLessThanOrEqual(1);expect(Math.abs(cell.width-metrics.width/3)).toBeLessThanOrEqual(1);expect(Math.abs(cell.height-metrics.height/2)).toBeLessThanOrEqual(1);expect(cell.textInside).toBe(true);});
 return metrics;
}


export type ConverterProbe={finish():Promise<void>};

export async function captureConverterProbe(session:R7Session,evidence:Record<string,unknown>):Promise<ConverterProbe|undefined>{
 if(!(session.cdp instanceof CdpClient))return undefined;
 const cdp=session.cdp,exceptions=cdp.captureEvents('Runtime.exceptionThrown',30),consoleErrors=cdp.captureEvents('Runtime.consoleAPICalled',40),frames=cdp.captureEvents('Page.frameNavigated',30);
 await probeCall(cdp,'Runtime.enable');await probeCall(cdp,'Page.enable');
 const targets=[];
 for(const selector of ['#btn-convert-chart','#btn-convert-chart button']){
  let objectId:string|undefined;
  try{
   const result=await probeCall<{result:{objectId?:string}}>(cdp,'Runtime.evaluate',{expression:`document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector(${JSON.stringify(selector)})`,returnByValue:false});objectId=result.result.objectId;
   if(objectId){const response=await probeCall<{listeners:Array<{type:string;scriptId:string;lineNumber:number;columnNumber:number;useCapture:boolean}>}>(cdp,'DOMDebugger.getEventListeners',{objectId});targets.push({selector,listeners:response.listeners.map(l=>({type:l.type,scriptId:l.scriptId,line:l.lineNumber,column:l.columnNumber,useCapture:l.useCapture}))});}
  }catch(error){targets.push({selector,error:String(error)});}finally{if(objectId)await probeCall(cdp,'Runtime.releaseObject',{objectId}).catch(()=>undefined);}
 }
 evidence.converterNativeListeners=targets;const caught=await captureCaughtConverterExceptions(cdp,evidence);
 const clean=(value:unknown)=>String(value??'').split('\n')[0]!.replace(/\?[^\s]*/g,'').slice(0,240);
 return{async finish(){await caught.finish();evidence.converterExceptions=exceptions.events.map(event=>{const d=event.exceptionDetails as {text?:string;url?:string;lineNumber?:number;columnNumber?:number;exception?:{className?:string;description?:string}};return{text:clean(d?.text),className:d?.exception?.className,message:clean(d?.exception?.description),url:clean(d?.url),line:d?.lineNumber,column:d?.columnNumber};});evidence.converterConsoleErrors=consoleErrors.events.filter(e=>e.type==='error').map(event=>({type:'error',messages:(Array.isArray(event.args)?event.args:[]).map(raw=>{const value=raw as {className?:string;description?:string;type?:string};return{type:value.type,className:value.className,message:clean(value.description)};})}));evidence.converterFrameNavigations=frames.events.map(event=>{const frame=event.frame as {url?:string;id?:string;parentId?:string};return{url:clean(frame?.url),id:frame?.id,parentId:frame?.parentId};});exceptions.stop();consoleErrors.stop();frames.stop();}};
}


export async function probeCall<T>(cdp:CdpClient,method:string,params:Record<string,unknown>={}){let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([cdp.call<T>(method,params),new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(new Error('TESTABILITY_GAP: converter probe deadline '+method)),5000);})]);}finally{clearTimeout(timer);}}


export async function captureCaughtConverterExceptions(cdp:CdpClient,evidence:Record<string,unknown>):Promise<ConverterProbe>{
 if(process.env.SLIDER_MIGRATION_PAUSE_CAUGHT!=='true'){evidence.converterCaughtProbe={enabled:false};return{async finish(){}};}
 const paused=cdp.captureEvents('Debugger.paused',100),scripts=cdp.captureEvents('Debugger.scriptParsed',500),seen=new WeakSet<object>(),records:Array<Record<string,unknown>>=[];let noiseCount=0,resumeErrorCount=0,inFlight:Promise<void>|undefined,enabled=false,closing=false,timer:ReturnType<typeof setInterval>|undefined;
 const safeUrl=(url:unknown)=>{const value=String(url??'');return value.startsWith('data:')?'data:script':value.split(/[?#]/)[0]!.slice(0,400);};
 const errorEnum=(description:unknown)=>{const message=String(description??'');if(message.includes('Cannot read spreadsheet drawing position'))return'DRAWING_POSITION_UNREADABLE';if(message.includes('Cannot read spreadsheet drawing width'))return'DRAWING_WIDTH_UNREADABLE';if(message.includes('Cannot read spreadsheet drawing height'))return'DRAWING_HEIGHT_UNREADABLE';if(message.includes('Cannot read spreadsheet drawing'))return'DRAWING_SERIALIZATION_UNREADABLE';if(message.includes('Failed to remove source spreadsheet drawing'))return'DRAWING_SOURCE_DELETE_FAILED';if(/GetParent|ToJSON|toJSON|GetWidth|GetHeight|nvSpPr|spPr/.test(message))return'DRAWING_API_TYPE_ERROR';return'UNCLASSIFIED_CAUGHT_EXCEPTION';};
 const pump=()=>{if(inFlight||closing)return;inFlight=(async()=>{for(const event of [...paused.events]){if(closing)break;if(seen.has(event))continue;seen.add(event);try{
  const urls=new Map(scripts.events.map(script=>[String(script.scriptId),safeUrl(script.url)]));const frames=(Array.isArray(event.callFrames)?event.callFrames:[]).slice(0,12).map(raw=>{const frame=raw as {functionName?:string;url?:string;location?:{scriptId?:string;lineNumber?:number;columnNumber?:number}};return{functionName:String(frame.functionName??'').slice(0,100),url:safeUrl(frame.url||urls.get(String(frame.location?.scriptId))),line:frame.location?.lineNumber,column:frame.location?.columnNumber};});
  if(frames.some(frame=>frame.url.includes('migrate-from-ms-office'))){const exception=event.data as {className?:string;description?:string}|undefined;if(records.length<40)records.push({reason:event.reason,className:exception?.className??'UNKNOWN',drawingError:errorEnum(exception?.description),frames});}else noiseCount++;
 }finally{try{await probeCall(cdp,'Debugger.resume');}catch{resumeErrorCount++;}}}})().catch(()=>{resumeErrorCount++;}).finally(()=>{inFlight=undefined;});};
 try{await probeCall(cdp,'Debugger.enable');enabled=true;timer=setInterval(pump,50);await probeCall(cdp,'Debugger.setPauseOnExceptions',{state:'all'});}catch(error){evidence.converterCaughtEnableError=String(error);}
 return{async finish(){if(timer)clearInterval(timer);pump();closing=true;{await probeCall(cdp,'Debugger.setPauseOnExceptions',{state:'none'}).catch(()=>{resumeErrorCount++;});await probeCall(cdp,'Debugger.resume').catch(()=>undefined);if(inFlight){let waitTimer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([inFlight,new Promise<void>(resolve=>{waitTimer=setTimeout(resolve,5000);})]);}finally{clearTimeout(waitTimer);}}await probeCall(cdp,'Debugger.disable').catch(()=>{resumeErrorCount++;});}evidence.converterCaughtProbe={enabled,records,noiseCount,resumeErrorCount,pausedDropped:paused.dropped,scriptDropped:scripts.dropped};paused.stop();scripts.stop();}};
}


export async function nativeFileSaveProbe(session:R7Session,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: File Save native CDP');
 const p=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),d=f.contentDocument,a=f.getBoundingClientRect();for(const e of d.querySelectorAll('a,button,li,div')){if(!/^(Файл|File)$/.test(e.textContent.trim())||e.children.length>1)continue;const r=e.getBoundingClientRect(),st=d.defaultView.getComputedStyle(e);if(!r.width||!r.height||st.display==='none'||st.visibility==='hidden'||!e.contains(d.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))continue;return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};}return null;})()`);
 if(!p){evidence.fileSaveProbe={status:'TESTABILITY_GAP',reason:'FILE_TAB_NOT_AVAILABLE'};return;}await session.cdp.dispatchMouseClick(p.x,p.y);
 let menu: {x:number;y:number;visible:boolean;enabled:boolean;tag:string;className:string;hit:string}|null=null;
 await expect.poll(async()=>{menu=await session.cdp.evaluate(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),d=f.contentDocument,a=f.getBoundingClientRect(),e=d.querySelector('#fm-btn-save');if(!e)return null;const r=e.getBoundingClientRect(),st=d.defaultView.getComputedStyle(e),hit=d.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2,visible:r.width>0&&r.height>0&&st.display!=='none'&&st.visibility!=='hidden',enabled:!e.disabled&&!e.closest('.disabled,[aria-disabled="true"]')&&e.contains(hit),tag:e.tagName,className:String(e.className).slice(0,200),hit:hit?.tagName??''};})()`);return !!menu?.visible;},{timeout:3000,message:'File menu Save visible'}).toBe(true);
 const readyMenu=menu as {enabled:boolean;x:number;y:number}|null;evidence.fileSaveProbe=menu;if(readyMenu?.enabled){await session.cdp.dispatchMouseClick(readyMenu.x,readyMenu.y);evidence.fileSaveNativeAcknowledged=true;}else{await session.cdp.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await session.cdp.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});evidence.fileSaveDisabled=true;}evidence.saveAfterFile=await saveMetadata(session);
}


export const negativeHostsSetting=process.env.SLIDER_MIGRATION_NEGATIVE_HOSTS??'all';

if(!['all','cell','slide'].includes(negativeHostsSetting))throw new Error('FIXTURE_INVALID: SLIDER_MIGRATION_NEGATIVE_HOSTS должен быть all/cell/slide');

export const negativeHosts:ReadonlyArray<'cell'|'slide'>=negativeHostsSetting==='all'?['slide','cell']:[negativeHostsSetting as 'cell'|'slide'];
