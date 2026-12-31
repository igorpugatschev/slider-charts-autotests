import {withResourceLifecycle} from '../../../../src/desktop-office/resource-lifecycle.js';
import {createHash} from 'node:crypto';
import {access,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';
import {msCfBatchCells,type MsCfBatchManifest} from '../../../../src/fixtures/ms-cf-batch-fixture.js';
import {readMsNativeErrors,msCfQuarantinePath} from '../../../../src/desktop-office/ms-native-error-log.js';

type Snapshot={model:string;modelBeforeSerialization:string;modelAfterSerialization:string;origin:unknown;stored:string[];canvas:{width:number;height:number;chartWidth:number;chartHeight:number};samples:{i:number;geometry:{x:number;y:number;base:number;width:number;height:number};pixels:{x:number;y:number;rgba:number[]}[]}[]};
// Facade integration собственной native диаграммы без import/restore/Save/R7driver.
// getSerializedData синхронизирует LS cache; его вызов не является буквально чистым чтением.
test('MS CF batch29: actual primary series, модель и87 raster pixels',async()=>{
 test.skip(process.env.MS_OFFICE_CF_BATCH_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Требуются opt-in и собственная диаграмма после native импорта');
 test.setTimeout(60000);
 const host=required('MS_OFFICE_CF_BATCH_HOST');if(!['powerpoint','excel'].includes(host))throw Error('TEST_PRECONDITION: host должен быть powerpoint/excel');
 const owned=required('MS_OFFICE_OWNED_MODEL_SHA256').toLowerCase();if(!/^[a-f0-9]{64}$/.test(owned))throw Error('TEST_PRECONDITION: неверный owned model SHA256');
 const manifestPath=path.resolve(required('MS_OFFICE_CF_BATCH_MANIFEST')),manifest=JSON.parse(await readFile(manifestPath,'utf8')) as MsCfBatchManifest;
 if(manifest.sheet!=='Данные'||manifest.range!=='A1:AD4'||JSON.stringify(manifest.cells)!==JSON.stringify(msCfBatchCells()))throw Error('TEST_PRECONDITION: manifest отличается от независимых29 literal oracles');
 const sourceName='cf-remaining-batch-source.xlsx',source=path.join(path.dirname(manifestPath),sourceName);
 if(hash(await readFile(source))!==manifest.files[sourceName])throw Error('TEST_PRECONDITION: source SHA256 отличается от manifest');
 const out=test.info().outputPath('ms-cf-batch-'+host);await mkdir(out,{recursive:true});
 const quarantine=msCfQuarantinePath(required('MS_OFFICE_CF_BATCH_GUARD_DIR'),test.info().project.outputDir,owned);await mkdir(path.dirname(quarantine),{recursive:true});try{await access(quarantine);test.skip(true,'Сессия ранее помещена в карантин');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 const endpoint=new URL(required('MS_OFFICE_CDP_ENDPOINT')),installed=required('MS_OFFICE_INSTALLED_EDITOR_PATH');
 if(endpoint.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)||endpoint.username||endpoint.password||endpoint.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный HTTP CDP без credentials/path');
 if(!path.win32.isAbsolute(installed)||!/ChartEditorWeb[\\/]editor\.html$/i.test(installed))throw Error('TEST_PRECONDITION: нужен exact установленный MS editor path');
 const targets=await(await fetch(new URL('json/list',endpoint),{signal:AbortSignal.timeout(10000)})).json() as {id:string;url:string;webSocketDebuggerUrl:string}[];
 const editors=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));if(editors.length!==1)throw Error('TEST_PRECONDITION: нужен один actual MS editor');const target=editors[0]!;
 if(!target.url.startsWith('file:')||canon(fileURLToPath(target.url))!==canon(installed))throw Error('TEST_PRECONDITION: target отличается от exact installed editor');
 const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000),started=new Date(),errors=cdp.captureEvents('Runtime.exceptionThrown',200),consoleEvents=cdp.captureEvents('Runtime.consoleAPICalled',200);
 const facadeSnapshots:Record<string,unknown>[]=[];
 const evidence:Record<string,unknown>={facadeSnapshots,host,hostIdentity:'Оператор подтверждает native host отдельно; test не открывает Office',target:target.id,url:target.url,manifest:manifestPath,source,sourceSha256:manifest.files[sourceName],owned,serializationContract:'Facade integration: getSerializedData может синхронизировать LS caches; не доказательство native Ribbon/CtrlS/persistence',quarantine,status:'NOT_RUN'};
 await withResourceLifecycle(async()=>{try{
  await cdp.call('Runtime.enable',{});await readMsNativeErrors(started);
  const proto=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-cf-batch'});if(!proto.result.objectId)throw Error('TEST_PRECONDITION: actual facade prototype отсутствует');
  const objects=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:proto.result.objectId,objectGroup:'ms-cf-batch'});
  // Ownership проверяется до первого cache-sync getter. При mismatch facade не сериализуется.
  const ownership=await cdp.call<{result:{value?:string};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,returnByValue:true,functionDeclaration:`function(){if(this.length!==1)throw Error('TEST_PRECONDITION: actual facade не уникален');const d=this[0]?.chartEditor?.getChartController?.()?.currentChartData;if(typeof d?.serialize!=='function')throw Error('TEST_PRECONDITION: direct serialize недоступен');return d.serialize();}`});
  if(ownership.exceptionDetails||typeof ownership.result.value!=='string')throw Error('TEST_PRECONDITION: direct ownership snapshot не получен');
  evidence.ownershipDirectSha256=hash(ownership.result.value);
  if(evidence.ownershipDirectSha256!==owned)throw Error('TEST_PRECONDITION: direct owned model SHA mismatch до cache-sync; facade getter не вызван');
  await writeFile(path.join(out,'ownership-direct-model.json'),ownership.result.value);
  const snapshotFacade=async():Promise<Snapshot>=>{const result=await cdp.call<{result:{value?:Snapshot};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:objects.objects.objectId,returnByValue:true,functionDeclaration:`function(){if(this.length!==1)throw Error('TEST_PRECONDITION: actual facade не уникален');const e=this[0],c=e.chartEditor.getChartController(),d=c.currentChartData,chart=c.currentChart;if(d.chartType!=='bar')throw Error('TEST_PRECONDITION: нужен bar');const rows=chart.data.datasets.map((dataset,index)=>({dataset,index})).filter(x=>x.dataset.origin?.datasetIndex===0&&!x.dataset.origin?.isSystem&&chart.isDatasetVisible(x.index));if(rows.length!==1)throw Error('TEST_PRECONDITION: primary origin0 неоднозначен');const {dataset,index}=rows[0],sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height,modelBeforeSerialization=d.serialize(),model=e.getSerializedData(),modelAfterSerialization=d.serialize();return{model,modelBeforeSerialization,modelAfterSerialization,origin:dataset.origin,stored:d.contexts.colorCells?.colors?.[0]?.slice(0,29),canvas:{width:chart.canvas.width,height:chart.canvas.height,chartWidth:chart.width,chartHeight:chart.height},samples:chart.getDatasetMeta(index).data.slice(0,29).map((el,i)=>({i,geometry:{x:el.x,y:el.y,base:el.base,width:el.width,height:el.height},pixels:[.2,.25,.3].map(f=>{const x=Math.round((el.x-el.width/2+el.width*f)*sx),y=Math.floor((el.y+el.base)/2*sy);if(![x,y,el.width,el.height].every(Number.isFinite)||el.horizontal||el.width<3||el.height<3||x<0||y<0||x>=chart.canvas.width||y>=chart.canvas.height)return{x,y,rgba:[]};return{x,y,rgba:[...chart.ctx.getImageData(x,y,1,1).data]};})}))};}`});if(result.exceptionDetails||!result.result.value)throw Error('TEST_PRECONDITION: actual snapshot не получен');const value=result.result.value;const changed=value.modelBeforeSerialization!==value.modelAfterSerialization;facadeSnapshots.push({beforeSha256:hash(value.modelBeforeSerialization),afterSha256:hash(value.modelAfterSerialization),cacheSyncObserved:changed,...(changed?{before:value.modelBeforeSerialization,after:value.modelAfterSerialization}:{})});return value;};
  let current=await snapshotFacade(),signature='',stableSince=Date.now();const until=Date.now()+10000;
  while(Date.now()<until){const next=JSON.stringify(current.samples.map(s=>s.geometry));if(next!==signature){signature=next;stableSince=Date.now();}if(Date.now()-stableSince>=750)break;await new Promise(r=>setTimeout(r,150));current=await snapshotFacade();}
  evidence.cacheSyncObserved=facadeSnapshots.some(s=>s.cacheSyncObserved===true);evidence.actual=current;await writeFile(path.join(out,'actual.json'),JSON.stringify(current,null,2));
  if(Date.now()-stableSince<750)throw Error('TEST_PRECONDITION: geometry не стабилизировалась');if(hash(current.model)!==owned)throw Error('TEST_PRECONDITION: owned model SHA mismatch');
  const model=JSON.parse(current.model) as {datasets:{values:number[]}[];dataLinks:{path:string;sheet:string;range:string}[]};
  expect(model.datasets).toHaveLength(3);expect(model.datasets[0]!.values).toEqual(manifest.cells.map(c=>c.value));expect(model.datasets[1]!.values).toEqual(Array(29).fill(0));expect(model.datasets[2]!.values).toEqual(Array(29).fill(0));
  expect(model.dataLinks).toHaveLength(1);expect(canon(model.dataLinks[0]!.path)).toBe(canon(source));expect(model.dataLinks[0]).toMatchObject({sheet:manifest.sheet,range:manifest.range});
  expect(current.samples).toHaveLength(29);expect(current.stored.map(x=>x.toUpperCase())).toEqual(manifest.cells.map(c=>c.expected));
  const png=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(path.join(out,'actual.png'),Buffer.from(png.data,'base64'));
  for(const [i,s] of current.samples.entries())for(const pixel of s.pixels){if(pixel.rgba.length!==4)throw Error('TEST_PRECONDITION: raster geometry/bounds не квалифицированы; см. actual.json');expect(pixel.rgba,manifest.cells[i]!.cell+' '+manifest.cells[i]!.case).toEqual(rgb(manifest.cells[i]!.expected));}
  expect(hash((await snapshotFacade()).model),'Facade serialization стабилен; это не proof native Save').toBe(owned);evidence.status='PASS';
 }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'FAIL';evidence.error=String(error);throw error;}
 },[async()=>{
  let native:Awaited<ReturnType<typeof readMsNativeErrors>>=[],healthFailure:unknown;try{native=await readMsNativeErrors(started);}catch(error){healthFailure=String(error);evidence.status='TEST_PRECONDITION';evidence.healthProbeError=healthFailure;}const js=errors.events.filter(e=>Number(e.timestamp??0)>=started.getTime()),logged=consoleEvents.events.filter(e=>e.type==='error'&&Number(e.timestamp??0)>=started.getTime());evidence.cacheSyncObserved=facadeSnapshots.some(s=>s.cacheSyncObserved===true);evidence.nativeErrors=native;evidence.runtimeExceptions=js;evidence.consoleErrors=logged;if(native.length||js.length||logged.length||errors.dropped||consoleEvents.dropped){evidence.status='INCONCLUSIVE_NATIVE_ERROR';await writeFile(quarantine,'Новая native/JS ошибка; проверить собственную сессию');expect.soft(false,'INCONCLUSIVE_NATIVE_ERROR').toBe(true);}expect.soft(healthFailure,'Native health должен быть наблюдаем').toBeUndefined();await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));
 },()=>{errors.stop();},()=>{consoleEvents.stop();},async()=>{await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-cf-batch'});},async()=>{await cdp.close();}],'Ошибки MS CF batch и очистки ресурсов');
});
function required(n:string){const v=process.env[n];if(!v)throw Error('TEST_PRECONDITION: отсутствует '+n);return v;}
function hash(v:string|Buffer){return createHash('sha256').update(v).digest('hex');}
function canon(v:string){return path.win32.normalize(v).toLowerCase();}
function rgb(v:string){return [parseInt(v.slice(1,3),16),parseInt(v.slice(3,5),16),parseInt(v.slice(5,7),16),255];}
