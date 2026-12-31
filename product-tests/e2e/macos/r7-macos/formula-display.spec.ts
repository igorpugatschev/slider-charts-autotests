import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import { checkFormula, formulaInputs } from "../../../../src/scenarios/formulas/display.js";
import { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { verifyMacPayload } from "../../../../src/r7/macos/payload-identity.js";
import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { test, type MacCase } from "../../../../tests/r7-macos/mac-test-support.js";

const context = `const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
const win=frame?.contentWindow,doc=frame?.contentDocument,sheet=win?.luckysheet;`;

type Raster = { hash: string; width: number; height: number; foregroundPixels: number; crop: { x: number; y: number; scaleX: number; scaleY: number } };
type Observation = { cell: { value: unknown; formula: string | null; display: string; formulaBar: string }; raster: Raster; previousLiteral: Raster; expectedLiteral: Raster; expectedDisplay: string };

for (const item of formulaInputs) {
  test(`Mac-formula-display-${item.id}-native-save-restart`, async ({ mac }, info) => {
    info.annotations.push({ type: "basis", description: "Mac: literal arithmetic 10+5-7=8; ru СУММ/;/decimal comma=20, contract28200/1023590: control-plane/docs/slider-diagram-autotests/task-formulas-release-research.md:4-6. Oracle: own Mac literal cells, not Windows baseline. Fixture only uses setData; entry/select/commit trusted CDP; screenshot/state observation read-only." });
    const payloadReference = process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST ?? path.resolve("artifacts/r7-macos/mac-payload-reference.json");
    const receipt: Record<string, unknown> = {
      formula: item.formula, expectedValue: item.expected, previousValue: item.previous,
      payload: await verifyMacPayload(payloadReference), fixtureReceipt: `${mac.file}.receipt.json`,
      scope: "Mac native focused formula input; calculated/f(x)/display/raster; native menu Save, exact disk/restart via MacCase",
      initialPid: mac.session.pid, phase: "fixture", observations: []
    };
    const observations = receipt.observations as unknown[];
    try {
      await mac.create("bar");
      await mac.slider.setData([[null,"Цель","Прежнее","Результат"],["A",item.previous,item.previous,item.expected],["B",3,3,3]]);
      await new XlsxPreviewDriver(mac.session.cdp).openDataEditor();
      await selectCell(mac, 1, 1);
      receipt.nativeSeed = await enterFormula(mac, String(item.previous));
      await expect.poll(async () => (await readCell(mac)).value).toBe(item.previous);
      expect((await readCell(mac)).formula, "FIXTURE_INVALID: native seed должен оставаться literal").toBeNull();
      await selectCell(mac, 1, 1);
      const before = await observe(mac, item.previous, item.expected);
      observations.push({ phase: "before", ...before });
      expect(before.cell.value, "FIXTURE_INVALID: исходная цель").toBe(item.previous);
      expect(before.raster.hash, "TESTABILITY_GAP: цель и равный literal должны иметь сопоставимый Mac raster").toBe(before.previousLiteral.hash);
      expect(before.expectedLiteral.hash, "FIXTURE_INVALID: controls должны визуально различаться").not.toBe(before.previousLiteral.hash);
      await screenshot(mac, "before");

      receipt.phase = "native-input";
      receipt.nativeInput = await enterFormula(mac, item.formula);
      await expect.poll(async () => (await readCell(mac)).value, { timeout: 5_000 }).toBe(item.expected);
      await selectCell(mac, 1, 1);
      const entered = await observe(mac, item.previous, item.expected);
      observations.push({ phase: "entered", ...entered });
      assertComputedAndRendered(entered, item.formula, item.expected, item.previous, "entered");
      await screenshot(mac, "entered");

      // Soft display assertions above retain evidence and allow the independent persistence check.
      receipt.phase = "native-save-disk-restart";
      receipt.savedModel = await mac.saveRestart("bar", { qualifyEmptyCategoryFormulaSlots: true });
      receipt.nativeSave = JSON.parse(await readFile(`${mac.file}.native-save.json`, "utf8"));
      receipt.reopenedPid = mac.session.pid;
      expect(receipt.reopenedPid, "Mac restart должен создать собственный новый PID").not.toBe(receipt.initialPid);
      await new XlsxPreviewDriver(mac.session.cdp).openDataEditor();
      await selectCell(mac, 1, 1);
      const reopened = await observe(mac, item.previous, item.expected);
      observations.push({ phase: "reopened", ...reopened });
      assertComputedAndRendered(reopened, item.formula, item.expected, item.previous, "reopened");
      await screenshot(mac, "reopened");
      receipt.phase = "completed";
    } catch (error) {
      receipt.operationError = String(error);
      throw error;
    } finally {
      receipt.status = info.status;
      receipt.assertionErrors = info.errors.map(error => error.message);
      mac.observations.push({ formulaDisplayEvidence: `${mac.file}.formula-display.json`, scope: receipt.scope });
      await writeFile(`${mac.file}.formula-display.json`, JSON.stringify(receipt, null, 2));
    }
  });
}

function cdp(mac: MacCase): CdpClient {
  if (!(mac.session.cdp instanceof CdpClient)) throw new Error("TESTABILITY_GAP: trusted Mac CDP input недоступен");
  return mac.session.cdp;
}

async function cellPoint(mac: MacCase, row: number, column: number) {
  return cdp(mac).evaluate<{ x: number; y: number }>(`(() => { ${context}
    const file=sheet?.getLuckysheetfile?.().find(f=>f.index===sheet.getSheet?.().index);
    const main=doc?.querySelector('#luckysheet-cell-main');
    if(!file?.visibledatacolumn||!file?.visibledatarow||!main)throw new Error('TESTABILITY_GAP: Mac cell geometry unavailable');
    const cols=file.visibledatacolumn,rows=file.visibledatarow,a=outer.getBoundingClientRect(),b=frame.getBoundingClientRect(),r=main.getBoundingClientRect();
    const x=r.x+((cols[${column - 1}]??0)+cols[${column}])/2-main.scrollLeft,y=r.y+((rows[${row - 1}]??0)+rows[${row}])/2-main.scrollTop;
    const hit=doc.elementFromPoint(x,y);
    if(!Number.isFinite(x)||!Number.isFinite(y)||!hit||!main.contains(hit))throw new Error('TESTABILITY_GAP: native cell outside actual Mac viewport');
    return{x:a.x+b.x+x,y:a.y+b.y+y}; })()`);
}

async function selectCell(mac: MacCase, row: number, column: number) {
  const point = await cellPoint(mac, row, column);
  await cdp(mac).dispatchMouseClick(point.x, point.y);
  return point;
}

async function enterFormula(mac: MacCase, formula: string) {
  const connection = cdp(mac), point = await cellPoint(mac, 1, 1);
  await connection.evaluate(`(() => { ${context}
    win.__macFormulaInput=[];for(const type of ['keydown','keyup','beforeinput','input'])doc.addEventListener(type,event=>{
      win.__macFormulaInput.push({type,key:event.key??null,trusted:event.isTrusted,target:event.target?.id??null});
    },{capture:true}); })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await connection.call("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 2 });
  await expect.poll(() => connection.evaluate(`(() => { ${context} return doc.activeElement?.id; })()`)).toBe("luckysheet-rich-text-editor");
  for (const type of ["keyDown", "keyUp"]) await connection.call("Input.dispatchKeyEvent", { type, key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 4, commands: type === "keyDown" ? ["selectAll"] : [] });
  await connection.typeText(formula);
  await connection.dispatchEnter();
  const events = await connection.evaluate<Array<{ type: string; key: string | null; trusted: boolean; target: string | null }>>(`(() => { ${context} return win.__macFormulaInput; })()`);
  expect(events.some(event => event.type === "keydown" && event.key === "Enter" && event.trusted), "TESTABILITY_GAP: native Enter receipt отсутствует").toBe(true);
  expect(events.some(event => event.type === "input" && event.trusted), "TESTABILITY_GAP: trusted text input receipt отсутствует").toBe(true);
  return { mechanism: "native doubleclick + Meta selectAll + trusted char/Enter", point, events };
}

async function readCell(mac: MacCase): Promise<Observation["cell"]> {
  return cdp(mac).evaluate(`(() => { ${context}
    const cell=sheet?.getSheetData?.()?.[1]?.[1],box=doc?.querySelector('#luckysheet-functionbox-cell');
    if(!cell||!box)throw new Error('TESTABILITY_GAP: Mac formula cell/f(x) unavailable');
    return{value:cell.v??null,formula:cell.f??null,display:String(cell.m??''),formulaBar:String(box.innerText??box.textContent??'').trim()}; })()`);
}

async function raster(mac: MacCase, column: number): Promise<Raster> {
  return cdp(mac).evaluate(`(async () => { ${context}
    await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)));
    const canvas=doc.querySelector('canvas#luckysheetTableContent'),main=doc.querySelector('#luckysheet-cell-main');
    const file=sheet.getLuckysheetfile?.().find(f=>f.index===sheet.getSheet?.().index),cols=file?.visibledatacolumn,rows=file?.visibledatarow;
    if(!canvas||!main||!cols||!rows)throw new Error('TESTABILITY_GAP: Mac raster seam unavailable');
    const r=canvas.getBoundingClientRect(),m=main.getBoundingClientRect(),scaleX=Math.ceil(win.devicePixelRatio||1),scaleY=scaleX;
    const x=Math.floor((m.left-r.left-main.scrollLeft+(cols[${column - 1}]??0)+2)*scaleX),y=Math.floor((m.top-r.top-main.scrollTop+rows[0]+2)*scaleY);
    const width=Math.floor((cols[${column}]-(cols[${column - 1}]??0)-4)*scaleX),height=Math.floor((rows[1]-rows[0]-4)*scaleY);
    if(width<=0||height<=0||x<0||y<0||x+width>canvas.width||y+height>canvas.height)throw new Error('TESTABILITY_GAP: Mac cell raster crop outside canvas');
    const pixels=canvas.getContext('2d',{willReadFrequently:true})?.getImageData(x,y,width,height).data;
    if(!pixels)throw new Error('TESTABILITY_GAP: Mac cell pixels unavailable');
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))].map(v=>v.toString(16).padStart(2,'0')).join('');
    let foregroundPixels=0;for(let i=0;i<pixels.length;i+=4)if(Math.max(...[0,1,2,3].map(c=>Math.abs(pixels[i+c]-pixels[c])))>=16)foregroundPixels++;
    return{hash,width,height,foregroundPixels,crop:{x,y,scaleX,scaleY}}; })()`);
}

async function observe(mac: MacCase, previous: number, expected: number): Promise<Observation> {
  const controls = await cdp(mac).evaluate<Array<{ value: unknown; formula: string | null; display: string }>>(`(() => { ${context}
    return [2,3].map(column=>{const cell=sheet.getSheetData?.()?.[1]?.[column];return{value:cell?.v??null,formula:cell?.f??null,display:String(cell?.m??'')};}); })()`);
  expect(controls.map(({ value, formula }) => ({ value, formula })), "FIXTURE_INVALID: независимые controls должны оставаться literal значениями").toEqual([{ value: previous, formula: null }, { value: expected, formula: null }]);
  const cell = await readCell(mac), target = await raster(mac, 1), previousLiteral = await raster(mac, 2), expectedLiteral = await raster(mac, 3);
  for (const control of [previousLiteral, expectedLiteral]) {
    expect(control.foregroundPixels, "TESTABILITY_GAP: literal raster пуст").toBeGreaterThan(0);
    expect({ width: target.width, height: target.height }, "TESTABILITY_GAP: literal/target raster dimensions differ").toEqual({ width: control.width, height: control.height });
  }
  expect(controls[1]!.display, "FIXTURE_INVALID: literal expected display пуст").not.toBe("");
  return { cell, raster: target, previousLiteral, expectedLiteral, expectedDisplay: controls[1]!.display };
}

function assertComputedAndRendered(actual: Observation, formula: string, expected: number, previous: number, stage: string) {
  checkFormula({formula,expected},actual.cell.value,actual.cell.formulaBar,stage);
  expect(actual.cell.formula, `${stage}: исходное выражение`).toBe(formula);
  expect.soft(actual.cell.display, `${stage}: cell display должен показывать ${expected}, прежнее ${previous} недопустимо`).toBe(actual.expectedDisplay);
  expect.soft(actual.raster.hash, `${stage}: видимый результат равен literal ${expected} на этом Mac`).toBe(actual.expectedLiteral.hash);
  expect.soft(actual.raster.hash, `${stage}: видимый результат изменился относительно literal ${previous}`).not.toBe(actual.previousLiteral.hash);
}

async function screenshot(mac: MacCase, stage: string) {
  const shot = await cdp(mac).call<{ data: string }>("Page.captureScreenshot", { format: "png" });
  await writeFile(`${mac.file}.formula-${stage}.png`, Buffer.from(shot.data, "base64"));
}
