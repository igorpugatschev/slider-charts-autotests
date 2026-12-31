import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {access,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

type Fixture={id:string;file:string;sha256:string;sheet:string;range:string;kind:string;expected:(number|string)[];format:string;date1904:boolean};
type Cell={v?:unknown;m?:string;f?:string;bg?:string;ct?:{fa?:string}}|null;
const ids=['cf-priority-boundaries','cf-no-match-reset','cf-not-equal','cf-not-between-low','cf-not-between-high','sum-expression','unsupported-cached','general-numeric','date-1900','time-1900','date-1904','time-1904'];
const ctx=`const e=window.__msFileEditor,c=e.chartEditor.getChartController(),d=c.currentChartData;`;
// LS хранит скрытые editor/buttons в DOM: проверяем видимость каждого ancestor.
const vis=`const visible=el=>{if(!el||!el.isConnected||!el.getBoundingClientRect().width||!el.getBoundingClientRect().height)return false;for(let n=el;n;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||n.hidden)return false;}return true;};const shown=selector=>Array.from(document.querySelectorAll(selector)).find(visible);`;
let cleanupBroken=false;
test.describe('MS Office / независимый closed XLSX preview и placement',()=>{
 test.describe.configure({mode:'default',retries:0});
 for(const id of ids)test(id,async()=>{
  test.skip(process.env.MS_OFFICE_FILE_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Требуется opt-in и собственная disposable MS сессия');
  test.skip(cleanupBroken,'Cleanup предыдущего случая не подтверждён');
  test.skip(Boolean(process.env.MS_OFFICE_FILE_CASE)&&process.env.MS_OFFICE_FILE_CASE!==id,'Выбран другой отдельный fixture');
  test.setTimeout(120000);
  const owned=required('MS_OFFICE_OWNED_MODEL_SHA256').toLowerCase(),installed=required('MS_OFFICE_INSTALLED_EDITOR_PATH'),manifestPath=required('MS_OFFICE_FILE_MANIFEST');
  if(!/^[a-f0-9]{64}$/.test(owned)||!path.win32.isAbsolute(manifestPath))throw Error('TEST_PRECONDITION: SHA256/абсолютный manifest обязательны');
  const manifest=JSON.parse(await readFile(manifestPath,'utf8')) as {cases:Fixture[]};
  const matches=manifest.cases.filter(f=>f.id===id);if(matches.length!==1)throw Error('TEST_PRECONDITION: fixture id не уникален');
  const f=matches[0]!;
  if(hash(await readFile(f.file))!==f.sha256||f.sheet!=='Данные'||f.range!=='A1:D2'||f.expected.length!==3)throw Error('TEST_PRECONDITION: fixture manifest/hash/shape mismatch');
  const cleanupMarker=path.join(test.info().project.outputDir,`ms-file-${owned}.cleanup-failed`);
  try{await access(cleanupMarker);test.skip(true,'Сохранён CleanupFAIL; нужна проверка оператором');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  const endpoint=new URL(required('MS_OFFICE_CDP_ENDPOINT'));
  if(endpoint.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname)||endpoint.username||endpoint.password||endpoint.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP CDP');
  if(!path.win32.isAbsolute(installed)||!/ChartEditorWeb[\\/]editor\.html$/i.test(installed))throw Error('TEST_PRECONDITION: нужен exactinstalled MSeditor');
  const targets=await(await fetch(new URL('json/list',endpoint),{signal:AbortSignal.timeout(10000)})).json() as {id:string;url:string;webSocketDebuggerUrl:string}[];
  const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));if(editors.length!==1)throw Error('TEST_PRECONDITION: нужен единственный actual editor');const target=editors[0]!;
  if(!target.url.startsWith('file:')||canon(fileURLToPath(target.url))!==canon(installed))throw Error('TEST_PRECONDITION: exactinstalledtarget mismatch');
  const out=test.info().outputPath('ms-file-'+id);await mkdir(out,{recursive:true});
  const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000);
  const startedAt=new Date();const exceptions=cdp.captureEvents('Runtime.exceptionThrown',300),consoleEvents=cdp.captureEvents('Runtime.consoleAPICalled',300);
  let nativeErrors:Record<string,unknown>[]=[];
  const assertHealthy=async(stage:string)=>{nativeErrors=await readNativeErrors(startedAt);const js=exceptions.events.filter(event=>Number(event.timestamp??0)>=startedAt.getTime()),consoleErrors=consoleEvents.events.filter(event=>event.type==='error'&&Number(event.timestamp??0)>=startedAt.getTime());if(nativeErrors.length||js.length||consoleErrors.length||exceptions.dropped||consoleEvents.dropped)throw Error('INCONCLUSIVE_NATIVE_ERROR: '+stage+'; новая runtime/native ошибка, требуется исследование');};
  const evidence:Record<string,unknown>={layer:'MS deployed integration; не native picker/Save/restart',fixture:f,target:target.id,url:target.url,warning:'Новый warning следующей сборки этим old-payload suite не проверяется',status:'NOT_RUN'};
  let original:string|undefined,bound=false,touched=false,rasterDomainChanged=false;
  try{
   await cdp.call('Runtime.enable',{});await readNativeErrors(startedAt);await bind(cdp);bound=true;
   await assertHealthy('до изменения own session');
   const initial=await cdp.evaluate<{model:string;type:string;links:number;deps:number;restore:string;sheetReset:boolean;busy:boolean;warningApi:string;sheet:Cell[][]}>(`(()=>{${ctx}${vis}return{model:e.getSerializedData(),type:d.chartType,links:e.getDataLinks().length,deps:e.getDependencies().length,restore:typeof d.restore,sheetReset:typeof e.chartEditor.afterInit==='function'&&typeof e.chartEditor.chartSpreadsheet?.updateRanges==='function',busy:!!shown('#btBreakExternalRangeSelection,#btApplyRangeMerge,.label_input[contenteditable],dialog[open],.dialog_window,[role=dialog]'),warningApi:typeof luckysheet.isFormulaSupportedForImport,sheet:d.spreadsheetAdapter.getSpreadsheetData()};})()`);
   if(initial.type!=='bar'||initial.links||initial.deps||initial.restore!=='function'||!initial.sheetReset||initial.busy||hash(initial.model)!==owned)throw Error('TEST_PRECONDITION: нужен собственный unlinked bar с точным modelSHA, без активных модальных окон');
   if(initial.warningApi!=='undefined')throw Error('TEST_PRECONDITION: новый warning payload требует отдельной квалификации UX; этот suite предназначен для старого пакета14.10');
   if(JSON.parse(initial.model).locale!=='ru-RU')throw Error('TEST_PRECONDITION: suite literal formula/display oracle рассчитан на ru-RU');
   original=initial.model;await writeFile(path.join(out,'original-model.json'),original);
   const open=async()=>{
    await settleSpreadsheet(cdp,'перед preview');await assertHealthy('перед preview');
    touched=true;await cdp.evaluate(`void SliderChartEditor.registry.getEditorController().openXLSXSpreadsheetPreview({path:${JSON.stringify(f.file)},isAbsolutePath:true})`);
    await poll(()=>cdp.evaluate(`(()=>{${vis}return !!shown('#btBreakExternalRangeSelection')&&luckysheet.getAllSheets().some(s=>s.name===${JSON.stringify(f.sheet)});})()`),'preview sheet');
    await cdp.evaluate(`luckysheet.setSheetActive(luckysheet.getAllSheets().findIndex(s=>s.name===${JSON.stringify(f.sheet)}))`);
    await poll(()=>cdp.evaluate(`luckysheet.getSheet().name===${JSON.stringify(f.sheet)}&&luckysheet.getSheetData()?.[1]?.[3]?.v!==undefined`),'данные active sheet');
    await settleSpreadsheet(cdp,'preview после загрузки');await assertHealthy('после preview');
   };
   await open();
   const preview=await cdp.evaluate<{cells:Cell[][];colors:Record<string,{cellColor?:string}>;rules:unknown}>(`({cells:luckysheet.getSheetData(),colors:luckysheet.getConditionFormatCells(),rules:luckysheet.getSheet().luckysheet_conditionformat_save})`);evidence.preview=preview;
   assertCells(preview.cells,f,'preview');
   if(f.kind.startsWith('not')||['priority','reset'].includes(f.kind))for(let i=0;i<3;i++)expect(color(preview.colors['1_'+(i+1)]?.cellColor??preview.cells[1]?.[i+1]?.bg)).toBe(f.expected[i]);
   await shot(cdp,out,'preview');
   await settleSpreadsheet(cdp,'до preview Cancel');await assertHealthy('до preview Cancel');await click(cdp,'#btBreakExternalRangeSelection');await poll(()=>cdp.evaluate(`(()=>{${vis}return !shown('#btBreakExternalRangeSelection');})()`),'preview Cancel');
   await settleSpreadsheet(cdp,'после preview Cancel');await assertHealthy('после preview Cancel');
   expect(await cdp.evaluate(`__msFileEditor.getSerializedData()`),'Cancel preview без изменений').toBe(original);evidence.previewCancelUnchanged=true;
   // Второй независимый переход Cancel уже в placement.
   await open();await select(cdp);await settleSpreadsheet(cdp,'до placement Cancel');await assertHealthy('до placement Cancel');await click(cdp,'#btBreakRangeMerge');await poll(()=>cdp.evaluate(`(()=>{${vis}return !shown('#btApplyRangeMerge');})()`),'placement Cancel');
   await settleSpreadsheet(cdp,'после placement Cancel');await assertHealthy('после placement Cancel');
   expect(await cdp.evaluate(`__msFileEditor.getSerializedData()`),'Cancel placement без изменений').toBe(original);evidence.placementCancelUnchanged=true;
   await open();await select(cdp);evidence.placement=await cdp.evaluate(`({cells:luckysheet.getSheetData(),rules:luckysheet.getSheet().luckysheet_conditionformat_save})`);await shot(cdp,out,'placement');
   await settleSpreadsheet(cdp,'до placement Save');await assertHealthy('до placement Save');await click(cdp,'#btApplyRangeMerge');await poll(()=>cdp.evaluate(`(()=>{${vis}return !shown('#btApplyRangeMerge');})()`),'placement apply');
   await settleSpreadsheet(cdp,'после placement Save');await assertHealthy('после placement Save');
   const applied=await cdp.evaluate<{sheet:Cell[][];links:{path:string;sheet:string;range:string}[];values:unknown;contexts:unknown}>(`(()=>{${ctx}return{sheet:d.spreadsheetAdapter.getSpreadsheetData(),links:e.getDataLinks(),values:d.datasets.map(x=>x.values),contexts:d.contexts};})()`);evidence.applied=applied;
   expect(applied.links).toHaveLength(1);expect(applied.links[0]).toMatchObject({path:f.file,sheet:f.sheet,range:f.range});assertCells(applied.sheet,f,'applied');
   // Импорт A1:D2 не должен уничтожать прежние соседние клетки E.. вне диапазона.
   expect(applied.sheet[1]?.slice(4).map(cellValue)).toEqual(initial.sheet[1]?.slice(4).map(cellValue));evidence.neighborsPreserved=true;
   if(f.kind==='sum')expect(applied.sheet[1]?.[3]?.f).toBe('=СУММ(B2:C2)');
   if(['priority','reset','notEqual','notBetween'].includes(f.kind)){
    // Public actual setter включает file fill для ряда; не подмена renderer/CF evaluator.
    rasterDomainChanged=true;
    await cdp.evaluate(`(async()=>{${ctx}c.setDatasetOption({datasetIndex:0},'color',{type:'solid',colors:[{value:'#808080',alpha:100,fromTable:true}]},false);const hidden={...(c.getDataContext('hiddenColsNRows')??{}),hiddenRows:d.datasets.map((_,i)=>i+1).slice(1),hiddenCols:d.dataLabels.map((_,i)=>i+1).slice(3),hiddenRows2:[],hiddenCols2:[]};c.setDataContext('hiddenColsNRows',hidden);c.editScale('y',{mode:'set',prop:'min',value:0},false);c.editScale('y',{mode:'set',prop:'max',value:8},false);await c.update();})()`);
    evidence.renderDomain={axis:'y',min:0,max:8,visibleDataset:0,visibleColumns:[0,1,2],purpose:'Actual hiddenColsNRows скрывает другие ряды и соседние категории только для raster; импорт/CF/значения и соседние E2.. не меняются'};
    await settleGeometry(cdp);
    evidence.geometry=await cdp.evaluate(`(()=>{${ctx}const chart=c.currentChart;return{canvas:{width:chart.canvas.width,height:chart.canvas.height,chartWidth:chart.width,chartHeight:chart.height},scales:Object.fromEntries(Object.entries(chart.scales).map(([k,v])=>[k,{min:v.min,max:v.max,top:v.top,bottom:v.bottom,left:v.left,right:v.right}])),hidden:c.getDataContext('hiddenColsNRows'),datasets:chart.data.datasets.map((ds,index)=>({index,origin:ds.origin,visible:chart.isDatasetVisible(index),elements:chart.getDatasetMeta(index).data.slice(0,3).map(el=>({x:el.x,y:el.y,base:el.base,width:el.width,height:el.height,horizontal:el.horizontal}))}))};})()`);await writeFile(path.join(out,'actual-geometry.json'),JSON.stringify(evidence.geometry,null,2));
    const fills=await cdp.evaluate(`(()=>{${ctx}const chart=c.currentChart,canvas=chart.canvas;const candidates=chart.data.datasets.map((dataset,index)=>({dataset,index})).filter(({dataset,index})=>dataset?.origin?.isSystem!==true&&dataset?.origin?.datasetIndex===0&&chart.isDatasetVisible(index)&&chart.getDatasetMeta(index)?.data?.length>=3);if(candidates.length!==1)throw Error('TEST_PRECONDITION: actual пользовательский series0 не уникален');const {dataset,index}=candidates[0],sx=canvas.width/chart.width,sy=canvas.height/chart.height;const samples=[0,1,2].map(i=>{const el=chart.getDatasetMeta(index).data[i];if(!el||el.horizontal)throw Error('TEST_PRECONDITION: нужен вертикальный actual bar');const left=el.x-el.width/2,right=el.x+el.width/2,top=Math.min(el.y,el.base),bottom=Math.max(el.y,el.base);if(![left,right,top,bottom,sx,sy].every(Number.isFinite)||right-left<4||bottom-top<4)throw Error('TEST_PRECONDITION: actual segment мал или geometry не finite');const histogram={};for(const fx of [.25,.375,.5,.625,.75])for(const fy of [.25,.375,.5,.625,.75]){const x=Math.round((left+(right-left)*fx)*sx),y=Math.round((top+(bottom-top)*fy)*sy);if(x<0||y<0||x>=canvas.width||y>=canvas.height)throw Error('TEST_PRECONDITION: raster sample вне canvas');const p=canvas.getContext('2d').getImageData(x,y,1,1).data,key='#'+[...p].slice(0,3).map(x=>x.toString(16).padStart(2,'0')).join('');histogram[key]=(histogram[key]??0)+1;}const sorted=Object.entries(histogram).sort((a,b)=>Number(b[1])-Number(a[1]));return{pointIndex:i,geometry:{left,right,top,bottom},histogram,dominant:sorted[0][0],fraction:Number(sorted[0][1])/25};});return{stored:d.contexts.colorCells?.colors?.[0]?.slice(0,3),datasetIndex:index,origin:dataset.origin,samples};})()` ) as {stored:string[];datasetIndex:number;origin:unknown;samples:{dominant:string;fraction:number}[]};evidence.fills=fills;
    await shot(cdp,out,'cf-raster');
    if(fills.samples.some(s=>s.fraction<.6))throw Error('TEST_PRECONDITION: нет устойчивого dominant fill; проверить label/layout/animation на screenshot');
    expect(fills.stored.map(color)).toEqual(f.expected);expect(fills.samples.map(s=>color(s.dominant))).toEqual(f.expected);
   }
   await shot(cdp,out,'applied');evidence.status='PASS';
  }catch(error){evidence.status=String(error).includes('INCONCLUSIVE_NATIVE_ERROR')?'INCONCLUSIVE_NATIVE_ERROR':String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'FAIL';evidence.error=String(error);throw error;}
  finally{
   let cleanupError:unknown;
   try{if(touched&&original){
    await settleSpreadsheet(cdp,'до cleanup/remount');
    await cdp.evaluate(`(()=>{${vis}const a=shown('#btBreakExternalRangeSelection'),b=shown('#btBreakRangeMerge');(a??b)?.click();})()`);await stableDelay();
    // Model-only restore недостаточен: facade serializer синхронизирует live LS CF.
    // Реальные public controller методы пересоздают spreadsheet из restored context.
    await cdp.evaluate(`(async()=>{${ctx}d.restore(JSON.parse(${JSON.stringify(original)}),true);e.chartEditor.chartSpreadsheet.updateRanges();e.chartEditor.afterInit();${rasterDomainChanged?`const saved=JSON.parse(${JSON.stringify(original)}).chartOptions?.scales?.y??{};if(c.currentChart.options.scales?.y){c.currentChart.options.scales.y.min=saved.min;c.currentChart.options.scales.y.max=saved.max;}`:''}await c.update();})()`);
    await settleSpreadsheet(cdp,'после cleanup/remount');
    await poll(()=>cdp.evaluate(`(()=>{${vis}return !shown('#btBreakExternalRangeSelection,#btApplyRangeMerge')&&typeof luckysheet.getSheetData==='function'&&luckysheet.getAllSheets().length>0;})()`),'restored chart spreadsheet');
    const after=await cdp.evaluate<string>(`__msFileEditor.getSerializedData()`);await writeFile(path.join(out,'after-cleanup-model.json'),after);
    const differences=diff(JSON.parse(original),JSON.parse(after));await writeFile(path.join(out,'cleanup-diff.json'),JSON.stringify(differences,null,2));evidence.cleanupDifferences=differences;evidence.restored=differences.length===0;if(!evidence.restored)cleanupError='CLEANUP_FAIL: модель не восстановлена; см. cleanup-diff.json';
   }}catch(error){cleanupError=String(error);}
   try{
    try{await assertHealthy('финальная проверка native session');}catch(error){evidence.status='INCONCLUSIVE_NATIVE_ERROR';evidence.nativeError=String(error);cleanupBroken=true;await writeFile(cleanupMarker,String(error));}
    evidence.runtimeExceptions={events:exceptions.events,dropped:exceptions.dropped};evidence.consoleErrors=consoleEvents.events.filter(event=>event.type==='error'&&Number(event.timestamp??0)>=startedAt.getTime());evidence.nativeErrors=nativeErrors;expect.soft(evidence.nativeError,'INCONCLUSIVE_NATIVE_ERROR: native/JS health обязательно подтверждается отдельно от equality').toBeUndefined();
    if(cleanupError){cleanupBroken=true;evidence.cleanupError=cleanupError;await writeFile(cleanupMarker,String(cleanupError));}expect.soft(cleanupError,'Обязательное восстановление собственного baseline').toBeUndefined();await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));}
   finally{try{if(bound)await cdp.evaluate('delete window.__msFileEditor');await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-file-integration'});}finally{exceptions.stop();consoleEvents.stop();await cdp.close();}}
  }
 });
});
function assertCells(cells:Cell[][],f:Fixture,stage:string){
 for(let i=0;i<3;i++){const cell=cells[1]?.[i+1];if(['priority','reset','notEqual','notBetween'].includes(f.kind))continue;
  if(f.kind==='date'||f.kind==='time')expect(cell?.m,stage+' calendar/time display').toBe(f.expected[i]);else expect(cell?.v,stage+' numeric value').toBe(f.expected[i]);
 }
 if(f.kind==='sum')expect(cells[1]?.[3]?.f,stage+' expression ru-RU').toBe(stage==='preview'?'=SUM(B2:C2)':'=СУММ(B2:C2)');
 if(stage==='preview'&&f.kind==='unknown')expect(cells[1]?.[1]?.f).toBe('=UNKNOWN_FUNCTION(1)');
}
async function bind(cdp:CdpClient){const p=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-file-integration'});if(!p.result.objectId)throw Error('TEST_PRECONDITION: actual facade prototype отсутствует');const o=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:p.result.objectId,objectGroup:'ms-file-integration'});const b=await cdp.call<{result:{value?:number};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:o.objects.objectId,functionDeclaration:`function(){if(this.length!==1||window.__msFileEditor)throw Error('actual facade/binding не уникален');window.__msFileEditor=this[0];return this.length;}`,returnByValue:true});if(b.exceptionDetails||b.result.value!==1)throw Error('TEST_PRECONDITION: binding actual facade не подтверждён');}
async function select(cdp:CdpClient){await cdp.evaluate(`luckysheet.setRangeShow({row:[0,1],column:[0,3]})`);await click(cdp,'#btApplyExternalRangeSelection');await poll(()=>cdp.evaluate(`(()=>{${vis}return !!shown('#btApplyRangeMerge')&&luckysheet.getSheetData()?.[1]?.[3]?.v!==undefined;})()`),'placement');await stableDelay();}
async function click(cdp:CdpClient,selector:string){await cdp.evaluate(`(()=>{${vis}const b=shown(${JSON.stringify(selector)});if(!b||b.disabled)throw Error('TEST_PRECONDITION: actual button недоступна');b.click();})()`);}
async function poll(fn:()=>Promise<unknown>,name:string){const until=Date.now()+15000;while(Date.now()<until){if(await fn())return;await new Promise(r=>setTimeout(r,150));}throw Error('TEST_PRECONDITION: timeout '+name);}
async function stableDelay(){await new Promise(r=>setTimeout(r,600));}
async function shot(cdp:CdpClient,out:string,id:string){const p=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,id+'.png'),Buffer.from(p.data,'base64'));}
function cellValue(c:Cell){return c?.v??null;}
function required(name:string){const value=process.env[name];if(!value)throw Error('TEST_PRECONDITION: отсутствует '+name);return value;}
function hash(v:string|Buffer){return createHash('sha256').update(v).digest('hex');}
function canon(v:string){return path.win32.normalize(v).toLowerCase();}
function color(v:unknown){return typeof v==='string'?v.toLowerCase():v;}
function stable(v:unknown):string{return JSON.stringify(sort(v));}
function sort(v:unknown):unknown{if(Array.isArray(v))return v.map(sort);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort((v as Record<string,unknown>)[k])]));return v;}

