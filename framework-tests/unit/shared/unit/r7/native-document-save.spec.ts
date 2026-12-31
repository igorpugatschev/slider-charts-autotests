import { expect, test } from "@playwright/test";
import { runInNewContext } from "node:vm";
import { SliderDiagramDriver, type SliderCdp } from "../../../../../src/r7/slider/slider-diagram-driver.js";

function connection(evaluate: SliderCdp["evaluate"], nativeDocumentSave?: () => Promise<void>): SliderCdp {
  const noop = async () => {};
  return { evaluate, nativeDocumentSave, dispatchMouseMove: noop, dispatchMouseDown: noop, dispatchMouseUp: noop,
    dispatchMouseClick: noop, dispatchMouseContextClick: noop, insertText: noop };
}
test("Native Save capability используется без Windows SDK, с сохранением this", async () => {
  const events: string[] = [];
  const cdp = connection(async () => { throw new Error("Windows SDK не должен вызываться"); });
  cdp.nativeDocumentSave = async function () { expect(this).toBe(cdp); events.push("native-save"); };
  await new SliderDiagramDriver(cdp).savePresentation();
  expect(events).toEqual(["native-save"]);
});
test("Отказ native Save передаётся вызывающему без SDK fallback", async () => {
  const failure = new Error("R7_MAC_SESSION_NOT_OWNED");
  const cdp = connection(async () => { throw new Error("SDK fallback запрещён"); }, async () => { throw failure; });
  await expect(new SliderDiagramDriver(cdp).savePresentation()).rejects.toBe(failure);
});
test("Без capability сохраняется прежняя Windows SDK команда", async () => {
  let calls = 0;
  const cdp = connection(async <T>(expression: string) => runInNewContext(expression, { document: { querySelector: () => ({ contentWindow: { AscDesktopEditor_Save: () => { calls++; } } }) } }) as T);
  await new SliderDiagramDriver(cdp).savePresentation();
  expect(calls).toBe(1);
  const unavailable = connection(async <T>(expression: string) => runInNewContext(expression, { document: { querySelector: () => ({ contentWindow: {} }) } }) as T);
  await expect(new SliderDiagramDriver(unavailable).savePresentation()).rejects.toThrow("native-команда сохранения презентации Р7 недоступна");
});
