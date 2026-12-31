import {withResourceLifecycle} from '../../../../src/desktop-office/resource-lifecycle.js';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {readMsNativeErrors} from '../../../../src/desktop-office/ms-native-error-log.js';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';
import {isCfInstalledEditorTarget} from '../../../../src/desktop-office/ms-cf-artifact-verifier.js';
import {WARNING_CLICK_TARGET_READ,WARNING_DIRECT_READ,WARNING_SOURCE_SHEETS_READ,validateWarningObserverOptions} from '../../../../src/desktop-office/warning-observer.js';

const title='В файле обнаружены неподдерживаемые формулы';
const paragraphs=['Некоторые формулы из прикреплённого файла пока не поддерживаются. Мы импортируем только их текущие вычисленные значения (числа).','Мы уже работаем над поддержкой формул, и она появится в одном из ближайших обновлений.'];
type Fixture={id:string;file:string;sha256:string;sheets:number;warningExpectation:string};
type Snapshot={model:unknown;dialogs:{title:string;ariaLabel:string;paragraphs:string[];buttons:{text:string;class:string}[];rect:{width:number;height:number}}[];validator:{type:string;supported:boolean;lookup:boolean};directUnchanged:boolean};
const visible=`const visible=e=>{if(!e||!e.isConnected||!e.getBoundingClientRect().width||!e.getBoundingClientRect().height)return false;for(let n=e;n;n=n.parentElement){const s=n.ownerDocument.defaultView.getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||n.hidden)return false;}return true;};`;

