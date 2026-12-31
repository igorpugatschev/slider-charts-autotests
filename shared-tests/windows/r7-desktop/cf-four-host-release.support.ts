import { unzipArchive, zipArchive } from "../../../src/ooxml/async-archive.js";
import { strFromU8, strToU8 } from "fflate";
import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../src/r7/slider/slider-diagram-driver.js";
import { XlsxPreviewDriver } from "../../../src/r7/slider/xlsx-preview-driver.js";
import { WindowsTargetDiscovery, type R7Session } from "../../../src/r7/windows/r7-application.js";
import { withResourceLifecycle } from "../../../src/desktop-office/resource-lifecycle.js";
import { frameContext, open, models, saveEditor, saveHost, sliderOpen, nativeTarget, storedFileFill, setFileFill, shot, diskModels } from "../../../tests/r7-desktop/cf-four-host-support.js";


// Запуск только при свободном общем GUI, --workers=1, SLIDER_R7_RUNNER_ENABLED=true.
// CF_RELEASE_HOST=cell|slide, CF_RELEASE_CASE=average|percent|manager (необязательные фильтры).
// CF_RELEASE_REOPEN_ROUTE=ribbon-selection — отдельный guarded эксперимент только cell;
// по умолчанию doubleclick, автоматического fallback нет.
// CF_RELEASE_ENABLED=1: явный opt-in. Это integration import + native CF UI/save/restart,
// а НЕ native file-picker E2E: XlsxPreviewDriver выбирает файл/лист/диапазон через API.
// CF_RELEASE_EXTRA_SOURCE/EDGES_SOURCE/REMAINING_SOURCE позволяют передать те же qualified
// файлы на другой ПК; SHA256 обязателен и проверяется до создания собственной копии.
export const BASE='#123456', RED='#FF0000', BLUE='#0000FF';

export type CaseId='average'|'percent'|'manager';

export type Case = {id:CaseId; bug:string; input:string; env:string; sha:string; range:string; values:number[]; targets:number[]; expected:string[]};

export const cases:Case[]=[
 {id:'average',bug:'CF-AVERAGE-INCLUSIVE-001',input:'cf-extra-boundaries.xlsx',env:'CF_RELEASE_EXTRA_SOURCE',sha:'8db4dc0ebe32dda329dea907ee2624bae67cafc5ded7d400e0048874ea318215',range:'A1:M4',values:[5,5,8,2,5,8,2,5,8,15,25,12],targets:[6,7,8],expected:[BASE,RED,RED]},
 {id:'percent',bug:'CF-TOP-PERCENT-001',input:'cf-edge-boundaries.xlsx',env:'CF_RELEASE_EDGES_SOURCE',sha:'80f3680c2ce8982e3acae547298b3b71812955eade8800aef75b1d53aff5a3af',range:'A1:U4',values:[2,5,8,2,5,8,2,5,8,2,5,8,9,9,7,0,5,10,5,5],targets:[2,9],expected:[RED,RED]},
 {id:'manager',bug:'CF-MANAGER-PERSIST-001',input:'cf-remaining-batch.xlsx',env:'CF_RELEASE_REMAINING_SOURCE',sha:'c71b576dda9bd2be4ab869b00b67443c51ec8257898885509a17b349abe9d108',range:'A1:AD4',values:[3,2,1,4,5,6,1,2,3,5,6,7,2,5,6,1,3,7,5,5,2,5,8,2,5,8,5,5,8],targets:[12,13,14],expected:[BLUE,BLUE,RED]},
];

export let cleanupBroken=false;


export type Capture={model:{id:string;datasets:{values:number[]}[];dataLinks:{path:string;sheet:string;range:string}[]};directUnchanged:boolean;gradient:boolean;canvas:{width:number;height:number;chartWidth:number;chartHeight:number;globalAlpha:number};samples:{index:number;color:string|null;rendererRgb:number[]|null;rendererAlpha:number|null;rendererCss:unknown;storedColor:unknown;tableBackground:unknown;pixels:{x:number;y:number;rgba:number[]}[];dominant:number[];modeCount:number;geometry:Record<string,number>;reason:string|null;paintControl:null|{literalRGB:number[];candidateRGB:number[];literalCss:string;candidateCss:string;literalPixel:number[];candidatePixel:number[];roundTripPixel:number[]}}[]};

