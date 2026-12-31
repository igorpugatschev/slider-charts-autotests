import { expect, test } from "@playwright/test";
import { createNativeTextSelectAllDispatcher, type NativeTextFocus } from "../../../../../src/r7/macos/native-text-select-all.js";
function fixture(kind: NativeTextFocus["kind"] = "contenteditable") {
  let focus: NativeTextFocus = { kind, identity: "owned-input", textLength: 12, selectedLength: 0 };
  const calls: Array<{ method: string; params: Readonly<Record<string, unknown>> }> = [];
  const receipts: unknown[] = [];
  let ownerError = false, partial = false, changeFocus = false;
  const dispatch = createNativeTextSelectAllDispatcher({
    originalDispatch: async (method, params) => { calls.push({ method, params }); if (params.commands instanceof Array && params.commands.includes("selectAll")) focus = { ...focus, selectedLength: partial ? 3 : 12, identity: changeFocus ? "other" : focus.identity }; return calls.length; },
    readFocus: async () => ({ ...focus }), assertOwned: async () => { if (ownerError) throw new Error("OWNER_CHANGED"); }, observe: receipt => { receipts.push(receipt); }
  });
  return { dispatch, calls, receipts, partial: () => { partial = true; }, change: () => { changeFocus = true; }, ownerFail: () => { ownerError = true; } };
}
const down = { type: "keyDown", key: "a", code: "KeyA", modifiers: 2 };
const up = { ...down, type: "keyUp" };
test("Meta selectAll и keyUp сохраняют result, params и полную selection", async () => {
  const f = fixture(); const frozen = Object.freeze({ ...down });
  expect(await f.dispatch("Input.dispatchKeyEvent", frozen)).toBe(1);
  expect(await f.dispatch("Input.dispatchKeyEvent", { ...up, commands: ["selectAll"] })).toBe(2);
  expect(f.calls[0]!.params).toEqual({ ...down, modifiers: 4, commands: ["selectAll"] });
  expect(f.calls[1]!.params).toEqual({ ...up, modifiers: 4 }); expect(frozen).toEqual(down);
  expect(JSON.stringify(f.receipts)).not.toContain("owned-input");
  expect(f.receipts).toHaveLength(2);
});
test("Native input и rawKeyDown поддерживаются", async () => {
  const f = fixture("native-input"); await f.dispatch("Input.dispatchKeyEvent", { ...down, type: "rawKeyDown", code: undefined }); await f.dispatch("Input.dispatchKeyEvent", { ...up, code: undefined });
  expect(f.calls[0]!.params.modifiers).toBe(4);
});
test("Canvas и unknown focus остаются NOT_APPLICABLE без remap", async () => {
  for (const kind of ["canvas", "unknown"] as const) { const f = fixture(kind); await f.dispatch("Input.dispatchKeyEvent", down); expect(f.calls[0]!.params).toBe(down); expect(f.receipts).toEqual([{ phase: "NOT_APPLICABLE", applicable: false }]); }
});
test("Другие операции, chords и mouse не изменяются", async () => {
  for (const params of ["c", "v", "x", "z", "y", "s", "ArrowLeft"].map(key => ({ ...down, key, code: key === "ArrowLeft" ? key : `Key${key.toUpperCase()}` })).concat([{ ...down, modifiers: 6 }])) {
    const f = fixture(); await f.dispatch("Input.dispatchKeyEvent", params); expect(f.calls[0]!.params).toBe(params);
  }
  const f = fixture(); await f.dispatch("Input.dispatchMouseEvent", down); expect(f.calls[0]!.params).toBe(down);
});
test("Partial selection, focus change и owner failure fail closed", async () => {
  for (const mode of ["partial", "change", "ownerFail"] as const) { const f = fixture(); f[mode](); await expect(f.dispatch("Input.dispatchKeyEvent", down)).rejects.toThrow(mode === "partial" ? "PARTIAL_SELECTION" : mode === "change" ? "FOCUS_CHANGED" : "OWNER_CHANGED"); expect(f.calls.length).toBe(mode === "ownerFail" ? 0 : 1); }
});
test("Unknown phase, missing keyDown, duplicate и missing keyUp отклоняются", async () => {
  const f = fixture(); await expect(f.dispatch("Input.dispatchKeyEvent", { ...down, type: "char" })).rejects.toThrow("UNKNOWN_PHASE");
  await expect(f.dispatch("Input.dispatchKeyEvent", up)).rejects.toThrow("MISSING_KEYDOWN");
  await f.dispatch("Input.dispatchKeyEvent", down); await expect(f.dispatch("Input.dispatchKeyEvent", down)).rejects.toThrow("MISSING_OR_DUPLICATE_PAIR");
  await f.dispatch("Input.dispatchKeyEvent", down); await expect(f.dispatch("Input.insertText", { text: "DUMMY" })).rejects.toThrow("MISSING_OR_DUPLICATE_PAIR");
  expect(f.calls.filter(x => x.method === "Input.insertText")).toEqual([]);
  await f.dispatch("Input.dispatchKeyEvent", down); await f.dispatch("Input.dispatchKeyEvent", up);
});

