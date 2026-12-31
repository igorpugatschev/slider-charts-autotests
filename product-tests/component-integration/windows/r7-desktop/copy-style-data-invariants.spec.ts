import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

const context = `const frame = document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
const api = frame.contentWindow.SliderChartEditor;
const controller = api.registry.getEditorController().getChartController();
const data = controller.currentChartData;`;

for (const type of ["bar", "groupedBar", "line"]) {
  for (const count of [1, 2, 3]) {
    test(`28180: bar → ${type}, ${count} точки — оформление без изменения данных`, async () => {
      test.setTimeout(240_000);
      const options = loadR7Options();
      test.skip(!options.enabled, "desktop Р‑7 выключен");
      await mkdir(options.artifactRoot, { recursive: true });
      const file = path.join(options.artifactRoot, `copy-style-${type}-${count}-${Date.now()}.pptx`);
      await createBlankPresentation(file);
      let session: R7Session | undefined;
      const evidence: Record<string, unknown> = { taskId: 28180, type, count, layer: "GUI Р7, подготовка модели через API" };
      try {
        session = await new R7Application(options).openPresentation(file);
        let slider = new SliderDiagramDriver(session.cdp);
        await slider.openSliderTab();
        if (type === "bar" && count === 2) {
          expect(await readOleModels(session)).toEqual([]);
          await activateToolbar(session); await chooseDialog(session, /^(ОК|OK)$/i);
          expect(await readOleModels(session)).toEqual([]);
        }
        await slider.openCreateChart();
        await slider.selectChartType("bar"); await slider.createChart();
        await slider.setData([[null, "Источник 1", "Источник 2"], ["Источник", 100, 200]]);
        const snapshot = await session.cdp.evaluate<Record<string, unknown>>(`(() => { ${context}
          for (const kind of ['final', 'segment']) for (const sign of ['positive', 'negative'])
            controller.setLabelsStyle(kind, sign, { font: { size: 18 } });
          if (controller.getLabelsStyle('final', 'positive').font?.size !== 18)
            throw new Error('FIXTURE_INVALID: source font не установлен');
          controller.update();
          if (typeof api.createChartStyleSnapshot !== 'function' || typeof api.applyChartStyleSnapshot !== 'function')
            throw new Error('TESTABILITY_GAP: публичный API копирования стиля отсутствует');
          return api.createChartStyleSnapshot(data);
        })()`);
        expect(snapshot).toBeTruthy();
        evidence.sourceSnapshot = snapshot;
        await slider.saveChart();
        evidence.sourcePersisted = await readOleModels(session);
        await activateToolbar(session); await chooseDialog(session, /^(ОК|OK)$/i);
        evidence.clipboard = await readClipboard(session);
        await new Promise(resolve => setTimeout(resolve, 500));
        await slider.openCreateChart();
        await slider.selectChartType(type); await slider.createChart();
        await slider.setData([[null, ...Array.from({ length: count }, (_, i) => 'Получатель ' + i)],
          ["Новые данные", ...Array.from({ length: count }, (_, i) => i === 0 ? -7 : i * 11)]]);
        const before = await readProtectedData(session);
        await slider.saveChart();
        await activateToolbar(session); await chooseDialog(session, /^Отмена$/i);
        await new Promise(resolve => setTimeout(resolve, 500));
        await slider.openExistingChart({ allowModelMigration: true });
        expect(await readProtectedData(session)).toEqual(before);
        await slider.saveChart();
        await activateToolbar(session); await chooseDialog(session, /^Вставить$/i);
        await new Promise(resolve => setTimeout(resolve, 2_000));
        await slider.openExistingChart({ allowModelMigration: true });
        const after = await readProtectedData(session);
        expect(after).toEqual(before);
        const formatting = await session.cdp.evaluate(`(() => { ${context}
          return { palette: data.customPalette || [], font: controller.getLabelsStyle('final', 'positive').font?.size };
        })()`) as { palette: unknown[]; font: number };
        expect(formatting.palette).toEqual(snapshot.customPalette);
        evidence.formatting = formatting; evidence.recipientPersisted = await readOleModels(session);
        expect(formatting.font).toBe(18);
        evidence.before = before; evidence.after = after; evidence.formatting = formatting;
        if (type === "groupedBar" && count === 2) {
          await slider.saveChart(); await activateToolbar(session); await chooseDialog(session, /^Вставить$/i);
          await new Promise(resolve => setTimeout(resolve, 2_000));
          await slider.openExistingChart({allowModelMigration:true});
          expect(await readProtectedData(session)).toEqual(before);
          evidence.repeated = await readProtectedData(session);
        }
        await slider.saveChart(); await slider.savePresentation();
        await expect.poll(async () => (await inspectSliderShapes(file)).filter(s => s.storage === 'ole').length,
          { timeout: 30_000 }).toBe(2);
        await session.close({ save: false }); session = undefined;
        session = await new R7Application(options).openPresentation(file);
        slider = new SliderDiagramDriver(session.cdp);
        await new Promise(resolve => setTimeout(resolve, 5_000));
        await slider.openSliderTab(); await slider.openExistingChart({ allowModelMigration: true });
        expect(await readProtectedData(session)).toEqual(before);
        evidence.restarted = await readProtectedData(session);
        expect(await session.cdp.evaluate(`(() => { ${context}
          return controller.getLabelsStyle('final', 'positive').font?.size;
        })()`)).toBe(18);
        await slider.saveChart();
      } finally {
        try { await writeFile(file.replace(/\.pptx$/, '.json'), JSON.stringify(evidence, null, 2)); }
        finally { await session?.close({ save: false }); }
      }
    });
  }
}

