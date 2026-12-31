import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../src/config/r7-options.js";
import { CdpClient } from "../../../src/r7/cdp/cdp-client.js";
import { createBlankPresentation } from "../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver } from "../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../src/r7/windows/r7-application.js";

export const ctx = 'const outer=document.querySelector(\'iframe[name="frameEditor"]\'),frame=outer.contentDocument.querySelector(\'iframe[name="pluginFrameEditor"]\'),doc=frame.contentDocument,win=frame.contentWindow,c=win.SliderChartEditor.registry.getEditorController().getChartController(),chart=c.currentChart,d=c.currentChartData;';

export const cases: Array<{color:string;edge:boolean;theme?:boolean}> = [
  { color: "#000000", edge: false }, { color: "#ffffff", edge: false },
  { color: "#102030", edge: false }, { color: "#efdfcf", edge: false },
  { color: "#12abef", edge: true }, { color: "accent1", edge: false, theme: true }
];

export type State = { colors: string[]; samplePixel: number[]; receiverPixel: number[]; values: unknown; point: { x: number; y: number } };

export function rgb(color: string) { return [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)); }

export async function state(session: R7Session, edge: boolean, nativePoint?: {x:number;y:number}): Promise<State> {
  return session.cdp.evaluate<State>(`(() => { ${ctx}
    const meta=chart.getSortedVisibleDatasetMetas().find(m=>m.type==='bar'&&m.data.length>=2);
    if(!meta)throw new Error('FIXTURE_INVALID: два столбца отсутствуют');
    const e=meta.data[1],x=${edge ? 'e.x+e.width/2-2' : 'e.x'},y=(e.y+e.base)/2;
    const r=chart.canvas.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
    const proposed={x:Math.round(a.x+b.x+r.x+x*r.width/chart.width),y:Math.round(a.y+b.y+r.y+y*r.height/chart.height)};
    const point=${JSON.stringify(nativePoint) ?? 'proposed'};
    const local={x:point.x-a.x-b.x,y:point.y-a.y-b.y};
    const backing={x:Math.floor((local.x-r.x)*chart.canvas.width/r.width),y:Math.floor((local.y-r.y)*chart.canvas.height/r.height)};
    const read=(p)=>[...chart.ctx.getImageData(p.x,p.y,1,1).data];
    const receiver=meta.data[0],receiverBacking={x:Math.floor(receiver.x*chart.canvas.width/chart.width),y:Math.floor((receiver.y+receiver.base)/2*chart.canvas.height/chart.height)};
    const event=win.__qaEyePointer??null;
    // Supporting source-mapping diagnostic; expected основан только на
    // независимой геометрии canvas rect; edge expected берётся до hover.
    const bounds=c.container.getBoundingClientRect(),parent=c.container.parentElement,pr=parent.getBoundingClientRect(),style=win.getComputedStyle(parent),scale=chart.canvas.width/chart.width;
    const sourceMapped=event?{x:Math.trunc((event.x-bounds.x)*parseFloat(style.width)/pr.width*scale),y:Math.trunc((event.y-bounds.y)*parseFloat(style.height)/pr.height*scale)}:null;
    return{colors:d.datasets[0].colors.map(fill=>String(fill.colors[0].value)),samplePixel:read(backing),receiverPixel:read(receiverBacking),values:d.datasets.map(x=>x.values),point,
      sampling:{logical:{x,y},local,backing,event,sourceMapped,sourceMappedPixel:sourceMapped?read(sourceMapped):null,
        idealPixel:read({x:Math.floor(x*chart.canvas.width/chart.width),y:Math.floor(y*chart.canvas.height/chart.height)}),
        canvasRect:{x:r.x,y:r.y,width:r.width,height:r.height},canvasSize:{width:chart.canvas.width,height:chart.canvas.height},chartSize:{width:chart.width,height:chart.height},dpr:win.devicePixelRatio}};
  })()`);
}

