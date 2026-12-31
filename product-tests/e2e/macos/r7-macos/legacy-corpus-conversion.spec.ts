import { currentMacWorkspace } from "../../../../src/macos/scenario-workspace.js";
import {createHash} from "node:crypto";
import {copyFile,mkdir,readFile,stat,writeFile} from "node:fs/promises";
import path from "node:path";
import {expect,test} from "../../../../src/fixtures/macos-gui-fixtures.js";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {readLegacyCorpus,compareCorpusModels,qualifyCorpusLayoutRounding,CORPUS_SHA256} from "../../../../src/fixtures/legacy-conversion-corpus.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {MacR7Application,macR7Executable,type MacR7Session} from "../../../../src/r7/macos/r7-application.js";
import {CdpClient,type CdpEventCapture} from "../../../../src/r7/cdp/cdp-client.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {verifyMacPayload} from "../../../../src/r7/macos/payload-identity.js";

type Model=Record<string,unknown>;
type Inventory={slide:number;id:string;model:Model}[];
const host=`const outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument,win=outer?.contentWindow,api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;`;
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");

for(const scope of ["roundtrip","in-memory"] as const){
// eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring fixtures.
test(`CORPUS53-${scope}: штатная конвертация и открытие 53 диаграмм`,async({},info)=>{
  test.skip(process.platform!=="darwin"||process.env.SLIDER_R7_MAC_ENABLED!=="true","Требуется Mac runner");
  test.setTimeout(1_200_000);
  const source=process.env.SLIDER_R7_MAC_CONVERSION_CORPUS??path.join("data","regression","conversion","slider-converter-53-r7-windows.pptx [Repaired].pptx");
  const originals=await readLegacyCorpus(source);
  const options={...loadR7Options(),executablePath:macR7Executable,artifactRoot:currentMacWorkspace().artifactRoot,startupTimeoutMs:45_000};
  await mkdir(options.artifactRoot,{recursive:true});
  const file=path.join(options.artifactRoot,`corpus53-conversion-${Date.now()}.pptx`);
  const payload=await verifyMacPayload(process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST??path.resolve("artifacts/r7-macos/mac-payload-reference.json"));
  expect(payload.plugin.matches).toBe(true);expect(payload.service.matchesKnownPackage).toBe(true);
  await copyFile(source,file);
  let session:MacR7Session|undefined;
  const checks:Array<Record<string,unknown>>=[];
  const evidence:Record<string,unknown>={sourceHash:CORPUS_SHA256,scope,file,payload,checks,phase:"open",status:"failed",sourcePayloadLineage:"UNKNOWN"};
  let operationError:unknown,cleanupError:unknown;
  let runtimeErrors:CdpEventCapture|undefined,networkFailures:CdpEventCapture|undefined;
  const compare=(phase:string,actual:Inventory)=>{
    const issues:Array<{slide:number;paths:string[]}>=[];
    for(const original of originals){
      const matches=actual.filter(item=>item.slide===original.slideNumber);
      const qualification=matches.length===1&&phase==="disk-after-editor-save"?qualifyCorpusLayoutRounding(original.model,matches[0]!.model):undefined;
      if(qualification?.qualifiedPaths.length)checks.push({phase:"layout-rounding",slide:original.slideNumber,qualifiedPaths:qualification.qualifiedPaths});
      const paths=matches.length===1?compareCorpusModels(qualification?.expected??original.model,matches[0]!.model):["/ole-count"];
      if(paths.length)issues.push({slide:original.slideNumber,paths});
    }
    if(actual.length!==53)issues.push({slide:0,paths:["/total-count"]});
    checks.push({phase,count:actual.length,issues,modelHashes:actual.map(item=>({slide:item.slide,type:item.model.chartType,hash:hash(item.model)}))});
    return issues;
  };
  try{
    session=await new MacR7Application(options).openPresentation(file);
    runtimeErrors=nativeCdp(session).captureEvents("Runtime.exceptionThrown",50);
    await nativeCdp(session).call("Runtime.enable");
    networkFailures=nativeCdp(session).captureEvents("Network.loadingFailed",50);
    await nativeCdp(session).call("Network.enable");
    await expect.poll(()=>session!.cdp.evaluate<number>(`(()=>{${host}return logic?.Slides?.length??0;})()`),{timeout:30_000}).toBe(53);
    await nativeClick(session,false,"doc.querySelector('a[data-tab=\"slider-diagram\"]')");
    expect((await inventory(session)).length,"Исходник не содержит OLE").toBe(0);
    evidence.phase="convert";
    const initialProbe=await startConverterObservation(session);
    await nativeClick(session,false,"doc.querySelector('#btn-convert-chart button')");
    await expect.poll(async()=> (await inventory(session!)).length,{timeout:120_000,message:"Все 53 исходных графика должны стать OLE"}).toBe(53);
    const hostIssues=compare("host-converted",await inventory(session));
    const initialCompleted={value:await waitConverterObservation(session,initialProbe,150_000)};checks.push({phase:"conversion-ui",...initialCompleted});
    expect(initialCompleted.value,"Штатный converter завершился до Save").not.toBeNull();
    checks.push({phase:"save-state-before",state:await saveState(session)});
    const disk=()=>inspectSliderShapes(file).then(shapes=>shapes.filter(s=>s.storage==="ole").map(s=>({slide:s.slideNumber,id:s.shapeName,model:s.model})));
    let diskIssues:Array<{slide:number;paths:string[]}>=[],restartIssues:Array<{slide:number;paths:string[]}>=[];
    if(scope==="roundtrip"){
    evidence.phase="disk-save";
    await session.savePresentationThroughMenu();
    checks.push({phase:"save-state-after",state:await saveState(session)});
    await expect.poll(async()=> (await inspectSliderShapes(file)).filter(s=>s.storage==="ole").length,{timeout:40_000}).toBe(53);
    diskIssues=compare("disk",await disk());
    const oldPid=session.pid;
    await session.close({save:false});session=undefined;
    session=await new MacR7Application(options).openPresentation(file);
    await expect.poll(()=>session!.cdp.evaluate<number>(`(()=>{${host}return logic?.Slides?.length??0;})()`),{timeout:30_000}).toBe(53);
    expect(session.pid,"Новый процесс Р-7").not.toBe(oldPid);
    checks.push({phase:"restart",oldPid,newPid:session.pid});
    restartIssues=compare("restarted-host",await inventory(session));
    }else checks.push({phase:"scope",qualification:"Native OLE open в текущей сессии, SDK navigation; disk/restart и полная native navigation не аттестуются"});
    evidence.phase="open-each";
    const opened:Array<{slide:number;type:unknown;paths:string[];hash:string;qualifiedPaths:unknown[]}>=[];
    checks.push({phase:"opened-each",opened});
    for(const original of originals){
      await test.step(`CORPUS53-REOPEN-${original.slideNumber}: ${original.chartType}`,async()=>{
        checks.push({phase:"slide-navigation",slide:original.slideNumber,...await goToCorpusSlide(session!,original.slideNumber-1)});
        await nativeOpenOle(session!);
        let model:Model|null=null;
        await expect.poll(async()=>{model=await serialized(session!);return model?.chartType===original.chartType;},{timeout:60_000,message:"Редактор загрузил модель выбранного OLE"}).toBe(true);
        const qualification=qualifyCorpusLayoutRounding(original.model,model!);
        opened.push({slide:original.slideNumber,type:model!.chartType,paths:compareCorpusModels(qualification.expected,model!),hash:hash(model),qualifiedPaths:qualification.qualifiedPaths});
        await writeFile(`${file}.conversion.progress.json`,JSON.stringify({scope,phase:"open-each",opened},null,2));
        // Roundtrip сохраняет редактор; in-memory закрывает без изменения документа.
        if(scope==="in-memory"){
          const beforeClose=hash(await inventory(session!));
          await new SliderDiagramDriver(session!.cdp).closeChartEditorWithoutSaving();
          expect(hash(await inventory(session!)),"Discard не меняет host OLE").toBe(beforeClose);
        }else await nativeClick(session!,true,"[...doc.querySelectorAll('button.wrapper')].find(e=>e.querySelector('svg path[d^=\"M4 4.8\"]'))");
        await expect.poll(()=>closed(session!),{timeout:20_000}).toBe(true);
      });
    }
    evidence.phase="idempotence";
    const before=await inventory(session);
    await nativeClick(session,false,"doc.querySelector('a[data-tab=\"slider-diagram\"]')");
    const completionProbe=await startConverterObservation(session);
    await nativeClick(session,false,"doc.querySelector('#btn-convert-chart button')");
    const completed={value:await waitConverterObservation(session,completionProbe,30_000)};
    checks.push({phase:"idempotence-ui",...completed});
    expect(completed.value,"Положительный UI receipt Готово! до закрытия конвертера").not.toBeNull();
    const after=await inventory(session);
    checks.push({phase:"idempotence",count:after.length,unchanged:hash(after)===hash(before)});
    expect(after.length).toBe(53);expect(hash(after)).toBe(hash(before));
    let finalIssues:Array<{slide:number;paths:string[]}>=[];
    if(scope==="roundtrip"){
    const finalHost=await inventory(session);
    const previousMtime=(await stat(file)).mtimeMs;
    await session.savePresentationThroughMenu();
    await expect.poll(async()=>({written:(await stat(file)).mtimeMs>previousMtime,models:(await disk()).map(x=>hash(x.model))}),{timeout:30_000,message:"Свежая запись после Save редакторов и точные host→disk модели"}).toEqual({written:true,models:finalHost.map(x=>hash(x.model))});
    finalIssues=compare("disk-after-editor-save",await disk());
    }
    const semanticFailures=[...hostIssues,...diskIssues,...restartIssues,...finalIssues,...opened.filter(item=>item.paths.length)];
    expect(semanticFailures.map(item=>({slide:item.slide,paths:item.paths})),"Сохранность исходных полей; расхождения требуют отдельной квалификации").toEqual([]);
    evidence.status="passed";evidence.phase="complete";
  }catch(error){
    operationError=error;evidence.failureKind=error instanceof Error?error.name:"UnknownError";
    // Не сохраняем assertion values: исходный документ может содержать рабочие данные.
    evidence.phaseAtFailure=evidence.phase;
    if(session){
      try{evidence.frameReadiness=await session.cdp.evaluate(`(()=>{const scan=(doc,depth=0)=>depth>3?[]:[...doc.querySelectorAll('iframe')].map(f=>{const d=f.contentDocument,w=d?.defaultView,r=f.getBoundingClientRect();return{name:f.name,path:new URL(f.src,location.href).pathname,visible:r.width>0&&r.height>0,ready:d?.readyState,bodyLength:d?.body?.textContent?.length,scriptCount:d?.scripts?.length,editorAvailable:!!w?.SliderChartEditor,children:d?scan(d,depth+1):[]};});return scan(document);})()`);}catch{evidence.frameReadiness="unavailable";}
      try{checks.push({phase:"failure-host",inventory:(await inventory(session)).map(x=>({slide:x.slide,type:x.model.chartType,hash:hash(x.model)}))});}catch{evidence.hostProbe="unavailable";}
      try{const shot=await nativeCdp(session).call<{data:string}>("Page.captureScreenshot",{format:"png"});await writeFile(`${file}.failure.png`,Buffer.from(shot.data,"base64"));}catch{evidence.screenshot="unavailable";}
    }
  }finally{
    evidence.runtimeErrors=runtimeErrors?.events.map(event=>{const d=(event as {exceptionDetails?:{text?:string;lineNumber?:number;url?:string;exception?:{description?:string}}}).exceptionDetails;return {text:d?.text,line:d?.lineNumber,urlPath:d?.url?.split("?")[0],description:d?.exception?.description?.split("\n")[0]?.slice(0,200)};});
    evidence.networkFailures=networkFailures?.events.map(e=>({type:e.type,errorText:e.errorText,canceled:e.canceled}));
    runtimeErrors?.stop();networkFailures?.stop();
    try{await session?.close({save:false});evidence.cleanup="passed";}catch(error){cleanupError=error;evidence.cleanup="failed";}
    const originalUnchanged=createHash("sha256").update(await readFile(source)).digest("hex")===CORPUS_SHA256;
    evidence.originalUnchanged=originalUnchanged;
    if(!originalUnchanged){evidence.status="failed";operationError??=new Error("CORPUS_ORIGINAL_CHANGED");}
    if(cleanupError)evidence.status="failed";
    await writeFile(`${file}.conversion.json`,JSON.stringify(evidence,null,2));
    await info.attach("corpus53-conversion",{path:`${file}.conversion.json`,contentType:"application/json"});
  }
  if(operationError)throw operationError;
  if(cleanupError)throw cleanupError;
});
}
async function inventory(s:MacR7Session):Promise<Inventory>{return s.cdp.evaluate(`(()=>{${host}if(logic?.Slides?.length!==53)throw new Error('CORPUS_SLIDE_COUNT');return logic.Slides.flatMap((slide,i)=>slide.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>({slide:i+1,id:String(o.Get_Id?.()??o.Id??o.id),model:JSON.parse(o.m_sData)})));})()`);}
async function serialized(s:MacR7Session):Promise<Model|null>{return s.cdp.evaluate(`(()=>{${host}const w=doc?.querySelector('iframe[name="pluginFrameEditor"]')?.contentWindow,d=w?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData;return d?.serialize?JSON.parse(d.serialize()):null;})()`);}
async function closed(s:MacR7Session){return s.cdp.evaluate<boolean>(`(()=>{${host}return !doc.querySelector('iframe[name="pluginFrameEditor"]');})()`);}
async function startConverterObservation(s:MacR7Session):Promise<string>{
  const key=`__qaCorpusConverter${Date.now()}`;
  await s.cdp.evaluate(`(()=>{const state={seenFrame:false,seenReady:false,closed:false},key=${JSON.stringify(key)};window[key]=state;const deadline=Date.now()+160000;const probe=()=>{${host}const frames=[...(doc?.querySelectorAll('iframe')??[])].filter(f=>/migrate-from-ms-office/.test(f.src)&&f.getBoundingClientRect().width>0&&f.getBoundingClientRect().height>0);if(frames.length)state.seenFrame=true;for(const f of frames){const text=f.contentDocument?.querySelector('.progress_text')?.textContent?.trim();if(/^(Готово|Done|Ready)!$/.test(text??''))state.seenReady=true;}state.closed=state.seenFrame&&state.seenReady&&!frames.length;if(!state.closed&&Date.now()<deadline)setTimeout(probe,25);};probe();})()`);
  return key;
}
async function waitConverterObservation(s:MacR7Session,key:string,timeout:number){
  let state:{seenFrame:boolean;seenReady:boolean;closed:boolean}|null=null;
  await expect.poll(async()=>{state=await s.cdp.evaluate(`window[${JSON.stringify(key)}]??null`);return state?.closed===true;},{timeout,message:"Положительный UI receipt: converter появился, Готово!, закрылся"}).toBe(true);
  return state;
}

