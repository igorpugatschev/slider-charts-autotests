import {mkdir,stat,writeFile} from "node:fs/promises";
import path from "node:path";
import {expect,test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {R7Application,type R7Session} from "../../../../src/r7/windows/r7-application.js";
// API только fixture. Двойной клик, выделение, шрифт и цвет — native UI.
// DOM Range/selection write, вызовы applyStyleToSelection здесь запрещены.
const ctx=`const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),doc=frame.contentDocument,win=frame.contentWindow,controller=win.SliderChartEditor.registry.getEditorController().getChartController(),data=controller.currentChartData;`;
const tableTextMode=process.env.SLIDER_PARTIAL_TABLE_TEXT??'literal';
if(!['literal','raw'].includes(tableTextMode))throw new Error('Нужен SLIDER_PARTIAL_TABLE_TEXT=literal|raw');
const boldAction=process.env.SLIDER_PARTIAL_BOLD_ACTION??'menu';
if(!['menu','hotkey'].includes(boldAction))throw new Error('Нужен SLIDER_PARTIAL_BOLD_ACTION=menu|hotkey');
const wholeMode=process.env.SLIDER_PARTIAL_WHOLE_SELECTION??'drag';if(!['drag','keyboard'].includes(wholeMode))throw new Error('Нужен whole selection drag/keyboard');
const types=(process.env.SLIDER_PARTIAL_TYPES??"bar,table").split(",");
for(const type of types)for(const count of [1,2])test(`28536: ${type}, ${count} символа частичного текста`,async()=>{
 test.setTimeout(300000);const options=loadR7Options();test.skip(!options.enabled,"Р-7 выключен");await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,`partial-label-${type}-${count}-${Date.now()}.pptx`);await createBlankPresentation(file);
 let session:R7Session|undefined;let debuggerProbe:FreezeProbe|undefined;const evidence:Record<string,unknown>={type,count,status:"running",scope:"native-prefix-bold-color",boldAction,tableTextMode:type==='table'?tableTextMode:undefined};
 try{
  session=await new R7Application(options).openPresentation(file);let slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();
  if(type==="table"){
   await session.cdp.evaluate(`(()=>{const doc=document.querySelector('iframe[name="frameEditor"]').contentDocument;doc.querySelector('#btn-create-table button').click();})()`);
   await expect.poll(async()=>{try{return(await protectedState(session!,type)).values;}catch{return null;}}).not.toBeNull();
   await session.cdp.evaluate(`(()=>{${ctx}data.data.values=${tableTextMode==='literal'?JSON.stringify([[{value:{v:11,m:'11',ct:{t:'n',fa:'General'}},customFormat:{label:{templates:[{before:'АБВГ',after:'',hideValue:true}]}}},{value:{v:22,m:'22',ct:{t:'n',fa:'General'}},customFormat:{label:{templates:[{before:'СОСЕД',after:'',hideValue:true}]}}}]]):JSON.stringify([[{value:{v:'АБВГ',m:'АБВГ',ct:{t:'s',fa:'General'}}},{value:{v:'СОСЕД',m:'СОСЕД',ct:{t:'s',fa:'General'}}}]])};data.data.columns={offset:0,sizes:[180,180],init:2,count:2};data.data.rows={offset:0,sizes:[80],init:1,count:1};controller.service.clearCache();controller.update();})()`);
  }else{
   await slider.openCreateChart();await slider.selectChartType(type);await slider.createChart();await slider.setData([[null,'К1','К2'],['Ряд',13,27]]);
   await session.cdp.evaluate(`(()=>{${ctx}controller.setDataLabelProperty({datasetIndex:0,pointIndex:0},'templates',[{before:'АБВГ',after:'',hideValue:true}]);controller.setDataLabelProperty({datasetIndex:0,pointIndex:1},'templates',[{before:'СОСЕД',after:'',hideValue:true}]);controller.update();})()`);
  }
  if(type!=='table')await closeDataEditor(session,evidence);
  debuggerProbe=await enableFreezeProbe(session,evidence);
  await keyboard(session,'Escape','Escape',27);const protectedBefore=await protectedState(session,type);evidence.protectedBefore=protectedBefore;if(type==='table'&&tableTextMode==='literal')expect(protectedBefore.values,'Независимые raw числа сохраняются под literal templates').toEqual([[11,22]]);
  expect(protectedBefore.neighbor,"Предпосылка: соседняя метка/ячейка существует").toBeDefined();
  await editLabel(session,type,evidence);const baseline=await letters(session);expect(baseline.map(x=>x.text).join('')).toBe('АБВГ');evidence.baseline=baseline;
  expect(baseline.every(x=>Number(x.weight)<600||x.weight==='normal'),"Предпосылка: начертание fixture обычное").toBe(true);
  await session.cdp.evaluate(`(()=>{${ctx}win.__qaPartialInput=doc.querySelector('.label_input[contenteditable],.cell-text[contenteditable="true"]');})()`);
  await selectPrefix(session,count);await expect.poll(async()=>selectedText(session!)).toBe('АБВГ'.slice(0,count));await waitMenu(session,true);
  if(boldAction==='hotkey')await keyboard(session,'b','KeyB',66,2);else await chooseBoldMenu(session,evidence);
  await expect.poll(async()=>(await letters(session!)).slice(0,count).every(x=>Number(x.weight)>=600||x.weight==='bold')).toBe(true);
  const bold=await letters(session);expect(bold.slice(count)).toEqual(baseline.slice(count));
  const color=await chooseColor(session,count,evidence);evidence.chosenColor=color;
  const styled=await letters(session);evidence.styled=styled;
  expect(await session.cdp.evaluate(`(()=>{${ctx}return win.__qaPartialInput===doc.querySelector('.label_input[contenteditable],.cell-text[contenteditable="true"]');})()`),"Редактор не перезагружен при оформлении").toBe(true);
  for(const letter of styled.slice(0,count))expect(letter.color).toBe(color);
  expect(styled.slice(count)).toEqual(baseline.slice(count));expect(styled.map(x=>x.text).join('')).toBe('АБВГ');
  await collapseSelectionNative(session,evidence);await waitMenu(session,false);
  expect(await letters(session)).toEqual(styled);
  await selectPrefix(session,count);await waitMenu(session,true);
  const menu=await session.cdp.evaluate<string>(`(()=>{${ctx}return doc.querySelector('.label_text_selection_menu')?.textContent??'';})()`);evidence.reselectedMenu=menu;expect(menu).toContain('Полужирный');
  evidence.wholeSelectionBefore=await session.cdp.evaluate(`(()=>{${ctx}return{selection:win.getSelection()?.toString(),activeElement:{id:doc.activeElement?.id,class:doc.activeElement?.className,editable:doc.activeElement?.isContentEditable}};})()`);evidence.wholeSelectionMode=wholeMode;try{if(session.cdp instanceof CdpClient){const shot=await bounded(session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'}));await writeFile(file.replace(/\.pptx$/,'-before-whole.png'),Buffer.from(shot.data,'base64'));}}catch(error){evidence.beforeWholeScreenshotError=String(error);}if(wholeMode==='drag')await mousePrefix(session,4,evidence);else{await keyboard(session,'Home','Home',36,2);await keyboard(session,'End','End',35,10);}await expect.poll(async()=>selectedText(session!)).toBe('АБВГ');evidence.wholeSelectionAfter=await selectedText(session);
  await expect.poll(async()=>session!.cdp.evaluate<string>(`(()=>{${ctx}return doc.querySelector('.label_text_selection_menu')?.textContent??'';})()`)).toContain('Различные начертания');
  await keyboard(session,'Escape','Escape',27);await waitMenu(session,false);
  expect(await protectedState(session,type)).toEqual(protectedBefore);
  await slider.saveChart();const expectedModels=await savedHostModels(session),mtime=(await stat(file)).mtimeMs;evidence.expectedDiskModels=expectedModels;expect(expectedModels).toHaveLength(1);await nativeSave(session);await expect.poll(async()=>{try{return{written:(await stat(file)).mtimeMs>mtime,models:(await inspectSliderShapes(file)).filter(x=>x.storage==='ole').map(x=>x.model)};}catch{return null;}},{timeout:30000,message:'Native CtrlS записал точную модель и одну OLE'}).toEqual({written:true,models:expectedModels});
  await debuggerProbe?.cleanup();debuggerProbe=undefined;await session.close({save:false});session=undefined;session=await new R7Application(options).openPresentation(file);slider=new SliderDiagramDriver(session.cdp);
  debuggerProbe=await enableFreezeProbe(session,evidence);await expect.poll(()=>savedHostModels(session!),{timeout:30000}).toEqual(expectedModels);await slider.openSliderTab();await slider.openExistingChart({allowModelMigration:true});expect(await protectedState(session,type)).toEqual(protectedBefore);
  await editLabel(session,type,evidence);const restored=await letters(session);evidence.restored=restored;expect(restored.map(letter=>({text:letter.text,weight:letter.weight,color:letter.color,family:letter.family}))).toEqual(styled.map(letter=>({text:letter.text,weight:letter.weight,color:letter.color,family:letter.family})));for(const [index,letter]of restored.entries()){expect(letter.size).toMatch(/px$/);expect(Math.abs(parseFloat(letter.size)-parseFloat(styled[index]!.size)),'Размер шрифта сохраняется с точностью вычисленного CSS0.001px').toBeLessThanOrEqual(.001);}await keyboard(session,'Escape','Escape',27);
  evidence.status=test.info().errors.length?'failed':'passed';
 }catch(error){evidence.status='failed';evidence.error=String(error);if(type==='table'&&tableTextMode==='raw')evidence.classification='RAW_VALUE_PARTIAL_ORACLE_REQUIRED';if(debuggerProbe)await debuggerProbe.onFailure(error);if(session){try{evidence.diagnostic=await session.cdp.evaluate(`(()=>{${ctx}return{activeElement:{id:doc.activeElement?.id,class:doc.activeElement?.className,editable:doc.activeElement?.isContentEditable},partialMenus:[...doc.querySelectorAll('.label_text_selection_menu')].map(e=>({text:e.textContent,display:win.getComputedStyle(e).display,visibility:win.getComputedStyle(e).visibility,opacity:win.getComputedStyle(e).opacity,hidden:e.hidden,rect:{width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}})),model:JSON.parse(data.serialize()),inputs:[...doc.querySelectorAll('[contenteditable]')].map(e=>({class:e.className,text:e.textContent,editable:e.contentEditable,html:e.outerHTML.slice(0,2000)})),menu:[...doc.querySelectorAll('.contextMenu')].map(e=>e.textContent),selection:win.getSelection()?.toString(),attempts:win.__qaPartialSelectionAttempts,protectedRanges:[...doc.querySelectorAll('.template-editable-element [data-range-id]')].map(e=>({id:e.getAttribute('data-range-id'),text:e.textContent,html:e.outerHTML.slice(0,2000)}))};})()`);}catch(e){evidence.diagnosticError=String(e);}if(session.cdp instanceof CdpClient)try{const shot=await session.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,'-failure.png'),Buffer.from(shot.data,'base64'));}catch(e){evidence.screenshotError=String(e);}}throw error;
 }finally{try{await debuggerProbe?.cleanup();evidence.errors=test.info().errors.map(x=>x.message);await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));}finally{await session?.close({save:false});}}
});
type Letter={text:string;weight:string;color:string;family:string;size:string};
async function letters(session:R7Session):Promise<Letter[]>{return session.cdp.evaluate(`(()=>{${ctx}const input=doc.querySelector('.label_input[contenteditable],.cell-text[contenteditable="true"]');if(!input)throw new Error('Редактор текста не открыт');const walker=doc.createTreeWalker(input,win.NodeFilter.SHOW_TEXT),result=[];let node;while(node=walker.nextNode()){const style=win.getComputedStyle(node.parentElement);for(const text of node.textContent)result.push({text,weight:style.fontWeight,color:style.color,family:style.fontFamily,size:style.fontSize});}return result;})()`);}
async function protectedState(session:R7Session,type:string){return session.cdp.evaluate<{values:unknown;neighbor:unknown}>(`(()=>{${ctx}return ${type==='table'?"{values:data.data.values.map(r=>r.map(c=>c.value?.v??c.value)),neighbor:data.data.values[0]?.[1]}":"{values:data.getDatasets().map(x=>x.values),neighbor:data.datasets[0]?.labelsOptions?.[1]}"};})()`);}
async function editLabel(session:R7Session,type:string,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${ctx}const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
 if(${JSON.stringify(type)}==='table'){const cell=doc.querySelector('.table_container .cell[data-cell]'),r=cell.getBoundingClientRect();return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};}
 const chart=controller.currentChart,label=chart.$datalabels._labels.find(x=>x.visible()&&x.getModel()?.lines?.join('')==='АБВГ'),center=label?.getHitbox().center,r=chart.canvas.getBoundingClientRect();if(!center)throw new Error('Метка АБВГ отсутствует');return{x:a.x+b.x+r.x+center.x*r.width/chart.width,y:a.y+b.y+r.y+center.y*r.height/chart.height};})()`);
 evidence.nativeEditTarget={type,...p};
 // Datalabel hover хранится plugin._hovered и не вычисляется заново на click.
 await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x-4,y:p.y,button:'none',buttons:0});
 await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y,button:'none',buttons:0});
 if(type!=='table')evidence.barHover=await session.cdp.evaluate(`(()=>{${ctx}const chart=controller.currentChart,r=chart.canvas.getBoundingClientRect(),hover=chart.$datalabels?._hovered;return{canvas:{x:r.x,y:r.y,width:r.width,height:r.height},hovered:!!hover,hoveredDataIndex:hover?.$context?.dataIndex,hoveredDatasetIndex:hover?.$context?.datasetIndex,inputCount:doc.querySelectorAll('.label_input[contenteditable]').length};})()`);

 for(const clickCount of [1,2])for(const event of ['mousePressed','mouseReleased'])await session.cdp.call('Input.dispatchMouseEvent',{type:event,x:p.x,y:p.y,button:'left',buttons:event==='mousePressed'?1:0,clickCount});
 await expect.poll(async()=>{try{return(await letters(session)).map(x=>x.text).join('');}catch{return '';}}).toBe('АБВГ');
}
async function selectPrefix(session:R7Session,count:number){
 await keyboard(session,'Home','Home',36,2);for(let i=0;i<count;i++)await keyboard(session,'ArrowRight','ArrowRight',39,8);
 const keyboardText=await selectedText(session);
 await session.cdp.evaluate(`(()=>{${ctx}win.__qaPartialSelectionAttempts={keyboard:${JSON.stringify(keyboardText)}};})()`);
 if(keyboardText!=='АБВГ'.slice(0,count)){
  await mousePrefix(session,count);
  const mouseText=await selectedText(session);
  await session.cdp.evaluate(`(()=>{${ctx}win.__qaPartialSelectionAttempts.mouse=${JSON.stringify(mouseText)};})()`);
 }
}
async function mousePrefix(session:R7Session,count:number,evidence?:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const p=await session.cdp.evaluate<{x:number;y:number;endX:number;inputHtml:string;firstHit:string;lastHit:string}>(`(()=>{${ctx}
  const input=doc.querySelector('.label_input[contenteditable],.cell-text[contenteditable="true"]');
  const walker=doc.createTreeWalker(input,win.NodeFilter.SHOW_TEXT),chars=[];let node;
  while(node=walker.nextNode())for(let i=0;i<node.textContent.length;i++){
   // Range только измеряет glyph bounds; native selection здесь не изменяется.
   const range=doc.createRange();range.setStart(node,i);range.setEnd(node,i+1);const r=range.getBoundingClientRect();chars.push({left:r.left,right:r.right,y:r.top+r.height/2});
  }
  if(chars.length!==4)throw new Error('Fixture: нужны четыре измеримые буквы');
  const first=chars[0],last=chars[${count-1}],a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
  const sx=first.left+.2,ex=last.right-.2,y=first.y,firstHit=doc.elementFromPoint(sx,y),lastHit=doc.elementFromPoint(ex,y);if(!input.contains(firstHit)||!input.contains(lastHit)||sx<0||ex>=win.innerWidth||y<0||y>=win.innerHeight)throw new Error('TESTABILITY_GAP: native drag endpoints не попадают в исходный visible input');return{x:a.x+b.x+sx,y:a.y+b.y+y,endX:a.x+b.x+ex,inputHtml:input.outerHTML.slice(0,2500),firstHit:firstHit.tagName,lastHit:lastHit.tagName};})()`);
 const phases:Array<{phase:string;status:string;x:number;y:number}>=[];if(evidence){evidence.wholeDragPoints=p;evidence.wholeDragPhases=phases;}
 const dispatch=async(phase:string,type:string,x:number,buttons:number)=>{phases.push({phase,status:'before',x,y:p.y});await (session.cdp as CdpClient).call('Input.dispatchMouseEvent',{type,x,y:p.y,button:'left',buttons,clickCount:1});phases.push({phase,status:'after',x,y:p.y});};
 await dispatch('press','mousePressed',p.x,1);for(let i=1;i<=5;i++)await dispatch('move'+i,'mouseMoved',p.x+(p.endX-p.x)*i/5,1);await dispatch('release','mouseReleased',p.endX,0);
}
async function closeDataEditor(session:R7Session,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const p=await session.cdp.evaluate<{x:number;y:number;hitTag:string}|null>(`(()=>{${ctx}if(!doc.querySelector('button.panel_button')?.classList.contains('selected'))return null;const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();for(const target of doc.querySelectorAll('[data-is-chart]')){const r=target.getBoundingClientRect();if(!r.width||!r.height)continue;for(const xf of [.15,.35,.65,.85])for(const yf of [.15,.35,.65,.85]){const x=r.x+r.width*xf,y=r.y+r.height*yf;if(x<0||y<0||x>=win.innerWidth||y>=win.innerHeight)continue;const hit=doc.elementFromPoint(x,y);if(hit?.closest('[data-is-chart]'))return{x:a.x+b.x+x,y:a.y+b.y+y,hitTag:hit.tagName};}}throw new Error('TESTABILITY_GAP: видимый native chart hit для закрытия панели не найден');})()`);
 if(p){evidence.panelCloseNativeTarget=p;await session.cdp.dispatchMouseClick(p.x,p.y);}
 await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}return doc.querySelector('button.panel_button')?.classList.contains('selected')===true;})()`),{timeout:10000,message:'native pointerdown на chart закрыл data panel'}).toBe(false);
}