async function readProtectedData(session: R7Session): Promise<unknown> {
  return session.cdp.evaluate(`(() => { ${context}
    return { chartType: data.chartType, labels: data.dataLabels,
      datasets: data.datasets.map(d => ({ values: d.values, name: d.label,
        data: d.options.data, label: d.options.label, type: d.options.type,
        stack: d.options.stack, order: d.options.order, indexAxis: d.options.indexAxis })),
      dataContext: { ...data.contexts.data, finalsDataset: data.contexts.data?.finalsDataset ?
        { values: data.contexts.data.finalsDataset.values, label: data.contexts.data.finalsDataset.label } : undefined }, links: data.getDataLinks() };
  })()`);
}

async function activateToolbar(session: R7Session): Promise<void> {
  expect(await session.cdp.evaluate(`(async () => {
    const doc = document.querySelector('iframe[name="frameEditor"]')?.contentDocument;
    const button = doc?.querySelector('#btn-copy-style button');
    if (!button || button.disabled) return false;
    const panel=button.closest('section.panel[data-tab="slider-diagram"]');
    const icon=button.querySelector('.btn-copy-style');
    const rect=icon?.getBoundingClientRect();
    const background=icon && doc.defaultView.getComputedStyle(icon).backgroundImage;
    if (!panel || !rect?.width || !rect.height || !background?.includes('/resources/toolbar/format.png'))
      throw new Error('28420: иконка копирования не видна в панели инструментов');
    const source=background.slice(4,-1).replace(/^['"]|['"]$/g,'');
    await new Promise((resolve,reject)=>{
      const image=new doc.defaultView.Image();
      const timer=doc.defaultView.setTimeout(()=>reject(new Error('28420: иконка не загрузилась')),5000);
      image.onload=()=>{doc.defaultView.clearTimeout(timer);image.naturalWidth>0?resolve(true):reject(new Error('28420: пустая иконка'));};
      image.onerror=()=>{doc.defaultView.clearTimeout(timer);reject(new Error('28420: ресурс иконки недоступен'));};
      image.src=source;
    });
    button.click(); return true;
  })()`)).toBe(true);
}

async function chooseDialog(session: R7Session, text: RegExp): Promise<void> {
  const pattern = text.source;
  await expect.poll(async () => session.cdp.evaluate<boolean>(`(() => {
    const frame = document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
    const doc = frame?.contentDocument;
    const button = [...(doc?.querySelectorAll('.dialog_buttons button') ?? [])]
      .find(b => new RegExp(${JSON.stringify(pattern)}, 'i').test(b.textContent.trim()));
    if (!button) return false;
    button.click(); return true;
  })()`), { timeout: 15_000 }).toBe(true);
}

async function readOleModels(session: R7Session): Promise<unknown> {
  return session.cdp.evaluate(`(() => {
    const win = document.querySelector('iframe[name="frameEditor"]').contentWindow;
    const api = win.Asc?.editor ?? win.editor;
    const logic = api.WordControl.m_oLogicDocument;
    return logic.Slides[logic.CurPage || 0].cSld.spTree.filter(o => o.isOleObject?.()).map(o => {
      const model = JSON.parse(o.m_sData); return { chartType: model.chartType, theme: model.contexts?.theme, datasets: model.datasets };
    });
  })()`);
}
async function readClipboard(session: R7Session): Promise<unknown> {
  return session.cdp.evaluate(`(() => {
    const win = document.querySelector('iframe[name="frameEditor"]').contentWindow;
    return win['__slider_charts_copy_style_clipboard__']?.style;
  })()`);
}
