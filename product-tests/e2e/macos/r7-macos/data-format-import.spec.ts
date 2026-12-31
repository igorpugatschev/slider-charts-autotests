import { expect } from "@playwright/test";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { test } from "../../../../tests/r7-macos/mac-test-support.js";
import { context } from "../../../../shared-tests/macos/r7-macos/data-format-import.support.js";

export function registerScenario0(): void {


for (const value of [-1, 0, 1, 1500.25]) {
  test(`Mac-keyboard-B2-${value}`, async ({ mac }) => {
    await mac.create("bar");
    await mac.slider.setData([[null,"План","Факт"],["A",10,12],["B",20,18]]);
    await new XlsxPreviewDriver(mac.session.cdp).openDataEditor();
    if (!(mac.session.cdp instanceof CdpClient)) throw new Error("CDP_INPUT_REQUIRED");
    const cdp = mac.session.cdp;
    // Только чтение геометрии; открытие и commit выполняются trusted Input.
    const point = await cdp.evaluate<{x:number;y:number}>(`(() => { ${context}
      const s=win.luckysheet.getSheet();
      const f=win.luckysheet.getLuckysheetfile().find(f=>f.index===s.index);
      const m=doc.querySelector('#luckysheet-cell-main');
      const a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),r=m.getBoundingClientRect();
      return {x:a.x+b.x+r.x+(f.visibledatacolumn[0]+f.visibledatacolumn[1])/2-m.scrollLeft,
        y:a.y+b.y+r.y+(f.visibledatarow[0]+f.visibledatarow[1])/2-m.scrollTop}; })()`);
    for (const clickCount of [1,2]) for (const type of ["mousePressed","mouseReleased"])
      await cdp.call("Input.dispatchMouseEvent", {type,...point,button:"left",clickCount});
    await expect.poll(() => cdp.evaluate(`(() => { ${context} return doc.activeElement?.id; })()`)).toBe("luckysheet-rich-text-editor");
    for (const type of ["keyDown","keyUp"])
      await cdp.call("Input.dispatchKeyEvent", {type,key:"a",code:"KeyA",windowsVirtualKeyCode:65,modifiers:4,commands:type==="keyDown"?["selectAll"]:[]});
    await cdp.typeText(String(value));
    await cdp.dispatchEnter();
    const expected = [[null,"План","Факт"],["A",value,12],["B",20,18]];
    await expect.poll(() => mac.slider.readDataState()).toMatchObject({ values: expected });
    mac.observations.push({input:"trusted CDP char/Enter + Meta selectAll",point,expected});
    const saved = await mac.saveRestart("bar");
    expect(saved.datasets).toMatchObject([{label:"A",values:[value,12]},{label:"B",values:[20,18]}]);
    await expect(mac.slider.readDataState()).resolves.toMatchObject({values:expected});
  });
}
}

export function registerScenario1(): void {


test("Mac-format-custom-fill-save-reopen", async ({ mac }) => {
  await mac.create("bar");
  await mac.slider.setData([[null,"План","Факт"],["A",10,12],["B",20,18]]);
  await mac.slider.setBarFillCustomColor("#2F80ED");
  await mac.slider.setBarFillTransparency(35);
  const saved = await mac.saveRestart("bar");
  const datasets = saved.datasets as Array<{label:string;colors?:Array<{colors:Array<{value:string;alpha?:number}>}>;defaultColor?:{colors:Array<{value:string;alpha?:number}>}}>;
  // Driver выбирает самый крупный сегмент: B=20 в этой literal fixture.
  const target = datasets.find(item=>item.label === "B");
  const first = target?.colors?.[0] ?? target?.defaultColor;
  expect(datasets.find(item=>item.label === "A")?.colors?.[0]?.colors).toEqual([{value:"accent1"},{value:"accent1"}]);
  expect(first?.colors).toContainEqual(expect.objectContaining({value:"#2F80ED",alpha:65}));
  mac.observations.push({expected:{value:"#2F80ED",alpha:65},scope:"fill model persistence; не pixel oracle"});
});
}