test("Вложенный dispatch запрещён и не оставляет pair proof", async () => {
  let nested = true;
  const focus: NativeTextFocus = { kind: "contenteditable", identity: "owned", textLength: 2, selectedLength: 2 };
  const dispatch: ReturnType<typeof createNativeTextSelectAllDispatcher> = createNativeTextSelectAllDispatcher({ originalDispatch: async () => {
    if (nested) { nested = false; await expect(dispatch("Input.dispatchKeyEvent", down)).rejects.toThrow("NESTED_DISPATCH"); }
    return true;
  }, readFocus: async () => focus, assertOwned: async () => {}, observe: () => {} });
  await expect(dispatch("Input.dispatchKeyEvent", down)).rejects.toThrow("NESTED_DISPATCH");
  await expect(dispatch("Input.dispatchKeyEvent", up)).rejects.toThrow("MISSING_KEYDOWN");
  await dispatch("Input.dispatchKeyEvent", down); await dispatch("Input.dispatchKeyEvent", up);
});

test("Native Ctrl+A не скрывает неизвестные commands или text payload", async () => {
  for (const addition of [{ commands: ["deleteBackward"] }, { commands: ["selectAll", "paste"] }, { commands: "selectAll" }, { commands: null }, { text: "DUMMY" }, { unmodifiedText: "a" }]) {
    const f = fixture(); await expect(f.dispatch("Input.dispatchKeyEvent", { ...down, ...addition })).rejects.toThrow("MAC_NATIVE_SELECT_ALL"); expect(f.calls).toEqual([]);
  }
});
test("Реальная пара шести helpers содержит Ctrl2 на обеих фазах без commands/text", async () => {
  const f = fixture("native-input");
  const realPair = ["keyDown", "keyUp"].map(type => ({ type, key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 }));
  await f.dispatch("Input.dispatchKeyEvent", realPair[0]!); await f.dispatch("Input.dispatchKeyEvent", realPair[1]!);
  expect(f.calls.map(row => row.params)).toEqual([{ ...realPair[0], modifiers: 4, commands: ["selectAll"] }, { ...realPair[1], modifiers: 4 }]);
  expect(f.receipts).toEqual([{ phase: "keyDown", applicable: true, textLength: 12, selectedLength: 12, fullSelection: true }, { phase: "keyUp", applicable: true, textLength: 12, selectedLength: 12, fullSelection: true }]);
});
test("Пустой commands либо selectAll допустимы, иной chord остаётся неизменным", async () => {
  for (const commands of [[], ["selectAll"]]) { const f = fixture(); await f.dispatch("Input.dispatchKeyEvent", { ...down, commands, text: "" }); await f.dispatch("Input.dispatchKeyEvent", up); expect(f.calls[0]!.params.commands).toEqual(["selectAll"]); }
  for (const modifiers of [0, 4, undefined]) { const f = fixture(); const params = { ...down, modifiers, commands: ["deleteBackward"] }; await f.dispatch("Input.dispatchKeyEvent", params); expect(f.calls[0]!.params).toBe(params); }
});

test("Runtime чтения не сериализуются и не меняют активную пару", async () => {
  const f = fixture();
  const params = { expression: "DUMMY_READ_ONLY" };
  await Promise.all([f.dispatch("Runtime.evaluate", params), f.dispatch("Runtime.evaluate", params)]);
  await f.dispatch("Input.dispatchKeyEvent", down);
  await f.dispatch("Runtime.evaluate", params);
  await f.dispatch("Input.dispatchKeyEvent", up);
  expect(f.receipts).toHaveLength(2);
  expect(f.calls.filter(row => row.method === "Runtime.evaluate").every(row => row.params === params)).toBe(true);
});
test("readFocus может читать Runtime через тот же wrapped dispatcher", async () => {
  let selectedLength = 0;
  const focus = () => ({ kind: "native-input" as const, identity: "owned", textLength: 5, selectedLength });
  const dispatch: ReturnType<typeof createNativeTextSelectAllDispatcher> = createNativeTextSelectAllDispatcher({
    originalDispatch: async (method, params) => {
      if (method === "Runtime.evaluate") return focus();
      if (Array.isArray(params.commands) && params.commands.includes("selectAll")) selectedLength = 5;
      return "input-result";
    },
    readFocus: async () => await dispatch("Runtime.evaluate", { expression: "READ_FOCUS" }) as NativeTextFocus,
    assertOwned: async () => {}, observe: () => {}
  });
  expect(await dispatch("Input.dispatchKeyEvent", down)).toBe("input-result");
  expect(await dispatch("Input.dispatchKeyEvent", up)).toBe("input-result");
});
test("Несвязанные Input вне пары проходят параллельно без guards", async () => {
  const f = fixture(); f.ownerFail();
  const params = { type: "keyDown", key: "ArrowLeft", modifiers: 2 };
  await Promise.all([f.dispatch("Input.dispatchKeyEvent", params), f.dispatch("Input.dispatchMouseEvent", params)]);
  expect(f.calls).toHaveLength(2); expect(f.receipts).toEqual([]);
});
