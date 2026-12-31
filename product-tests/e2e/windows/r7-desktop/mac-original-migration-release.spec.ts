import { unzipArchive } from "../../../../src/ooxml/async-archive.js";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { strFromU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

type Model = Record<string, unknown> & { chartType: string; dataLabels: unknown; datasets: Array<{ values: unknown; label: unknown }> };
const cases = [
  { kind: "mac-tags", source: process.env.SLIDER_MAC_ORIGINAL ?? "data/regression/28554/ОП_ЛЯ.pptx", hash: "b6c28ee958651a6a0e2b4187d140d82e459fe32fe102d53b58c2674cd93f6285", slide: 1 },
  { kind: "windows-title", source: process.env.SLIDER_MS_ORIGINAL ?? "data/regression/28554/Диаграммы в презентацияхсо связями.pptx", hash: "74be3c77a431c0bc470ffc745d751e75aeabf3c954536068a86edd934da238ad", slide: 8 }
];
for (const fixture of cases) test(`28580: штатная конвертация оригинала ${fixture.kind}, OLE и restart`, async () => {
  test.setTimeout(210_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop Р-7 выключен");
  const sourceBytes = await readFile(fixture.source);
  expect(hash(sourceBytes), "подтверждённый оригинал не должен измениться").toBe(fixture.hash);
  const sourceModel = await readOriginalModel(fixture.kind, fixture.source, sourceBytes);
  const expected = protectedHash(sourceModel);
  await mkdir(options.artifactRoot, { recursive: true });
  const file = path.join(options.artifactRoot, `original-migration-${fixture.kind}-${Date.now()}.pptx`);
  await copyFile(fixture.source, file);
  let session: R7Session | undefined;
  const evidence: Record<string, unknown> = { task: 28580, layer: "native conversion; original metadata read-only", sourceHash: fixture.hash, expectedProtectedHash: expected, chartType: sourceModel.chartType };
  try {
    session = await new R7Application(options).openPresentation(file);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await expect.poll(() => hostReady(session!), { timeout: 30_000 }).toBe(true);
    expect(await hostOleCount(session), "оригинал до конвертации не содержит Р-7 OLE").toBe(0);
    await nativeButton(session, "#btn-convert-chart button");
    await expect.poll(() => hostOleCount(session!), { timeout: 60_000, message: "штатный конвертер должен обнаружить один исходный график и создать редактируемый OLE" }).toBe(1);
    evidence.convertedOleCount = 1;
    await nativeSave(session);
    await expect.poll(async () => (await inspectSliderShapes(file)).filter(s => s.storage === "ole").length, { timeout: 30_000 }).toBe(1);
    const converted = (await inspectSliderShapes(file)).find(s => s.storage === "ole")!;
    expect(protectedHash(converted.model as Model), "конвертация сохраняет исходные числа, подписи, тип и структуру").toBe(expected);
    evidence.convertedProtectedHash = protectedHash(converted.model as Model);
    await session.close({ save: false }); session = undefined;
    session = await new R7Application(options).openPresentation(file);
    const reopened = new SliderDiagramDriver(session.cdp);
    await reopened.openSliderTab();
    await expect.poll(() => hostReady(session!), { timeout: 30_000 }).toBe(true);
    if (fixture.slide !== 1) await session.cdp.evaluate(`(() => { const w=document.querySelector('iframe[name="frameEditor"]').contentWindow; const a=w.Asc?.editor??w.editor; if(typeof a.GoToPage!=='function') throw new Error('TESTABILITY_GAP: переход к исходному слайду'); a.GoToPage(${fixture.slide - 1}); })()`);
    await reopened.openExistingChart({ allowModelMigration: true });
    const runtime = await session.cdp.evaluate<Model>(`(() => { const f=document.querySelector('iframe[name="frameEditor"]').contentDocument.querySelector('iframe[name="pluginFrameEditor"]'); const c=f.contentWindow.SliderChartEditor.registry.getEditorController().getChartController(); const d=c.currentChartData; return {chartType:d.chartType,dataLabels:d.dataLabels,datasets:d.datasets.map(x=>({values:x.values,label:x.label}))}; })()`);
    expect(protectedHash(runtime), "после restart OLE открывается в редакторе с исходными данными").toBe(expected);
    evidence.restartedProtectedHash = protectedHash(runtime);
    evidence.editable = true;
    await reopened.saveChart();
    evidence.status = "passed";
  } catch (error) {
    evidence.status = "failed";
    evidence.error = String(error);
    if (session) {
      try { evidence.actualHostOleCount = await hostOleCount(session); }
      catch (diagnosticError) { evidence.hostDiagnosticError = String(diagnosticError); }
      try {
        evidence.converterUi = await session.cdp.evaluate(`(() => {
          const root = document.querySelector('iframe[name="frameEditor"]')?.contentDocument;
          if (!root) return { hostFramePresent: false };
          const frames = [...root.querySelectorAll('iframe')].filter(f => /migrate-from-ms-office|pluginFrameEditor/.test(f.src + ' ' + f.name));
          return { hostFramePresent: true, frames: frames.map(f => {
            const rect = f.getBoundingClientRect(), doc = f.contentDocument;
            return { name: f.name, migrationSource: /migrate-from-ms-office/.test(f.src), visible: rect.width > 0 && rect.height > 0,
              progress: [...(doc?.querySelectorAll('.progress_header,.progress_text') ?? [])].map(e => e.textContent?.trim()),
              buttons: [...(doc?.querySelectorAll('.dialog_buttons button') ?? [])].map(e => e.textContent?.trim()),
              bars: [...(doc?.querySelectorAll('progress') ?? [])].map(e => ({ value: e.value, max: e.max })) };
          }) };
        })()`);
      } catch (diagnosticError) { evidence.uiDiagnosticError = String(diagnosticError); }
      if (session.cdp instanceof CdpClient) {
        try {
          const shot = await session.cdp.call<{ data: string }>("Page.captureScreenshot", { format: "png" });
          const screenshot = file.replace(/\.pptx$/, "-failure.png");
          await writeFile(screenshot, Buffer.from(shot.data, "base64"));
          evidence.failureScreenshot = path.basename(screenshot);
        } catch (diagnosticError) { evidence.screenshotError = String(diagnosticError); }
      }
    }
    throw error;
  } finally {
    try { await writeFile(file.replace(/\.pptx$/, ".json"), JSON.stringify(evidence, null, 2)); }
    finally { await session?.close({ save: false }); expect(hash(await readFile(fixture.source)), "оригинал защищён от изменения").toBe(fixture.hash); }
  }
});
function hash(bytes: Uint8Array | string) { return createHash("sha256").update(bytes).digest("hex"); }
function protectedHash(model: Model) { return hash(JSON.stringify({ chartType: model.chartType, labels: model.dataLabels, datasets: model.datasets.map(d => ({ values: d.values, label: d.label })) })); }
function decodeXml(value: string) { return value.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"); }
async function readOriginalModel(kind: string, source: string, bytes: Uint8Array): Promise<Model> {
  if (kind === "windows-title") {
    const shapes = await inspectSliderShapes(source);
    expect(shapes.filter(s => s.storage === "legacy-shape")).toHaveLength(1);
    return shapes.find(s => s.storage === "legacy-shape")!.model as Model;
  }
  const archive = (await unzipArchive(bytes));
  const tags = strFromU8(archive["ppt/tags/tag1.xml"]!);
  const entry = [...tags.matchAll(/<p:tag\b([^>]*)\/?>/g)].find(m => /name="SLIDER_CHART_DATA"/.test(m[1]!));
  const value = entry?.[1]?.match(/\bval="([^"]*)"/)?.[1];
  if (!value) throw new Error("FIXTURE_INVALID: оригинальный Mac tag JSON отсутствует");
  const model = JSON.parse(decodeXml(value)) as Model;
  expect(model.chartType).toBe("waterfall"); expect(model.datasets).toHaveLength(4);
  return model;
}
async function hostReady(session: R7Session) { return session.cdp.evaluate<boolean>(`(() => {const w=document.querySelector('iframe[name="frameEditor"]')?.contentWindow;return !!(w?.Asc?.editor??w?.editor)?.WordControl?.m_oLogicDocument?.Slides?.length;})()`); }
async function hostOleCount(session: R7Session) { return session.cdp.evaluate<number>(`(() => {const w=document.querySelector('iframe[name="frameEditor"]').contentWindow;const a=w.Asc?.editor??w.editor;return a.WordControl.m_oLogicDocument.Slides.flatMap(s=>s.cSld.spTree).filter(o=>o.isOleObject?.()).length;})()`); }
async function nativeButton(session: R7Session, selector: string) {
  if (!(session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: native mouse");
  const point = await session.cdp.evaluate<{ x: number; y: number }>(`(() => {const f=document.querySelector('iframe[name="frameEditor"]'),b=f.contentDocument.querySelector(${JSON.stringify(selector)});if(!b||b.disabled)throw new Error('TESTABILITY_GAP: штатная кнопка конвертации недоступна');const a=f.getBoundingClientRect(),r=b.getBoundingClientRect();if(!r.width||!r.height)throw new Error('TESTABILITY_GAP: кнопка не видна');return{x:a.x+r.x+r.width/2,y:a.y+r.y+r.height/2};})()`);
  await session.cdp.dispatchMouseClick(point.x, point.y);
}
async function nativeSave(session: R7Session) {
  if (!(session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: native keyboard");
  await nativeButton(session, "#id_main");
  for (const type of ["keyDown", "keyUp"]) await session.cdp.call("Input.dispatchKeyEvent", { type, key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 2 });
}
