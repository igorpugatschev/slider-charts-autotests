import { createHash } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

const host = `const outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument,win=outer?.contentWindow,api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;`;
type Model = Record<string, unknown>;
type Ole = { id: string; sdkId: string | null; data: string; binary: string | null; image: string | null; model: Model };
type Snapshot = { title: string | null; load: boolean | null; count: number; page: number; slides: Ole[][] };
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

test("28428: три диаграммы — native действия, SDK identity и точный disk/restart", async () => {
  test.setTimeout(360_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "Р‑7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const file = path.join(options.artifactRoot, `multiple-charts-native-identity-${Date.now()}.pptx`);
  await createBlankPresentation(file);
  const evidence: Record<string, unknown> = { taskId: 28428, phase: "fixture", sourcePayloadLineage: "UNKNOWN", actions: [], checkpoints: [] };
  const models: Model[] = [];
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(file);
    await ready(session, file, 1, []);
    for (let index = 0; index < 3; index++) {
      evidence.phase = `create-${index + 1}`;
      if (index) {
        await focusHost(session);
        await key(session, "m", "KeyM", 77, 2);
        await expect.poll(async () => { const s = await snapshot(session!); return { count: s.count, page: s.page }; }, { timeout: 15_000, message: "Ctrl+M создал и открыл ровно один новый слайд" }).toEqual({ count: index + 1, page: index });
      }
      await nativeClick(session, false, `doc.querySelector('a[data-tab="slider-diagram"]')`, evidence);
      await nativeClick(session, false, `doc.querySelector('#btn-create-chart button')`, evidence);
      await revealBarByNativeWheel(session, evidence);
      await nativeClick(session, true, `doc.querySelector('img[src$="/bar_mono.svg"]')?.closest('.wrapper')`, evidence);
      await nativeClick(session, true, `doc.querySelector('button.button.accent.large')`, evidence);
      await expect.poll(() => serialized(session!), { timeout: 30_000 }).toMatchObject({ chartType: "bar" });
      // Разрешённый seam: только построение собственных fixture данных/стиля.
      const slider = new SliderDiagramDriver(session.cdp);
      await slider.setData([[null, "A", "B", "C", "D"], ["QA", 11 + index, 22 + index, 33 + index, 44 + index]]);
      await session.cdp.evaluate(`(() => {const frame=document.querySelector('iframe[name="frameEditor"]').contentDocument.querySelector('iframe[name="pluginFrameEditor"]'),w=frame.contentWindow,c=w.SliderChartEditor.registry.getEditorController().getChartController(),d=c.currentChartData;d.contexts.style.roundedBar=${index === 0 ? 100 : 0};d.contexts.style.roundedBarShared=${index === 0};for(const dataset of d.datasets)dataset.options.roundedBar=${JSON.stringify(index === 0 ? [100,100,100,100] : index === 1 ? [0,100,0,0] : [0,100,100,0])};c.update();return true;})()`);
      const expected = await serialized(session);
      if (!expected) throw new Error("TESTABILITY_GAP: fixture модель не сериализуется");
      // Первый штатный Save добавляет spreadsheet context. Он проверяется отдельно.
      models.push(expected);
      const before = await snapshot(session);
      (evidence.checkpoints as unknown[]).push({ phase: `before-chart-save-${index + 1}`, snapshot: diagnostic(before), serialized: expected });
      await nativeClick(session, true, `[...doc.querySelectorAll('button.wrapper')].find(e=>e.querySelector('svg path[d^="M4 4.8"]'))`, evidence);
      await expect.poll(async () => (await snapshot(session!)).slides[index]?.length, { timeout: 30_000, message: "Native Save создал один OLE на текущем слайде" }).toBe(1);
      await expect.poll(() => pluginClosed(session!), { timeout: 15_000 }).toBe(true);
      const after = await snapshot(session);
      const saved = after.slides[index]![0]!.model;
      const expectedSaved = structuredClone(expected);
      const contexts = expectedSaved.contexts as Record<string, unknown>;
      if (!Object.hasOwn(contexts, "spreadsheet")) contexts.spreadsheet = { conditionFormats: [[]], sizes: [] };
      expect(saved, "Штатный Save сохраняет полную построенную модель").toEqual(expectedSaved);
      models[index] = saved;
      expect(after.slides.flat().map(o => o.model)).toEqual(models);
      assertIdentity(after, index + 1);
      (evidence.checkpoints as unknown[]).push({ phase: `after-chart-save-${index + 1}`, snapshot: diagnostic(after) });
      // Checkpoint одного OLE локализует сбой до добавления соседей.
      if (index === 0) await diskSave(session, file, models, evidence);
    }
    evidence.phase = "disk-three";
    await diskSave(session, file, models, evidence);
    await session.close({ save: false });
    session = undefined;
    evidence.phase = "restart";
    session = await new R7Application(options).openPresentation(file);
    await ready(session, file, 3, models);
    (evidence.checkpoints as unknown[]).push({ phase: "restart-host", snapshot: diagnostic(await snapshot(session)) });
    for (let index = 0; index < 3; index++) {
      evidence.phase = `restart-editor-${index + 1}`;
      await focusHost(session);
      // Только native фокус панели миниатюр и Home/Down; SDK navigation запрещена.
      await nativeThumbnail(session, index);
      await nativeOpenOle(session);
      await expect.poll(() => serialized(session!), { timeout: 30_000, message: "Native open восстановил полную индивидуальную модель" }).toEqual(models[index]);
      await nativeClick(session, true, `[...doc.querySelectorAll('button.wrapper')].find(e=>e.querySelector('svg path[d^="M4 4.8"]'))`, evidence);
      await expect.poll(() => pluginClosed(session!), { timeout: 15_000 }).toBe(true);
    }
    evidence.status = "passed";
  } catch (error) {
    evidence.status = "failed";
    evidence.error = String(error);
    if (session) try { evidence.failureHost = diagnostic(await snapshot(session)); } catch (probe) { evidence.failureProbe = String(probe); }
    if (session) try {
      evidence.failureCreateDom = await session.cdp.evaluate(`(()=>{${host}const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};return [...(doc?.querySelectorAll('iframe')??[])].map(f=>{const child=f.contentDocument;return{name:f.name,srcPath:new URL(f.src,location.href).pathname,rect:rect(f),text:child?.body?.textContent?.slice(0,1000),images:[...(child?.querySelectorAll('img')??[])].slice(0,30).map(e=>{const wrapper=e.closest('.wrapper'),r=wrapper?.getBoundingClientRect(),hit=r?child.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;return{srcPath:new URL(e.src,location.href).pathname,rect:rect(e),wrapper:wrapper?{className:wrapper.className,rect:rect(wrapper)}:null,hit:hit?{tag:hit.tagName,className:hit.className}:null};}),buttons:[...(child?.querySelectorAll('button')??[])].slice(0,30).map(e=>({text:e.textContent?.trim().slice(0,100),className:e.className,disabled:e.disabled,rect:rect(e)}))};});})()`);
    } catch (probe) { evidence.failureCreateDomProbe = String(probe); }
    throw error;
  } finally {
    await writeFile(file.replace(/\.pptx$/, ".json"), JSON.stringify(evidence, null, 2));
    await session?.close({ save: false });
  }
});