export async function openPicker(session: R7Session, slider: SliderDiagramDriver) {
  await key(session,"Escape","Escape",27); await slider.openBarStyleMenu();
  await nativeElement(session, `const e=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList')?.children[0];`);
  await nativeElement(session, `const e=doc.querySelector('.contextMenu:not([hidden]) .contextMenuItemsList')?.children[0]?.querySelector('.select_readonly_input');`);
  await nativeElement(session, `const e=[...doc.querySelectorAll('.select-dropdown_options .contextMenu-item')].find(e=>/Пипетка|Eyedropper/i.test(e.textContent??''));`);
  await expect.poll(()=>session.cdp.evaluate<boolean>(`(() => { ${ctx} return !!doc.querySelector('.eyedropper-overlay'); })()`), { timeout: 10_000, message: "пипетка Р-7 должна открыть штатный canvas picker; отсутствие определяется как testability gap до оценки контракта" }).toBe(true);
  await session.cdp.evaluate(`(() => { ${ctx} win.__qaEyePointer=null;
    if(!win.__qaEyePointerHandler){win.__qaEyePointerHandler=e=>{win.__qaEyePointer={x:e.clientX,y:e.clientY,type:e.type};};doc.addEventListener('mousemove',win.__qaEyePointerHandler,{capture:true});}
  })()`);
}

export async function nativeElement(session: R7Session, expression: string) {
  const point = await session.cdp.evaluate<{x:number;y:number}>(`(() => { ${ctx} ${expression} if(!e)throw new Error('TESTABILITY_GAP: штатный пункт пипетки/цвета не найден');const r=e.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();if(!r.width||!r.height)throw new Error('TESTABILITY_GAP: пункт не виден');return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2}; })()`);
  await session.cdp.dispatchMouseClick(point.x,point.y);
}

export async function pickerPreview(session: R7Session) { return session.cdp.evaluate<string>(`(() => { ${ctx} return doc.querySelector('.eyedropper-color-display')?.textContent?.trim().toLowerCase()??''; })()`); }

export async function hover(session:R7Session,point:{x:number;y:number}) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native pointer'); await session.cdp.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y,button:'none',buttons:0}); }

export async function key(session:R7Session,value:string,code:string,virtualKey:number) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native keyboard');for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:value,code,windowsVirtualKeyCode:virtualKey,modifiers:0}); }

