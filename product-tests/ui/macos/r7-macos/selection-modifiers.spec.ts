import { createHash } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "../../../../tests/r7-macos/mac-test-support.js";
import { SliderDiagramDriver } from "../../../../src/r7/macos/slider-diagram-driver.js";

type SelectionEvent = { trusted:boolean;button:number;meta:boolean;ctrl:boolean;canvas:boolean };
const context = `const frame=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');const win=frame?.contentWindow;if(!win)throw new Error('MAC_SELECTION_PLUGIN_MISSING');`;
const observerKey = "__qaMacSelectionEvents";
const digest = (value:unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

for (const type of ["bar","groupedBar"]) {
  test(`Mac semantic selection ${type}: single/subset/all`, async ({ mac }) => {
    await mac.create(type);
    const slider = new SliderDiagramDriver(mac.session.cdp);
    await expect.poll(async()=> (await slider.readBarRoundedGeometry()).filter(row=>!row.isSystem&&row.columnKey).length).toBeGreaterThanOrEqual(3);
    const geometry = await slider.readBarRoundedGeometry();
    const keys = [...new Set(geometry.filter(row=>!row.isSystem&&row.columnKey).map(row=>row.columnKey!))].sort();
    expect(keys.length,"fixture должен иметь больше двух разных столбцов").toBeGreaterThan(2);
    const readModel = () => mac.session.cdp.evaluate<unknown>(`(()=>{${context}return JSON.parse(win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData.serialize());})()`);
    const before = await readModel();
    const originalClick = mac.session.cdp.dispatchMouseClick;
    await mac.session.cdp.evaluate<void>(`(()=>{${context}
      if(win.${observerKey})throw new Error('MAC_SELECTION_OBSERVER_ALREADY_EXISTS');
      win.${observerKey}={events:[]};
      win.document.addEventListener('mousedown',event=>{const list=win.${observerKey}?.events;if(list&&list.length<500)list.push({trusted:event.isTrusted,button:event.button,meta:event.metaKey,ctrl:event.ctrlKey,canvas:event.target instanceof win.HTMLCanvasElement});},true);
    })()`);
    for (const [scenario, requested] of [["single",[keys[0]!]], ["subset",[keys[0]!,keys.at(-1)!]], ["all",keys]] as const) {
      await mac.session.cdp.evaluate<void>(`(()=>{${context}win.${observerKey}.events=[];})()`);
      const actual = await slider.selectBarColumnsForRounding([...requested]);
      const events = await mac.session.cdp.evaluate<SelectionEvent[]>(`(()=>{${context}return win.${observerKey}.events;})()`);
      const after = await readModel();
      mac.observations.push({scope:"Mac semantic selection qualification",type,scenario,requested,actual,events,modelBeforeSha256:digest(before),modelAfterSha256:digest(after)});
      expect(actual.selectedColumnKeys).toEqual([...requested].sort());
      expect(mac.session.cdp.dispatchMouseClick,"selection scope восстановил исходный метод CDP").toBe(originalClick);
      // Soft сохраняет FAIL модели, но позволяет измерить остальные варианты выбора.
      expect.soft(after,"выбор столбцов не редактирует модель").toEqual(before);
      if(scenario!=="all")expect(events.some(event=>event.trusted&&event.canvas&&event.button===0&&event.meta&&!event.ctrl),"actual plugin получил trusted Meta-click без Ctrl").toBe(true);
      expect(events.filter(event=>event.canvas&&event.ctrl),"Windows Ctrl-click не поступал на canvas").toEqual([]);
    }
  });
}
