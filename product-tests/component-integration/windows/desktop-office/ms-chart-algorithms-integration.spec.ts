import {createHash} from 'node:crypto';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,test} from '@playwright/test';
import {CdpClient} from '../../../../src/r7/cdp/cdp-client.js';

// Actual installed MS controller/menu/renderer. Программное selection seam — не native E2E.
const ctx=`const e=window.__msAlgorithmsEditor,c=e.chartEditor.getChartController(),chart=c.currentChart,data=c.currentChartData;`;
type Evidence=Record<string,unknown>;
type Arrow={caption:string;visible:boolean;area:number;points:{x:number;y:number}[];from:{datasetIndex:number;index:number};to:{datasetIndex:number;index:number};raw:unknown;targetPoints:{y:number;radius:number}[]};
type Bar={point:number;dataset:number;width:number;height:number;x:number;y:number;base:number;fill:number[];radii:{topLeft:number;topRight:number;bottomLeft:number;bottomRight:number}};
type Segment={color:string;width:number;dash:number[]};
test.describe('MS common chart algorithms / integration',()=>{
 test.describe.configure({mode:'default',retries:0});
 test('28428: all minimum, subset maximum, 0/50/100 и upper-segment clamp',async()=>withOwned('bar',async(cdp,evidence)=>{
  await seed(cdp,[[12,12,36],[20,70,20]]);
  const zero=await rounding(cdp,[0,1,2],0);evidence.zero=zero;
  const columns=columnEnds(zero);
  if(columns.length!==3||columns.some(x=>x.top===x.bottom||x.top.width<=0||x.top.height<=0))throw Error('TEST_PRECONDITION: три stacked columns с двумя положительными segments');
  evidence.zeroRaster=await assertRoundedRaster(cdp,zero,new Map(columns.map(x=>[x.point,0])));
  const all50=await rounding(cdp,[0,1,2],50),allColumns=columnEnds(all50);
  const shared=Math.min(...allColumns.flatMap(x=>[limit(x.top),limit(x.bottom)]));evidence.all50={shared,bars:all50};
  evidence.all50Raster=await assertRoundedRaster(cdp,all50,new Map(allColumns.map(x=>[x.point,shared/2])));
  const partial=await rounding(cdp,[0,2],100),partialColumns=columnEnds(partial);
  const subsetMax=Math.max(...partialColumns.filter(x=>x.point!==1).flatMap(x=>[limit(x.top),limit(x.bottom)]));evidence.partial100={subsetMax,bars:partial};
  // Неизменённая колонка сохраняет прежний вид в пределах fixed1CSSpx raster margin.
  evidence.partial100Raster=await assertRoundedRaster(cdp,partial,new Map([[0,subsetMax],[1,shared/2],[2,subsetMax]]));
  const reset=await rounding(cdp,[0,2],0);evidence.partial0=reset;
  evidence.partial0Raster=await assertRoundedRaster(cdp,reset,new Map([[0,0],[1,shared/2],[2,0]]));
 }));
 for(const f of [{id:'positive',values:[20,35,50],caption:'+30'},{id:'negative',values:[50,35,20],caption:'-30'},{id:'zero',values:[20,25,20],caption:'+0'}])test(`28306: TOTAL ${f.id}, raw K1→K3`,async()=>withOwned('line',async(cdp,evidence)=>{
  await seed(cdp,[f.values]);
  const arrow=await addArrow(cdp,false,0,0,0,2);evidence.arrow=arrow;
  assertArrow(arrow,f.caption);expect(arrow.from.index).toBe(0);expect(arrow.to.index).toBe(2);
  expect(arrow.from.datasetIndex).toBe(arrow.to.datasetIndex);
  expect(await values(cdp)).toEqual([f.values]);
 }));
 for(const blanks of [0,1,2])test(`27740: LEVEL, ${blanks} начальных пустых рядов, hide/restore`,async()=>withOwned('line',async(cdp,evidence)=>{
  const rows=[...Array.from({length:blanks},()=>[null,null,null]),[20,25,30],[50,55,60]];
  await seed(cdp,rows);
  const initial=await addArrow(cdp,true,blanks,1,blanks+1,1);evidence.initial=initial;assertArrow(initial,'+30');
  expect(await values(cdp)).toEqual(rows);
  if(blanks){
   await cdp.evaluate(`(()=>{${ctx}c.contextService.updateContext('hiddenColsNRows',{hiddenRows:${JSON.stringify(Array.from({length:blanks},(_,i)=>i+1))}});data.resolve(true);c.update();})()`);
   const hidden=await readArrow(cdp);evidence.hidden=hidden;assertArrow(hidden,'+30');expect(hidden.raw).toEqual(initial.raw);
   await cdp.evaluate(`(()=>{${ctx}c.contextService.updateContext('hiddenColsNRows',{hiddenRows:[]});data.resolve(true);c.update();})()`);
   const restored=await readArrow(cdp);evidence.restore=restored;assertArrow(restored,'+30');expect(restored.raw).toEqual(initial.raw);
  }
  expect(await values(cdp)).toEqual(rows);
 }));
 test('28074: actual segment menu, single/multiple scope и соседи',async()=>withOwned('line',async(cdp,evidence)=>{
  await seed(cdp,[[10,20,30,40]]);const baseline=await readSegments(cdp);evidence.baseline=baseline;
  await styleSegments(cdp,[1],'#ff00ff',6,[4,2]);const single=await readSegments(cdp);evidence.single=single;
  expect(single[0]!.color).toBe('#ff00ffff');expect(single[0]!.width).toBeGreaterThan(baseline[0]!.width);
  expect(single[0]!.dash.some(x=>x>0)).toBe(true);expect(single.slice(1)).toEqual(baseline.slice(1));
  await styleSegments(cdp,[1,3],'#00aa00',8,[6,3]);const multiple=await readSegments(cdp);evidence.multiple=multiple;
  expect(multiple[0]!.color).toBe('#00aa00ff');expect(multiple[2]!.color).toBe('#00aa00ff');
  expect(multiple[0]!.width).toBe(multiple[2]!.width);expect(multiple[0]!.dash).toEqual(multiple[2]!.dash);
  expect(multiple[1]).toEqual(baseline[1]);expect(await values(cdp)).toEqual([[10,20,30,40]]);
 }));
});