test('MS rc3 Excel: предупреждение формул once-per-preview, Cancel без изменения модели',async()=>{
 test.setTimeout(240000);
 test.skip(process.env.MS_FORMULA_WARNING_INTEGRATION!=='1','Нужен согласованный собственный Excel GUI слот');
 const required=(key:string)=>{const v=process.env[key];if(!v)throw Error('TEST_PRECONDITION: '+key);return v;};
 if(required('MS_OFFICE_HOST')!=='excel'||required('SLIDER_MS_OWNED_FIXTURE')!=='1')throw Error('TEST_PRECONDITION: own Excel only');
 const endpoint=required('MS_OFFICE_CDP_ENDPOINT'),editorFile=required('MS_OFFICE_INSTALLED_EDITOR_PATH'),chartId=required('MS_OFFICE_OWNED_CHART_ID');
 const manifest=JSON.parse((await readFile(required('MS_FORMULA_WARNING_MANIFEST'),'utf8')).replace(/^\uFEFF/,'')) as {fixtures:Fixture[]};
 const ids=['supported-only','unsupported-one','unsupported-outside-selected-range','two-unsupported-sheets'];
 if(manifest.fixtures.length!==4||ids.some(id=>manifest.fixtures.filter(f=>f.id===id).length!==1))throw Error('TEST_PRECONDITION: exact fixture set');
 const first=manifest.fixtures[0]!;validateWarningObserverOptions({endpoint,editorFile,chartId,source:first.file,sourceSha256:first.sha256,output:path.resolve(test.info().outputPath('receipt.json')),guiSlotOwned:true});
 const targets=await(await fetch(new URL('/json/list',endpoint),{signal:AbortSignal.timeout(15000)})).json() as {type:string;url:string;webSocketDebuggerUrl:string}[];
 const matches=targets.filter(t=>t.type==='page'&&isCfInstalledEditorTarget(t.url,editorFile));
 if(matches.length!==1)throw Error('TEST_PRECONDITION: exact installed editor not unique');
 const ws=new URL(matches[0]!.webSocketDebuggerUrl);
 if(ws.protocol!=='ws:'||!['localhost','127.0.0.1'].includes(ws.hostname)||ws.port!=='9335'||ws.username||ws.password)throw Error('TEST_PRECONDITION: local websocket');
 const nativeSince=new Date();
 const nativeBefore=await readMsNativeErrors(nativeSince);
 const cdp=await CdpClient.connect(ws.href,15000),group='warning-integration-'+Date.now(),evidence:unknown[]=[];
 let objectId='',previewPromiseId='',baseline:unknown,previewOpen=false,primaryError:unknown;
 const started=performance.now();
 const stage=(name:string,detail:Record<string,unknown>={})=>evidence.push({stage:name,timeUtc:new Date().toISOString(),elapsedMs:performance.now()-started,...detail});
 const cleanupErrors:unknown[]=[];
 const runtimeExceptions=cdp.captureEvents('Runtime.exceptionThrown');
 let nativeHealthError:unknown;
 const health=async()=>{const errors=await readMsNativeErrors(nativeSince);evidence.push({stage:'native-health',nativeBefore,errors,runtimeExceptions:runtimeExceptions.events,runtimeDropped:runtimeExceptions.dropped});if(errors.length||runtimeExceptions.events.length||runtimeExceptions.dropped)throw Error('INCONCLUSIVE_NATIVE_ERROR: native editor error/runtime exception; product verdict requires clean repeat');};
 const read=async()=>{
  const r=await cdp.call<{result:{value:Snapshot};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId,functionDeclaration:WARNING_DIRECT_READ,arguments:[{value:chartId}],returnByValue:true});
  if(r.exceptionDetails)throw Error('TEST_PRECONDITION: direct warning read exception');return r.result.value;
 };
 const click=async(selector:string,text?:string)=>{
  let latest:{ready:boolean;x?:number;y?:number}|undefined,previous:string|undefined;
  await expect.poll(async()=>{
   latest=await cdp.evaluate(`(${WARNING_CLICK_TARGET_READ})(${JSON.stringify(selector)},${JSON.stringify(text)})`);
   const signature=JSON.stringify(latest),stable=latest?.ready&&previous===signature;previous=signature;return Boolean(stable);
  },{timeout:10000,message:'TEST_PRECONDITION: native target visible, uncovered and stable before one click'}).toBe(true).catch(error=>{evidence.push({stage:'click-readiness',selector,text,latest,error:String(error)});throw error;});
  if(!latest?.ready||typeof latest.x!=='number'||typeof latest.y!=='number')throw Error('TEST_PRECONDITION: qualified click coordinates absent');
  await cdp.dispatchMouseClick(latest.x,latest.y);
 };
 const cancel=async()=>{stage('before-cancel');await click('#btBreakExternalRangeSelection');await expect.poll(()=>cdp.evaluate(`(()=>{${visible}return ![...document.querySelectorAll('#btBreakExternalRangeSelection')].some(visible);})()`),{message:'TEST_PRECONDITION: preview Cancel completed'}).toBe(true);if(!previewPromiseId)throw Error('TEST_PRECONDITION: preview completion promise absent');const completed=await cdp.call<{result:{value?:unknown};exceptionDetails?:unknown}>('Runtime.awaitPromise',{promiseObjectId:previewPromiseId,returnByValue:true});if(completed.exceptionDetails)throw Error('TEST_PRECONDITION: preview completion rejected');expect(completed.result.value,'Cancel resolves preview with false').toBe(false);previewOpen=false;previewPromiseId='';stage('after-cancel-completion');expect((await read()).model).toEqual(baseline);await health();};
 await withResourceLifecycle(async()=>{try{
  await cdp.call('Runtime.enable');
  await health();
  const proto=await cdp.call<{result:{objectId:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:group});
  objectId=(await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:proto.result.objectId,objectGroup:group})).objects.objectId;
  const initial=await read();baseline=initial.model;
  if(initial.dialogs.length||initial.validator.type!=='function'||initial.validator.supported!==true||initial.validator.lookup!==false)throw Error('TEST_PRECONDITION: qualified rc3 validator and no preexisting modal');
  if(await cdp.evaluate(`(()=>{${visible}return [...document.querySelectorAll('#btBreakExternalRangeSelection,#btApplyRangeMerge')].some(visible);})()`))throw Error('TEST_PRECONDITION: preexisting preview/placement');
  for(const fixture of manifest.fixtures){
   const before=createHash('sha256').update(await readFile(fixture.file)).digest('hex');if(before!==fixture.sha256)throw Error('TEST_PRECONDITION: source SHA');
   for(let opening=0;opening<(fixture.id==='unsupported-one'?2:1);opening++){
    stage('before-open',{fixture:fixture.id,opening});
    previewOpen=true;
    const opened=await cdp.call<{result:{objectId?:string;subtype?:string};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId,functionDeclaration:`function(file){if(this.length!==1)throw Error('EDITOR_NOT_UNIQUE');return this[0].chartEditor.openXLSXSpreadsheetPreview({path:file,isAbsolutePath:true});}`,arguments:[{value:fixture.file}]});
    if(opened.exceptionDetails)throw Error('TEST_PRECONDITION: preview invocation exception '+JSON.stringify(opened.exceptionDetails));
    if(!opened.result.objectId||opened.result.subtype!=='promise')throw Error('TEST_PRECONDITION: opener did not return preview Promise');
    previewPromiseId=opened.result.objectId;stage('after-open',{fixture:fixture.id,opening});
    const expectedNames=fixture.sheets===2?['Данные','Второй']:['Данные'];
    let readiness:unknown;
    await expect.poll(async()=>{
     const state=await cdp.evaluate<{ready:boolean;sheets:unknown[]}>(`(${WARNING_SOURCE_SHEETS_READ})(${JSON.stringify(expectedNames)})`);readiness=state;
     const cancelVisible=await cdp.evaluate(`(()=>{${visible}return !![...document.querySelectorAll('#btBreakExternalRangeSelection')].find(visible);})()`);
     return state.ready&&cancelVisible;
    },{timeout:30000,message:'TEST_PRECONDITION: exact source sheets initialized; only empty unnamed staging sheet allowed'}).toBe(true).catch(error=>{evidence.push({fixture:fixture.id,opening,readiness,error:String(error)});throw error;});
    await cdp.evaluate(`(async()=>{for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r));})()`);
    const expected=fixture.warningExpectation==='NONE'?0:1;
    await expect.poll(async()=>(await read()).dialogs.length,{timeout:10000,message:'visible warning count after all sheets ready'}).toBe(expected);
    const snapshot=await read();expect(snapshot.model).toEqual(baseline);
    const modalShot=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(test.info().outputPath(`${fixture.id}-${opening}-before-ack.png`),Buffer.from(modalShot.data,'base64'),{flag:'wx'});
    if(expected){const dialog=snapshot.dialogs[0]!;expect(dialog.title).toBe(title);expect(dialog.ariaLabel).toBe(title);expect(dialog.paragraphs).toEqual(paragraphs);expect(dialog.rect.width).toBeGreaterThan(0);expect(dialog.rect.height).toBeGreaterThan(0);expect(dialog.buttons.some(b=>b.class.includes('warning-confirm')&&b.text==='Хорошо')).toBe(true);stage('before-ack',{fixture:fixture.id,opening});await click('dialog.warning-window[open] .warning-confirm','Хорошо');await expect.poll(async()=>(await read()).dialogs.length).toBe(0);stage('after-ack',{fixture:fixture.id,opening});}
    for(const name of fixture.sheets===2?['Второй','Данные']:['Данные']){stage('before-switch',{fixture:fixture.id,opening,name});await click('.luckysheet-sheets-item-name',name);await expect.poll(()=>cdp.evaluate(`luckysheet.getSheet()?.name`),{message:'TEST_PRECONDITION: native sheet switch'}).toBe(name);expect((await read()).dialogs).toEqual([]);stage('after-switch',{fixture:fixture.id,opening,name});}
    evidence.push({fixture:fixture.id,opening,snapshot});
    const shot=await cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(test.info().outputPath(`${fixture.id}-${opening}.png`),Buffer.from(shot.data,'base64'),{flag:'wx'});
    await cancel();
   }
   expect(createHash('sha256').update(await readFile(fixture.file)).digest('hex')).toBe(before);
  }
 }catch(error){primaryError=error;evidence.push({stage:'primary-error',error:String(error)});throw error;
 }},[async()=>{
  try{if(previewOpen){const snap=await read();if(snap.dialogs.length===1)await click('dialog.warning-window[open] .warning-confirm','Хорошо');await cancel();}}catch(error){cleanupErrors.push(error);evidence.push({stage:'cleanup-error',error:String(error)});}
  try{await health();}catch(error){nativeHealthError=error;evidence.push({stage:'native-health-error',error:String(error)});}
  try{runtimeExceptions.stop();}catch(error){cleanupErrors.push(error);}
  try{await mkdir(test.info().outputDir,{recursive:true});await writeFile(test.info().outputPath('warning-evidence.json'),JSON.stringify({status:nativeHealthError||runtimeExceptions.events.length||runtimeExceptions.dropped?'INCONCLUSIVE_NATIVE_ERROR':primaryError||cleanupErrors.length?'TEST_PRECONDITION':'PASS',scope:'MS Excel integration; OS picker NOT_ATTESTED; no placement/save/restart',primaryError:primaryError?String(primaryError):null,nativeHealthError:nativeHealthError?String(nativeHealthError):null,cleanupErrors:cleanupErrors.map(String),evidence},null,2));}catch(error){cleanupErrors.push(error);}
  if(nativeHealthError)cleanupErrors.push(nativeHealthError);
  if(cleanupErrors.length)throw new AggregateError(cleanupErrors,'TEST_PRECONDITION: warning cleanup failed');
 },async()=>{await cdp.call('Runtime.releaseObjectGroup',{objectGroup:group});},async()=>{await cdp.close();}],'Ошибки MS warning и очистки ресурсов');
});