async function nativeClick(s:MacR7Session,plugin:boolean,target:string){
  let point:{x:number;y:number}|null=null;
  await expect.poll(async()=>{point=await s.cdp.evaluate(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),frame=${plugin?"outer?.contentDocument?.querySelector('iframe[name=\"pluginFrameEditor\"]')":"outer"},doc=frame?.contentDocument;if(!doc)return null;const e=${target};if(!e)return null;const r=e.getBoundingClientRect(),hit=doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2),style=doc.defaultView.getComputedStyle(e);if(!r.width||!r.height||e.disabled||style.visibility==='hidden'||!e.contains(hit))return null;const a=outer.getBoundingClientRect(),b=${plugin?"frame.getBoundingClientRect()":"{x:0,y:0}"};return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);return !!point;},{timeout:20_000,message:"Видимая native цель"}).toBe(true);
  await s.cdp.dispatchMouseClick(point!.x,point!.y);
}
async function goToCorpusSlide(s:MacR7Session,index:number){
  // Навигация — integration seam; conversion/Open/Save выполняются пользовательскими кнопками.
  const before=hash(await inventory(s));
  await s.cdp.evaluate(`(()=>{${host}if(typeof api.goToPage!=='function')throw new Error('TESTABILITY_GAP: slide navigation');if(api.getCurrentPage()!==${index})api.goToPage(${index});})()`);
  await expect.poll(()=>s.cdp.evaluate<number>(`(()=>{${host}return api.getCurrentPage();})()`),{timeout:10_000}).toBe(index);
  expect(hash(await inventory(s)),"Переход к слайду не меняет OLE данные").toBe(before);
  return{mechanism:"SDK goToPage integration navigation",index};
}