export async function capture(session:R7Session,item:Case,source:string,diagnosticPrefix:string):Promise<Capture>{
 const value=await session.cdp.evaluate<Capture>(`(()=>{${frameContext}
 const c=win.SliderChartEditor.registry.getEditorController().getChartController(),d=c.currentChartData,chart=c.currentChart,before=d.serialize(),model=JSON.parse(before);
 // Индексация samples предполагает origin A1; иначе адресация сдвинута и результат недостоверен.
 const linkRange=model.dataLinks?.[0]?.range??'',rm=/^([A-Z]+)(\\d+):([A-Z]+)(\\d+)$/.exec(linkRange);
 if(!rm)throw Error('TEST_PRECONDITION: dataLink range отсутствует: '+JSON.stringify(model.dataLinks));
 const colIndex=letters=>{let n=0;for(const ch of letters)n=n*26+ch.charCodeAt(0)-64;return n-1;};
 const origin={row:Number(rm[2])-1,column:colIndex(rm[1])};
 if(origin.row!==0||origin.column!==0)throw Error('TEST_PRECONDITION: imported table origin сдвинут, samples недостоверны: '+JSON.stringify({linkRange,origin}));
 const primary=chart.data.datasets.map((dataset,index)=>({dataset,index})).filter(o=>o.dataset.origin?.datasetIndex===0&&!o.dataset.origin.isSystem&&chart.isDatasetVisible(o.index));
 if(primary.length!==1)throw Error('TEST_PRECONDITION: unique actual primary origin0');
 const sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height,current=win.luckysheet?.getSheet?.(),runtime=win.luckysheet?.getConditionFormatCells?.()??{};
 const expected=${JSON.stringify(item.expected)},targets=${JSON.stringify(item.targets)};
 const paintControl=(rgb,alpha,literal)=>{const canvas=doc.createElement('canvas');canvas.width=2;canvas.height=1;const control=canvas.getContext('2d'),literalCss='rgba('+literal.join(',')+','+alpha+')',candidateCss='rgba('+rgb.join(',')+','+alpha+')';control.fillStyle=literalCss;control.fillRect(0,0,1,1);control.fillStyle=candidateCss;control.fillRect(1,0,1,1);const copy=doc.createElement('canvas');copy.width=2;copy.height=1;const copied=copy.getContext('2d');copied.drawImage(canvas,0,0);return{literalRGB:literal,candidateRGB:rgb,literalCss,candidateCss,literalPixel:[...control.getImageData(0,0,1,1).data],candidatePixel:[...control.getImageData(1,0,1,1).data],roundTripPixel:[...copied.getImageData(1,0,1,1).data]};};
 const samples=targets.map((index,oracleIndex)=>{
  const el=chart.getDatasetMeta(primary[0].index).data[index],rendererCss=el?.options?.backgroundColor,raw=typeof rendererCss==='string'?rendererCss.trim():'';
  const match=/^rgba?\\(\\s*(\\d+)[, ]+\\s*(\\d+)[, ]+\\s*(\\d+)(?:[, /]+([\\d.]+))?\\s*\\)$/.exec(raw),hex=/^#([0-9a-f]{6})$/i.exec(raw);
  const rendererRgb=match?match.slice(1,4).map(Number):hex?[0,2,4].map(i=>parseInt(hex[1].slice(i,i+2),16)):null,rendererAlpha=match?(match[4]==null?1:Number(match[4])):hex?1:null;
  const literal=[1,3,5].map(i=>parseInt(expected[oracleIndex].slice(i,i+2),16));
  const storedColor=d.contexts.colorCells?.colors?.[0]?.[index]??null,tableBackground=runtime['1_'+(index+1)]?.cellColor??current?.data?.[1]?.[index+1]?.bg??null;
  const geometry={left:el?el.x-el.width/2:NaN,right:el?el.x+el.width/2:NaN,top:el?Math.min(el.y,el.base):NaN,bottom:el?Math.max(el.y,el.base):NaN};
  let reason=null;const pixels=[];
  if(!el||el.horizontal||!Object.values(geometry).every(Number.isFinite)||geometry.right<=geometry.left||geometry.bottom<=geometry.top||![sx,sy].every(v=>Number.isFinite(v)&&v>0))reason='Нет положительного finite vertical segment';
  else{
   // Только bitmap-центры строго внутри фактически видимой части сегмента.
   // Фиксированный минимум4 CSSpx отсутствует: нужны реальные уникальные пробы.
   const x0=Math.max(0,Math.floor(geometry.left*sx+.5)),x1=Math.min(chart.canvas.width-1,Math.ceil(geometry.right*sx-.5)-1),y0=Math.max(0,Math.floor(geometry.top*sy+.5)),y1=Math.min(chart.canvas.height-1,Math.ceil(geometry.bottom*sy-.5)-1);
   if(x1<x0||y1<y0)reason='Нет bitmap-центров внутри сегмента';
   else{const xs=[...new Set([.22,.35,.65,.78].map(f=>x0+Math.floor((x1-x0)*f)))],ys=[...new Set([.22,.35,.65,.78].map(f=>y0+Math.floor((y1-y0)*f)))];for(const y of ys)for(const x of xs)pixels.push({x,y,rgba:[...chart.ctx.getImageData(x,y,1,1).data]});}
  }
  const counts=new Map();for(const point of pixels){const key=point.rgba.join(',');counts.set(key,(counts.get(key)??0)+1);}const winner=[...counts].sort((a,b)=>b[1]-a[1])[0],dominant=winner?winner[0].split(',').map(Number):[],modeCount=winner?winner[1]:0;
  if(!reason&&(modeCount<3||modeCount/pixels.length<.5))reason='Недостаточно трёх устойчивых уникальных interior проб; нужен native resize/zoom либо снятие выделения';
  const qualifiedCss=rendererRgb?.length===3&&rendererRgb.every(v=>Number.isInteger(v)&&v>=0&&v<=255)&&Number.isFinite(rendererAlpha)&&rendererAlpha>0&&rendererAlpha<=1;
  const control=qualifiedCss?paintControl(rendererRgb,rendererAlpha,literal):null;
  if(!reason&&!control)reason='Неподдерживаемый renderer CSS/alpha; gradient/pattern/transparent требуют отдельного oracle';
  return{index,geometry,pixels,dominant,modeCount,rendererCss,rendererRgb,rendererAlpha,storedColor,tableBackground,color:rendererRgb?'#'+rendererRgb.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase():null,reason,paintControl:control};
 });
 return{model,directUnchanged:before===d.serialize(),gradient:!!d.contexts.style.useGradient,canvas:{width:chart.canvas.width,height:chart.canvas.height,chartWidth:chart.width,chartHeight:chart.height,globalAlpha:chart.ctx.globalAlpha},samples};})()`);
 // Сохраняем фактические RGBA и screenshot ДО любого assertion/классификации.
 await writeFile(diagnosticPrefix+'-raw.json',JSON.stringify(value,null,2));
 await shot(session,diagnosticPrefix+'-raw.png');
 await test.info().attach(path.basename(diagnosticPrefix)+'-raw',{path:diagnosticPrefix+'-raw.json',contentType:'application/json'});
 expect(value.directUnchanged,'Direct serialize не синхронизировал cache').toBe(true);expect(value.gradient,'Нужен gradient OFF; тест не подменяет модель').toBe(false);
 expect(value.model.datasets.map(d=>d.values),'Точные данные и два настоящих нулевых ряда').toEqual([item.values,item.values.map(()=>0),item.values.map(()=>0)]);
 expect(value.model.dataLinks).toHaveLength(1);expect(value.model.dataLinks[0]).toMatchObject({path:source,sheet:'Данные',range:item.range});
 for(const sample of value.samples){
  if(sample.reason||!sample.paintControl)throw Error('TESTABILITY_GAP: '+JSON.stringify({index:sample.index,reason:sample.reason,geometry:sample.geometry,raw:diagnosticPrefix+'-raw.json'}));
  const reference=sample.paintControl.candidatePixel;
  // Два отдельных бюджета: CSS RGB против literal в recordColors и readback
  // против независимого control здесь. Не складываем их в общий допуск2RGB.
  if(sample.dominant.length!==4||reference.length!==4||sample.dominant[3]!<=0||sample.dominant.some((n,i)=>Math.abs(n-reference[i]!)>1))throw Error('TEST_PRECONDITION: actual RGBA не соответствует independent renderer-alpha paint control; проверить selection/overlay/animation; '+diagnosticPrefix+'-raw.json');
 }
 return value;
}