async function settleGeometry(cdp:CdpClient){let previous='',since=Date.now();await poll(async()=>{const geometry=await cdp.evaluate(`(()=>{${ctx}const chart=c.currentChart;return chart.data.datasets.map((dataset,index)=>({dataset,index})).filter(({dataset,index})=>dataset?.origin?.isSystem!==true&&dataset?.origin?.datasetIndex===0&&chart.isDatasetVisible(index)).map(({index})=>chart.getDatasetMeta(index).data.slice(0,3).map(el=>({x:el.x,y:el.y,base:el.base,width:el.width})));})()`);const current=JSON.stringify(geometry);if(current!==previous){previous=current;since=Date.now();}return Date.now()-since>=750;},'устойчивая actual bar geometry');}
function diff(a:unknown,b:unknown,p=''):Record<string,unknown>[]{if(stable(a)===stable(b))return[];if(Array.isArray(a)&&Array.isArray(b)){if(a.length!==b.length)return[{path:p,before:a,after:b}];return a.flatMap((v,i)=>diff(v,b[i],p+'/'+i));}if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){const x=a as Record<string,unknown>,y=b as Record<string,unknown>;return [...new Set([...Object.keys(x),...Object.keys(y)])].flatMap(k=>Object.hasOwn(x,k)&&Object.hasOwn(y,k)?diff(x[k],y[k],p+'/'+k):[{path:p+'/'+k,before:Object.hasOwn(x,k)?x[k]:'<ABSENT>',after:Object.hasOwn(y,k)?y[k]:'<ABSENT>'}]);}return[{path:p,before:a,after:b}];}

