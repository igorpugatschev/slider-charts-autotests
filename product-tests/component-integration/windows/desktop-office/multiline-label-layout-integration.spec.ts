import {createHash} from 'node:crypto';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

// Только transport переиспользован из src/r7; R7 host/driver здесь отсутствуют.
// Actual установленный MS renderer/view, программное opening seam: integration, не E2E.
const ctx=`const doc=document,win=window,e=win.__msLayoutEditor;if(!e?.chartEditor?.getChartController)throw Error('TEST_PRECONDITION: actual facade absent');const c=e.chartEditor.getChartController(),chart=c.currentChart;`;
const variants=[
 {id:'plain4',sizes:[20,20,20,20],rich:false},
 {id:'richuniform4',sizes:[20,20,20,20],rich:true},
 {id:'richmixed4',sizes:[20,18,20,20],rich:true}
];
type Metrics={canvas:{rows:{center:number;start:number;end:number}[];scale:number;dpr:number;bitmap:unknown;css:unknown};dom?:{rows:{center:number;text:string;sizes:number[]}[];html:string;box:unknown;scrollWidth:number;clientWidth:number};[key:string]:unknown};
let cleanupBroken=false;
test.describe('MS Office / TEXT-HEIGHT-001: actual layout integration',()=>{
 test.describe.configure({mode:'default',retries:0});
 for(const variant of variants)test(variant.id,async()=>{
  test.skip(process.env.MS_OFFICE_LAYOUT_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Требуется явный opt-in и открытая собственная MS сессия');
  test.skip(cleanupBroken,'Предыдущая очистка не подтверждена; остановить работу с этой сессией');
  test.setTimeout(90000);
  const endpoint=process.env.MS_OFFICE_CDP_ENDPOINT;
  const expectedPath=process.env.MS_OFFICE_INSTALLED_EDITOR_PATH;
  const ownedHash=process.env.MS_OFFICE_OWNED_MODEL_SHA256?.toLowerCase();
  if(!endpoint||!expectedPath||!ownedHash||!/^[a-f0-9]{64}$/.test(ownedHash))throw Error('TEST_PRECONDITION: endpoint, installed editor path и SHA256 owned model обязательны');
  const cleanupMarker=path.join(test.info().project.outputDir,`ms-layout-${ownedHash}.cleanup-failed`);
  let previousCleanupFailed=false;
  try{await access(cleanupMarker);previousCleanupFailed=true;}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  test.skip(previousCleanupFailed,'CleanupFAIL сохранён между worker restart; нужна проверка оператором');
  const url=new URL(endpoint);
  if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP CDP endpoint без credentials/path');
  if(!path.win32.isAbsolute(expectedPath)||!/ChartEditorWeb[\\/]editor\.html$/i.test(expectedPath))throw Error('TEST_PRECONDITION: нужен точный установленный MS ChartEditorWeb/editor.html');
  const targets=await(await fetch(new URL('json/list',url),{signal:AbortSignal.timeout(10000)})).json() as {url:string;webSocketDebuggerUrl:string;id:string}[];
  const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));
  if(editors.length!==1)throw Error(`TEST_PRECONDITION: ровно один actual editor target, найдено ${editors.length}`);
  const target=editors[0]!;
  if(!target.url.startsWith('file:')||canonical(fileURLToPath(target.url))!==canonical(expectedPath))throw Error('TEST_PRECONDITION: target не совпадает с exact installed MS path');
  const out=test.info().outputPath('ms-layout');await mkdir(out,{recursive:true});
  const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000);
  const evidence:Record<string,unknown>={scope:'INTEGRATION; не native/E2E',target:target.id,url:target.url,variant,toleranceCssPx:1,ownedHash,units:{fixture:'pt',model:'CSS px = pt*96/72',alpha:'percent100'},status:'NOT_RUN'};
  let original:string|undefined,mutated=false,bound=false;
  try{
   await bindActualFacade(cdp);bound=true;
   const ready=await cdp.evaluate<{model:string;chartType:string;links:number;dependencies:number;editors:number;restore:string}>(`(()=>{${ctx}return{model:e.getSerializedData(),chartType:c.currentChartData.chartType,links:e.getDataLinks().length,dependencies:e.getDependencies().length,editors:document.querySelectorAll('.label_input[contenteditable],dialog[open],#btBreakExternalRangeSelection,#btApplyRangeMerge').length,restore:typeof c.currentChartData.restore};})()`);
   if(ready.chartType!=='bar'||ready.links!==0||ready.dependencies!==0||ready.editors!==0||ready.restore!=='function')throw Error('TEST_PRECONDITION: isolated unlinked owned bar, no active edit/modal, actual restore required');
   if(createHash('sha256').update(ready.model).digest('hex')!==ownedHash)throw Error('TEST_PRECONDITION: owned model SHA256 mismatch; запрещено менять чужой документ');
   original=ready.model;
   await writeFile(path.join(out,'original-model.json'),original);
   const parts=variant.sizes.flatMap((size,i)=>[{text:'HHHH',font:{size:size*96/72,family:'Arial',weight:'normal',style:'normal'},color:'#ff00ff'},...(i<3?[{text:'\n'}]:[])]);
   // Snapshot taken до первой мутации. Полный same-type snapshot восстанавливается finally.
   mutated=true;
   await cdp.evaluate(`(()=>{${ctx}const o={datasetIndex:0,pointIndex:0},font={...c.getSegmentData(o).options.label.font,size:${20*96/72},family:'Arial',weight:'normal',style:'normal'};c.setDataLabelProperty(o,'font',font);c.setDataLabelProperty(o,'hideBackground',true);c.setDataLabelProperty(o,'rotation',0);c.setDataLabelProperty(o,'color',{type:'solid',colors:[{value:'#ff00ff',alpha:100}]});c.setDataLabelProperty(o,'templates',${JSON.stringify([{before:'HHHH\nHHHH\nHHHH\nHHHH',after:'',hideValue:true,...(variant.rich?{parts}:{})}])});c.update();})()`);
   await poll(()=>cdp.evaluate(`(()=>{${ctx}return chart.$datalabels._labels.some(l=>l.visible()&&l.getContext().dataIndex===0&&l.getContext().datasetIndex===0&&l.getModel().lines.length===4);})()`),'четыре actual canvas строки');
   let previousRows='';
   await poll(async()=>{const current=await measure({cdp},false),rows=JSON.stringify(current.canvas.rows);const stable=current.canvas.rows.length===4&&rows===previousRows;previousRows=rows;return stable;},'четыре стабильные raster полосы');
   const canvas=await measure({cdp},false);evidence.canvasBaseline=canvas;await shot(cdp,out,'canvas');
   if(canvas.canvas.rows.length!==4)throw Error('TEST_PRECONDITION: четыре уникальные magenta raster полосы');
   evidence.opening=await cdp.evaluate(`(()=>{${ctx}const label=chart.$datalabels._labels.find(l=>l.visible()&&l.getContext().dataIndex===0&&l.getContext().datasetIndex===0),menu=c.contextMenuController.menus.find(m=>m.constructor.id==='DatalabelsContextMenu');if(!menu)throw Error('TEST_PRECONDITION: actual menu absent');const item={item:label},selection={mainItem:item,getItems:()=>[item]},context=menu.getContext({chartController:c,selection,preSelection:selection},{type:'click',chart,native:new win.MouseEvent('click'),x:0,y:0});const raw=menu.options.click.find(x=>(x.option??x).constructor.name==='EditLabelTemplateOption')??menu.options.click.find(x=>(x.option??x).type==='action');const option=raw?.option??raw;if(!option?.action)throw Error('TEST_PRECONDITION: actual option absent');option.action(context,()=>{});return{menu:menu.constructor.id,option:option.constructor.name,seam:'actual getContext/action'};})()`);
   await poll(()=>cdp.evaluate(`!!document.querySelector('.label_input[contenteditable]')`),'actual contenteditable');
   const metrics=await measure({cdp},true);evidence.metrics=metrics;await shot(cdp,out,'input');
   if(JSON.stringify(metrics.dom?.rows.map(r=>r.text))!==JSON.stringify(['HHHH','HHHH','HHHH','HHHH']))throw Error('TEST_PRECONDITION: ровно4 literal строки');
   if(metrics.dom!.rows.some((r,i)=>r.sizes.some(s=>Math.abs(s-variant.sizes[i]!*96/72)>0.01)))throw Error('TEST_PRECONDITION: actual DOM font sizes не соответствуют fixture');
   if(metrics.dom!.scrollWidth-metrics.dom!.clientWidth>1)throw Error('TEST_PRECONDITION: перенос по ширине');
   const comparisons=[];
   for(let i=1;i<4;i++){
    if(variant.sizes[i]!==variant.sizes[i-1])continue;
    const domGap=metrics.dom!.rows[i]!.center-metrics.dom!.rows[i-1]!.center,canvasGap=canvas.canvas.rows[i]!.center-canvas.canvas.rows[i-1]!.center;
    comparisons.push({rows:[i,i+1],domGap,canvasGap,error:Math.abs(domGap-canvasGap)});
    expect.soft(Math.abs(domGap-canvasGap),`WYSIWYG equal-font строки${i}/${i+1}, CSSpx`).toBeLessThanOrEqual(1);
   }
   evidence.comparisons=comparisons;evidence.status=test.info().errors.length?'FAIL_LAYOUT':'PASS';
  }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'INCONCLUSIVE';evidence.error=String(error);throw error;}
  finally{
   let cleanupError:unknown;
   try{
    if(mutated&&original){
     // Actual makeEditable document keyup Escape закрывает view; это integration event seam.
     // Затем model.restore — actual API того же экземпляра.
     // Не подменяем facade/renderer, не вызываем host Save, не закрываем приложение.
     await cdp.evaluate(`(()=>{${ctx}if(document.querySelector('.label_input[contenteditable]'))document.dispatchEvent(new win.KeyboardEvent('keyup',{key:'Escape',code:'Escape',bubbles:true}));c.contextMenuController.close();c.currentChartData.restore(JSON.parse(${JSON.stringify(original)}),true);c.update();})()`);
     await poll(()=>cdp.evaluate(`!document.querySelector('.label_input[contenteditable]')`),'editor закрыт перед restore verification');
     const after=await cdp.evaluate<string>(`__msLayoutEditor.getSerializedData()`);
     evidence.restored=stable(JSON.parse(after))===stable(JSON.parse(original));
     if(!evidence.restored)cleanupError='CLEANUP_FAIL: actual модель не восстановлена';
    }
   }catch(error){cleanupError=String(error);}
   try{
    if(cleanupError){cleanupBroken=true;evidence.cleanupError=String(cleanupError);await writeFile(cleanupMarker,String(cleanupError));}
    expect.soft(cleanupError,'CLEANUP_FAIL: полное восстановление исходной модели обязательно').toBeUndefined();
    await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));
   }finally{
    try{if(bound)await cdp.evaluate(`delete window.__msLayoutEditor`);await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-layout'});}finally{await cdp.close();}
   }
  }
 });
});
async function bindActualFacade(cdp:CdpClient){
 const prototype=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-layout'});
 if(!prototype.result.objectId)throw Error('TEST_PRECONDITION: actual SliderChartEditor prototype отсутствует');
 const objects=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId,objectGroup:'ms-layout'});
 const binding=await cdp.call<{result:{value?:number};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`function(){if(this.length!==1)throw Error('TEST_PRECONDITION: expected one actual MS facade');if(window.__msLayoutEditor)throw Error('TEST_PRECONDITION: occupied integration binding');window.__msLayoutEditor=this[0];return this.length;}`,returnByValue:true});
 if(binding.exceptionDetails||binding.result.value!==1)throw Error('TEST_PRECONDITION: unique actual facade binding не подтверждён');
}
function canonical(p:string){return path.win32.normalize(p).toLowerCase();}
function stable(v:unknown):string{return JSON.stringify(sort(v));}
function sort(v:unknown):unknown{if(Array.isArray(v))return v.map(sort);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort((v as Record<string,unknown>)[k])]));return v;}
async function poll(fn:()=>Promise<unknown>,name:string){const until=Date.now()+10000;while(Date.now()<until){if(await fn())return;await new Promise(r=>setTimeout(r,150));}throw Error('TEST_PRECONDITION: timeout '+name);}
async function shot(cdp:CdpClient,out:string,stage:string){const image=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,stage+'.png'),Buffer.from(image.data,'base64'));}