async function nativeOpenOle(s:MacR7Session){
  await nativeCdp(s).call("Page.bringToFront");
  await nativeClick(s,false,"doc.querySelector('a[data-tab=\"slider-diagram\"]')");
  const point=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${host}const page=api.getCurrentPage(),objects=logic.Slides[page].cSld.spTree.filter(o=>o.isOleObject?.());if(objects.length!==1)throw new Error('CORPUS_OLE_IDENTITY');const o=objects[0],t=o.spPr?.xfrm,d=api.WordControl.m_oDrawingDocument;if(!t||!d?.ConvertCoordsToCursorWR||!d?.ConvertCoordsFromCursor2)throw new Error('TESTABILITY_GAP: OLE coordinates');const mm={x:t.offX+t.extX*.5,y:t.offY+t.extY*.5},p=d.ConvertCoordsToCursorWR(mm.x,mm.y,page,null),x=p.X+api.WordControl.X,y=p.Y+api.WordControl.Y,b=d.ConvertCoordsFromCursor2(x,y);if(p.Error||b.Page!==page||Math.abs(b.X-mm.x)>1||Math.abs(b.Y-mm.y)>1||doc.elementFromPoint(x,y)?.tagName!=='CANVAS')throw new Error('TESTABILITY_GAP: OLE coordinate roundtrip');const r=outer.getBoundingClientRect();return{x:r.x+x,y:r.y+y};})()`);
  const locked=await s.cdp.evaluate<boolean>(`(()=>{${host}return win.AscCommon?.global_mouseEvent?.IsLocked===true;})()`);
  await s.cdp.dispatchMouseMove(point.x,point.y);
  if(locked)await nativeCdp(s).call("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",buttons:0,clickCount:1});
  await s.cdp.dispatchMouseClick(point.x,point.y);
  for(const type of["mousePressed","mouseReleased"])await nativeCdp(s).call("Input.dispatchMouseEvent",{type,x:point.x,y:point.y,button:"left",buttons:type==="mousePressed"?1:0,clickCount:2});
}

function nativeCdp(s:MacR7Session):CdpClient{if(!(s.cdp instanceof CdpClient))throw new Error("TESTABILITY_GAP: native CDP input");return s.cdp;}

async function saveState(s:MacR7Session){return s.cdp.evaluate(`(()=>{${host}const history=win.AscCommon?.History,read=(o,k)=>{try{const v=o?.[k];return typeof v==='function'?v.call(o):typeof v==='boolean'||typeof v==='number'?v:null;}catch{return null;}};return {modified:read(api,"isDocumentModified"),canSave:read(api,"isDocumentCanSave"),history:Object.fromEntries(['Have_Changes','Can_Undo','Index','SavedIndex','UserSavedIndex'].map(k=>[k,read(history,k)])),saveNodes:[...doc.querySelectorAll('#slot-btn-dt-save .btn-save,#btn-save,#header-btn-save,#id-toolbar-btn-save')].map(e=>({id:e.id,disabled:!!e.disabled||!!e.closest('.disabled,[aria-disabled="true"]')}))};})()`);}