async function settleSpreadsheet(cdp:CdpClient,stage:string){let previous='',since=Date.now();await poll(async()=>{
 const state=await cdp.evaluate<{signature:string;valid:boolean}>(`(async()=>{for(let i=0;i<3;i++)await new Promise(r=>setTimeout(r,0));const sheets=luckysheet.getAllSheets(),flow=luckysheet.flowdata?.()??luckysheet.getSheetData?.(),active=luckysheet.getSheet?.();return{valid:Array.isArray(flow)&&flow.length>0&&flow.every(row=>Array.isArray(row)),signature:JSON.stringify({active:active?.index,sheets:sheets.map(s=>({index:s.index,rows:s.data?.length,widths:s.data?.map(r=>r?.length),cf:s.luckysheet_conditionformat_save})),flowRows:flow?.length,flowWidths:flow?.map(r=>r?.length)})};})()`);
 if(!state.valid||state.signature!==previous){previous=state.signature;since=Date.now();}return state.valid&&Date.now()-since>=1000;},'LS стабильность: '+stage);}
const runFile=promisify(execFile);
async function readNativeErrors(since:Date):Promise<Record<string,unknown>[]>{
 const stamp=since.toISOString();
 const command=`[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$ErrorActionPreference='Stop';$items=@();try{$items=@(Get-WinEvent -FilterHashtable @{LogName='Application';ProviderName='Slider_AI';StartTime=[datetime]::Parse('${stamp}').ToLocalTime()} -ErrorAction Stop | Where-Object { (($_.Properties | ForEach-Object { [string]$_.Value }) -join ' ') -match 'Ошибка в редакторе диаграмм' } | ForEach-Object { @{recordId=$_.RecordId;timeUtc=$_.TimeCreated.ToUniversalTime().ToString('o');values=@($_.Properties | ForEach-Object { [string]$_.Value })} })}catch{if($_.FullyQualifiedErrorId -notmatch 'NoMatchingEventsFound'){throw}};ConvertTo-Json -InputObject $items -Depth 5 -Compress`;
 try{const result=await runFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:1024*1024});const parsed=JSON.parse(result.stdout.trim()||'[]') as Record<string,unknown>[];if(!Array.isArray(parsed))throw Error('неверный формат EventLog');return parsed;}catch(error){throw Error('TEST_PRECONDITION: read-only Application/Slider_AI недоступен: '+String(error),{cause:error});}
}