async function withOwned(kind:'bar'|'line',run:(cdp:CdpClient,evidence:Evidence)=>Promise<void>){
 test.skip(process.env.MS_OFFICE_ALGORITHMS_INTEGRATION!=='1'||process.env.SLIDER_MS_OWNED_FIXTURE!=='1','Требуется explicit MS opt-in');
 test.skip(process.env.MS_OFFICE_CHART_KIND!==kind,`Нужен отдельный owned ${kind} fixture`);test.setTimeout(90000);
 const endpoint=process.env.MS_OFFICE_CDP_ENDPOINT,installed=process.env.MS_OFFICE_INSTALLED_EDITOR_PATH,owned=process.env.MS_OFFICE_OWNED_MODEL_SHA256?.toLowerCase();
 if(!endpoint||!installed||!owned||!/^[a-f0-9]{64}$/.test(owned))throw Error('TEST_PRECONDITION: endpoint/exactpath/owned SHA256 обязательны');
 const url=new URL(endpoint);if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/')throw Error('TEST_PRECONDITION: только локальный endpoint');
 if(!path.win32.isAbsolute(installed)||!/ChartEditorWeb[\\/]editor\.html$/i.test(installed))throw Error('TEST_PRECONDITION: actual MS installed path');
 const marker=path.join(test.info().project.outputDir,`ms-algorithms-${owned}.cleanup-failed`);let failed=false;try{await access(marker);failed=true;}catch(err){if((err as NodeJS.ErrnoException).code!=='ENOENT')throw err;}test.skip(failed,'CleanupFAIL предыдущего case');
 const targets=await(await fetch(new URL('json/list',url),{signal:AbortSignal.timeout(10000)})).json() as {url:string;webSocketDebuggerUrl:string;id:string}[];
 const all=targets.filter(t=>/\/editor\.html(?:[?#]|$)/i.test(t.url));if(all.length!==1)throw Error('TEST_PRECONDITION: один editor.html');
 const target=all[0]!;if(!target.url.startsWith('file:')||canonical(fileURLToPath(target.url))!==canonical(installed))throw Error('TEST_PRECONDITION: exact MS file URL');
 const out=test.info().outputPath('ms-algorithms');await mkdir(out,{recursive:true});const cdp=await CdpClient.connect(target.webSocketDebuggerUrl,15000);
 const evidence:Evidence={scope:'actual MS integration; не native/E2E',kind,target:target.id,url:target.url,owned,status:'NOT_RUN'};let original:string|undefined,bound=false;
 try{
  const p=await cdp.call<{result:{objectId?:string}}>('Runtime.evaluate',{expression:'SliderChartEditor.prototype',objectGroup:'ms-algorithms'});if(!p.result.objectId)throw Error('TEST_PRECONDITION: actual prototype');
  const q=await cdp.call<{objects:{objectId:string}}>('Runtime.queryObjects',{prototypeObjectId:p.result.objectId,objectGroup:'ms-algorithms'});
  const b=await cdp.call<{result:{value?:number};exceptionDetails?:unknown}>('Runtime.callFunctionOn',{objectId:q.objects.objectId,functionDeclaration:`function(){if(this.length!==1||window.__msAlgorithmsEditor)throw Error('TEST_PRECONDITION: unique actual facade');window.__msAlgorithmsEditor=this[0];return 1;}`,returnByValue:true});if(b.exceptionDetails||b.result.value!==1)throw Error('TEST_PRECONDITION: binding');bound=true;
  const state=await cdp.evaluate<{model:string;kind:string;links:number;dependencies:number;editing:number;restore:string}>(`(()=>{${ctx}return{model:e.getSerializedData(),kind:data.chartType,links:e.getDataLinks().length,dependencies:e.getDependencies().length,editing:document.querySelectorAll('.label_input[contenteditable],dialog[open],#btBreakExternalRangeSelection,#btApplyRangeMerge').length,restore:typeof data.restore};})()`);
  if(state.kind!==kind||state.links||state.dependencies||state.editing||state.restore!=='function')throw Error('TEST_PRECONDITION: isolated same-type fixture/no edit/link/dependency');
  if(createHash('sha256').update(state.model).digest('hex')!==owned)throw Error('TEST_PRECONDITION: owned model hash mismatch');
  original=state.model;await writeFile(path.join(out,'original-model.json'),original);
  await run(cdp,evidence);evidence.status=test.info().errors.length?'FAIL_ASSERTIONS':'PASS';
 }catch(error){evidence.status=String(error).includes('TEST_PRECONDITION')?'TEST_PRECONDITION':'INCONCLUSIVE';evidence.error=String(error);throw error;}
 finally{
  let cleanupError:unknown;
  try{if(original){await cdp.evaluate(`(()=>{${ctx}c.contextMenuController.close();data.restore(JSON.parse(${JSON.stringify(original)}),true);c.update();})()`);const restored=await cdp.evaluate<string>(`__msAlgorithmsEditor.getSerializedData()`);evidence.restored=stable(JSON.parse(restored))===stable(JSON.parse(original));if(!evidence.restored)cleanupError='CLEANUP_FAIL model equality';}}catch(error){cleanupError=String(error);}
  try{if(cleanupError){evidence.cleanupError=String(cleanupError);await writeFile(marker,String(cleanupError));}expect.soft(cleanupError,'CLEANUP_FAIL').toBeUndefined();await writeFile(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));}
  finally{try{if(bound)await cdp.evaluate(`delete window.__msAlgorithmsEditor`);await cdp.call('Runtime.releaseObjectGroup',{objectGroup:'ms-algorithms'});}finally{await cdp.close();}}
 }
}
async function seed(cdp:CdpClient,rows:(number|null)[][]){
 await cdp.evaluate(`(()=>{${ctx}data.changeDataPointsCount(${rows[0]!.length},'QA own fixture');data.changeDatasetsCount(${rows.length},'QA own fixture');const values=${JSON.stringify(rows)},primary=data.getDatasets(false);if(primary!==data.datasets||primary.length!==values.length)throw Error('TEST_PRECONDITION: exact primary datasets API');primary.forEach((d,i)=>{d.values=values[i];d.label='QA'+i;});data.dataLabels=values[0].map((_,i)=>'K'+i);data.diffArrows=[];c.contextService.updateContext('style',{useSmooth:false,useGradient:false});c.contextService.updateContext('hiddenColsNRows',{hiddenRows:[],hiddenCols:[],hiddenRows2:[],hiddenCols2:[]});data.resolve(true);c.update();})()`);
 await expect.poll(()=>values(cdp),{message:'TEST_PRECONDITION: raw fixture ready'}).toEqual(rows);
}
async function values(cdp:CdpClient){return cdp.evaluate<(number|null)[][]>(`(()=>{${ctx}const primary=data.getDatasets(false),all=data.getDatasets(),finals=data.contexts.data?.finalsDataset;if(primary!==data.datasets||all.length!==primary.length+(finals?1:0)||(finals&&(all.at(-1)!==finals||finals.values?.some(v=>v!=null))))throw Error('TEST_PRECONDITION: primary/finals partition не подтверждён');return primary.map(d=>d.values);})()`);}
async function rounding(cdp:CdpClient,indices:number[],percent:number):Promise<Bar[]>{
 await cdp.evaluate(`(()=>{${ctx}const real=chart.getSortedVisibleDatasetMetas().filter(m=>m.type==='bar'&&!chart.data.datasets[m.index]?.origin?.isSystem).flatMap(m=>m.data).filter(x=>!x.$context?.raw?.options?.origin?.isSystem);if(real.length!==data.datasets.length*data.dataLabels.length||new Set(real.map(x=>{const o=x.$context?.raw?.options?.origin;return o?.datasetIndex+':'+o?.pointIndex;})).size!==real.length||real.some(x=>{const o=x.$context?.raw?.options?.origin;return !o||!Number.isInteger(o.datasetIndex)||!data.datasets[o.datasetIndex]||!Number.isInteger(o.pointIndex)||o.pointIndex<0||o.pointIndex>=data.dataLabels.length;}))throw Error('TEST_PRECONDITION: exact primary rendered bar origins');const items=real.filter(x=>${JSON.stringify(indices)}.includes(x.$context.raw.options.origin.pointIndex)).map(item=>({item}));if(!items.length)throw Error('TEST_PRECONDITION: actual bar elements');const selection={mainItem:items[0],getItems:()=>items,includes:x=>items.some(i=>i.item===x.item)},menu=c.contextMenuController.menus.find(m=>m.constructor.id==='BarContextMenu');if(!menu)throw Error('TEST_PRECONDITION: actual BarContextMenu');const context=menu.getContext({chartController:c,selection,preSelection:selection},{type:'click',chart,native:new MouseEvent('click'),x:0,y:0});if(typeof context.setBarRounded!=='function')throw Error('TEST_PRECONDITION: actual rounding handler');context.setBarRounded(${percent});c.update();})()`);
 await settledBarCanvas(cdp);
 return cdp.evaluate(`(()=>{${ctx}const scratch=document.createElement('canvas');scratch.width=scratch.height=1;const paint=scratch.getContext('2d');return chart.getSortedVisibleDatasetMetas().filter(m=>m.type==='bar'&&!chart.data.datasets[m.index]?.origin?.isSystem).flatMap(m=>m.data).filter(x=>x.$context?.raw?.options?.origin&&!x.$context.raw.options.origin.isSystem).map(x=>{const p=x.getProps(['x','width','height','y','base'],false),o=x.$context.raw.options.origin,r=x.options.borderRadius;if(x.horizontal||typeof x.options.backgroundColor!=='string')throw Error('TEST_PRECONDITION: vertical solid-color raster fixture');paint.clearRect(0,0,1,1);paint.fillStyle=x.options.backgroundColor;paint.fillRect(0,0,1,1);const fill=[...paint.getImageData(0,0,1,1).data];if(fill[3]!==255)throw Error('TEST_PRECONDITION: opaque raster fixture');const num=k=>typeof r==='number'?r:Number(r?.[k]??0);return{point:o.pointIndex,dataset:o.datasetIndex,width:Math.abs(p.width),height:Math.abs(p.height),x:p.x,y:p.y,base:p.base,fill,radii:{topLeft:num('topLeft'),topRight:num('topRight'),bottomLeft:num('bottomLeft'),bottomRight:num('bottomRight')}}});})()`);
}
function columnEnds(bars:Bar[]){return [...new Set(bars.map(x=>x.point))].sort().map(point=>{const column=bars.filter(x=>x.point===point);return{point,top:column.reduce((a,b)=>Math.min(a.y,a.base)<Math.min(b.y,b.base)?a:b),bottom:column.reduce((a,b)=>Math.max(a.y,a.base)>Math.max(b.y,b.base)?a:b)};});}
function limit(b:Bar){return Math.min(b.width,b.height)/2;}
async function settledBarCanvas(cdp:CdpClient){let previous='',same=0;await expect.poll(async()=>{
 const s=await cdp.evaluate<{geometry:string;hash:number;moving:boolean}>(`(()=>{${ctx}const bars=chart.getSortedVisibleDatasetMetas().filter(m=>m.type==='bar'&&!chart.data.datasets[m.index]?.origin?.isSystem).flatMap(m=>m.data),keys=['x','y','base','width','height'],snapshot=(b,final)=>{const p=b.getProps(keys,final);return Object.fromEntries(keys.map(k=>[k,p[k]]));},positions=bars.map(b=>({now:snapshot(b,false),final:snapshot(b,true)})),image=chart.ctx.getImageData(0,0,chart.canvas.width,chart.canvas.height).data;let hash=2166136261;for(let i=0;i<image.length;i+=4)hash=Math.imul(hash^image[i]^image[i+1]^image[i+2]^image[i+3],16777619);return{geometry:JSON.stringify(positions.map(p=>p.now)),hash,moving:positions.some(p=>keys.some(k=>Math.abs(p.now[k]-p.final[k])>0.05))};})()`);
 const key=s.geometry+':'+s.hash;same=!s.moving&&key===previous?same+1:0;previous=key;return same>=2;
 },{timeout:15000,intervals:[100,200,300],message:'TEST_PRECONDITION: actual canvas/geometry settled, no animation'}).toBe(true);}
async function assertRoundedRaster(cdp:CdpClient,bars:Bar[],requested:Map<number,number>){
 const scale=await cdp.evaluate<{sx:number;sy:number;css:number}>(`(()=>{${ctx}return{sx:chart.canvas.width/chart.width,sy:chart.canvas.height/chart.height,css:chart.canvas.getBoundingClientRect().width/chart.width};})()`);
 if(!Number.isFinite(scale.css)||scale.css<=0)throw Error('TEST_PRECONDITION: valid CSS raster scale');
 type Probe={point:number;dataset:number;corner:string;x:number;y:number;expectedFill:boolean;color:number[];radius:number};const probes:Probe[]=[];
 for(const column of columnEnds(bars))for(const [bar,top] of [[column.top,true],[column.bottom,false]] as const){
  const radius=Math.min(requested.get(column.point)!,limit(bar));
  // При AA margin1CSSpx radius4 не гарантирует ни одного exterior pixel на любой сетке.
  // Fixture имеет намеренно крупные, но неравные внешние segments. Мелкие радиусы отдельно.
  if(radius>0&&radius*scale.css<12)throw Error('TEST_PRECONDITION: effective corner radius below12CSSpx; small-radius raster unqualified');
  for(const left of [true,false]){
   const edgeX=bar.x+(left?-1:1)*bar.width/2,edgeY=top?Math.min(bar.y,bar.base):Math.max(bar.y,bar.base);
   const candidates:(Probe&{margin:number})[]=[];
   const startX=left?Math.floor(edgeX*scale.sx):Math.ceil(edgeX*scale.sx)-1;
   const startY=top?Math.floor(edgeY*scale.sy):Math.ceil(edgeY*scale.sy)-1;
   const extent=radius?radius+2/scale.css:4/scale.css;
   for(let ix=0;ix<=Math.ceil(extent*scale.sx)+1;ix++)for(let iy=0;iy<=Math.ceil(extent*scale.sy)+1;iy++){
    const x=startX+(left?1:-1)*ix,y=startY+(top?1:-1)*iy;
    const dx=((x+0.5)/scale.sx-edgeX)*(left?1:-1),dy=((y+0.5)/scale.sy-edgeY)*(top?1:-1);
    if(dx<=0||dy<=0||dx>Math.min(extent,bar.width/2)||dy>Math.min(extent,bar.height/2))continue;
    const distance=Math.hypot(dx-radius,dy-radius),inCorner=radius>0&&dx<radius&&dy<radius;
    const signed=inCorner?radius-distance:Math.min(dx,dy);
    // Ни круговая, ни прямоугольная AA boundary не участвует; margin заранее фиксирован.
    const margin=Math.min(Math.abs(signed),dx,dy)*scale.css;if(margin<=1)continue;
    candidates.push({point:bar.point,dataset:bar.dataset,corner:(top?'top':'bottom')+(left?'Left':'Right'),x,y,expectedFill:signed>0,color:bar.fill,radius,margin});
   }
   const inside=candidates.filter(p=>p.expectedFill),outside=candidates.filter(p=>!p.expectedFill);
   if(!inside.length||(radius>0&&!outside.length))throw Error('TEST_PRECONDITION: physical pixel grid lacks qualified interior/exterior probes');
   // Ближайшие к допустимой границе пиксели чувствительны к неверному радиусу;
   // ограничение числа probes не передаёт весь canvas/квадрант по CDP.
   for(const group of [inside,outside])probes.push(...group.sort((a,b)=>a.margin-b.margin).slice(0,12));
  }
 }
 if(probes.length<12)throw Error('TEST_PRECONDITION: insufficient independent corner raster probes');
 for(const key of new Set(probes.filter(p=>p.radius>=4).map(p=>`${p.point}:${p.dataset}:${p.corner}`))){
  const set=probes.filter(p=>`${p.point}:${p.dataset}:${p.corner}`===key);
  if(!set.some(p=>p.expectedFill)||!set.some(p=>!p.expectedFill))throw Error('TEST_PRECONDITION: corner raster needs both inside/outside probes');
 }
 const rgba=await cdp.evaluate<number[][]>(`(()=>{${ctx}return ${JSON.stringify(probes)}.map(p=>[...chart.ctx.getImageData(p.x,p.y,1,1).data]);})()`);
 const observations=probes.map((p,i)=>({...p,rgba:rgba[i],actualFill:rgba[i]![3]!>200&&p.color.slice(0,3).every((v,c)=>Math.abs(v-rgba[i]![c]!)<30)}));
 for(const p of observations)expect.soft(p.actualFill,`raster column${p.point}/row${p.dataset}/${p.corner} expectedR${p.radius.toFixed(3)} at${p.x},${p.y}`).toBe(p.expectedFill);
 return{scale,probes:observations};
}
async function addArrow(cdp:CdpClient,vertical:boolean,fromRow:number,fromIndex:number,toRow:number,toIndex:number){await cdp.evaluate(`(()=>{${ctx}const defaults=c.annotationsService.getDefaults('diffArrow'),f=defaults.labelFormat;if(defaults.labelType!==0||f.accuracy!==0||(f.multiplier??1)!==1||f.isCurrency||f.postfix||(f.templates??[]).some(t=>t&&(t.before||t.after||t.hideValue)))throw Error('TEST_PRECONDITION: accepted ABS0 General format');c.addAnnotation('diffArrow',{id:'qa-ms-arrow',from:{datasetIndex:${fromRow},index:${fromIndex}},to:{datasetIndex:${toRow},index:${toIndex}},isVertical:${vertical},labelFormat:{}});c.update();})()`);return readArrow(cdp);}
async function readArrow(cdp:CdpClient):Promise<Arrow>{let result:Arrow|undefined;await expect.poll(async()=>{result=await cdp.evaluate(`(()=>{${ctx}const a=(chart.$annotations?.elements??[]).find(a=>a.options.type==='diffArrow'&&a.options.id==='qa-ms-arrow');if(!a)return null;const points=[a.options.from,a.options.to].map(p=>{const m=chart.getDatasetMeta(p.datasetIndex),e=m?.data[p.index];return{y:e?.y,radius:e?.options.radius??0}});return{caption:[a.options.label.content].flat(Infinity).map(String).join(' ').replace(/[\\u2212\\u2013\\uFE63\\uFF0D]/g,'-').trim(),visible:a.skip!==true&&a.options.display!==false,area:(a.label?.width??0)*(a.label?.height??0),points:(a.linePoints??[]).map(p=>({x:p.x,y:p.y})),from:a.options.from,to:a.options.to,raw:data.getAnnotation('diffArrow','qa-ms-arrow'),targetPoints:points};})()`);return Boolean(result);},{message:'TEST_PRECONDITION: actual annotation materialized'}).toBe(true);return result!;}
function assertArrow(a:Arrow,caption:string){expect(a.caption).toBe(caption);expect(a.visible).toBe(true);expect(a.area).toBeGreaterThan(0);expect(a.points.length).toBeGreaterThanOrEqual(4);for(const p of a.points){expect(Number.isFinite(p.x)&&Number.isFinite(p.y)).toBe(true);}for(const [i,p] of [a.points[0]!,a.points.at(-1)!].entries())expect.soft(Math.abs(p.y-a.targetPoints[i]!.y),'endpoint attached within actual marker bounds').toBeLessThanOrEqual(a.targetPoints[i]!.radius+2);}
async function styleSegments(cdp:CdpClient,indices:number[],color:string,width:number,dash:number[]){await cdp.evaluate(`(()=>{${ctx}const meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line'),line=meta?.dataset;if(!line)throw Error('TEST_PRECONDITION: actual line');const items=${JSON.stringify(indices)}.map(segmentIndex=>({item:line,extras:{datasetIndex:meta.index,segmentIndex}})),selection={type:'lineSegment',mainItem:items[0],getItems:()=>items},menu=c.contextMenuController.menus.find(m=>m.constructor.id==='LineSegmentContextMenu');if(!menu)throw Error('TEST_PRECONDITION: actual LineSegmentContextMenu');const context=menu.getContext({chartController:c,selection,preSelection:selection},{type:'click',chart,native:new MouseEvent('click'),x:0,y:0});context.setColorFillProp('type','solid',undefined,false);context.setColorFillProp('colors',[{value:${JSON.stringify(color)},alpha:100}],undefined,true);context.setBorderDash(${JSON.stringify(dash)},${width});})()`);}
async function readSegments(cdp:CdpClient):Promise<Segment[]>{const result=await cdp.evaluate<Segment[]>(`(()=>{${ctx}const meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='line');if(!meta)throw Error('TEST_PRECONDITION: actual line meta');const line=meta.dataset;return meta.data.slice(1).map((_,i)=>{const s=line.segments.find(s=>s.start<=i&&s.end>=i+1)?.style;return{color:s?.borderColor??line.options.borderColor,width:s?.borderWidth??line.options.borderWidth,dash:s?.borderDash??line.options.borderDash??[]};});})()`);return result.map(s=>({...s,color:normaliseCssColor(s.color)}));}
// Независимая CSS нормализация: одинаковый RGB не является багом из-за hex/rgb spelling.
function normaliseCssColor(value:string):string{
 const text=value.trim().toLowerCase(),hex=/^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(text);
 if(hex)return '#'+hex[1]+(hex[2]??'ff');
 const short=/^#([0-9a-f]{3})$/.exec(text);if(short)return '#'+[...short[1]!].map(c=>c+c).join('')+'ff';
 const rgb=/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*(?:,\s*(\d+(?:\.\d+)?))?\s*\)$/.exec(text);
 if(!rgb)throw Error('TEST_PRECONDITION: неподдержанный solid CSS color '+value);
 const channels=[Number(rgb[1]),Number(rgb[2]),Number(rgb[3])],alpha=Number(rgb[4]??1);
 if(channels.some(c=>!Number.isFinite(c)||c<0||c>255)||!Number.isFinite(alpha)||alpha<0||alpha>1)throw Error('TEST_PRECONDITION: invalid CSS color');
 return '#'+[...channels,alpha*255].map(c=>Math.round(c).toString(16).padStart(2,'0')).join('');
}
function canonical(p:string){return path.win32.normalize(p).toLowerCase();}
function stable(v:unknown):string{return JSON.stringify(sort(v));}
function sort(v:unknown):unknown{if(Array.isArray(v))return v.map(sort);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort((v as Record<string,unknown>)[k])]));return v;}