export async function nativeSave(session:R7Session) { if(!(session.cdp instanceof CdpClient))throw new Error('TESTABILITY_GAP: native keyboard');const point=await session.cdp.evaluate<{x:number;y:number}>(`(()=>{const f=document.querySelector('iframe[name="frameEditor"]'),r=f.contentDocument.querySelector('#id_main').getBoundingClientRect(),a=f.getBoundingClientRect();return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);await session.cdp.dispatchMouseClick(point.x,point.y);for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2}); }

// Единый параметризованный callback сохраняет прежние assertions и общий cleanup state.
export async function runEyedropperCase(sample: {color:string;edge:boolean;theme?:boolean}): Promise<void> {
  test.setTimeout(210_000); const options = loadR7Options(); test.skip(!options.enabled, "desktop Р-7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const file = path.join(options.artifactRoot, `eyedropper-${sample.color.slice(1)}-${Date.now()}.pptx`);
  await createBlankPresentation(file); let session: R7Session | undefined;
  const evidence: Record<string, unknown> = { task: 28234, sample, status: "running", layer: "native picker; API только fixture и чтение" };
  try {
    session = await new R7Application(options).openPresentation(file); let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab(); await slider.openCreateChart(); await slider.selectChartType("bar"); await slider.createChart();
    await slider.setData([[null, "Получатель", "Образец"], ["Ряд", 40, 20]]);
    await session.cdp.evaluate(`(() => { ${ctx} d.contexts.style.useGradient=false; d.datasets[0].colors=['#9955aa',${JSON.stringify(sample.color)}].map(value=>({type:'solid',colors:[{value,pattern:'none'}]})); d.datasets[0].options.userColor=[true,true]; c.update(); })()`);
    const baseline = await state(session, sample.edge); evidence.baseline = baseline;
    let expectedColor = sample.theme ? "#" + baseline.samplePixel.slice(0,3).map(v=>v.toString(16).padStart(2,"0")).join("") : sample.color; evidence.expectedColor = expectedColor;
    if (!sample.theme && !sample.edge) expect(baseline.samplePixel.slice(0, 3), "fixture показывает заданный независимый RGB").toEqual(rgb(expectedColor));
    const before = baseline.colors;
    await openPicker(session, slider);
    const cancelBaseline = await state(session, sample.edge); evidence.cancelBaseline = cancelBaseline;
    if (sample.edge) {
      // Независимый oracle: видимый пиксель actual integer native точки ДО
      // hover. На antialiased краю он закономерно отличается от model paint.
      expectedColor = "#" + cancelBaseline.samplePixel.slice(0,3).map(v=>v.toString(16).padStart(2,"0")).join("");
      evidence.expectedColor = expectedColor;
      evidence.edgeOracle = "actual visible backing RGB до hover; model paint лишь characterization";
    }
    expect(cancelBaseline.samplePixel.slice(0,3), "fixture RGB в актуальной integer native точке до hover").toEqual(rgb(expectedColor));
    await hover(session, cancelBaseline.point);
    await expect.poll(() => pickerPreview(session!), { timeout: 10_000 }).toBe(expectedColor);
    const during = await state(session, sample.edge, cancelBaseline.point); evidence.duringCancel = during;
    expect(during.samplePixel.slice(0, 3), "перекрестие не затемняет образец").toEqual(rgb(expectedColor));
    await key(session, "Escape", "Escape", 27);
    await expect.poll(() => session!.cdp.evaluate<boolean>(`(() => { ${ctx} return !doc.querySelector('.eyedropper-overlay'); })()`)).toBe(true);
    const cancelled = await state(session, sample.edge); evidence.cancelled = cancelled;
    expect(cancelled.colors, "cancel сохраняет исходную заливку").toEqual(before);
    expect(cancelled.values, "cancel не меняет исходные данные").toEqual(baseline.values);
    if (sample.edge) {
      evidence.scope = "sampling/preview/no-darkening/ESC only; apply и persistence NOT_RUN для edge";
      evidence.status = "passed";
      return;
    }
    await openPicker(session, slider);
    const pickBaseline = await state(session, sample.edge); evidence.pickBaseline = pickBaseline;
    expect(pickBaseline.samplePixel.slice(0,3), "fixture RGB во второй actual native точке до hover").toEqual(rgb(expectedColor));
    await hover(session, pickBaseline.point);
    await expect.poll(() => pickerPreview(session!), { timeout: 10_000 }).toBe(expectedColor);
    evidence.duringPick = await state(session, sample.edge, pickBaseline.point);
    await session.cdp.dispatchMouseClick(pickBaseline.point.x, pickBaseline.point.y);
    await key(session, "Escape", "Escape", 27);
    const after = await state(session, sample.edge); evidence.after = after;
    expect(after.colors[0]?.toLowerCase()).toBe(expectedColor);
    if (!sample.theme) expect(after.colors[1], "custom образец не изменён").toBe(baseline.colors[1]);
    evidence.themeRepresentation = { before: baseline.colors[1], after: after.colors[1], interpretation: "characterization: theme alias может нормализоваться; контракт — видимый RGB" };
    expect(after.samplePixel.slice(0,3), "видимый RGB образца не изменён").toEqual(rgb(expectedColor));
    expect(after.receiverPixel.slice(0,3), "видимый RGB получателя соответствует выбору").toEqual(rgb(expectedColor));
    expect(after.values).toEqual(baseline.values);
    await slider.saveChart(); await nativeSave(session);
    await expect.poll(async () => (await inspectSliderShapes(file)).filter(s => s.storage === "ole").length, { timeout: 30_000 }).toBe(1);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(file); slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab(); await slider.openExistingChart({ allowModelMigration: true });
    const restored = await state(session, sample.edge); evidence.restored = restored;
    expect(restored.colors[0]?.toLowerCase()).toBe(expectedColor);
    if (!sample.theme) expect(restored.colors[1]?.toLowerCase()).toBe(baseline.colors[1]!.toLowerCase());
    evidence.restoredRepresentation = restored.colors;
    expect(restored.receiverPixel.slice(0,3)).toEqual(rgb(expectedColor));
    expect(restored.values).toEqual(baseline.values);
    expect(restored.samplePixel.slice(0, 3)).toEqual(rgb(expectedColor));
    evidence.status = "passed";
  } catch (error) {
    evidence.status = "failed"; evidence.error = String(error);
    if (session) { try { evidence.preview = await pickerPreview(session); evidence.failureSampling = await state(session, sample.edge); } catch (diagnostic) { evidence.diagnosticError = String(diagnostic); } }
    if (session?.cdp instanceof CdpClient) { try { const shot=await session.cdp.call<{data:string}>("Page.captureScreenshot",{format:"png"}); await writeFile(file.replace(/\.pptx$/,"-failure.png"),Buffer.from(shot.data,"base64")); } catch { /* Снимок вспомогательный. */ } }
    throw error;
  } finally { try { await writeFile(file.replace(/\.pptx$/, ".json"), JSON.stringify(evidence, null, 2)); } finally { await session?.close({ save: false }); } }
}
