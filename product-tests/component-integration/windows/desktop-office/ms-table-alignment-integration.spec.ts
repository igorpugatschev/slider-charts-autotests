import {createHash} from 'node:crypto';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

// INTEGRATION: actual CellContextMenu.getContext/setters, synthetic selection.
// Only generic CDP transport reused; no R7 host, bridge mock, native Save or launch.
const ctx=`const e=window.__msTableEditor;if(!e?.chartEditor?.getChartController)throw Error('TEST_PRECONDITION: actual facade absent');const c=e.chartEditor.getChartController(),data=c.currentChartData;`;
const select=`const menus=c.contextMenuController.menus;if(!Array.isArray(menus)||menus.length!==1||menus[0].chartController!==c||typeof menus[0].getContext!=='function')throw Error('TEST_PRECONDITION: unique actual Table menu absent');const menu=menus[0];const from={row:0,column:0},to={row:0,column:COUNT-1},item={item:{from,to,userFrom:from}},selection={type:'cellsRange',mainItem:item,getItems:()=>[item]},context=menu.getContext({chartController:c,selection,preSelection:selection},new MouseEvent('click'));if(['setAlign','setVerticalAlign','getThisAlign','getThisVerticalAlign','labelTemplates'].some(name=>typeof context[name]!=='function'))throw Error('TEST_PRECONDITION: actual Table context semantic contract absent');`;
type Box={left:number;right:number;top:number;bottom:number;width:number;height:number};
type CellMetric={tag:string;text:string;box:Box;content:Box;glyph:Box|null;padding:{left:number;right:number;top:number;bottom:number};line:Box|null;scale:{x:number;y:number}};
let cleanupBroken=false;

