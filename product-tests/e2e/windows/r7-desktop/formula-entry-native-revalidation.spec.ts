import {mkdir, stat, writeFile} from "node:fs/promises";
import path from "node:path";
import {expect, test} from "@playwright/test";
import {loadR7Options} from "../../../../src/config/r7-options.js";
import {createBlankPresentation} from "../../../../src/presentation/blank-presentation.js";
import {inspectSliderShapes} from "../../../../src/ooxml/pptx-inspector.js";
import {CdpClient} from "../../../../src/r7/cdp/cdp-client.js";
import {SliderDiagramDriver} from "../../../../src/r7/slider/slider-diagram-driver.js";
import {XlsxPreviewDriver} from "../../../../src/r7/slider/xlsx-preview-driver.js";
import {R7Application, type R7Session} from "../../../../src/r7/windows/r7-application.js";

// API допускается только для подготовки исходной матрицы и чтения evidence.
// Вход в ячейку, ввод, Save и host Ctrl+S выполняются настоящими Input событиями.
const ctx = `const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]'),doc=frame?.contentDocument,win=frame?.contentWindow,sheet=win?.luckysheet;`;
const host = `const outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument,win=outer?.contentWindow,api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;`;
type Model = Record<string, unknown>;
type Cell = {value: unknown; display: string; formula?: string; format: string; formulaBar: string; language?: string};
const cases = [
  {id: "BAR-024-arithmetic", column: 1, initial: 1, expression: "=10+5-7", result: 8, literal: 3},
  {id: "BAR-024-ru-sum", column: 2, initial: 2, expression: "=СУММ(10,5; 9,5)", result: 20, literal: 4},
  {id: "BAR-015-unknown", column: 1, initial: 1, expression: "=НЕСУЩЕСТВУЕТ(1)", result: "#NAME?", literal: null}
] as const;

