import {createHash} from 'node:crypto';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

// INTEGRATION: actual public create/applyChartStyleSnapshot.
// Only generic CDP transport reused; no R7 host, bridge mock, native Save or launch.
const ctx=`const e=window.__msCopyEditor;if(!e?.chartEditor?.getChartController)throw Error('TEST_PRECONDITION: actual facade absent');const c=e.chartEditor.getChartController(),data=c.currentChartData;`;
let cleanupBroken=false;

test('MS copy style: actual public snapshot API integration',async()=>{
 test.skip(process.env.MS_OFFICE_COPY_STYLE_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Нужна собственная isolated Table и явный opt-in');
 test.skip(cleanupBroken,'Предыдущая очистка не подтверждена');test.setTimeout(120000);
 const endpoint=process.env.MS_OFFICE_CDP_ENDPOINT,expectedPath=process.env.MS_OFFICE_INSTALLED_EDITOR_PATH,ownedHash=process.env.MS_OFFICE_OWNED_MODEL_SHA256?.toLowerCase();
 if(!endpoint||!expectedPath||!ownedHash||!/^[a-f0-9]{64}$/.test(ownedHash))throw Error('TEST_PRECONDITION: endpoint, exact installed editor path и owned model SHA256 обязательны');
 const url=new URL(endpoint);
 if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP endpoint');
 if(!path.win32.isAbsolute(expectedPath)||!/ChartEditorWeb[\\/]editor\.html$/i.test(expectedPath))throw Error('TEST_PRECONDITION: installed editor path');
 const cleanupMarker=path.join(test.info().project.outputDir,`ms-copy-style-${ownedHash}.cleanup-failed`);
 try{await access(cleanupMarker);test.skip(true,'CLEANUP_FAIL marker требует проверки оператором');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 const targets=await(await fetch(new URL('json/list',url),{signal:AbortSignal.timeout(10000)})).json() as {url:string;webSocketDebuggerUrl:string;id:string}[];
 const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));
 if(editors.length!==1)throw Error('TEST_PRECONDITION: нужен ровно один actual editor target');
 const target=editors[0]!;
 if(!target.url.startsWith('file:')||canonical(fileURLToPath(target.url))!==canonical(expectedPath))throw Error('TEST_PRECONDITION: target path mismatch');
 const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000),out=test.info().outputPath('ms-copy-style');await mkdir(out,{recursive:true});
 const evidence:Record<string,unknown>={scope:'INTEGRATION actual public snapshot transform; не native ribbon/E2E',target:target.id,url:target.url,ownedHash,status:'NOT_RUN',basis:'28180 recipient invariants and literal style'};
 let original:string|undefined,mutated=false,bound=false;
 try{
  await bindActualFacade(cdp);bound=true;
  const ready=await cdp.evaluate<{model:string;chartType:string;links:number;dependencies:number;restore:string;api:boolean;busy:number}>(`(()=>{${ctx}const visible=n=>{const r=n.getBoundingClientRect();if(!r.width||!r.height||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight)return false;for(let p=n;p;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;}return true;};return{model:e.getSerializedData(),chartType:data.chartType,links:e.getDataLinks().length,dependencies:e.getDependencies().length,restore:typeof data.restore,api:['createDataController','createChartStyleSnapshot','applyChartStyleSnapshot'].every(k=>typeof SliderChartEditor[k]==='function'),busy:[...document.querySelectorAll('[contenteditable="true"],.label_input[contenteditable],dialog[open],#btApplyRangeMerge,#btBreakExternalRangeSelection')].filter(visible).length};})()`);
  evidence.ready=ready;
  if(!ready.api)throw Error('TESTABILITY_GAP: installed actual public style APIs отсутствуют');
  if(!['bar','line'].includes(ready.chartType)||ready.links||ready.dependencies||ready.restore!=='function'||ready.busy)throw Error('TEST_PRECONDITION: own unlinked actual bar/line with restore and no active edit required');
  if(createHash('sha256').update(ready.model).digest('hex')!==ownedHash)throw Error('TEST_PRECONDITION: own model hash mismatch');
  original=ready.model;await writeFile(path.join(out,'original-model.json'),original);
  mutated=true;
  await cdp.evaluate(`(()=>{${ctx}const raw=JSON.parse(e.getSerializedData());raw.dataLabels=['Target A','Target B','Target C'];raw.datasets=raw.datasets.slice(0,1);raw.datasets[0].values=[7,-9,0];raw.datasets[0].label='Target series';data.restore(raw,true);c.update();})()`);await settle(cdp);
  const baseline=JSON.parse(await cdp.evaluate<string>(`__msCopyEditor.getSerializedData()`));evidence.baseline=baseline;
  const invariant=semantic(baseline),cases=[];
  for(const crossType of [false,true]){
   const result=await cdp.evaluate<{sourceValues:unknown;sourceLabels:unknown;sourceType:string;applied:boolean;model:string;renderer:{canvas:boolean;datasets:number};snapshot:unknown}>(`(async()=>{${ctx}const raw=JSON.parse(${JSON.stringify(JSON.stringify(baseline))});raw.chartType=${crossType}? (data.chartType==='bar'?'line':'bar'):data.chartType;raw.dataLabels=['Source X','Source Y'];raw.datasets[0].values=[101,202];raw.datasets[0].label='Source series';raw.datasets[0].colors=[{type:'solid',colors:[{value:'#1234ab',alpha:100}]},{type:'solid',colors:[{value:'#ed7d31',alpha:100}]}];raw.datasets[0].options={...raw.datasets[0].options,borderWidth:7};raw.contexts.style={...raw.contexts.style,useGradient:false,useSmooth:false};raw.chartOptions.scales={x:{display:false},y:{display:true}};const source=SliderChartEditor.createDataController(JSON.stringify(raw));if(!source||source.chartType!==raw.chartType)throw Error('TEST_PRECONDITION: actual source factory unavailable');const snapshot=SliderChartEditor.createChartStyleSnapshot(source);if(!snapshot)throw Error('TESTABILITY_GAP: actual snapshot unsupported');const applied=SliderChartEditor.applyChartStyleSnapshot(data,snapshot);if(typeof applied!=='boolean')throw Error('TESTABILITY_GAP: actual apply signature differs');await c.update();return{sourceValues:source.datasets[0].values,sourceLabels:source.dataLabels,sourceType:source.chartType,applied,model:e.getSerializedData(),renderer:{canvas:!!c.currentChart?.canvas,datasets:c.currentChart?.data?.datasets?.length??0},snapshot};})()`);
   await settle(cdp);const after=JSON.parse(await cdp.evaluate<string>(`__msCopyEditor.getSerializedData()`));cases.push({crossType,...result,after});
   expect.soft(result.applied).toBe(true);expect.soft(result.sourceValues).toEqual([101,202]);expect.soft(semantic(after),'Recipient data/type/structure/formulas/links retained').toEqual(invariant);
   expect.soft(after.datasets[0].colors.map((f:{colors:{value:string}[]})=>f.colors[0]?.value)).toEqual(['#1234ab','#ed7d31','#ed7d31']);expect.soft(after.datasets[0].options.borderWidth).toBe(7);expect.soft(after.contexts.style.useGradient).toBe(false);expect.soft(after.contexts.style.useSmooth).toBe(false);
   if(!crossType){expect.soft(after.chartOptions.scales.x.display).toBe(false);expect.soft(after.chartOptions.scales.y.display).toBe(true);}
   expect.soft(result.renderer.canvas).toBe(true);expect.soft(result.renderer.datasets).toBeGreaterThan(0);
   // Same original source snapshot, not a new snapshot generated from the recipient.
   const repeated=await cdp.evaluate<{applied:boolean;model:string}>(`(async()=>{${ctx}const snapshot=${JSON.stringify(result.snapshot)};const applied=SliderChartEditor.applyChartStyleSnapshot(data,snapshot);await c.update();return{applied,model:e.getSerializedData()};})()`);
   await settle(cdp);const repeatedModel=JSON.parse(repeated.model);
   const repeatEvidence={crossType,applied:repeated.applied,semanticEqual:stable(semantic(repeatedModel))===stable(semantic(after)),testedStyleEqual:stable(testedStyle(repeatedModel))===stable(testedStyle(after)),fullModelEqual:stable(repeatedModel)===stable(after),delta:delta(after,repeatedModel)};
   await writeFile(path.join(out,`repeat-${crossType?'cross':'same'}-before.json`),JSON.stringify(after,null,2));await writeFile(path.join(out,`repeat-${crossType?'cross':'same'}-after.json`),JSON.stringify(repeatedModel,null,2));
   Object.assign(cases[cases.length-1]!,{repeat:repeatEvidence});
   expect.soft(repeated.applied,'Repeat actual API accepted same source snapshot').toBe(true);
   expect.soft(repeatEvidence.semanticEqual,'Repeat retained recipient semantic data; exact delta in evidence').toBe(true);
   expect.soft(repeatEvidence.testedStyleEqual,'Repeat retained tested visible style; exact delta in evidence').toBe(true);
   // Optional/internal normalization delta is characterization, not normative whole-model equality.

  }
  evidence.cases=cases;
  // Unsupported DTO compatibility guards, not an invented supported chart renderer.
  const negative=await cdp.evaluate<{created:boolean;applied:boolean;unchanged:boolean}>(`(()=>{const unsupported={chartType:'qa-unsupported',sentinel:[7,-9,0]},before=JSON.stringify(unsupported),snapshot=SliderChartEditor.createChartStyleSnapshot(unsupported),applied=SliderChartEditor.applyChartStyleSnapshot(unsupported,{});return{created:snapshot!==undefined,applied,unchanged:JSON.stringify(unsupported)===before};})()`);
  expect.soft(negative).toEqual({created:false,applied:false,unchanged:true});evidence.unsupportedGuard=negative;
  await shot(cdp,out,'copied-style');evidence.status=test.info().errors.length?'FAIL_COPY_STYLE':'PASS';
 }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':String(error).includes('TESTABILITY_GAP')?'TESTABILITY_GAP':'INCONCLUSIVE';evidence.error=String(error);throw error;}
 finally{
  let cleanupError:unknown;
  try{if(mutated&&original){await cdp.evaluate(`(()=>{${ctx}c.contextMenuController.close();data.restore(JSON.parse(${JSON.stringify(original)}),true);c.update();})()`);await settle(cdp);const after=await cdp.evaluate<string>(`__msCopyEditor.getSerializedData()`);evidence.restored=stable(JSON.parse(after))===stable(JSON.parse(original));if(!evidence.restored)cleanupError='CLEANUP_FAIL: actual recipient model not restored';}}catch(error){cleanupError=String(error);}
  try{if(cleanupError){cleanupBroken=true;evidence.cleanupError=String(cleanupError);await writeFile(cleanupMarker,String(cleanupError));}expect.soft(cleanupError,'CLEANUP_FAIL').toBeUndefined();await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));}finally{try{if(bound)await cdp.evaluate(`delete window.__msCopyEditor`);await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-copy-style'});}finally{await cdp.close();}}
 }
});
function semantic(m:Record<string,unknown>){const x=m as {chartType:unknown;id:unknown;dataLabels:unknown;datasets:{label:unknown;values:unknown;formulas?:unknown}[];dataLinks:unknown;contexts:{formulas?:unknown;linkedDataCells?:unknown;linkedLabelCells?:unknown}};return{chartType:x.chartType,id:x.id,dataLabels:x.dataLabels,datasets:x.datasets.map(d=>({label:d.label,values:d.values,formulas:d.formulas})),dataLinks:x.dataLinks,formulas:x.contexts.formulas,linkedDataCells:x.contexts.linkedDataCells,linkedLabelCells:x.contexts.linkedLabelCells};}
async function settle(cdp:CdpClient){await cdp.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`);}

async function bindActualFacade(cdp:CdpClient){
 const prototype=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-copy-style'});
 if(!prototype.result.objectId)throw Error('TEST_PRECONDITION: actual SliderChartEditor prototype отсутствует');
 const objects=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId,objectGroup:'ms-copy-style'});
 const binding=await cdp.call<{result:{value?:number};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`function(){if(this.length!==1)throw Error('TEST_PRECONDITION: expected one actual MS facade');if(window.__msCopyEditor)throw Error('TEST_PRECONDITION: occupied integration binding');window.__msCopyEditor=this[0];return this.length;}`,returnByValue:true});
 if(binding.exceptionDetails||binding.result.value!==1)throw Error('TEST_PRECONDITION: unique actual facade binding не подтверждён');
}
function canonical(p:string){return path.win32.normalize(p).toLowerCase();}
function stable(v:unknown):string{return JSON.stringify(sort(v));}
function sort(v:unknown):unknown{if(Array.isArray(v))return v.map(sort);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort((v as Record<string,unknown>)[k])]));return v;}
async function shot(cdp:CdpClient,out:string,stage:string){const image=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,stage+'.png'),Buffer.from(image.data,'base64'));}

function testedStyle(input:Record<string,unknown>){const m=input as {datasets:{colors:unknown;options:{borderWidth?:unknown}}[];contexts:{style?:{useGradient?:unknown;useSmooth?:unknown}};chartOptions:{scales?:{x?:{display?:unknown};y?:{display?:unknown}}}};return{colors:m.datasets.map(d=>d.colors),borders:m.datasets.map(d=>d.options.borderWidth),useGradient:m.contexts.style?.useGradient,useSmooth:m.contexts.style?.useSmooth,axesDisplay:{x:m.chartOptions.scales?.x?.display,y:m.chartOptions.scales?.y?.display}};}
function delta(before:unknown,after:unknown,pathValue='$',result:{path:string;before:unknown;after:unknown}[]=[]){if(stable(before)===stable(after))return result;if(before&&after&&typeof before==='object'&&typeof after==='object'){const a=before as Record<string,unknown>,b=after as Record<string,unknown>;for(const key of new Set([...Object.keys(a),...Object.keys(b)])){if(result.length>=40)break;delta(a[key],b[key],`${pathValue}.${key}`,result);}}else if(result.length<40)result.push({path:pathValue,before,after});return result;}
