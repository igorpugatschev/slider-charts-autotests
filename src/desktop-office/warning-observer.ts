import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {CdpClient} from '../r7/cdp/cdp-client.js';
import {isCfInstalledEditorTarget} from './ms-cf-artifact-verifier.js';

export const WARNING_CLICK_TARGET_READ=`function(selector,text){
 const visible=e=>{if(!e||!e.isConnected||!e.getBoundingClientRect().width||!e.getBoundingClientRect().height)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||n.hidden)return false;}return true;};
 const matches=[...document.querySelectorAll(selector)].filter(e=>visible(e)&&(text===undefined||e.textContent.trim()===text));
 if(matches.length!==1)return{ready:false,reason:'target not unique/visible',count:matches.length};
 const e=matches[0],r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
 return{ready:e.contains(hit),x,y,target:e.outerHTML.slice(0,1000),hit:hit?.outerHTML?.slice(0,1000)??null};
}`;

export const WARNING_SOURCE_SHEETS_READ=`function(expectedNames){
 const sheets=luckysheet.getAllSheets();
 const empty=value=>value===undefined||value===null||value==='';
 const placeholder=s=>s.name===''&&Array.isArray(s.data)&&s.data.every(row=>Array.isArray(row)&&row.every(cell=>cell==null||typeof cell==='object'&&empty(cell.v)&&empty(cell.m)&&empty(cell.f)))&&(!s.celldata||s.celldata.length===0);
 const sources=sheets.filter(s=>expectedNames.includes(s.name));
 const extra=sheets.filter(s=>!expectedNames.includes(s.name));
 const ready=sources.length===expectedNames.length&&expectedNames.every(name=>sources.filter(s=>s.name===name).length===1)&&sources.every(s=>Array.isArray(s.data)&&s.data.length>=2)&&extra.every(placeholder);
 return{ready,sheets:sheets.map(s=>({name:s.name,rows:s.data?.length,placeholder:placeholder(s)})),expectedNames};
}`;

export const WARNING_DIRECT_READ=`function(expectedId){
 if(this.length!==1)throw Error('EDITOR_NOT_UNIQUE');
 const data=this[0].chartEditor.getChartController().currentChartData;
 if(data.id!==expectedId)throw Error('WRONG_OWNED_CHART');
 const before=data.serialize();
 const visible=e=>{if(!e.isConnected||!e.getBoundingClientRect().width||!e.getBoundingClientRect().height)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||n.hidden)return false;}return true;};
 const dialogs=[...document.querySelectorAll('dialog.warning-window[open]')].filter(visible).map(e=>({
 title:e.querySelector('h2')?.textContent?.trim(),ariaLabel:e.getAttribute('aria-label'),
 paragraphs:[...e.querySelectorAll('.paragraphs p')].map(p=>p.textContent.trim()),
 buttons:[...e.querySelectorAll('button')].filter(visible).map(b=>({text:b.textContent.trim(),class:b.className})),
 rect:(()=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};})()
 }));
 const validate=window.luckysheet?.isFormulaSupportedForImport;
 const validator={type:typeof validate,supported:typeof validate==='function'?validate('=SUM(1,2)'):null,
 lookup:typeof validate==='function'?validate('=_xlfn.XLOOKUP(2,F2:F3,G2:G3)'):null};
 if(before!==data.serialize())throw Error('DIRECT_STATE_CHANGED');
 return{chartId:expectedId,model:JSON.parse(before),dialogs,validator,directUnchanged:true,
 scope:'MS read-only warning snapshot; native ACK/count lifecycle not proved'};
}`;

export type WarningObserverOptions={endpoint:string;editorFile:string;chartId:string;source:string;sourceSha256:string;output:string;guiSlotOwned:boolean};
export function validateWarningObserverOptions(o:WarningObserverOptions){
 const e=new URL(o.endpoint);
 if(e.protocol!=='http:'||!['127.0.0.1','localhost'].includes(e.hostname)||e.port!=='9335'||e.pathname!=='/'||e.search||e.hash||e.username||e.password)throw Error('TEST_PRECONDITION: local9335 only');
 if(o.guiSlotOwned!==true||!o.chartId?.trim()||!path.isAbsolute(o.output)||!o.output.endsWith('.json')||!path.isAbsolute(o.source)||!/^[a-f0-9]{64}$/i.test(o.sourceSha256))throw Error('TEST_PRECONDITION: ownership/source/output');
 return e;
}
type Protocol={call<T>(method:string,params?:Record<string,unknown>):Promise<T>;close():Promise<void>};
export type WarningObserverDeps={targets(e:URL):Promise<{id:string;type:string;url:string;webSocketDebuggerUrl:string}[]>;connect(url:string):Promise<Protocol>};
const defaults:WarningObserverDeps={async targets(e){const r=await fetch(new URL('/json/list',e),{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('TARGET_DISCOVERY');return r.json();},connect:url=>CdpClient.connect(url,15000)};
const hash=async(file:string)=>createHash('sha256').update(await readFile(file)).digest('hex');
function remote(response:{result?:{objectId?:string;value?:unknown;subtype?:string};exceptionDetails?:unknown}){if(response.exceptionDetails||response.result?.subtype==='error'||!response.result)throw Error('TEST_PRECONDITION: remote exception');return response.result;}
/** Не вызывает facade cache sync, setters, ACK, Browser.close или Target.close. */
export async function observeMsWarning(o:WarningObserverOptions,deps:WarningObserverDeps=defaults){
 const endpoint=validateWarningObserverOptions(o),before=await hash(o.source);
 if(before.toLowerCase()!==o.sourceSha256.toLowerCase())throw Error('TEST_PRECONDITION: source hash');
 const targets=(await deps.targets(endpoint)).filter(t=>t.type==='page'&&isCfInstalledEditorTarget(t.url,o.editorFile));
 if(targets.length!==1)throw Error('TEST_PRECONDITION: exact editor not unique');
 const target=targets[0]!,ws=new URL(target.webSocketDebuggerUrl);
 if(ws.protocol!=='ws:'||!['127.0.0.1','localhost'].includes(ws.hostname)||ws.port!=='9335'||ws.username||ws.password)throw Error('TEST_PRECONDITION: websocket');
 const cdp=await deps.connect(ws.href),group='warning-read-'+randomUUID();let raw:unknown,png:string;
 try{
  const proto=remote(await cdp.call('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:group}));
  if(!proto.objectId)throw Error('NO_PROTOTYPE');
  const queried=await cdp.call<{objects:{objectId?:string}}>('Runtime.queryObjects',{prototypeObjectId:proto.objectId,objectGroup:group});
  if(!queried.objects.objectId)throw Error('NO_OWNED_EDITOR');
  raw=remote(await cdp.call('Runtime.callFunctionOn',{objectId:queried.objects.objectId,functionDeclaration:WARNING_DIRECT_READ,arguments:[{value:o.chartId}],returnByValue:true})).value;
  png=(await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'})).data;
 }finally{try{await cdp.call('Runtime.releaseObjectGroup',{objectGroup:group});}finally{await cdp.close();}}
 if(await hash(o.source)!==before)throw Error('TEST_PRECONDITION: source changed');
 const image=Buffer.from(png!,'base64');if(!image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('INVALID_PNG');
 const receipt={timestampUtc:new Date().toISOString(),sourceSha256:before,targetId:target.id,url:target.url,raw};
 await mkdir(path.dirname(o.output),{recursive:true});
 await writeFile(o.output,JSON.stringify(receipt,null,2),{flag:'wx'});
 await writeFile(o.output.replace(/\.json$/,'.png'),image,{flag:'wx'});
 return receipt;
}