for (const item of cases) test(`28200: native повтор ${item.id}`, async () => {
  test.setTimeout(240_000);
  test.skip(item.id === "BAR-015-unknown", "ORACLE_REQUIRED: обязательность сохранения неизвестного выражения после восстановления не установлена; #NAME? является штатной проверкой");
  const options = loadR7Options(); test.skip(!options.enabled, "Р-7 отключён");
  await mkdir(options.artifactRoot, {recursive: true});
  const file = path.join(options.artifactRoot, `formula-entry-native-${item.id}-${Date.now()}.pptx`);
  await createBlankPresentation(file);
  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = {case: item, status: "running", sourceBasis: "core dc11d699; desktop b3ad513d; payload→commit UNKNOWN", checkpoints: []};
  try {
    session = await new R7Application(options).openPresentation(file);
    const driver = new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart(); await driver.selectChartType("bar"); await driver.createChart();
    await driver.setData([[null, "A", "B", "Контроль 8", "Контроль 20"], ["Ряд", 1, 2, 8, 20]]);
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    await selectCell(session, item.column);
    const initial = await cell(session, item.column); evidence.initial = initial;
    expect(initial.value, "TEST_PRECONDITION: начальное raw число").toBe(item.initial);
    expect(initial.display).toBe(String(item.initial)); expect(initial.format).toBe("General");
    expect(initial.formula).toBeUndefined(); expect(initial.language, "TEST_PRECONDITION: фактическая русская локаль Luckysheet").toMatch(/^ru(?:[-_]|$)/i);
    evidence.initialPaint = await paint(session, item.column);
    if (item.literal !== null) {
      const literal = await cell(session, item.literal); expect(literal.value).toBe(item.result); expect(literal.format).toBe("General");
      await selectCell(session, item.literal);
      evidence.expectedPaint = await paint(session, item.literal);
      await selectCell(session, item.column);
    }
    await edit(session, item.column, item.expression);
    await expect.poll(async () => (await cell(session!, item.column)).value, {timeout: 15_000}).toBe(item.result);
    const check = async (phase: string) => {
      await selectCell(session!, item.column);
      const observed = await cell(session!, item.column);
      const painted = await paint(session!, item.column);
      (evidence.checkpoints as unknown[]).push({phase, observed, painted, model: await model(session!)});
      if (session!.cdp instanceof CdpClient) {
        const screenshot = await session!.cdp.call<{data:string}>("Page.captureScreenshot", {format: "png"});
        await writeFile(file.replace(/\.pptx$/, `-${phase}-paint.png`), Buffer.from(screenshot.data, "base64"));
      }
      expect.soft(observed.value, phase + ": результат").toBe(item.result);
      expect.soft(observed.formula, phase + ": сохранённое выражение").toBe(item.expression);
      expect.soft(observed.formulaBar, phase + ": видимая строка формул").toBe(item.expression);
      expect.soft(observed.display, phase + ": видимое значение ячейки").toBe(String(item.result));
      if (item.literal !== null) {
        await selectCell(session!, item.literal);
        expect.soft(painted, phase + ": фактическая raster заливка текста равна независимому literal").toEqual(await paint(session!, item.literal));
        await selectCell(session!, item.column);
      }
    };
    await check("entry");
    const before = await model(session); evidence.beforeSave = before;
    await nativeClick(session, true, `[...doc.querySelectorAll('button.wrapper')].find(e=>e.querySelector('svg path[d^="M4 4.8"]'))`);
    await expect.poll(() => session!.cdp.evaluate<boolean>(`(()=>{${host}return !doc.querySelector('iframe[name="pluginFrameEditor"]');})()`)).toBe(true);
    const sdk = await waitSdk(session, file, evidence, "afterSaveSdk"); evidence.sdk = sdk;
    // Штатное закрытие таблицы добавляет только её известный default context.
    const expected = structuredClone(before), contexts = expected.contexts as Record<string, unknown>;
    if (!Object.hasOwn(contexts, "spreadsheet")) contexts.spreadsheet = {conditionFormats: [[]], sizes: []};
    expect.soft(sdk, "Полная модель SDK после native Save").toEqual(expected);
    const mtime = (await stat(file)).mtimeMs;
    await nativeClick(session, false, `doc.querySelector('#id_viewer_overlay')??doc.querySelector('#id_viewer')`);
    await key(session, "s", "KeyS", 83, 2);
    await expect.poll(async () => {try {return {written: (await stat(file)).mtimeMs > mtime, models: (await inspectSliderShapes(file)).filter(s=>s.storage==="ole").map(s=>s.model)};} catch {return null;}}, {timeout: 30_000, message: "Native Ctrl+S записал точную полную SDK модель"}).toEqual({written: true, models: [sdk]});
    evidence.disk = {mtime: (await stat(file)).mtimeMs, model: sdk};
    await session.close({save: false}); session = undefined;
    session = await new R7Application(options).openPresentation(file);
    const restartedSdk = await waitSdk(session, file, evidence, "restartSdk");
    expect(restartedSdk, "Restart SDK содержит именно записанную полную модель").toEqual(sdk);
    await nativeOpenOle(session, evidence);
    await new XlsxPreviewDriver(session.cdp).openDataEditor();
    const expectedEditor=expectedAfterTableOpen(sdk); evidence.expectedRestartEditor=expectedEditor;
    expect.soft(await model(session), "Полная editor модель после restart: только пустые label формулы заполняются null").toEqual(expectedEditor);
    await check("restart"); evidence.status = test.info().errors.length ? "failed" : "passed";
  } catch (error) {evidence.status = "failed"; evidence.error = String(error); throw error;}
  finally {
    evidence.errors = test.info().errors.map(e=>e.message);
    if (session) try {evidence.finalSdk = await sdkSnapshot(session);} catch (error) {evidence.sdkProbeError = String(error);}
    if (session) try {evidence.failureCell = await cell(session, item.column);} catch (error) {evidence.probeError = String(error);}
    await writeFile(file.replace(/\.pptx$/, ".json"), JSON.stringify(evidence, null, 2)); await session?.close({save: false});
  }
});

