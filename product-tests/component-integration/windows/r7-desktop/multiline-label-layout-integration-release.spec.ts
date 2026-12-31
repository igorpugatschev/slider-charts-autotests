import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {loadR7Options} from '../../../../src/config/r7-options.js';
import {createBlankPresentation} from '../../../../src/presentation/blank-presentation.js';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';
import {SliderDiagramDriver} from '../../../../src/r7/slider/slider-diagram-driver.js';
import {R7Application,type R7Session} from '../../../../src/r7/windows/r7-application.js';

// INTEGRATION: fixture и открытие actual option через API. Это НЕ native/E2E.
// Oracle — расстояния одинаковых HHHH в DOM Range и canvas pixels; source height не oracle.
const ctx=`const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer.contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),doc=frame.contentDocument,win=frame.contentWindow,c=win.SliderChartEditor.registry.getEditorController().getChartController(),chart=c.currentChart;`;
const cases=[{id:'plain4',sizes:[20,20,20,20],rich:false},{id:'richuniform4',sizes:[20,20,20,20],rich:true},{id:'richmixed4',sizes:[20,18,20,20],rich:true}];
type Metrics={canvas:{rows:{center:number;start:number;end:number}[];scale:number;dpr:number;bitmap:unknown;css:unknown};dom?:{rows:{center:number;text:string;sizes:number[]}[];html:string;box:unknown;scrollWidth:number;clientWidth:number};[key:string]:unknown};
for(const variant of cases)test(`TEXT-HEIGHT-001 integration: ${variant.id}`,async()=>{
 test.setTimeout(180000);const options=loadR7Options();test.skip(!options.enabled,'Р-7 выключен');await mkdir(options.artifactRoot,{recursive:true});
 const file=path.join(options.artifactRoot,`multiline-layout-integration-${variant.id}-${Date.now()}.pptx`),evidence:Record<string,unknown>={scope:'INTEGRATION, NOT native/E2E',variant,units:{fixtureSizes:'pt',modelSizes:'CSS px (pt * 96/72)',comparison:'CSS px',fillAlpha:'percent 100'},oracle:'Developer 1043494 WYSIWYG; одинаковые HHHH, сравнение соседних строк одинакового размера, tolerance 1 CSS px',status:'running'};let session:R7Session|undefined;
 try{
  await createBlankPresentation(file);session=await new R7Application(options).openPresentation(file);
  await expect.poll(async()=>{
   const blank=await session!.cdp.evaluate<{paths:string[];title:string|null;load:boolean;slides:number;count:number}>(`(()=>{const o=document.querySelector('iframe[name="frameEditor"]'),w=o?.contentWindow,a=w?.Asc?.editor??w?.editor,d=a?.WordControl?.m_oLogicDocument;const paths=[window,w].map(x=>{try{return x?.AscDesktopEditor?.LocalFileGetSourcePath?.();}catch{return null;}}).filter(x=>typeof x==='string'&&x.length);return{paths,title:new URL(location.href).searchParams.get('title'),load:typeof a?.isDocumentLoadComplete==='function'?a.isDocumentLoadComplete():a?.isDocumentLoadComplete===true,slides:d?.Slides?.length??0,count:(d?.Slides??[]).flatMap(s=>s.cSld.spTree).filter(x=>x.isOleObject?.()).length};})()`);
   evidence.blank=blank;return{title:blank.title,load:blank.load,slides:blank.slides,count:blank.count,bound:blank.paths.length>0&&blank.paths.every(p=>canonicalNativeFile(p)===canonicalNativeFile(file))};
  },{timeout:30000,intervals:[100,250,500,1000],message:'TEST_PRECONDITION: SDK ready, owned exact source path, one blank slide / zero OLE'}).toEqual({title:path.basename(file),load:true,slides:1,count:0,bound:true});
  const driver=new SliderDiagramDriver(session.cdp);await driver.openSliderTab();await driver.openCreateChart();await driver.selectChartType('bar');await driver.createChart();await driver.setData([[null,'К1','К2'],['Ряд',13,27]]);
  await session.cdp.evaluate(`(()=>{${ctx}const origin={datasetIndex:0,pointIndex:0},font={...c.getSegmentData(origin).options.label.font,size:${20*96/72},family:'Arial',weight:'normal',style:'normal'};c.setDataLabelProperty(origin,'font',font);c.setDataLabelProperty(origin,'hideBackground',true);c.setDataLabelProperty(origin,'rotation',0);c.setDataLabelProperty(origin,'templates',[{before:'HHHH\\nHHHH\\nHHHH\\nHHHH',after:'',hideValue:true,${variant.rich?'parts:'+JSON.stringify(variant.sizes.flatMap((size,i)=>[{text:'HHHH',font:{size:size*96/72,family:'Arial',weight:'normal',style:'normal'},color:'#ff00ff'},...(i<3?[{text:'\n'}]:[])])):''}}]);c.update();})()`);
  // Цвет задаётся только fixture до baseline; actual drawing не перехватывается.
  if(!variant.rich)await session.cdp.evaluate(`(()=>{${ctx}const o={datasetIndex:0,pointIndex:0};c.setDataLabelProperty(o,'color',{type:'solid',colors:[{value:'#ff00ff',alpha:100}]});c.update();})()`);
  await expect.poll(async()=>session!.cdp.evaluate(`(()=>{${ctx}return chart.$datalabels._labels.some(l=>l.visible()&&l.getContext().dataIndex===0&&l.getContext().datasetIndex===0&&l.getModel().lines.length===4);})()`),{message:'TEST_PRECONDITION: four actual canvas lines'}).toBe(true);
  const canvas=await measure(session,false);evidence.canvasBaseline=canvas;await shot(session,file,'canvas');
  expect(canvas.canvas.rows,'TEST_PRECONDITION: unique magenta raster has four separated rows').toHaveLength(4);
  evidence.opening=await session.cdp.evaluate(`(()=>{${ctx}const label=chart.$datalabels._labels.find(l=>l.visible()&&l.getContext().dataIndex===0&&l.getContext().datasetIndex===0),menu=c.contextMenuController.menus.find(m=>m.constructor.id==='DatalabelsContextMenu');if(!menu)throw Error('TEST_PRECONDITION: actual DatalabelsContextMenu absent');const item={item:label},selection={mainItem:item,getItems:()=>[item]},context=menu.getContext({chartController:c,selection,preSelection:selection},{type:'click',chart,native:new win.MouseEvent('click'),x:0,y:0});const raw=menu.options.click.find(x=>(x.option??x).constructor.name==='EditLabelTemplateOption')??menu.options.click.find(x=>(x.option??x).type==='action');const option=raw?.option??raw;if(!option?.action)throw Error('TEST_PRECONDITION: actual EditLabelTemplateOption absent');option.action(context,()=>{});return{menuId:menu.constructor.id,option:option.constructor.name,seam:'programmatic actual getContext/action',selection:1};})()`);
  await expect.poll(async()=>session!.cdp.evaluate(`(()=>{${ctx}return !!doc.querySelector('.label_input[contenteditable]');})()`)).toBe(true);
  const metrics=await measure(session,true);evidence.metrics=metrics;await shot(session,file,'input');
  expect(metrics.dom!.rows.map(r=>r.text),'TEST_PRECONDITION: exactly four literal lines without trailing blank').toEqual(['HHHH','HHHH','HHHH','HHHH']);
  expect(metrics.dom!.scrollWidth-metrics.dom!.clientWidth,'TEST_PRECONDITION: no wrapping').toBeLessThanOrEqual(1);
  for(let i=1;i<4;i++){
   // Разные font ink offsets нельзя объявлять дефектом по Range center. Сравниваем equal-font соседей.
   if(variant.sizes[i]!==variant.sizes[i-1])continue;
   const domGap=metrics.dom!.rows[i]!.center-metrics.dom!.rows[i-1]!.center,canvasGap=canvas.canvas.rows[i]!.center-canvas.canvas.rows[i-1]!.center;
   evidence.comparisons??=[];
   (evidence.comparisons as unknown[]).push({rows:[i,i+1],domGap,canvasGap,error:Math.abs(domGap-canvasGap)});
   expect.soft(Math.abs(domGap-canvasGap),`WYSIWYG строки ${i}/${i+1}, CSS px`).toBeLessThanOrEqual(1);
  }
  evidence.status=test.info().errors.length?'FAIL_LAYOUT_REVIEW':'PASS';
 }catch(error){evidence.status=/TEST_PRECONDITION/.test(String(error))?'TEST_PRECONDITION':'INCONCLUSIVE';evidence.error=String(error);if(session)try{await shot(session,file,'failure');}catch(shotError){evidence.screenshotError=String(shotError);}throw error;
 }finally{await writeFile(file.replace(/\.pptx$/,'.json'),JSON.stringify(evidence,null,2));await session?.close({save:false});}
});
async function measure(s:R7Session,withDom:boolean):Promise<Metrics>{return s.cdp.evaluate(`(()=>{${ctx}const canvas=chart.canvas,r=canvas.getBoundingClientRect(),scale=r.height/canvas.height,image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),bands=[];let start=-1;for(let y=0;y<canvas.height;y++){let count=0;for(let x=0;x<canvas.width;x++){const p=(y*canvas.width+x)*4;if(image.data[p]>180&&image.data[p+1]<100&&image.data[p+2]>180&&image.data[p+3]>150)count++;}if(count>=3&&start<0)start=y;if((count<3||y===canvas.height-1)&&start>=0){const end=count<3?y-1:y;bands.push({start:start*scale,end:(end+1)*scale,center:(start+end+1)/2*scale});start=-1;}}const result={canvas:{rows:bands,scale,dpr:win.devicePixelRatio,bitmap:{width:canvas.width,height:canvas.height},css:{width:r.width,height:r.height},label:chart.$datalabels._labels.find(l=>l.getContext().dataIndex===0&&l.getContext().datasetIndex===0)?.getModel()?.lines}};if(${withDom}){const input=doc.querySelector('.label_input[contenteditable]'),walker=doc.createTreeWalker(input,win.NodeFilter.SHOW_TEXT),rows=[];let node;while(node=walker.nextNode())for(let i=0;i<node.textContent.length;i++){const char=node.textContent[i];if(char==='\\n')continue;const range=doc.createRange();range.setStart(node,i);range.setEnd(node,i+1);const b=range.getBoundingClientRect(),center=b.top+b.height/2,size=parseFloat(win.getComputedStyle(node.parentElement).fontSize);let row=rows.find(x=>Math.abs(x.center-center)<1);if(!row){row={center,text:'',sizes:[]};rows.push(row);}row.text+=char;row.sizes.push(size);}rows.sort((a,b)=>a.center-b.center);const b=input.getBoundingClientRect();result.dom={rows,html:input.outerHTML,box:{x:b.x,y:b.y,width:b.width,height:b.height},scrollWidth:input.scrollWidth,clientWidth:input.clientWidth};}return result;})()`);}
async function shot(s:R7Session,file:string,stage:string){if(!(s.cdp instanceof CdpClient))throw Error('TEST_PRECONDITION: native CDP screenshot unavailable');const data=await s.cdp.call<{data:string}>('Page.captureScreenshot',{format:'png'});await writeFile(file.replace(/\.pptx$/,`-${stage}.png`),Buffer.from(data.data,'base64'));}

function canonicalNativeFile(value:string){let normalized=value.startsWith('file:///')?decodeURIComponent(value.slice(8)):value;const slash=String.fromCharCode(92),prefix=slash+slash+'?'+slash;if(normalized.startsWith(prefix))normalized=normalized.slice(prefix.length);return path.win32.normalize(normalized).toLowerCase();}