export function rgb(value:unknown):number[]|null{if(typeof value!=='string')return null;const m=/^#([0-9a-f]{6})$/i.exec(value);if(m)return[0,2,4].map(i=>parseInt(m[1]!.slice(i,i+2),16));const css=/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/.exec(value);return css?css.slice(1,4).map(Number):null;}

export function recordColors(actual:Capture,expected:string[],phase:string,failures:string[]){actual.samples.forEach((s,i)=>{
 const literal=rgb(expected[i]),stored=rgb(s.storedColor),table=rgb(s.tableBackground);
 if(!literal)throw Error('FIXTURE_INVALID: literal RGB');
 for(const [name,value]of [['stored',stored],['table',table]]as const){if(!value)throw Error('TESTABILITY_GAP: '+name+' color отсутствует index'+s.index);if(value.some((n,j)=>n!==literal[j]))failures.push(`${phase}: ${name} index${s.index} actual${JSON.stringify(value)} expected${expected[i]}`);}
 if(!s.rendererRgb||s.rendererRgb.some((n,j)=>Math.abs(n-literal[j]!)>1))failures.push(`${phase}: renderer index${s.index} actual${s.color} expected${expected[i]}`);
});}


export async function moveBlueUp(session:R7Session,confirm:boolean){
 await nativeTarget(session,`const e=doc.querySelector('#luckysheet-icon-conditionformat');`);
 await nativeTarget(session,`const e=doc.querySelector('#luckysheet-conditionformat-administerRule');`);
 const selectBlue=`const candidates=[...doc.querySelectorAll('#luckysheet-administerRule-dialog .ruleList .item')].filter(row=>row.querySelector('.ruleRange input')?.value==='N2:P2'&&[...row.querySelectorAll('.colorbox')].some(box=>/rgb\\(0,\\s*0,\\s*255\\)/.test(win.getComputedStyle(box).backgroundColor)));if(candidates.length!==1)throw Error('TESTABILITY_GAP: unique blue N2:P2 rule');const e=candidates[0];`;
 await nativeTarget(session,selectBlue);await nativeTarget(session,`const e=doc.querySelector('#moveConditionRuleUp');`);
 await nativeTarget(session,`const e=doc.querySelector(${JSON.stringify(confirm?'#luckysheet-administerRule-dialog-confirm':'#luckysheet-administerRule-dialog-close')});`);
 await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${frameContext}const e=doc.querySelector('#luckysheet-administerRule-dialog');return!e||!visible(e);})()`)).toBe(true);
}


// Только заголовки категорий: CF scopes/числа/styles остаются byte-identical.
export async function shortenManagerHeaders(file:string){
 const before=await readFile(file),entries=await unzipArchive(before),key='xl/worksheets/sheet1.xml',bytes=entries[key];
 if(!bytes)throw Error('FIXTURE_INVALID: worksheet отсутствует');
 const xml=strFromU8(bytes),row=/<row\b[^>]*\br="1"[^>]*>[\s\S]*?<\/row>/.exec(xml);
 if(!row)throw Error('FIXTURE_INVALID: row1 отсутствует');
 let changed=0;
 const updated=row[0].replace(/<c\b[^>]*\br="([A-Z]+)1"[^>]*>[\s\S]*?<\/c>/g,(cell:string,column:string)=>{
  if(column==='A')return cell;
  if(!/t="inlineStr"/.test(cell))throw Error('FIXTURE_INVALID: ожидается inlineStr заголовка');
  const replaced=cell.replace(/(<t(?:\s[^>]*)?>)[\s\S]*?(<\/t>)/,(_all:string,start:string,end:string)=>start+'К'+(++changed)+end);
  if(replaced===cell)throw Error('FIXTURE_INVALID: label replacement отсутствует');return replaced;
 });
 if(changed!==29)throw Error('FIXTURE_INVALID: нужно29 заголовков');
 const afterXml=xml.slice(0,row.index)+updated+xml.slice(row.index+row[0].length);
 if(xml.replace(row[0],'ROW1')!==afterXml.replace(updated,'ROW1'))throw Error('FIXTURE_INVALID: изменена не row1');
 const originalEntries={...entries};entries[key]=strToU8(afterXml);
 const encoded=await zipArchive(entries),readback=await unzipArchive(encoded);
 for(const[name,content]of Object.entries(originalEntries))if(name!==key&&!Buffer.from(content).equals(Buffer.from(readback[name]??[])))throw Error('FIXTURE_INVALID: изменён ZIP entry '+name);
 const actualXml=strFromU8(readback[key]!);if(actualXml!==afterXml)throw Error('FIXTURE_INVALID: worksheet roundtrip');
 await writeFile(file,encoded);
 return{kind:'Только29 categorylabels row1→К1..К29; numeric CF oracle прежний',changedZipEntries:[key],preserved:'Все байты worksheet внеrow1,всеостальныеZIPentries,CF/values/styles',originalSha256:createHash('sha256').update(before).digest('hex'),sourceSha256:createHash('sha256').update(encoded).digest('hex')};
}

export async function closeDataPanel(session:R7Session){
 const stableState=()=>session.cdp.evaluate<unknown>(`(()=>{${frameContext}
 const model=JSON.parse(win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());
 return{values:model.datasets.map(row=>row.values),dataLinks:model.dataLinks,
 rulePriorities:(model.contexts.spreadsheet.conditionFormats??[]).map(sheet=>sheet.map(rule=>({priority:rule.priority??null,cellrange:rule.cellrange})))};
 })()`);
 const before=await stableState();
 const selected=()=>session.cdp.evaluate<boolean>(`(()=>{${frameContext}const e=doc.querySelector('button.panel_button');if(!e)throw Error('TESTABILITY_GAP: native data panel button');return e.classList.contains('selected');})()`);
 // Source basis: Editor.svelte:65–85 импортирует ./Panel.svelte и НЕ toggles
 // tablePanel: повторный bottom-button снова задаёт displayPanel='table'.
 // Panel.svelte:21–48 слушает document.pointerdown; [data-is-chart] вызывает
 // close→on:close→Editor.closePanel. chartControllerBase.ts:52 ставит этот атрибут.
 // Поэтому закрываем штатным pointerdown по настоящему chart, не handler/API.
 if(await selected())await nativeTarget(session,`const e=win.SliderChartEditor.registry.getEditorController().getChartController().currentChart.canvas;if(!e.closest('[data-is-chart]'))throw Error('TESTABILITY_GAP: source-confirmed outside-close chart target отсутствует');`,'pointerdown');
 await expect.poll(selected,{message:'Панель данных закрыта native chart pointerdown через Panel.onClick'}).toBe(false);
 // Даём ResizeObserver/ChartSpace выполнить естественный layout. Это только
 // ожидание двух кадров, без resize/update/setter вызовов тестируемого продукта.
 await session.cdp.evaluate(`(async()=>{${frameContext}await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)));return true;})()`);
 const after=await stableState();
 expect(after,'Закрытие панели не меняет numeric values, dataLinks и порядок/приоритеты CF').toEqual(before);
 return{before,after};
}

// Единый параметризованный callback сохраняет прежние assertions и общий cleanup state.
export async function runCfCase(host: "cell" | "slide", item: Case): Promise<void> {
 test.setTimeout(300000);
 test.skip(process.env.CF_RELEASE_ENABLED!=='1'||!loadR7Options().enabled||process.env.CF_RELEASE_PROFILE_RECOVERY==='1','Нужен opt-in, свободный Р-7 GUI и выключенный recovery');
 test.skip(cleanupBroken,'Предыдущая очистка не подтверждена');
 const hostFilter=process.env.CF_RELEASE_HOST,caseFilter=process.env.CF_RELEASE_CASE;
 const reopenRoute=process.env.CF_RELEASE_REOPEN_ROUTE??'doubleclick';if(reopenRoute!=='doubleclick'&&reopenRoute!=='ribbon-selection')throw Error('TEST_PRECONDITION: CF_RELEASE_REOPEN_ROUTE');
 if(hostFilter&&!['cell','slide'].includes(hostFilter))throw Error('TEST_PRECONDITION: неверный CF_RELEASE_HOST');
 if(caseFilter&&!cases.some(c=>c.id===caseFilter))throw Error('TEST_PRECONDITION: неверный CF_RELEASE_CASE');
 test.skip(Boolean(hostFilter)&&hostFilter!==host,'Выбран другой host');test.skip(Boolean(caseFilter)&&caseFilter!==item.id,'Выбран другой случай');
 const folder=path.join(loadR7Options().artifactRoot,`cf-${host}-${item.id}-${randomUUID()}`);await mkdir(folder,{recursive:true});
 const original=path.resolve(process.env[item.env]??path.join('data','conditional-formatting',item.input));
 const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
 if(hash(await readFile(original))!==item.sha)throw Error('FIXTURE_INVALID: qualified XLSX SHA256 отличается');
 const source=path.join(folder,'source.xlsx'),document=path.join(folder,host==='cell'?'own.xlsx':'own.pptx');await copyFile(original,source);
 const fixtureTransformation=item.id==='manager'?await shortenManagerHeaders(source):null;
 const sourceSha256=hash(await readFile(source));
 if(host==='cell'){const workbook=new ExcelJS.Workbook();workbook.addWorksheet('Диаграмма');await workbook.xlsx.writeFile(document);}else await createBlankPresentation(document);
 const evidence:Record<string,unknown>={bug:item.bug,host,document,source,sourceSha256,originalSourceSha256:item.sha,fixtureTransformation,importLayer:'INTEGRATION: XlsxPreviewDriver; native picker NOT_RUN',persistenceLayer:'Native buttons + exact SDK/disk + owned process restart',expected:item.expected,reopenRoute,expectedBasis:'Независимые literal цвета native Excel reference 15.10.2026; manager ожидает сохранение подтверждённого выбора пользователя',status:'NOT_RUN',checkpoints:[]};
 let session:R7Session|undefined,originalSetting:boolean|undefined,ownedChartId:string|undefined,ribbonGuardPending=false;
 const mismatches:string[]=[];
 await withResourceLifecycle(async()=>{try{
  session=await open(host,document);evidence.initialPid=session.pid;
  const slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();
  originalSetting=await storedFileFill(session);evidence.originalSetting=originalSetting;await setFileFill(session,true);
  await slider.selectChartType('bar');await slider.createChart();
  await new XlsxPreviewDriver(session.cdp).importFile(source,'Данные',item.range);
  evidence.initialPanelClose=await closeDataPanel(session);
  const initial=await capture(session,item,source,path.join(folder,'initial'));evidence.initial=initial;
  expect(typeof initial.model.id,'Идентичность собственной диаграммы после первого qualified capture').toBe('string');
  expect(initial.model.id.length).toBeGreaterThan(0);ownedChartId=initial.model.id;evidence.ownedChartId=ownedChartId;
  if(item.id==='manager'){
   // До изменения подтверждаем baseline именно данного правила, а не произвольного синего.
   expect(initial.samples.map(s=>s.color),'Baseline N:P').toEqual([BLUE,RED,RED]);
   await new XlsxPreviewDriver(session.cdp).openDataEditor();
   await moveBlueUp(session,false);evidence.cancelledPanelClose=await closeDataPanel(session);
   const cancelled=await capture(session,item,source,path.join(folder,'cancelled'));evidence.cancelled=cancelled;expect(cancelled.samples.map(s=>s.color),'Cancel не меняет порядок').toEqual([BLUE,RED,RED]);
   await new XlsxPreviewDriver(session.cdp).openDataEditor();
   await moveBlueUp(session,true);evidence.confirmedPanelClose=await closeDataPanel(session);
  }
  const before=await capture(session,item,source,path.join(folder,'before-save'));evidence.beforeSave=before;await shot(session,path.join(folder,'before-save.png'));
  recordColors(before,item.expected,'before-save',mismatches);
  const ownId=before.model.id;expect(ownId,'Manager не подменил собственную диаграмму').toBe(ownedChartId);
  await saveEditor(session);await saveHost(session,document);evidence.savedDisk=await diskModels(document);expect(await models(session)).toHaveLength(1);
  const oldPid=session.pid;await session.close({save:false});session=undefined;
  await expect.poll(()=>new WindowsTargetDiscovery().owner(loadR7Options().debugPort),{timeout:15000,message:'Полный shutdown CDP owner до нового запуска'}).toBeUndefined();
  session=await open(host,document);expect(session.pid,'Новый процесс, не повторное окно').not.toBe(oldPid);evidence.restartedPid=session.pid;
  ribbonGuardPending=host==='cell'&&reopenRoute==='ribbon-selection';
  await sliderOpen(session,path.join(folder,'restart-native-open'),reopenRoute);ribbonGuardPending=false;await new XlsxPreviewDriver(session.cdp).openDataEditor();
  evidence.restartedPanelClose=await closeDataPanel(session);
  const after=await capture(session,item,source,path.join(folder,'after-restart'));evidence.afterRestart=after;expect(after.model.id,'Открыта та же собственная диаграмма').toBe(ownId);await shot(session,path.join(folder,'after-restart.png'));
  recordColors(after,item.expected,'after-restart',mismatches);
  expect(hash(await readFile(source)),'Источник не изменён менеджером').toBe(sourceSha256);
  evidence.mismatches=mismatches;evidence.status=mismatches.length?'FAIL':'PASS';expect(mismatches).toEqual([]);
 }catch(error){evidence.error=String(error);if(evidence.status==='NOT_RUN')evidence.status=/TESTABILITY_GAP|TEST_PRECONDITION|FIXTURE_INVALID/.test(String(error))?'TEST_PRECONDITION':'INCONCLUSIVE';throw error;}
 },[async()=>{
  try{
   if(session&&originalSetting!==undefined){
    const sameSetting=await storedFileFill(session)===originalSetting;
    if(sameSetting){evidence.settingsRestored=true;evidence.settingsCleanup='ALREADY_SATISFIED; без editor Save';}
    else{
    if(ribbonGuardPending)throw Error('TESTABILITY_GAP: global setting restore deferred, wrong identity editor Save запрещён');
    // Global fromTable относится к общему профилю; возвращаем только через штатный UI.
    const active=await session.cdp.evaluate<boolean>(`(()=>{${frameContext}return!!frame;})()`);
    if(active){const activeId=await session.cdp.evaluate<unknown>(`(()=>{${frameContext}const d=win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData;return d?.id??null;})()`);if(!ownedChartId||activeId!==ownedChartId)throw Error('TESTABILITY_GAP: cleanup Save запрещён при неизвестном/wrong chart identity');await saveEditor(session);}
    const slider=new SliderDiagramDriver(session.cdp);await slider.openSliderTab();await slider.openCreateChart();await setFileFill(session,originalSetting);evidence.settingsRestored=true;
    }
   }
  }catch(error){cleanupBroken=true;evidence.cleanupError=String(error);expect.soft(false,'Восстановление глобальной настройки не подтверждено').toBe(true);throw error;}
 },async()=>{
  try{await session?.close({save:false});}catch(error){cleanupBroken=true;evidence.closeError=String(error);expect.soft(false,'Закрытие собственного процесса не подтверждено').toBe(true);throw error;}
 },async()=>{
  await writeFile(path.join(folder,'evidence.json'),JSON.stringify(evidence,null,2));
 }]);
}