async function selectedText(session:R7Session){return session.cdp.evaluate<string>(`(()=>{${ctx}return win.getSelection()?.toString()??'';})()`);}
async function waitMenu(session:R7Session,present:boolean){await expect.poll(async()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}return [...doc.querySelectorAll('.label_text_selection_menu')].some(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return false;for(let node=e;node;node=node.parentElement){const style=win.getComputedStyle(node);if(node.hidden||style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||Number(style.opacity)===0)return false;}return r.right>0&&r.bottom>0&&r.left<win.innerWidth&&r.top<win.innerHeight;});})()`),{timeout:10000}).toBe(present);}
async function collapseSelectionNative(session:R7Session,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 let point:{x:number;y:number}|null=null;
 await expect.poll(async()=>{point=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${ctx}const input=win.__qaPartialInput;if(!input?.isConnected)return null;const walker=doc.createTreeWalker(input,win.NodeFilter.SHOW_TEXT),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();let node;while(node=walker.nextNode()){for(let i=0;i<node.textContent.length;i++){const range=doc.createRange();range.setStart(node,i);range.setEnd(node,i+1);const r=range.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(r.width&&r.height&&x>=0&&y>=0&&x<win.innerWidth&&y<win.innerHeight&&input.contains(doc.elementFromPoint(x,y)))return{x:a.x+b.x+x,y:a.y+b.y+y};}}return null;})()`);return point!==null;},{timeout:10000,message:'Видимый glyph native caret click внутри прежнего input'}).toBe(true);
 evidence.collapseNativeTarget=point;await session.cdp.dispatchMouseClick(point!.x,point!.y);
 await expect.poll(async()=>selectedText(session),{timeout:10000,message:'Native glyph click свернул выделение текста'}).toBe('');
 evidence.selectionAfterNativeCollapse=await selectedText(session);
 const focused=await session.cdp.evaluate<boolean>(`(()=>{${ctx}return win.__qaPartialInput===doc.activeElement||win.__qaPartialInput?.contains(doc.activeElement);})()`);evidence.collapseInputFocused=focused;expect(focused,'Native caret click вернул focus прежнему input').toBe(true);
 // Source isInteracting имеет250ms grace; повторное native перемещение caret после него.
 await new Promise(resolve=>setTimeout(resolve,300));await keyboard(session,'ArrowRight','ArrowRight',39);await expect.poll(()=>selectedText(session)).toBe('');
}
async function chooseColor(session:R7Session,count:number,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 const prefix='АБВГ'.slice(0,count);evidence.selectionBeforeColor=await selectedText(session);
 if(await selectedText(session)!==prefix){await selectPrefix(session,count);evidence.colorNativeReselection=true;}
 await expect.poll(async()=>selectedText(session)).toBe(prefix);await waitMenu(session,true);
 const locate=async(stage:'fill'|'palette'|'option')=>session.cdp.evaluate<{x:number;y:number;color:string}|null>(`(async()=>{${ctx}
 const candidates=stage==='fill'?[...doc.querySelectorAll('.label_text_selection_menu .select_readonly_input')].filter(e=>e.textContent.trim()==='Цвет'):stage==='palette'?[...doc.querySelectorAll('.label_text_selection_menu .contextMenu .select_readonly_input')].filter(e=>e.querySelector('.color')):[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].filter(e=>{const c=e.querySelector('.color');return c&&!['rgb(0, 0, 0)','rgb(255, 255, 255)','rgba(0, 0, 0, 0)'].includes(win.getComputedStyle(c).backgroundColor);});
 for(const e of candidates){const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!r.width||!r.height||x<0||y<0||x>=win.innerWidth||y>=win.innerHeight||!e.contains(doc.elementFromPoint(x,y)))continue;
 await new Promise(resolve=>win.requestAnimationFrame(resolve));const next=e.getBoundingClientRect();if(Math.abs(next.x-r.x)>.5||Math.abs(next.y-r.y)>.5||!e.contains(doc.elementFromPoint(x,y)))continue;
 const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),c=e.querySelector('.color');return{x:a.x+b.x+x,y:a.y+b.y+y,color:c?win.getComputedStyle(c).backgroundColor:''};}return null;})()`.replaceAll("stage===",`${JSON.stringify(stage)}===`));
 const clickStage=async(stage:'fill'|'palette'|'option')=>{let target:Awaited<ReturnType<typeof locate>>=null;await expect.poll(async()=>{target=await locate(stage);return target!==null;},{timeout:15000,message:'Видимый native color target: '+stage}).toBe(true);const point=target!;evidence['colorNativeTarget'+stage]=point;await (session.cdp as CdpClient).dispatchMouseClick(point.x,point.y);return point;};
 await clickStage('fill');await clickStage('palette');const option=await clickStage('option');
 await expect.poll(async()=>(await letters(session)).slice(0,count).every(x=>x.color===option.color)).toBe(true);return option.color;
}
async function keyboard(session:R7Session,key:string,code:string,virtual:number,modifiers=0){if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:virtual,modifiers});}
async function nativeSave(session:R7Session){if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),r=outer.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=outer.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(p.x,p.y);await keyboard(session,'s','KeyS',83,2);}