test('MS Table: девять align, две ячейки, неизменные соседи и восстановление',async()=>{
 test.skip(process.env.MS_OFFICE_TABLE_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Нужна собственная isolated Table и явный opt-in');
 test.skip(cleanupBroken,'Предыдущая очистка не подтверждена');test.setTimeout(120000);
 const endpoint=process.env.MS_OFFICE_CDP_ENDPOINT,expectedPath=process.env.MS_OFFICE_INSTALLED_EDITOR_PATH,ownedHash=process.env.MS_OFFICE_OWNED_MODEL_SHA256?.toLowerCase();
 if(!endpoint||!expectedPath||!ownedHash||!/^[a-f0-9]{64}$/.test(ownedHash))throw Error('TEST_PRECONDITION: endpoint, exact installed editor path и owned model SHA256 обязательны');
 const url=new URL(endpoint);
 if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP endpoint');
 if(!path.win32.isAbsolute(expectedPath)||!/ChartEditorWeb[\\/]editor\.html$/i.test(expectedPath))throw Error('TEST_PRECONDITION: installed editor path');
 const cleanupMarker=path.join(test.info().project.outputDir,`ms-table-${ownedHash}.cleanup-failed`);
 try{await access(cleanupMarker);test.skip(true,'CLEANUP_FAIL marker требует проверки оператором');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 const targets=await(await fetch(new URL('json/list',url),{signal:AbortSignal.timeout(10000)})).json() as {url:string;webSocketDebuggerUrl:string;id:string}[];
 const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));
 if(editors.length!==1)throw Error('TEST_PRECONDITION: нужен ровно один actual editor target');
 const target=editors[0]!;
 if(!target.url.startsWith('file:')||canonical(fileURLToPath(target.url))!==canonical(expectedPath))throw Error('TEST_PRECONDITION: target path mismatch');
 const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000),out=test.info().outputPath('ms-table');await mkdir(out,{recursive:true});
 const evidence:Record<string,unknown>={scope:'INTEGRATION actual getContext/setters; synthetic selection; не native/E2E',target:target.id,url:target.url,ownedHash,status:'NOT_RUN',toleranceCssPx:1.5};
 let original:string|undefined,mutated=false,bound=false;
 try{
  await bindActualFacade(cdp);bound=true;
  const ready=await cdp.evaluate<{model:string;chartType:string;links:number;dependencies:number;restore:string;service:boolean;size:number[];busy:number}>(`(()=>{${ctx}const busyNodes=[...document.querySelectorAll('[contenteditable="true"],.label_input[contenteditable],dialog[open],#btBreakExternalRangeSelection,#btApplyRangeMerge')].map(node=>{const r=node.getBoundingClientRect();let visible=r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;for(let p=node;p&&visible;p=p.parentElement){const style=getComputedStyle(p);if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||Number(style.opacity)===0)visible=false;}return{tag:node.tagName,id:node.id,className:node.className,visible,rect:{x:r.x,y:r.y,width:r.width,height:r.height},active:node===document.activeElement};});return{model:e.getSerializedData(),chartType:data.chartType,links:e.getDataLinks().length,dependencies:e.getDependencies().length,restore:typeof data.restore,service:!!c.service?.clearCache,size:[data.data?.values?.length||0,data.data?.values?.[0]?.length||0],busy:busyNodes.filter(n=>n.visible).length,busyDiagnostic:busyNodes,activeElement:{tag:document.activeElement?.tagName,id:document.activeElement?.id}};})()`);
  evidence.ready=ready;
  if(ready.chartType!=='table'||ready.links!==0||ready.dependencies!==0||ready.restore!=='function'||!ready.service||ready.busy!==0||ready.size[0]!<2||ready.size[1]!<2)throw Error('TEST_PRECONDITION: isolated unlinked Table минимум2×2, actual restore/service и отсутствие активного ввода');
  if(createHash('sha256').update(ready.model).digest('hex')!==ownedHash)throw Error('TEST_PRECONDITION: own model hash mismatch');
  original=ready.model;await writeFile(path.join(out,'original-model.json'),original);
  // Direct service calls only prepare fixture BEFORE baseline; tested transitions use menu context.
  mutated=true;
  await cdp.evaluate(`(()=>{${ctx}for(const [row,column,text]of [[0,0,'HHHH'],[0,1,'IIII'],[1,0,'Сосед']]){c.service.updateCells([{row,column}],'label.templates',[{before:text,after:'',hideValue:true}]);c.service.updateCells([{row,column}],'label.font',{family:'Arial',size:20,weight:'normal',style:'normal'});}c.service.clearCache();c.update();})()`);
  await settle(cdp);
  const baseline=await cdp.evaluate<string>(`__msTableEditor.getSerializedData()`),baselineObj=JSON.parse(baseline) as Record<string,unknown>;
  const baselineCells=await metrics(cdp);requireGeometry(baselineCells);
  evidence.baseline=baselineObj;evidence.initialGeometry=baselineCells;
  const observations=[];
  for(const h of ['left','center','right'])for(const v of ['top','center','bottom']){
   const count=1;
   await cdp.evaluate(`(()=>{${ctx}${select.replace('COUNT',String(count))}context.setAlign(${JSON.stringify(h)});context.setVerticalAlign(${JSON.stringify(v)});})()`);
   await settle(cdp);const cells=await metrics(cdp);requireGeometry(cells);
   const value=cells[0]!,horizontal=horizontalError(value,h),vertical=verticalError(value,v);
   observations.push({h,v,cells,horizontal,vertical});
   expect.soft(horizontal,`${h}/${v}: glyph horizontal geometry CSSpx`).toBeLessThanOrEqual(1.5);
   expect.soft(vertical,`${h}/${v}: glyph linebox vertical geometry CSSpx`).toBeLessThanOrEqual(1.5);
   const model=JSON.parse(await cdp.evaluate<string>(`__msTableEditor.getSerializedData()`));
   expect.soft(stripSelectedAlignment(model,[0]),'Меняются только alignment выбранной ячейки').toEqual(stripSelectedAlignment(baselineObj,[0]));
  }
  evidence.states=observations;
  const count=2;
  await cdp.evaluate(`(()=>{${ctx}${select.replace('COUNT',String(count))}context.setAlign('right');context.setVerticalAlign('bottom');})()`);
  await settle(cdp);const multiple=await metrics(cdp);evidence.multiselect=multiple;
  for(const cell of multiple.slice(0,2)){expect.soft(horizontalError(cell,'right')).toBeLessThanOrEqual(1.5);expect.soft(verticalError(cell,'bottom')).toBeLessThanOrEqual(1.5);}
  const afterTwo=JSON.parse(await cdp.evaluate<string>(`__msTableEditor.getSerializedData()`));
  expect.soft(stripSelectedAlignment(afterTwo,[0,1]),'Две ячейки: сосед/данные/текст/формат вне alignment неизменны').toEqual(stripSelectedAlignment(baselineObj,[0,1]));
  // Negative zero-action context construction is not a native Escape/cancel claim.
  const beforeNoop=await cdp.evaluate<string>(`__msTableEditor.getSerializedData()`);
  await cdp.evaluate(`(()=>{${ctx}${select.replace('COUNT','1')}return context.getThisAlign();})()`);
  expect.soft(stable(JSON.parse(await cdp.evaluate<string>(`__msTableEditor.getSerializedData()`)))).toBe(stable(JSON.parse(beforeNoop)));
  await shot(cdp,out,'two-cells-right-bottom');evidence.status=test.info().errors.length?'FAIL_ALIGNMENT':'PASS';
 }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'INCONCLUSIVE';evidence.error=String(error);throw error;}
 finally{
  let cleanupError:unknown;
  try{if(mutated&&original){
   await cdp.evaluate(`(()=>{${ctx}c.contextMenuController.close();data.restore(JSON.parse(${JSON.stringify(original)}),true);c.service.clearCache();c.update();})()`);
   await settle(cdp);const after=await cdp.evaluate<string>(`__msTableEditor.getSerializedData()`);evidence.restored=stable(JSON.parse(after))===stable(JSON.parse(original));
   if(!evidence.restored)cleanupError='CLEANUP_FAIL: same-model snapshot не восстановлен';
  }}catch(error){cleanupError=String(error);}
  try{if(cleanupError){cleanupBroken=true;evidence.cleanupError=String(cleanupError);await writeFile(cleanupMarker,String(cleanupError));}expect.soft(cleanupError,'CLEANUP_FAIL').toBeUndefined();await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));}
  finally{try{if(bound)await cdp.evaluate(`delete window.__msTableEditor`);await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-table'});}finally{await cdp.close();}}
 }
});

