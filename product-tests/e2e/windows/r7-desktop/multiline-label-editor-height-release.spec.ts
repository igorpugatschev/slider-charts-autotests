import {mkdir,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {loadR7Options} from '../../../../src/config/r7-options.js';
import {createBlankPresentation} from '../../../../src/presentation/blank-presentation.js';
import {inspectSliderShapes} from '../../../../src/ooxml/pptx-inspector.js';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';
import {SliderDiagramDriver} from '../../../../src/r7/slider/slider-diagram-driver.js';
import {R7Application,type R7Session} from '../../../../src/r7/windows/r7-application.js';

// Fixture разрешён только до baseline. Дальше текст/selection/размеры — native UI.
const context=`const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),doc=frame.contentDocument,win=frame.contentWindow,controller=win.SliderChartEditor.registry.getEditorController().getChartController();const identityTransform=value=>{if(value==='none')return true;const numbers=(/^matrix\\(([^)]+)\\)$/.exec(value)??/^matrix3d\\(([^)]+)\\)$/.exec(value))?.[1]?.split(',').map(Number);if(!numbers)return false;const m=numbers.length===6?numbers:[numbers[0],numbers[1],numbers[4],numbers[5],numbers[12],numbers[13]];return Math.abs(m[0]-1)<.001&&Math.abs(m[1])<.001&&Math.abs(m[2])<.001&&Math.abs(m[3]-1)<.001;};for(const f of [outer,frame]){const r=f.getBoundingClientRect();if(Math.abs(r.width/f.offsetWidth-1)>.001||Math.abs(r.height/f.offsetHeight-1)>.001||f.clientLeft||f.clientTop)throw new Error('TEST_PRECONDITION: iframe scale/border unsupported');for(let e=f;e;e=e.parentElement)if(!identityTransform(e.ownerDocument.defaultView.getComputedStyle(e).transform))throw new Error('TEST_PRECONDITION: transformed iframe ancestor');}`;
const variants=[{name:'uniform20',sizes:[20,20]},{name:'mixed20-18',sizes:[20,18]},{name:'mixed18-20',sizes:[18,20]},{name:'three20-18-20',sizes:[20,18,20]},{name:'report-four-lines20-18-20-20',sizes:[20,18,20,20]}];
const task29048=process.env.SLIDER_TEXT_CASE==='29048';
const additional29048=task29048&&process.env.SLIDER_TEXT_CASE_EXTENDED==='true';
const dispatchTimings=new WeakMap<R7Session,unknown[]>();
type Geometry={text:string;height:number;clientHeight:number;scrollHeight:number;clipped:string[];sizes:number[];lineSizes:number[][];dpr:number;html:string;focus:boolean;model:unknown};
for(const variant of task29048?variants.slice(-1):variants)test(`${additional29048?"SD-29048-02 / SD-29048-04":task29048?"SD-29048-01 / SD-29048-04":"TEXT-HEIGHT-001"}: ${variant.name}`,async()=>{
 test.setTimeout(240000);const options=loadR7Options();test.skip(!options.enabled,'Р‑7 выключен');await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,`multiline-label-${variant.name}-${Date.now()}.pptx`),evidence:Record<string,unknown>={variant,status:'running',scope:'bar-segment-label',developerReport:'NOT_REPRODUCED',refresh:'native'};
 await createBlankPresentation(file);let session:R7Session|undefined;
 const report=variant.name.startsWith('report-');evidence.reportProxy=report?{message:1043494,fileId:95610,actualFontSizes:'UNKNOWN',sizes:'proxy20/18/20/20',fixture:'protected value296 + suffix; background visible'}:undefined;
 const text=report?'296\neg\nwegi\ngi':['Первая строка 123','Вторая строка 456','Третья строка 789'].slice(0,variant.sizes.length).join('\n');
 try{
  session=await new R7Application(options).openPresentation(file);await assertDocument(session,file,0,evidence,'blankBaseline');let driver=new SliderDiagramDriver(session.cdp);await driver.openSliderTab();await driver.openCreateChart();await driver.selectChartType('bar');await driver.createChart();await assertDocument(session,file,0,evidence,'afterCreateHostUncommitted');if(task29048) await waitLabelFrame(session);await assertCreatedEditor(session,evidence);await driver.setData([[null,'К1','К2'],['Ряд',report?296:13,27]]);
  await session.cdp.evaluate(`(()=>{${context}controller.setDataLabelProperty({datasetIndex:0,pointIndex:0},'templates',${JSON.stringify(report?[{before:'',after:'\neg\nwegi\ngi',hideValue:false}]:[{before:'АБВГ',after:'',hideValue:true}])});${report?"controller.setDataLabelProperty({datasetIndex:0,pointIndex:0},'hideBackground',false);":''}controller.update();})()`);
  await expect.poll(()=>session!.cdp.evaluate('document.hasFocus() && document.visibilityState === "visible"'),{timeout:60000,message:'TEST_PRECONDITION: собственное окно Р-7 должно быть foreground до native input'}).toBe(true);
  await closePanel(session);await openLabel(session);await key(session,'Home','Home',36,2);await key(session,'End','End',35,10);
  if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP отсутствует');
  evidence.inputMethod=report?'existing-report-template':process.env.SLIDER_TEXT_NATIVE_ENTER==='1'?'line-text-and-native-enter':'multiline-insertText';
  if(!report){if(process.env.SLIDER_TEXT_NATIVE_ENTER==='1'){const lines=text.split('\n');for(const [index,line] of lines.entries()){if(index)await nativeTextEnter(session);await session.cdp.call('Input.insertText',{text:line});}}else await session.cdp.call('Input.insertText',{text});}
  await expect.poll(async()=>(await geometry(session!)).text).toBe(text);
  await selectAll(session);await setSize(session,20);const fresh=await geometry(session);assertFits(fresh,text);evidence.fresh=fresh;await key(session,'Escape','Escape',27);evidence.freshCanvas=await canvasDiagnostic(session);await screenshot(session,file,'fresh-chart');await openLabel(session);
  for(let line=0;line<variant.sizes.length;line++){await selectLine(session,line,text.split('\n')[line]!);await setSize(session,variant.sizes[line]!);}
  const mixed=await geometry(session);assertFits(mixed,text);evidence.mixed=mixed;
  const expected=variant.sizes.map(pt=>pt*96/72);expect(mixed.lineSizes).toHaveLength(expected.length);for(const [line,px] of expected.entries())expect(mixed.lineSizes[line]!.every(actual=>Math.abs(actual-px)<.02),`Размер каждой буквы строки ${line+1}`).toBe(true);
  await screenshot(session,file,'mixed');await key(session,'Escape','Escape',27);evidence.mixedCanvas=await canvasDiagnostic(session);await screenshot(session,file,'mixed-chart');await openLabel(session);await selectAll(session);await setSize(session,20);const unified=await geometry(session);assertFits(unified,text);evidence.unified=unified;
  expect(unified.sizes.every(px=>Math.abs(px-20*96/72)<.02)).toBe(true);expect(Math.abs(unified.height-fresh.height),'История оформления не меняет одинаковую конечную высоту').toBeLessThanOrEqual(1);
  await key(session,'Escape','Escape',27);evidence.unifiedCanvas=await canvasDiagnostic(session);await screenshot(session,file,'unified-chart');await openLabel(session);const reopened=await geometry(session);assertFits(reopened,text);expect(reopened.sizes).toHaveLength(unified.sizes.length);for(const [index,size] of reopened.sizes.entries())expect(Math.abs(size-unified.sizes[index]!),'Размер после переоткрытия метки, допуск сериализации CSS 0.001 px').toBeLessThanOrEqual(.001);evidence.reopened=reopened;
  let expectedText=text,expectedSizes=unified.sizes;
  if(task29048){
   const lines=text.split("\n");await selectLine(session,1,lines[1]!);await key(session,"Home","Home",36);await key(session,"Delete","Delete",46);
   lines[1]=lines[1]!.slice(1);expectedText=lines.join("\n");
   await expect.poll(async()=>(await geometry(session!)).text).toBe(expectedText);
   const afterDelete=await geometry(session);expectedSizes=unified.sizes.filter((_,index)=>index!==reopened.lineSizes[0]!.length);
   expect(afterDelete.sizes).toEqual(expectedSizes);evidence.afterDelete=afterDelete;
   if(additional29048){
    await selectLine(session,2,lines[2]!);
    await key(session,'Home','Home',36);
    await key(session,'ArrowRight','ArrowRight',39);
    await key(session,'Delete','Delete',46);
    lines[2]=lines[2]![0]+lines[2]!.slice(2);
    expectedText=lines.join('\n');
    await expect.poll(async()=>(await geometry(session!)).text).toBe(expectedText);
    const middleDeleted=await geometry(session);
    expectedSizes=expectedSizes.filter((_,index)=>index!==afterDelete.lineSizes[0]!.length+afterDelete.lineSizes[1]!.length+1);
    expect(middleDeleted.sizes).toEqual(expectedSizes);
    evidence.middleDeleted=middleDeleted;

    await key(session,'Home','Home',36,2);
    const prefix='Префикс';
    await session.cdp.call('Input.insertText',{text:prefix});
    await nativeTextEnter(session);
    lines.unshift(prefix);
    await expect.poll(async()=>(await geometry(session!)).text).toBe(lines.join('\n'));
    await selectLine(session,0,lines[0]!);
    await setSize(session,18);
    await selectLine(session,0,lines[0]!);
    await key(session,'End','End',35);
    await session.cdp.call('Input.insertText',{text:'X'});
    const typedPrefix=prefix+'X';
    lines[0]=typedPrefix;
    expectedText=lines.join('\n');
    await expect.poll(async()=>(await geometry(session!)).text).toBe(expectedText);
    const prefixTyped=await geometry(session);
    assertFits(prefixTyped,expectedText);
    const prefixSizes=Array<number>(typedPrefix.length).fill(24);
    expect(prefixTyped.lineSizes[0]).toEqual(prefixSizes);
    evidence.prefixTyped=prefixTyped;
    expectedSizes=[...prefixSizes,...expectedSizes];
   }
  }
  await key(session,'Escape','Escape',27);await driver.saveChart();await assertDocument(session,file,1,evidence,'afterSaveCommitted');const models=await hostModels(session),mtime=(await stat(file)).mtimeMs;await nativeSave(session);await expect.poll(async()=>{try{return{written:(await stat(file)).mtimeMs>mtime,models:(await inspectSliderShapes(file)).filter(x=>x.storage==='ole').map(x=>x.model)};}catch{return null;}},{timeout:30000}).toEqual({written:true,models});
  await session.close({save:false});session=await new R7Application(options).openPresentation(file);await assertDocument(session,file,1,evidence,'restartReady');await expect.poll(()=>hostModels(session!),{timeout:30000,message:'TEST_PRECONDITION: restored SDK identity and complete OLE model'}).toEqual(models);driver=new SliderDiagramDriver(session.cdp);await driver.openSliderTab();await driver.openExistingChart({allowModelMigration:true});await openLabel(session);const restored=await geometry(session);assertFits(restored,expectedText);
  if(task29048){
   expect(restored.sizes).toHaveLength(expectedSizes.length);
   for(const [index,size] of restored.sizes.entries()) expect(Math.abs(size-expectedSizes[index]!),'Размер после R7 restart, допуск сериализации CSS 0.001 px').toBeLessThanOrEqual(.001);
  }else {expect(restored.sizes).toHaveLength(expectedSizes.length);for(const [index,size] of restored.sizes.entries())expect(Math.abs(size-expectedSizes[index]!),'Размер после restart, допуск сериализации CSS 0.001 px').toBeLessThanOrEqual(.001);}
  evidence.restored=restored;
  await screenshot(session,file,'restored');
  await key(session,'Escape','Escape',27);
  if(task29048) evidence.group=await checkGroupSize(session,restored.text);
  evidence.status='PASS';
 }catch(error){evidence.status=/TESTABILITY_GAP|TEST_PRECONDITION/.test(String(error))?'TEST_PRECONDITION':'BEHAVIOR_ASSERTION_FAILED_REVIEW_REQUIRED';evidence.error=String(error);if(session){try{await screenshot(session,file,'failure');}catch(e){evidence.screenshotError=String(e);}try{evidence.failure=await geometry(session);}catch(e){evidence.geometryError=String(e);}try{evidence.nativeFailure={...await nativeFailure(session),dispatchTimings:dispatchTimings.get(session)};}catch(e){evidence.diagnosticError=String(e);}}throw error;
 }finally{await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
function assertFits(state:Geometry,text:string){expect(state.text).toBe(text);expect(state.clipped,'Непустые glyph bounds внутри редактора').toEqual([]);expect(state.scrollHeight-state.clientHeight,'Текст не обрезан overflow:hidden').toBeLessThanOrEqual(1);expect(state.focus,'Фокус принадлежит текстовому редактору').toBe(true);}
async function key(s:R7Session,key:string,code:string,virtual:number,modifiers=0){if(!(s.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP отсутствует');for(const type of ['keyDown','keyUp'])await s.cdp.call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:virtual,modifiers});}
// Chromium Enter требует текст CR вместе с keyDown (как Playwright RawKeyboardImpl).
async function nativeTextEnter(s:R7Session){if(!(s.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP отсутствует');const common={key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13};try{await s.cdp.call('Input.dispatchKeyEvent',{type:'keyDown',...common,text:'\r',unmodifiedText:'\r'});}finally{await s.cdp.call('Input.dispatchKeyEvent',{type:'keyUp',...common});}}
async function selectAll(s:R7Session){await key(s,'Home','Home',36,2);await key(s,'End','End',35,10);}
async function selectLine(s:R7Session,line:number,expected:string){await key(s,'Home','Home',36,2);for(let i=0;i<line;i++)await key(s,'ArrowDown','ArrowDown',40);await key(s,'Home','Home',36);await key(s,'End','End',35,8);await expect.poll(async()=>s.cdp.evaluate(`(()=>{${context}return win.getSelection()?.toString();})()`)).toBe(expected);}
// Первый пункт SelectionFontSizeOption: значение бывает числом или «Различные шрифты».
async function setSize(s:R7Session,size:number){
 const p=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${context}const menu=doc.querySelector('.label_text_selection_menu'),button=menu?.querySelector('.select_readonly_input'),el=button?.querySelector('.sl-dropdown-toggle')??button;if(!el)throw new Error('TESTABILITY_GAP: numeric font-size menu отсутствует');const r=el.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width-4,y:a.y+b.y+r.y+r.height/2};})()`);await s.cdp.dispatchMouseClick(p.x,p.y);
 let target:{x:number;y:number}|null=null;await expect.poll(async()=>{target=await s.cdp.evaluate(`(()=>{${context}const e=[...doc.querySelectorAll('.select-dropdown .contextMenu-item')].find(e=>e.textContent.trim()===${JSON.stringify(String(size))}&&e.getBoundingClientRect().height>0);if(!e)return null;const r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);return!!target;}).toBe(true);await s.cdp.dispatchMouseClick(target!.x,target!.y);
 await expect.poll(async()=>s.cdp.evaluate(`(()=>{${context}const range=win.getSelection()?.rangeCount?win.getSelection().getRangeAt(0):null;if(!range)return false;const walker=doc.createTreeWalker(doc.querySelector('.label_input'),win.NodeFilter.SHOW_TEXT);let n,found=false;while(n=walker.nextNode())if(n.textContent&&range.intersectsNode(n)){found=true;if(Math.abs(parseFloat(win.getComputedStyle(n.parentElement).fontSize)-${size*96/72})>.02)return false;}return found;})()`)).toBe(true);
 // Меню может удержать focus: возвращаем его trusted click, не DOM focus().
 const input=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${context}const e=doc.querySelector('.label_input'),r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.left+6,y:a.y+b.y+r.top+6};})()`);await s.cdp.dispatchMouseClick(input.x,input.y);
}
async function geometry(s:R7Session):Promise<Geometry>{return s.cdp.evaluate(`(()=>{${context}const input=doc.querySelector('.label_input[contenteditable]');if(!input)throw new Error('TESTABILITY_GAP: редактор отсутствует');const box=input.getBoundingClientRect(),glyphs=[],walker=doc.createTreeWalker(input,win.NodeFilter.SHOW_TEXT),sizes=[],clipped=[];let n;while(n=walker.nextNode()){if(!n.textContent.trim())continue;const style=win.getComputedStyle(n.parentElement);for(let i=0;i<n.textContent.length;i++){if(!n.textContent[i].trim())continue;const range=doc.createRange();range.setStart(n,i);range.setEnd(n,i+1);const r=range.getBoundingClientRect();sizes.push(parseFloat(style.fontSize));glyphs.push({y:r.top+r.height/2,size:parseFloat(style.fontSize)});if(r.top<box.top-1||r.bottom>box.bottom+1||r.left<box.left-1||r.right>box.right+1)clipped.push(n.textContent[i]);}}const groups=[];for(const g of glyphs){let line=groups.find(l=>Math.abs(l.y-g.y)<Math.min(l.sizes[0],g.size)*.5);if(!line){line={y:g.y,sizes:[]};groups.push(line);}line.sizes.push(g.size);}groups.sort((a,b)=>a.y-b.y);return{lineSizes:groups.map(l=>l.sizes),text:input.innerText,height:box.height,clientHeight:input.clientHeight,scrollHeight:input.scrollHeight,clipped,sizes,dpr:win.devicePixelRatio,html:input.outerHTML,focus:input===doc.activeElement||input.contains(doc.activeElement),model:JSON.parse(controller.currentChartData.serialize())};})()`);}
async function closePanel(s:R7Session){const p=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${context}const r=controller.currentChart.canvas.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+r.x+10,y:a.y+b.y+r.y+10};})()`);await s.cdp.dispatchMouseClick(p.x,p.y);await expect.poll(async()=>s.cdp.evaluate(`(()=>{${context}return doc.querySelector('button.panel_button')?.classList.contains('selected')===true;})()`)).toBe(false);}
async function waitLabelFrame(s:R7Session){
 await expect.poll(async()=>{
  try { return await s.cdp.evaluate(`(()=>{${context}return true;})()`); }
  catch (error) {
   if (!/iframe scale\/border unsupported|transformed iframe ancestor/.test(String(error))) throw error;
   return false;
  }
 },{message:'TEST_PRECONDITION: завершение анимации окна редактора перед выбором метки'}).toBe(true);
}
async function checkGroupSize(s:R7Session,text:string){
 if(!(s.cdp instanceof CdpClient))throw Error('TEST_PRECONDITION: CDP');
 await openLabel(s,true);
 const labels=()=>s.cdp.evaluate<{size:number;lines:string[]}[]>(`(()=>{${context}
  return controller.currentChart.$datalabels._labels.filter(l=>l.visible()&&l.getContext()?.datasetIndex===0)
   .map(l=>({size:l.getModel().font.size,lines:l.getModel().lines}));})()`);
 const before=await labels();
 expect(before).toHaveLength(2);
 const font=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${context}
  const e=[...doc.querySelectorAll('.contextMenu .menu-option_name__limited')].find(e=>e.textContent.includes('pt')&&e.getBoundingClientRect().width);
  const r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
  return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);
 await s.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',...font,button:'none',buttons:0});
 await s.cdp.dispatchMouseClick(font.x,font.y);
 await s.cdp.evaluate(`(()=>{${context}
  const fields=[...doc.querySelectorAll('.contextMenu input')].filter(e=>e.value==='10'&&e.type==='text');
  if(fields.length!==1)throw Error('TEST_PRECONDITION: поле размера группы');
  const e=fields[0];e.value='22';
  for(const type of ['input','change'])e.dispatchEvent(new win.Event(type,{bubbles:true}));})()`);
 await expect.poll(async()=>(await labels()).map(l=>Math.abs(l.size-22*96/72)<.02)).toEqual([true,true]);
 const after=await labels();
 expect(after.map(l=>l.lines)).toEqual(before.map(l=>l.lines));
 await key(s,'Escape','Escape',27);
 await openLabel(s);
 const edited=await geometry(s);
 expect(edited.text).toBe(text);
 expect(edited.lineSizes).toHaveLength(text.split('\n').length);
 for(const line of edited.lineSizes){
  expect(line.length).toBeGreaterThan(0);
  for(const px of line)expect(Math.abs(px-22*96/72)).toBeLessThan(.02);
 }
 return {before,after,lineSizes:edited.lineSizes};
}
async function openLabel(s:R7Session,group=false){
 if(!(s.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP отсутствует');const cdp=s.cdp;
 if(task29048) await waitLabelFrame(s);
 await resetLabelSelectionNative(s);
 const timings=dispatchTimings.get(s)??[];dispatchTimings.set(s,timings);
 const state=async(stage:string)=>{const value=await s.cdp.evaluate<{type:string;count:number;main:{dataIndex:number;datasetIndex:number}|null;input:boolean;action:boolean;menu:boolean;drag:boolean}>(`(()=>{${context}const cm=controller.contextMenuController,selection=cm.selectionController.selection,c=selection.mainItem?.item?.getContext?.();return{type:selection.type,count:selection.getItems().length,main:c?{dataIndex:c.dataIndex,datasetIndex:c.datasetIndex}:null,input:!!doc.querySelector('.label_input[contenteditable]'),action:!!cm.activeMenu?.isActionInProcess,menu:[...doc.querySelectorAll('.contextMenu')].some(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;}),drag:!!doc.querySelector('.label-sample')};})()`);timings.push({stage,state:value,observedDate:Date.now(),observedMonotonic:performance.now()});if(value.drag)throw new Error('TESTABILITY_GAP: label drag вместо editing');return value;};
 const point=async()=>{let target:{x:number;y:number}|undefined;await expect.poll(async()=>{const before=await stableLabelTarget(s);if(!before.stable)return false;
  await cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.point.x-4,y:before.point.y,button:'none',buttons:0});await cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.point.x,y:before.point.y,button:'none',buttons:0});
  const after=await stableLabelTarget(s);if(!after.stable||!after.hover||Math.abs(after.point.x-before.point.x)>.5||Math.abs(after.point.y-before.point.y)>.5)return false;target=after.point;return true;
 },{message:'TEST_PRECONDITION: actual frame/canvas/label geometry stable <=0.5px до и после native hover'}).toBe(true);if(!target)throw new Error('TEST_PRECONDITION: target geometry не квалифицирована');return target;};
 const click=async(stage:string)=>{const target=await point();const before=await state(stage+'-before');if(stage==='edit'&&(before.type!=='label'||before.count!==2||before.main?.dataIndex!==0||before.main?.datasetIndex!==0||!before.menu||before.action||before.input))throw new Error('TESTABILITY_GAP: multi-label state изменился до второго click');const send=async(type:string)=>{const timing:{stage:string;type:string;sendDate:number;sendMonotonic:number;responseDate?:number;responseMonotonic?:number}={stage,type,sendDate:Date.now(),sendMonotonic:performance.now()};timings.push(timing);try{await cdp.call('Input.dispatchMouseEvent',{type,x:target.x,y:target.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}finally{timing.responseDate=Date.now();timing.responseMonotonic=performance.now();}};
 const baseline=await s.cdp.evaluate<number>(`(()=>{${context}return [...(win.__qaTextTrustedEvents??[])].reverse().find(e=>e.type==='mousedown')?.timeStamp??-1;})()`);
 // call() отправляет WebSocket message синхронно; ACK не является временем отпускания.
 const pressSettled=Promise.allSettled([send('mousePressed')]);let barrierError:unknown;let barrierMs=0;let releaseSettled:Promise<PromiseSettledResult<void>[]>;const barrierStarted=Date.now();
 try{await s.cdp.evaluate(`(async()=>{${context}const deadline=win.performance.now()+1000;while(!(win.__qaTextTrustedEvents??[]).some(e=>e.type==='mousedown'&&e.timeStamp>${baseline})){if(win.performance.now()>deadline)throw new Error('TESTABILITY_GAP: native mousedown не наблюдался');await new Promise(resolve=>win.requestAnimationFrame(resolve));}await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)));return 'observed-down-two-raf-input-barrier';})()`);}catch(error){barrierError=error;}finally{releaseSettled=Promise.allSettled([send('mouseReleased')]);barrierMs=Date.now()-barrierStarted;}
 const outcomes=(await Promise.all([pressSettled,releaseSettled])).flat(),errors=outcomes.filter(x=>x.status==='rejected').map(x=>String((x as PromiseRejectedResult).reason));timings.push({stage,barrierError:barrierError?String(barrierError):null,inputErrors:errors});if(barrierError||errors.length)throw new Error('TESTABILITY_GAP: native label input dispatch: '+JSON.stringify({barrierError:String(barrierError??''),errors}));
 const duration=await s.cdp.evaluate<number|null>(`(()=>{${context}const events=win.__qaTextTrustedEvents??[],up=[...events].reverse().find(e=>e.type==='mouseup'),down=[...events].reverse().find(e=>e.type==='mousedown'&&e.timeStamp<=up?.timeStamp);return up&&down?up.timeStamp-down.timeStamp:null;})()`);
 timings.push({stage,domHoldMs:duration,rafBarrierMs:barrierMs});
 // Ожидание отрисовки тоже входит во время, пока кнопка удерживается в редакторе.
 if(duration===null||!Number.isFinite(duration)||duration<0||duration>=200)throw new Error('TEST_PRECONDITION: native click duration вне короткого input domain: '+duration+' barrier='+barrierMs);
 await state(stage+'-after');};
 await click('select');let first:Awaited<ReturnType<typeof state>>|undefined;
 await expect.poll(async()=>{const current=await state('select-settled');if(current.type!=='label'||current.main?.dataIndex!==0||current.main?.datasetIndex!==0)return false;const accepted=(current.count===1&&current.input)||(current.count===2&&current.menu&&!current.action&&!current.input);if(accepted)first=current;return accepted;},{message:'TEST_PRECONDITION: первый click дал own input либо подтверждённые две метки/меню'}).toBe(true);
 if(group){expect(first?.count).toBe(2);expect(first?.input).toBe(false);return;}
 if(first?.input)return;
 // Это отдельный переход multi-selection -> один label, а не dblclick/retry.
 const selected=await state('edit-qualified');if(selected.type!=='label'||selected.count!==2||selected.main?.dataIndex!==0||selected.main?.datasetIndex!==0||!selected.menu||selected.action||selected.input)throw new Error('TESTABILITY_GAP: неподтверждённый переход multi-label -> edit');
 await click('edit');await expect.poll(async()=>{const current=await state('edit-settled');return current.type==='label'&&current.count===1&&current.main?.dataIndex===0&&current.main?.datasetIndex===0&&current.input;},{message:'TEST_PRECONDITION: отдельный click сузил selection до own метки и открыл input'}).toBe(true);
}
async function stableLabelTarget(s:R7Session){return s.cdp.evaluate<{point:{x:number;y:number};stable:boolean;hover:boolean}>(`(async()=>{${context}
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const sample=()=>{const chart=controller.currentChart,label=chart.$datalabels._labels.find(x=>x.visible()&&x.getContext()?.dataIndex===0&&x.getContext()?.datasetIndex===0),center=label?.getHitbox().center;if(!center||!label.getModel()?.lines?.length)throw new Error('TEST_PRECONDITION: actual first segment label absent');const a=rect(outer),b=rect(frame),r=rect(chart.canvas),x=r.x+center.x*r.width/chart.width,y=r.y+center.y*r.height/chart.height,point={x:a.x+b.x+x,y:a.y+b.y+y},hits={canvas:doc.elementFromPoint(x,y)===chart.canvas,plugin:outer.contentDocument.elementFromPoint(b.x+x,b.y+y)===frame,host:document.elementFromPoint(point.x,point.y)===outer};return{point,outer:a,frame:b,canvas:r,chart:{width:chart.width,height:chart.height,animating:chart.animating??null},bitmap:{width:chart.canvas.width,height:chart.canvas.height},currentHitbox:label.getHitbox(),finalHitbox:label.getHitbox(true),lines:label.getModel().lines,hover:chart.$datalabels._hovered===label,selection:chart.$selection?.selection?.type,hits,vector:[point.x,point.y,...Object.values(a),...Object.values(b),...Object.values(r),chart.width,chart.height]};};
 if(!win.__qaTextEventCapture){win.__qaTextEventCapture=true;win.__qaTextTrustedEvents=[];for(const type of ['mousemove','mousedown','mouseup','click','dblclick'])doc.addEventListener(type,e=>{if(!e.isTrusted)return;let state;try{state=sample();}catch(error){state={error:String(error)};}win.__qaTextTrustedEvents.push({timeStamp:e.timeStamp,observedMonotonic:win.performance.now(),observedDate:Date.now(),type:e.type,x:e.clientX,y:e.clientY,detail:e.detail,target:{tag:e.target?.tagName,id:e.target?.id,class:String(e.target?.className??'').slice(0,100)},state});if(win.__qaTextTrustedEvents.length>60)win.__qaTextTrustedEvents.shift();},true);}
 const samples=[];for(let i=0;i<3;i++){await new Promise(resolve=>win.requestAnimationFrame(resolve));samples.push(sample());}const last=samples[2],stable=samples.every(s=>Object.values(s.hits).every(Boolean)&&s.vector.every((v,i)=>Math.abs(v-last.vector[i])<=.5));win.__qaTextNativeStages??=[];win.__qaTextNativeStages.push({stage:'geometry',stable,samples});if(win.__qaTextNativeStages.length>20)win.__qaTextNativeStages.shift();return{point:last.point,stable,hover:last.hover};})()`);}

async function screenshot(s:R7Session,file:string,stage:string){if(!(s.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP отсутствует');const shot=await s.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,`-${stage}.png`),Buffer.from(shot.data,'base64'));}

async function hostModels(s:R7Session){return s.cdp.evaluate<unknown[]|null>(`(()=>{const w=document.querySelector('iframe[name="frameEditor"]')?.contentWindow,api=w?.Asc?.editor??w?.editor,d=api?.WordControl?.m_oLogicDocument;if(!d?.Slides?.[d.CurPage??0]?.cSld?.spTree)return null;return d.Slides[d.CurPage??0].cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>JSON.parse(o.m_sData));})()`);}
async function nativeSave(s:R7Session){const p=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await s.cdp.dispatchMouseClick(p.x,p.y);await key(s,'s','KeyS',83,2);}

// Read-only provenance gate: восстановленный чужой SDK content не очищается.
async function assertDocument(s:R7Session,file:string,count:number,evidence:Record<string,unknown>,stage:string){
 await expect.poll(async()=>{const state=await s.cdp.evaluate<{title:string|null;load:boolean;slides:number;count:number;paths:string[]}>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),w=outer?.contentWindow,api=w?.Asc?.editor??w?.editor,d=api?.WordControl?.m_oLogicDocument;const paths=[window,w].map(x=>{try{return x?.AscDesktopEditor?.LocalFileGetSourcePath?.();}catch{return null;}}).filter(x=>typeof x==='string'&&x.length);return{title:new URL(location.href).searchParams.get('title'),load:typeof api?.isDocumentLoadComplete==='function'?api.isDocumentLoadComplete():api?.isDocumentLoadComplete,slides:d?.Slides?.length??0,count:(d?.Slides??[]).reduce((n,s)=>n+s.cSld.spTree.filter(o=>o.isOleObject?.()).length,0),paths};})()`);evidence[stage]=state;return{title:state.title,load:state.load,slides:state.slides,count:state.count,bound:state.paths.length>0&&state.paths.every(p=>canonicalNativeFile(p)===canonicalNativeFile(file))};},{timeout:30000,message:`TEST_PRECONDITION: ${stage} actual source path, one slide, exact OLE count`}).toEqual({title:path.basename(file),load:true,slides:1,count,bound:true});
}
function canonicalNativeFile(value:string){let normalized=value.startsWith('file:///')?decodeURIComponent(value.slice(8)):value;const slash=String.fromCharCode(92),prefix=slash+slash+'?'+slash;if(normalized.startsWith(prefix))normalized=normalized.slice(prefix.length);return path.win32.normalize(normalized).toLowerCase();}

async function assertCreatedEditor(s:R7Session,evidence:Record<string,unknown>){await expect.poll(async()=>{const state=await s.cdp.evaluate<{id:unknown;chartType:unknown;datasets:unknown[]}>(`(()=>{${context}const m=JSON.parse(controller.currentChartData.serialize());return{id:m.id,chartType:m.chartType,datasets:m.datasets};})()`);evidence.createdEditor=state;return{identified:typeof state.id==='string'&&state.id.length>0,chartType:state.chartType,hasDataset:Array.isArray(state.datasets)&&state.datasets.length>0};},{message:'TEST_PRECONDITION: новая bar существует в editor до commit OLE'}).toEqual({identified:true,chartType:'bar',hasDataset:true});}
// Только actual renderer state; диагностические числа не становятся expected.
async function canvasDiagnostic(s:R7Session){return s.cdp.evaluate(`(()=>{${context}const chart=controller.currentChart,r=chart.canvas.getBoundingClientRect(),label=chart.$datalabels._labels.find(x=>x.visible()&&x.getContext()?.dataIndex===0&&x.getContext()?.datasetIndex===0),m=label?.getModel(),sx=r.width/chart.width,sy=r.height/chart.height;return{sourceTemplates:controller.getSegmentData({datasetIndex:0,pointIndex:0})?.options?.label?.templates,rawLabel:m?.rawLabel,chart:{width:chart.width,height:chart.height},bitmap:{width:chart.canvas.width,height:chart.canvas.height},css:{x:r.x,y:r.y,width:r.width,height:r.height},dpr:win.devicePixelRatio,scale:{x:sx,y:sy,bitmapX:chart.canvas.width/chart.width,bitmapY:chart.canvas.height/chart.height},label:m?{lines:m.lines,size:m.size,font:m.font,rotation:m.rotation,richTextLines:m.richTextLines?.map(l=>({width:l.width,height:l.height,ascent:l.ascent,descent:l.descent,segments:l.segments.map(s=>({text:s.text,font:s.font,width:s.width,ascent:s.ascent,descent:s.descent}))})),cssTextBlock:m.size?{width:m.size.width*sx,height:m.size.height*sy}:null,hitbox:label.getHitbox()}:null};})()`);}

async function nativeFailure(s:R7Session){return s.cdp.evaluate<Record<string,unknown>>(`(()=>{${context}const chart=controller.currentChart,hover=chart.$datalabels?._hovered,target=chart.$datalabels?._labels.find(x=>x.visible()&&x.getContext()?.dataIndex===0&&x.getContext()?.datasetIndex===0);const cm=controller.contextMenuController,labelInfo=label=>{if(!label)return null;const c=label.getContext(),m=label.getModel();return{context:{dataIndex:c?.dataIndex,datasetIndex:c?.datasetIndex,groupKey:c?.groupKey,datasetOrigin:c?.dataset?.origin,datasetType:c?.dataset?.type},rawOrigin:c?.dataset?.data?.[c?.dataIndex]?.options?.origin,model:m?{lines:m.lines,align:m.align,anchor:m.anchor,display:m.display,opacity:m.opacity}:null};};return{runtime:{datasets:chart.data.datasets.map((d,index)=>({index,type:d.type,origin:d.origin,point0Origin:d.data?.[0]?.options?.origin})),target:labelInfo(target),hover:labelInfo(hover),menu:{type:cm?.activeMenu?.constructor?.name,isActionInProcess:cm?.activeMenu?.isActionInProcess,isMenuOpened:cm?.activeMenu?.isMenuOpened,handleEvents:cm?.handleEvents,disableFirstSelection:cm?.selectionController?.disableFirstSelection,preSelectionType:cm?.selectionController?.preSelection?.type,selectionButton:cm?.selectionController?.selectionButton},events:chart.options.events,labelSamples:[...doc.querySelectorAll('.label-sample')].map(e=>({class:e.className,rect:{x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}}))},trustedEvents:win.__qaTextTrustedEvents,nativeStages:win.__qaTextNativeStages,selectionType:chart.$selection?.selection?.type,active:{tag:doc.activeElement?.tagName,class:doc.activeElement?.className},selection:win.getSelection()?.toString(),inputs:[...doc.querySelectorAll('[contenteditable]')].map(e=>({class:e.className,text:e.innerText,html:e.outerHTML.slice(0,2000)})),menus:[...doc.querySelectorAll('.contextMenu')].map(e=>({text:e.textContent,rect:{width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}})),hover:hover?{same:hover===target,context:{dataIndex:hover.getContext()?.dataIndex,datasetIndex:hover.getContext()?.datasetIndex},lines:hover.getModel()?.lines}:null,target:target?{lines:target.getModel()?.lines,hitbox:target.getHitbox()}:null};})()`);}

async function resetLabelSelectionNative(s:R7Session){if(!(s.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native CDP отсутствует');const p=await s.cdp.evaluate<{x:number;y:number}>(`(()=>{${context}const chart=controller.currentChart,r=chart.canvas.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();for(const local of [{x:5,y:5},{x:chart.width-5,y:5},{x:5,y:chart.height-5}]){if(chart.isPointInArea(local)||chart.$datalabels._labels.some(l=>l.visible()&&l.getHitbox().contains(local)))continue;const x=r.x+local.x*r.width/chart.width,y=r.y+local.y*r.height/chart.height,tx=a.x+b.x+x,ty=a.y+b.y+y;if(doc.elementFromPoint(x,y)!==chart.canvas||outer.contentDocument.elementFromPoint(b.x+x,b.y+y)!==frame||document.elementFromPoint(tx,ty)!==outer)continue;win.__qaTextNativeStages??=[];win.__qaTextNativeStages.push({stage:'reset',point:{x:tx,y:ty},selectionBefore:chart.$selection?.selection?.type});return{x:tx,y:ty};}throw new Error('TEST_PRECONDITION: uncovered empty canvas outside chartArea отсутствует');})()`);await s.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y,button:'none',buttons:0});await s.cdp.dispatchMouseClick(p.x,p.y);await expect.poll(async()=>s.cdp.evaluate(`(()=>{${context}return{labelSelection:controller.currentChart.$selection?.selection?.type==='label',hovered:!!controller.currentChart.$datalabels._hovered};})()`),{message:'TEST_PRECONDITION: native пустой canvas снимает label selection/hover'}).toEqual({labelSelection:false,hovered:false});}
