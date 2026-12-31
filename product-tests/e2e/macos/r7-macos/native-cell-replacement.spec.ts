import { readFile, writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { test, type MacCase } from "../../../../tests/r7-macos/mac-test-support.js";

const context = `const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
const win=frame?.contentWindow,doc=frame?.contentDocument,sheet=win?.luckysheet;`;
type InputEventReceipt = { type: string; key: string | null; meta: boolean; ctrl: boolean; trusted: boolean; target: string | null };
type EditState = { focused: boolean; text: string; selected: string; selectionContained: boolean };
const seed = 123456789;

for (const item of [
  { id: "literal", expression: "35", value: 35, formula: null },
  { id: "literal-keystrokes", expression: "35", value: 35, formula: null },
  { id: "negative", expression: "-7.25", value: -7.25, formula: null },
  { id: "formula-zero", expression: "=5-5", value: 0, formula: "=5-5" }
]) test(`Mac-native-cell-replacement-${item.id}`, async ({ mac }, info) => {
  info.annotations.push({ type: "scope", description: "Квалификация Mac Ctrl+A translation и замены native текста; независимые literal35/-7.25 и арифметика5-5=0. PASS не подтверждает table display/canvas формулы: MAC-R7-FORMULA-DISPLAY-001 проверяется отдельно." });
  const receipt: Record<string, unknown> = { scope: "Только native replacement, trusted Meta Select All, committed cell/model и exact disk/newPID/reopen. Отображение формулы не квалифицируется.", phase: "fixture", initialPid: mac.session.pid };
  try {
    await mac.create("bar");
    await mac.slider.setData([[null, "Цель", "Контроль"], ["A", seed, 11], ["B", 22, 33]]);
    await new XlsxPreviewDriver(mac.session.cdp).openDataEditor();
    const connection = client(mac);
    const point = await connection.evaluate<{ x: number; y: number }>(`(() => { ${context}
      const file=sheet?.getLuckysheetfile?.().find(f=>f.index===sheet.getSheet?.().index),main=doc?.querySelector('#luckysheet-cell-main');
      const cols=file?.visibledatacolumn,rows=file?.visibledatarow;
      if(!cols||!rows||!main)throw new Error('TESTABILITY_GAP: cell geometry');
      const r=main.getBoundingClientRect(),a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect();
      const x=r.x+(cols[0]+cols[1])/2-main.scrollLeft,y=r.y+(rows[0]+rows[1])/2-main.scrollTop,hit=doc.elementFromPoint(x,y);
      if(!Number.isFinite(x)||!Number.isFinite(y)||!hit||!main.contains(hit))throw new Error('TESTABILITY_GAP: cell hit');
      return{x:a.x+b.x+x,y:a.y+b.y+y}; })()`);
    await connection.dispatchMouseClick(point.x, point.y);
    for (const type of ["mousePressed", "mouseReleased"]) await connection.call("Input.dispatchMouseEvent", { type, ...point, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 2 });
    await expect.poll(async () => (await editState(mac)).focused).toBe(true);
    const before = await editState(mac);
    expect(before.text).toBe(String(seed));
    // Наблюдатель только читает события: focus/value/Range/selection не изменяются.
    await connection.evaluate(`(() => { ${context} win.__macReplacementEvents=[];
      for(const type of ['keydown','keyup','beforeinput','input'])doc.addEventListener(type,event=>{
        win.__macReplacementEvents.push({type,key:event.key??null,meta:event.metaKey??false,ctrl:event.ctrlKey??false,trusted:event.isTrusted,target:event.target?.id??null});
      },{capture:true}); })()`);
    receipt.phase = "windows-recipe-select-all";
    // Точная исходная Windows пара: проверяем новую connection translation, не обход Meta напрямую.
    for (const type of ["keyDown", "keyUp"]) await connection.call("Input.dispatchKeyEvent", { type, key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
    const selected = await editState(mac);
    expect(selected.focused).toBe(true); expect(selected.selectionContained).toBe(true);
    expect(selected.text).toBe(before.text); expect(selected.selected).toBe(before.text);
    const selectEvents = await events(mac);
    for (const type of ["keydown", "keyup"]) expect(selectEvents.some(event => event.type === type && event.key?.toLowerCase() === "a" && event.meta && !event.ctrl && event.trusted && event.target === "luckysheet-rich-text-editor"), `TESTABILITY_GAP: trusted Meta ${type} отсутствует`).toBe(true);
    receipt.selectAll = { originalTextLength: before.text.length, selectedLength: selected.selected.length, selectionContained: selected.selectionContained, events: selectEvents };
    receipt.phase = "insert-and-commit";
    receipt.entryMode = item.id === "literal-keystrokes" ? "KEY_DOWN_UP_PER_CHARACTER" : "IME_INSERT_TEXT";
    if (item.id === "literal-keystrokes") {
      for (const digit of ["3", "5"]) {
        for (const type of ["keyDown", "keyUp"]) await connection.call("Input.dispatchKeyEvent", {
          type, key: digit, code: `Digit${digit}`, windowsVirtualKeyCode: digit.charCodeAt(0), modifiers: 0,
          ...(type === "keyDown" ? { text: digit, unmodifiedText: digit } : {})
        });
      }
    } else await connection.insertText(item.expression);
    const replaced = await editState(mac);
    expect(replaced.focused).toBe(true); expect(replaced.text).toBe(item.expression);
    expect(replaced.text).not.toContain(String(seed));
    await connection.dispatchEnter();
    await expect.poll(() => cell(mac)).toEqual({ value: item.value, formula: item.formula });
    await expect.poll(() => modelValue(mac)).toBe(item.value);
    const actualEvents = await events(mac);
    if (item.id === "literal-keystrokes") {
      for (const type of ["keydown", "keyup"]) expect(actualEvents.filter(event =>
        event.type === type && event.key !== null && ["3", "5"].includes(event.key) &&
        event.trusted && !event.ctrl && !event.meta && event.target === "luckysheet-rich-text-editor"
      ).map(event => event.key), `порядок реальных цифровых ${type}`).toEqual(["3", "5"]);
    }
    expect(actualEvents.some(event => event.type === "input" && event.trusted && event.target === "luckysheet-rich-text-editor")).toBe(true);
    expect(actualEvents.some(event => event.type === "keydown" && event.key === "Enter" && event.trusted && event.target === "luckysheet-rich-text-editor")).toBe(true);
    receipt.input = { events: actualEvents, replacementLength: replaced.text.length, committed: await cell(mac) };
    receipt.phase = "native-save-disk-new-process";
    await mac.saveRestart("bar", item.formula ? { qualifyEmptyCategoryFormulaSlots: true } : undefined);
    receipt.nativeSave = JSON.parse(await readFile(`${mac.file}.native-save.json`, "utf8"));
    receipt.reopenedPid = mac.session.pid;
    expect(mac.session.pid).not.toBe(receipt.initialPid);
    await new XlsxPreviewDriver(mac.session.cdp).openDataEditor();
    await expect.poll(() => cell(mac)).toEqual({ value: item.value, formula: item.formula });
    await expect.poll(() => modelValue(mac)).toBe(item.value);
    receipt.reopened = await cell(mac); receipt.phase = "completed";
  } catch (error) { receipt.operationError = String(error); throw error; }
  finally {
    receipt.operationStatus = receipt.operationError ? "failed" : receipt.phase === "completed" ? "passed" : "incomplete";
    receipt.cleanupEvidence = `${mac.file}.receipt.json`;
    mac.observations.push({ nativeReplacementEvidence: `${mac.file}.native-replacement.json`, scope: receipt.scope });
    await writeFile(`${mac.file}.native-replacement.json`, JSON.stringify(receipt, null, 2));
  }
});
function client(mac: MacCase): CdpClient {
  if (!(mac.session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: actual Mac CDP отсутствует");
  return mac.session.cdp;
}
async function editState(mac: MacCase): Promise<EditState> {
  return client(mac).evaluate(`(() => { ${context}
    const editor=doc?.querySelector('#luckysheet-rich-text-editor'),r=editor?.getBoundingClientRect(),selection=doc?.getSelection?.();
    const focused=!!(editor?.isContentEditable&&r?.width&&r.height&&doc.activeElement===editor&&document.activeElement===outer&&outer.contentDocument.activeElement===frame);
    return{focused,text:String(editor?.textContent??''),selected:String(selection?.toString()??''),selectionContained:!!(editor&&selection?.rangeCount&&editor.contains(selection.anchorNode)&&editor.contains(selection.focusNode))}; })()`);
}
async function cell(mac: MacCase): Promise<{ value: unknown; formula: string | null }> {
  return client(mac).evaluate(`(() => { ${context} const value=sheet?.getSheetData?.()?.[1]?.[1];
    if(!value)throw new Error('TESTABILITY_GAP: committed B2 отсутствует');return{value:value.v??null,formula:value.f??null}; })()`);
}
async function events(mac: MacCase): Promise<InputEventReceipt[]> {
  return client(mac).evaluate(`(() => { ${context} return win.__macReplacementEvents; })()`);
}

async function modelValue(mac: MacCase): Promise<unknown> {
  return client(mac).evaluate(`(() => { ${context}
    const model=win?.SliderChartEditor?.registry.getEditorController().getChartController().currentChartData;
    return model?.datasets?.[0]?.values?.[0]; })()`);
}