type FreezeProbe={onFailure(error:unknown):Promise<void>;cleanup():Promise<void>};
async function bounded<T>(operation:Promise<T>,ms=5000):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([operation,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Diagnostic CDP deadline')),ms);})]);}finally{clearTimeout(timer);}}
async function enableFreezeProbe(session:R7Session,evidence:Record<string,unknown>):Promise<FreezeProbe|undefined>{
 if(!(session.cdp instanceof CdpClient)){evidence.debuggerAvailability='NO_NATIVE_CDP';return undefined;}
 const cdp=session.cdp,parsed=cdp.captureEvents('Debugger.scriptParsed',500),paused=cdp.captureEvents('Debugger.paused',10);let enabled=false;
 const collect=()=>{const urls=new Map(parsed.events.map(event=>[String(event.scriptId),String(event.url??'').split(/[?#]/)[0]!.slice(0,400)]));return paused.events.map(event=>({reason:event.reason,frames:(Array.isArray(event.callFrames)?event.callFrames:[]).slice(0,20).map(raw=>{const frame=raw as {functionName?:string;url?:string;location?:{scriptId?:string;lineNumber?:number;columnNumber?:number}};return{functionName:frame.functionName??'',url:(frame.url??urls.get(String(frame.location?.scriptId))??'').split(/[?#]/)[0]!.slice(0,400),line:frame.location?.lineNumber,column:frame.location?.columnNumber};})}));};
 try{await bounded(cdp.call('Debugger.enable'));enabled=true;evidence.debuggerAvailability='ENABLED';}catch(error){evidence.debuggerAvailability=String(error);parsed.stop();paused.stop();return undefined;}
 return{
  async onFailure(error){
   evidence.debuggerPausedBeforeProbe=collect();
   if(/CDP timeout|Diagnostic CDP deadline/.test(String(error))){
    try{await bounded(cdp.call('Debugger.pause'));await new Promise(resolve=>setTimeout(resolve,150));}catch(pauseError){evidence.debuggerPauseError=String(pauseError);}
    evidence.debuggerPausedProbe=collect();
    try{await bounded(cdp.call('Debugger.resume'));}catch(resumeError){evidence.debuggerResumeError=String(resumeError);}
    try{evidence.runtimeResponsiveAfterResume=await bounded(cdp.evaluate<boolean>('1===1'));}catch(probeError){evidence.runtimeProbeError=String(probeError);}
   }
  },
  async cleanup(){if(enabled){try{await bounded(cdp.call('Debugger.resume'));}catch(error){evidence.debuggerCleanupResumeError=String(error);}try{await bounded(cdp.call('Debugger.disable'));}catch(error){evidence.debuggerCleanupDisableError=String(error);}}evidence.debuggerPausedFinal=collect();parsed.stop();paused.stop();}
 };
}

async function chooseBoldMenu(session:R7Session,evidence:Record<string,unknown>){
 if(!(session.cdp instanceof CdpClient))throw new Error('Native CDP отсутствует');
 let p:{x:number;y:number;label:string}|null=null;
 await expect.poll(async()=>{p=await session.cdp.evaluate<{x:number;y:number;label:string}|null>(`(()=>{${ctx}const menu=doc.querySelector('.label_text_selection_menu'),buttons=[...menu?.querySelectorAll('.select_readonly_input')??[]],button=buttons.find(e=>/(обыч|нормал|начертан)/i.test(e.textContent.trim()));if(!button)return null;const r=button.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!r.width||!r.height||!button.contains(doc.elementFromPoint(x,y)))return null;return{x:a.x+b.x+x,y:a.y+b.y+y,label:button.textContent.trim()};})()`);return !!p;},{timeout:10000,message:'Native начертание в меню частичного выделения доступно'}).toBe(true);
 evidence.boldMenuTarget=p;await session.cdp.dispatchMouseClick(p!.x,p!.y);
 let option:{x:number;y:number}|null=null;
 await expect.poll(async()=>{option=await session.cdp.evaluate<{x:number;y:number}|null>(`(()=>{${ctx}const item=[...doc.querySelectorAll('.select-dropdown .contextMenu-item')].find(e=>e.textContent.trim()==='Полужирный'&&e.getBoundingClientRect().width>0),r=item?.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();if(!r?.width||!r.height||!item.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return null;return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);return !!option;},{timeout:10000,message:'Штатный пункт Полужирный видим и получает native hit'}).toBe(true);
 await session.cdp.dispatchMouseClick(option!.x,option!.y);evidence.boldMenuActionAcknowledged=true;
}

async function savedHostModels(session:R7Session){return session.cdp.evaluate<unknown[]>(`(()=>{const win=document.querySelector('iframe[name="frameEditor"]').contentWindow,api=win.Asc?.editor??win.editor,logic=api.WordControl.m_oLogicDocument;return logic.Slides[logic.CurPage??0].cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>JSON.parse(o.m_sData));})()`);}