async function measure(s:{cdp:CdpClient},withDom:boolean):Promise<Metrics>{return s.cdp.evaluate(`(()=>{${ctx}const canvas=chart.canvas,r=canvas.getBoundingClientRect(),scale=r.height/canvas.height,image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),bands=[];let start=-1;for(let y=0;y<canvas.height;y++){let count=0;for(let x=0;x<canvas.width;x++){const p=(y*canvas.width+x)*4;if(image.data[p]>180&&image.data[p+1]<100&&image.data[p+2]>180&&image.data[p+3]>150)count++;}if(count>=3&&start<0)start=y;if((count<3||y===canvas.height-1)&&start>=0){const end=count<3?y-1:y;bands.push({start:start*scale,end:(end+1)*scale,center:(start+end+1)/2*scale});start=-1;}}const result={canvas:{rows:bands,scale,dpr:win.devicePixelRatio,bitmap:{width:canvas.width,height:canvas.height},css:{width:r.width,height:r.height},label:chart.$datalabels._labels.find(l=>l.getContext().dataIndex===0&&l.getContext().datasetIndex===0)?.getModel()?.lines}};if(${withDom}){const input=doc.querySelector('.label_input[contenteditable]'),walker=doc.createTreeWalker(input,win.NodeFilter.SHOW_TEXT),rows=[];let node;while(node=walker.nextNode())for(let i=0;i<node.textContent.length;i++){const char=node.textContent[i];if(char==='\\n')continue;const range=doc.createRange();range.setStart(node,i);range.setEnd(node,i+1);const b=range.getBoundingClientRect(),center=b.top+b.height/2,size=parseFloat(win.getComputedStyle(node.parentElement).fontSize);let row=rows.find(x=>Math.abs(x.center-center)<1);if(!row){row={center,text:'',sizes:[]};rows.push(row);}row.text+=char;row.sizes.push(size);}rows.sort((a,b)=>a.center-b.center);const b=input.getBoundingClientRect();result.dom={rows,html:input.outerHTML,box:{x:b.x,y:b.y,width:b.width,height:b.height},scrollWidth:input.scrollWidth,clientWidth:input.clientWidth};}return result;})()`);}