async function serialized(session: R7Session): Promise<Model | null> {
  return session.cdp.evaluate(`(()=>{const w=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]')?.contentWindow,d=w?.SliderChartEditor?.registry?.getEditorController?.()?.getChartController?.()?.currentChartData;return d?.serialize?JSON.parse(d.serialize()):null;})()`);
}
async function snapshot(session: R7Session): Promise<Snapshot> {
  return session.cdp.evaluate(`(()=>{${host}if(!logic)throw new Error('TESTABILITY_GAP: SDK presentation');let load=null;try{load=typeof api.isDocumentLoadComplete==='function'?api.isDocumentLoadComplete():api.isDocumentLoadComplete;}catch{}const binary=v=>v==null?null:typeof v==='string'?v:ArrayBuffer.isView(v)?Array.from(v):v instanceof ArrayBuffer?Array.from(new Uint8Array(v)):JSON.stringify(v);return{title:new URL(location.href).searchParams.get('title'),load:typeof load==='boolean'?load:null,count:logic.Slides.length,page:api.getCurrentPage(),slides:logic.Slides.map(s=>s.cSld.spTree.filter(o=>o.isOleObject?.()).map(o=>({id:String(o.Get_Id?.()??o.Id??o.id??''),sdkId:o.m_sObjectId??o.objectId??null,data:o.m_sData,binary:binary(o.m_sBinaryData),image:o.blipFill?.RasterImageId??o.BlipFill?.RasterImageId??o.spPr?.blipFill?.RasterImageId??null,model:JSON.parse(o.m_sData)})))};})()`);
}
function diagnostic(s: Snapshot) {
  return { ...s, slides: s.slides.map(slide => slide.map(o => ({ id: o.id, sdkId: o.sdkId, image: o.image, dataHash: hash(o.data), binaryHash: o.binary === null ? null : hash(o.binary), binaryPresent: o.binary !== null, model: o.model }))) };
}
function assertIdentity(s: Snapshot, count: number) {
  const objects = s.slides.flat();
  expect(objects).toHaveLength(count);
  expect(objects.every(o => o.id.length > 0)).toBe(true);
  expect(new Set(objects.map(o => o.id)).size, "SDK object IDs различаются").toBe(count);
  expect(new Set(objects.map(o => hash(o.data))).size, "Полные данные каждого OLE различаются").toBe(count);
}
async function ready(session: R7Session, file: string, count: number, models: Model[]) {
  await expect.poll(async () => { const s = await snapshot(session); return { title: s.title, load: s.load, count: s.count, models: s.slides.flat().map(o => o.model) }; }, { timeout: 30_000, message: "Actual SDK load, title и полные модели текущего fixture" }).toEqual({ title: path.basename(file), load: true, count, models });
}
async function pluginClosed(session: R7Session) {
  return session.cdp.evaluate<boolean>(`(()=>{${host}return !doc.querySelector('iframe[name="pluginFrameEditor"]');})()`);
}
async function nativeClick(session: R7Session, plugin: boolean, target: string, evidence?: Record<string, unknown>) {
  let point: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    point = await session.cdp.evaluate(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),frame=${plugin ? "outer?.contentDocument?.querySelector('iframe[name=\"pluginFrameEditor\"]')" : "outer"},doc=frame?.contentDocument;if(!doc)return null;const e=${target};if(!e)return null;const r=e.getBoundingClientRect(),s=doc.defaultView.getComputedStyle(e),hit=doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!r.width||!r.height||s.display==='none'||s.visibility==='hidden'||e.disabled||e.closest('.disabled,[aria-disabled="true"]')||!e.contains(hit))return null;const a=outer.getBoundingClientRect(),b=${plugin ? "frame.getBoundingClientRect()" : "{x:0,y:0}"};return{x:a.x+b.x+r.x+r.width/2,y:a.y+b.y+r.y+r.height/2};})()`);
    return point !== null;
  }, { timeout: 20_000, message: `TESTABILITY_GAP: видимая native цель ${target}` }).toBe(true);
  await session.cdp.dispatchMouseClick(point!.x, point!.y);
  (evidence?.actions as unknown[] | undefined)?.push({ target, plugin, point, native: true });
}
async function key(session: R7Session, value: string, code: string, vk: number, modifiers = 0) {
  if (!(session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: CDP keyboard");
  for (const type of ["keyDown", "keyUp"]) await session.cdp.call("Input.dispatchKeyEvent", { type, key: value, code, windowsVirtualKeyCode: vk, modifiers });
}
async function focusHost(session: R7Session) {
  await nativeClick(session, false, `doc.querySelector('#id_viewer_overlay')??doc.querySelector('#id_viewer')`);
  await expect.poll(() => session.cdp.evaluate<boolean>(`(()=>{${host}return doc.hasFocus()&&document.activeElement===outer;})()`), { timeout: 5_000 }).toBe(true);
}
async function diskSave(session: R7Session, file: string, models: Model[], evidence: Record<string, unknown>) {
  const before = (await stat(file)).mtimeMs;
  await focusHost(session);
  await key(session, "s", "KeyS", 83, 2);
  await expect.poll(async () => { try { return { written: (await stat(file)).mtimeMs > before, models: (await inspectSliderShapes(file)).filter(s => s.storage === "ole").map(s => s.model) }; } catch { return null; } }, { timeout: 30_000, message: "Native Ctrl+S: свежий mtime и точные 1/3 OLE модели на диске" }).toEqual({ written: true, models });
  (evidence.checkpoints as unknown[]).push({ phase: `disk-${models.length}`, mtime: (await stat(file)).mtimeMs, modelHashes: models.map(hash), host: diagnostic(await snapshot(session)) });
}
async function nativeThumbnail(session: R7Session, index: number) {
  await nativeClick(session, false, `doc.querySelector('#id_thumbnails')`);
  await key(session, "Home", "Home", 36);
  for (let step = 0; step < index; step++) await key(session, "ArrowDown", "ArrowDown", 40);
  await expect.poll(async () => (await snapshot(session)).page, { timeout: 10_000, message: "Native miniatures Home/Down выбрали нужный слайд" }).toBe(index);
}
async function revealBarByNativeWheel(session: R7Session, evidence: Record<string, unknown>) {
  if (!(session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: native wheel");
  const read = () => session.cdp.evaluate<{ visible: boolean; scrollTop: number; x: number; y: number } | null>(`(()=>{const outer=document.querySelector('iframe[name="frameEditor"]'),frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]'),doc=frame?.contentDocument,bar=doc?.querySelector('img[src$="/bar_mono.svg"]')?.closest('.wrapper');if(!bar)return null;const container=bar.parentElement,r=bar.getBoundingClientRect(),c=container.getBoundingClientRect(),hit=doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2),visible=r.width>0&&r.height>0&&r.y>=c.y&&r.bottom<=c.bottom&&bar.contains(hit);const x=c.x+c.width/2,y=Math.max(c.y,0)+Math.min(c.height,doc.defaultView.innerHeight-Math.max(c.y,0))/2,a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();if(!container.contains(doc.elementFromPoint(x,y)))throw new Error('TESTABILITY_GAP: native wheel target вне ChartsList');return{visible,scrollTop:container.scrollTop,x:a.x+b.x+x,y:a.y+b.y+y};})()`);
  let state: Awaited<ReturnType<typeof read>> = null;
  await expect.poll(async () => { state = await read(); return state !== null; }, { timeout: 20_000, message: "ChartsList готов после native Create" }).toBe(true);
  for (let attempt = 0; !state!.visible && attempt < 20; attempt++) {
    const before = state!;
    await session.cdp.call("Input.dispatchMouseEvent", { type: "mouseWheel", x: before.x, y: before.y, deltaX: 0, deltaY: -450 });
    await expect.poll(async () => { state = await read(); return !!state && (state.visible || state.scrollTop < before.scrollTop); }, { timeout: 5_000, message: "Native wheel прокрутил ChartsList вверх к bar" }).toBe(true);
    (evidence.actions as unknown[]).push({ native: true, target: "ChartsList wheel", before, after: state });
  }
  expect((await read())?.visible, "bar видим после bounded native wheel").toBe(true);
}
async function nativeOpenOle(session: R7Session) {
  await nativeClick(session, false, `doc.querySelector('a[data-tab="slider-diagram"]')`);
  const p = await session.cdp.evaluate<{ x: number; y: number }>(`(()=>{${host}const page=api.getCurrentPage(),o=logic.Slides[page].cSld.spTree.find(o=>o.isOleObject?.()),t=o?.spPr?.xfrm,d=api.WordControl.m_oDrawingDocument;if(!t||!d?.ConvertCoordsToCursorWR||!d?.ConvertCoordsFromCursor2)throw new Error('TESTABILITY_GAP: SDK readonly OLE coordinates');const mm={x:t.offX+t.extX*.5,y:t.offY+t.extY*.5},p=d.ConvertCoordsToCursorWR(mm.x,mm.y,page,null),x=p.X+api.WordControl.X,y=p.Y+api.WordControl.Y,b=d.ConvertCoordsFromCursor2(x,y),hit=doc.elementFromPoint(x,y);if(p.Error||b.Page!==page||Math.abs(b.X-mm.x)>1||Math.abs(b.Y-mm.y)>1||hit?.tagName!=='CANVAS')throw new Error('TESTABILITY_GAP: OLE coordinate roundtrip/hit');const a=outer.getBoundingClientRect();return{x:a.x+x,y:a.y+y};})()`);
  if (!(session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: native double click");
  await session.cdp.dispatchMouseClick(p.x, p.y);
  await session.cdp.call("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 2 });
  await session.cdp.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: 2 });
}