function stripSelectedAlignment(input:Record<string,unknown>,columns:number[]){const clone=JSON.parse(JSON.stringify(input));for(const column of columns){const format=clone.data.values[0][column].customFormat;if(format?.label){delete format.label.align;delete format.label.vAlign;if(Object.keys(format.label).length===0)delete format.label;}if(format&&Object.keys(format).length===0)delete clone.data.values[0][column].customFormat;}return clone;}
function horizontalError(c:CellMetric,h:string){const g=c.glyph!,left=c.content.left+c.padding.left,right=c.content.right-c.padding.right;return h==='left'?Math.abs(g.left-left):h==='right'?Math.abs(g.right-right):Math.abs((g.left+g.right-left-right)/2);}
function verticalError(c:CellMetric,v:string){const line=c.line!,top=c.content.top+c.padding.top,bottom=c.content.bottom-c.padding.bottom;return v==='top'?Math.abs(line.top-top):v==='bottom'?Math.abs(line.bottom-bottom):Math.abs((line.top+line.bottom-top-bottom)/2);}
function requireGeometry(cells:CellMetric[]){if(cells.length!==3||cells.some(c=>!c.glyph||!c.line||c.content.width-c.padding.left-c.padding.right-c.glyph.width<10||c.content.height-c.padding.top-c.padding.bottom-c.line.height<5))throw Error('TEST_PRECONDITION: visible unwrapped single-line cells with horizontal/vertical slack required');}
async function settle(cdp:CdpClient){await cdp.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`);}
async function metrics(cdp:CdpClient):Promise<CellMetric[]>{return cdp.evaluate(`(()=>{${ctx}const box=r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height});return[[0,0],[0,1],[1,0]].map(([row,column])=>{const tag=row+'-'+column,cell=document.querySelector('[data-cell="'+tag+'"]'),content=cell?.querySelector('.cell-content'),text=cell?.querySelector('.cell-text');if(!cell||!content||!text)throw Error('TEST_PRECONDITION: actual table cell absent');const r=content.getBoundingClientRect(),scale={x:r.width/content.offsetWidth,y:r.height/content.offsetHeight},style=getComputedStyle(content),range=document.createRange();range.selectNodeContents(text);const rect=range.getBoundingClientRect(),line=text.getBoundingClientRect();return{tag,text:text.textContent,box:box(cell.getBoundingClientRect()),content:box(r),glyph:box(rect),line:box(line),padding:{left:parseFloat(style.paddingLeft)*scale.x,right:parseFloat(style.paddingRight)*scale.x,top:parseFloat(style.paddingTop)*scale.y,bottom:parseFloat(style.paddingBottom)*scale.y},scale};});})()`);}

async function bindActualFacade(cdp:CdpClient){
 const prototype=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-table'});
 if(!prototype.result.objectId)throw Error('TEST_PRECONDITION: actual SliderChartEditor prototype отсутствует');
 const objects=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId,objectGroup:'ms-table'});
 const binding=await cdp.call<{result:{value?:number};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`function(){if(this.length!==1)throw Error('TEST_PRECONDITION: expected one actual MS facade');if(window.__msTableEditor)throw Error('TEST_PRECONDITION: occupied integration binding');window.__msTableEditor=this[0];return this.length;}`,returnByValue:true});
 if(binding.exceptionDetails||binding.result.value!==1)throw Error('TEST_PRECONDITION: unique actual facade binding не подтверждён');
}
function canonical(p:string){return path.win32.normalize(p).toLowerCase();}
function stable(v:unknown):string{return JSON.stringify(sort(v));}
function sort(v:unknown):unknown{if(Array.isArray(v))return v.map(sort);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort((v as Record<string,unknown>)[k])]));return v;}
async function shot(cdp:CdpClient,out:string,stage:string){const image=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,stage+'.png'),Buffer.from(image.data,'base64'));}