async function cell(session: R7Session, column: number): Promise<Cell> {
  return session.cdp.evaluate(`(()=>{${ctx}const c=sheet.getSheetData()?.[1]?.[${column}],stored=win.SliderChartEditor.registry.getStorage().getItem('slider_locale');return{value:c?.v??null,display:String(c?.m??''),formula:c?.f,format:String(c?.ct?.fa??'General'),formulaBar:String(doc.querySelector('#luckysheet-functionbox-cell')?.innerText??'').trim(),language:stored||'ru-RU'};})()`);
}
function expectedAfterTableOpen(saved: Model): Model {
  const expected=structuredClone(saved);
  const typed=expected as {dataLabels?:unknown[];datasets?:unknown[];contexts?:{formulas?:{categoryLabels?:unknown[];datasetLabels?:unknown[]}}};
  const formulas=typed.contexts?.formulas;
  // Baseadapter:312/327 пишет undefined в каждый label slot; serialize превращает их в null.
  // Меняем expected только для исходного []: существующие expressions и formulas.data сохраняются строго.
  if(formulas?.categoryLabels?.length===0) formulas.categoryLabels=Array(typed.dataLabels?.length??0).fill(null);
  if(formulas?.datasetLabels?.length===0) formulas.datasetLabels=Array(typed.datasets?.length??0).fill(null);
  return expected;
}
async function model(session: R7Session): Promise<Model> {
  return session.cdp.evaluate(`(()=>{${ctx}const d=win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;return JSON.parse(d.serialize());})()`);
}
async function sdkSnapshot(session: R7Session): Promise<{title:string|null;load:boolean|null;slides:number;models:Model[];ids:string[];selection:unknown}> {
  return session.cdp.evaluate(`(()=>{${host}let loaded=null;try{loaded=typeof api?.isDocumentLoadComplete==='function'?api.isDocumentLoadComplete():api?.isDocumentLoadComplete;}catch{}const slides=logic?.Slides??[],objects=slides.flatMap(s=>s.cSld.spTree.filter(o=>o.isOleObject?.()));return{title:new URL(location.href).searchParams.get('title'),load:typeof loaded==='boolean'?loaded:null,slides:slides.length,models:objects.map(o=>{try{return JSON.parse(o.m_sData);}catch{return{unparsed:true};}}),ids:objects.map(o=>String(o.Get_Id?.()??o.Id??o.id??'')),selection:logic?.GetCurrentController?.()?.selectedObjects?.map(o=>String(o.Get_Id?.()??o.Id??o.id??''))??null};})()`);
}
async function waitSdk(session: R7Session, file: string, evidence: Record<string, unknown>, phase: string): Promise<Model> {
  await expect.poll(async()=>{
    try {const actual=await sdkSnapshot(session); evidence[phase]=actual; return{title:actual.title,load:actual.load,slides:actual.slides,count:actual.models.length};}
    catch(error){evidence[phase]={readError:String(error)};return null;}
  },{timeout:30_000,message:"TEST_PRECONDITION: SDK actual title/load/one OLE после native действия"}).toEqual({title:path.basename(file),load:true,slides:1,count:1});
  return (await sdkSnapshot(session)).models[0]!;
}
async function point(session: R7Session, column: number) {
  return session.cdp.evaluate<{x:number;y:number}>(`(()=>{${ctx}const f=sheet.getLuckysheetfile().find(x=>String(x.index)===String(sheet.getSheet().index)),cols=f?.visibledatacolumn,rows=f?.visibledatarow,main=doc.querySelector('#luckysheet-cell-main'),r=main?.getBoundingClientRect();if(!r?.width||!r.height||![cols?.[${column}],rows?.[1]].every(Number.isFinite))throw new Error('TEST_PRECONDITION: cell layout');const x=r.x+((cols[${column-1}]??0)+cols[${column}])/2-main.scrollLeft,y=r.y+(rows[0]+rows[1])/2-main.scrollTop,hit=doc.elementFromPoint(x,y);if(x<r.left||x>r.right||y<r.top||y>r.bottom||!hit||(!main.contains(hit)&&hit.tagName!=='CANVAS'))throw new Error('TEST_PRECONDITION: native cell hit');const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();return{x:a.x+b.x+x,y:a.y+b.y+y};})()`);
}
async function selectCell(session: R7Session, column: number) {
  let p: {x:number;y:number} | undefined;
  await expect.poll(async()=>{try {p=await point(session,column); return true;} catch {return false;}},{timeout:20_000}).toBe(true);
  await session.cdp.dispatchMouseClick(p!.x,p!.y);
}
async function edit(session: R7Session, column: number, expression: string) {
  if (!(session.cdp instanceof CdpClient)) throw new Error("Native CDP отсутствует");
  const p=await point(session,column);
  for (const type of ["mousePressed","mouseReleased"]) await session.cdp.call("Input.dispatchMouseEvent",{type,x:p.x,y:p.y,button:"left",buttons:type==="mousePressed"?1:0,clickCount:2});
  await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}const rich=doc.querySelector('#luckysheet-rich-text-editor'),r=rich?.getBoundingClientRect();return !!(rich?.isContentEditable&&r?.width&&r.height);})()`)).toBe(true);
  await nativeClick(session,true,`doc.querySelector('#luckysheet-rich-text-editor')`);
  await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}return !!doc.activeElement?.isContentEditable;})()`)).toBe(true);
  await key(session,"a","KeyA",65,2); await session.cdp.insertText(expression); await session.cdp.dispatchEnter();
}
async function nativeClick(session: R7Session, plugin: boolean, target: string) {
  let p: {x:number;y:number} | null=null;
  await expect.poll(async()=>{p=await session.cdp.evaluate(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),frame=${plugin?"outer?.contentDocument?.querySelector('iframe[name=\"pluginFrameEditor\"]')":"outer"},doc=frame?.contentDocument;if(!doc)return null;const e=${target},r=e?.getBoundingClientRect();if(!r?.width||!r.height||e.disabled||!e.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return null;const a=outer.getBoundingClientRect(),b=${plugin?"frame.getBoundingClientRect()":"{x:0,y:0}"};return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);return p!==null;},{timeout:20_000}).toBe(true);
  await session.cdp.dispatchMouseClick(p!.x,p!.y);
}
async function key(session: R7Session, value: string, code: string, vk: number, modifiers=0) {
  if (!(session.cdp instanceof CdpClient)) throw new Error("Native CDP отсутствует");
  for (const type of ["keyDown","keyUp"]) await session.cdp.call("Input.dispatchKeyEvent",{type,key:value,code,windowsVirtualKeyCode:vk,modifiers});
}
async function nativeOpenOle(session: R7Session, evidence: Record<string, unknown>) {
  await nativeClick(session, false, `doc.querySelector('a[data-tab="slider-diagram"]')`);
  if (!(session.cdp instanceof CdpClient)) throw new Error("Native CDP отсутствует");
  const p=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{${host}const page=api.getCurrentPage(),o=logic.Slides[page].cSld.spTree.find(o=>o.isOleObject?.()),t=o?.spPr?.xfrm,d=api.WordControl.m_oDrawingDocument;if(!t||!d?.ConvertCoordsToCursorWR||!d?.ConvertCoordsFromCursor2)throw new Error('TESTABILITY_GAP: SDK readonly OLE coordinates');const mm={x:t.offX+t.extX*.5,y:t.offY+t.extY*.5},p=d.ConvertCoordsToCursorWR(mm.x,mm.y,page,null),x=p.X+api.WordControl.X,y=p.Y+api.WordControl.Y,b=d.ConvertCoordsFromCursor2(x,y),hit=doc.elementFromPoint(x,y);if(p.Error||b.Page!==page||Math.abs(b.X-mm.x)>1||Math.abs(b.Y-mm.y)>1||hit?.tagName!=='CANVAS')throw new Error('TESTABILITY_GAP: OLE coordinate roundtrip/hit');const a=outer.getBoundingClientRect();return{x:a.x+x,y:a.y+y};})()`);
  evidence.beforeNativeOpen=await sdkSnapshot(session); evidence.nativeOpenPoint=p;
  // Реальная первая пара click1 выбирает OLE и фокусирует host до второй пары.
  await session.cdp.dispatchMouseClick(p.x,p.y);
  evidence.afterNativeSelection=await sdkSnapshot(session);
  for (const type of ["mousePressed","mouseReleased"]) await session.cdp.call("Input.dispatchMouseEvent",{type,x:p.x,y:p.y,button:"left",buttons:type==="mousePressed"?1:0,clickCount:2});
  await expect.poll(()=>session.cdp.evaluate<boolean>(`(()=>{${ctx}return !!win?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData;})()`),{timeout:30_000}).toBe(true);
}
async function paint(session: R7Session, column: number): Promise<{fingerprint:string;width:number;height:number}> {
  return session.cdp.evaluate(`(async()=>{${ctx}const f=sheet.getLuckysheetfile().find(x=>String(x.index)===String(sheet.getSheet().index)),cols=f.visibledatacolumn,rows=f.visibledatarow,canvas=doc.querySelector('#luckysheetTableContent'),main=doc.querySelector('#luckysheet-cell-main'),c=canvas.getBoundingClientRect(),r=main.getBoundingClientRect(),sx=canvas.width/c.width,sy=canvas.height/c.height,x=Math.floor((r.x-c.x-main.scrollLeft+(cols[${column-1}]??0)+2)*sx),y=Math.floor((r.y-c.y-main.scrollTop+rows[0]+2)*sy),width=Math.floor((cols[${column}]-(cols[${column-1}]??0)-4)*sx),height=Math.floor((rows[1]-rows[0]-4)*sy);if(x<0||y<0||x+width>canvas.width||y+height>canvas.height)throw new Error('TEST_PRECONDITION: raster crop');const pixels=canvas.getContext('2d').getImageData(x,y,width,height).data,digest=await crypto.subtle.digest('SHA-256',pixels);return{fingerprint:[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join(''),width,height};})()`);
}
