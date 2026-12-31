import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

type Manifest={family:string;style:string;weight:number;cases:{file:string;sha256:string;expectedPacificoFaces:number|null;mode:string}[]};
type Face={family:string;style:string;weight:string;status:string};
type Snapshot={fonts:Face[];fontStatus:string;model:string;chartType:string;canvas:{width:number;height:number;cssWidth:number;cssHeight:number};bodyTextLength:number};
// Переиспользуется только CDP transport. Ни R7driver, ни native opener здесь нет.
test('MS / 28812: только чтение actual внедрённых font faces',async()=>{
 test.skip(process.env.MS_OFFICE_FONTS_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Требуется явный opt-in и собственный открытый MS fixture');
 test.setTimeout(45000);
 const endpoint=required('MS_OFFICE_CDP_ENDPOINT'),installed=required('MS_OFFICE_INSTALLED_EDITOR_PATH');
 const manifestPath=required('MS_OFFICE_FONT_MANIFEST'),id=required('MS_OFFICE_FONT_FIXTURE_ID'),declaredHash=required('MS_OFFICE_FONT_FIXTURE_SHA256').toLowerCase();
 if(!/^[\w-]+$/.test(id)||!/^[a-f0-9]{64}$/.test(declaredHash))throw Error('TEST_PRECONDITION: некорректный fixture id/SHA256');
 if(!path.win32.isAbsolute(manifestPath))throw Error('TEST_PRECONDITION: нужен абсолютный manifest path');
 const manifest=JSON.parse(await readFile(manifestPath,'utf8')) as Manifest;
 if(manifest.family!=='Pacifico'||manifest.style!=='normal'||manifest.weight!==400||!Array.isArray(manifest.cases))throw Error('TEST_PRECONDITION: неподтверждённый font manifest');
 const rows=manifest.cases.filter(x=>path.win32.basename(x.file,'.pptx')===id);
 if(rows.length!==1)throw Error('TEST_PRECONDITION: fixture id не уникален');
 const row=rows[0]!;
 if(row.expectedPacificoFaces!==0&&row.expectedPacificoFaces!==1)throw Error('TEST_PRECONDITION: независимый expected count не определён');
 if(row.sha256.toLowerCase()!==declaredHash||hash(await readFile(row.file))!==declaredHash)throw Error('TEST_PRECONDITION: fixture SHA256 не совпадает с manifest/файлом');
 const url=new URL(endpoint);
 if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP CDP без credentials/path');
 if(!path.win32.isAbsolute(installed)||!/ChartEditorWeb[\\/]editor\.html$/i.test(installed))throw Error('TEST_PRECONDITION: нужен exact установленный MS editor path');
 const targets=await(await fetch(new URL('json/list',url),{signal:AbortSignal.timeout(10000)})).json() as {id:string;url:string;webSocketDebuggerUrl:string}[];
 const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));
 if(editors.length!==1)throw Error('TEST_PRECONDITION: нужен единственный actual editor');
 const target=editors[0]!;
 if(!target.url.startsWith('file:')||canon(fileURLToPath(target.url))!==canon(installed))throw Error('TEST_PRECONDITION: actual target не совпадает с установленным MS editor');
 const out=test.info().outputPath('ms-fonts-'+id);await mkdir(out,{recursive:true});
 const evidence:Record<string,unknown>={scope:'MS deployed integration; native открытие fixture подтверждает оператор отдельно',id,fixture:row.file,fixtureHash:declaredHash,expectedCount:row.expectedPacificoFaces,target:target.id,url:target.url,status:'NOT_RUN'};
 const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,10000);
 try{
  const proto=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-font-probe'});
  if(!proto.result.objectId)throw Error('TEST_PRECONDITION: actual facade prototype отсутствует');
  const objects=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:proto.result.objectId,objectGroup:'ms-font-probe'});
  const unique=await cdp.call<{result:{value:number}}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:'function(){return this.length;}',returnByValue:true});
  if(unique.result.value!==1)throw Error('TEST_PRECONDITION: actual facade не уникален');
  // Только чтение: await document.fonts.ready; без load/add/delete, model setters и глобальных bindings.
  const snapshot=async():Promise<Snapshot>=>{
   const result=await cdp.call<{result:{value?:Snapshot};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`async function(){await document.fonts.ready;const e=this[0],c=e?.chartEditor?.getChartController?.(),canvas=c?.currentChart?.canvas;if(!canvas||typeof e.getSerializedData!=='function')throw Error('actual chart/canvas отсутствует');const r=canvas.getBoundingClientRect();return{fonts:Array.from(document.fonts,f=>({family:f.family,style:f.style,weight:f.weight,status:f.status})),fontStatus:document.fonts.status,model:e.getSerializedData(),chartType:c.currentChartData.chartType,canvas:{width:canvas.width,height:canvas.height,cssWidth:r.width,cssHeight:r.height},bodyTextLength:document.body.innerText.length};}`,returnByValue:true,awaitPromise:true});
   if(result.exceptionDetails||!result.result.value)throw Error('TEST_PRECONDITION: actual snapshot недоступен');return result.result.value;
  };
  let state=await snapshot(),signature=JSON.stringify(state.fonts),stableSince=Date.now();const until=Date.now()+12000;
  while(Date.now()<until){await new Promise(r=>setTimeout(r,250));const next=await snapshot(),sig=JSON.stringify(next.fonts);if(sig!==signature||next.fontStatus!=='loaded'){stableSince=Date.now();signature=sig;}state=next;if(Date.now()-stableSince>=2000&&state.fontStatus==='loaded')break;}
  if(Date.now()-stableSince<2000||state.fontStatus!=='loaded')throw Error('TEST_PRECONDITION: fonts не стабилизировались');
  const owned=process.env.MS_OFFICE_OWNED_MODEL_SHA256?.toLowerCase();
  if(owned&&(!/^[a-f0-9]{64}$/.test(owned)||hash(state.model)!==owned))throw Error('TEST_PRECONDITION: owned model SHA256 mismatch');
  evidence.actual=state;evidence.actualModelSha256=hash(state.model);
  const faces=state.fonts.filter(f=>f.family.replace(/^['"]|['"]$/g,'').toLowerCase()==='pacifico'&&f.style==='normal'&&f.weight==='400');evidence.pacificoFaces=faces;
  expect(state.canvas.width).toBeGreaterThan(0);expect(state.canvas.height).toBeGreaterThan(0);expect(state.canvas.cssWidth).toBeGreaterThan(0);expect(state.canvas.cssHeight).toBeGreaterThan(0);expect(state.chartType).toBeTruthy();expect(state.bodyTextLength).toBeGreaterThan(0);
  expect(faces.filter(f=>f.status==='loaded')).toHaveLength(row.expectedPacificoFaces);
  if(row.expectedPacificoFaces===1)expect(faces.some(f=>f.status==='error')).toBe(false);
  const after=await snapshot();expect(hash(after.model),'read-only probe не меняет модель').toBe(hash(state.model));
  const png=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,'actual-editor.png'),Buffer.from(png.data,'base64'));evidence.status='PASS';
 }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'FAIL';evidence.error=String(error);throw error;}
 finally{try{await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-font-probe'});}finally{await cdp.close();}}
});
function required(name:string){const value=process.env[name];if(!value)throw Error('TEST_PRECONDITION: отсутствует '+name);return value;}
function hash(value:string|Buffer){return createHash('sha256').update(value).digest('hex');}
function canon(value:string){return path.win32.normalize(value).toLowerCase();}
