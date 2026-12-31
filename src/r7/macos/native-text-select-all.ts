export interface NativeTextFocus {
  kind: "native-input" | "contenteditable" | "canvas" | "unknown";
  identity: string;
  textLength: number;
  selectedLength: number;
}
export interface NativeTextSelectAllDependencies {
  originalDispatch(method: string, params: Readonly<Record<string, unknown>>): Promise<unknown>;
  readFocus(): Promise<NativeTextFocus>;
  assertOwned(): Promise<void>;
  observe(receipt: { phase: string; applicable: boolean; textLength?: number; selectedLength?: number; fullSelection?: boolean }): void;
}
function fail(code: string): never { throw new Error(`MAC_NATIVE_SELECT_ALL:${code}`); }
function native(focus: NativeTextFocus): boolean { return focus.kind === "native-input" || focus.kind === "contenteditable"; }
function valid(focus: NativeTextFocus): void {
  if (!focus.identity || !Number.isSafeInteger(focus.textLength) || focus.textLength < 0 || !Number.isSafeInteger(focus.selectedLength) || focus.selectedLength < 0 || focus.selectedLength > focus.textLength) fail("FOCUS_METADATA");
}
function same(before: NativeTextFocus, after: NativeTextFocus): void {
  valid(after);
  if (!native(after) || before.kind !== after.kind || before.identity !== after.identity || before.textLength !== after.textLength) fail("FOCUS_CHANGED");
}
/** Изолированная адаптация Ctrl+A для owned native text; trusted evidence здесь не создаётся. */
export function createNativeTextSelectAllDispatcher(deps: NativeTextSelectAllDependencies) {
  let pending: NativeTextFocus | undefined;
  let busy = false, generation = 0;
  return async function dispatch(method: string, params: Readonly<Record<string, unknown>>): Promise<unknown> {
    if (!["Input.dispatchKeyEvent", "Input.insertText", "Input.dispatchMouseEvent"].includes(method)) return deps.originalDispatch(method, params);
    const exact = method === "Input.dispatchKeyEvent" && (params.key === "a" || params.key === "A") && (params.code === "KeyA" || params.code === undefined) && params.modifiers === 2;
    if (!exact && !pending && !busy) return deps.originalDispatch(method, params);
    if (busy) { generation++; pending = undefined; fail("NESTED_DISPATCH"); }
    busy = true; const currentGeneration = generation;
    try {
      if (pending && (!exact || params.type !== "keyUp")) fail("MISSING_OR_DUPLICATE_PAIR");
      if (!exact) return await deps.originalDispatch(method, params);
      await deps.assertOwned();
      const focus = await deps.readFocus();
      if (!native(focus)) {
        if (pending) fail("FOCUS_CHANGED");
        deps.observe({ phase: "NOT_APPLICABLE", applicable: false });
        return await deps.originalDispatch(method, params);
      }
      valid(focus);
      if (params.commands !== undefined && (!Array.isArray(params.commands) || params.commands.length > 1 || params.commands.length === 1 && params.commands[0] !== "selectAll")) fail("UNKNOWN_COMMANDS");
      for (const field of ["text", "unmodifiedText"]) {
        if (params[field] !== undefined && params[field] !== "") fail("UNEXPECTED_TEXT");
      }
      if (params.type !== "keyDown" && params.type !== "rawKeyDown" && params.type !== "keyUp") fail("UNKNOWN_PHASE");
      if (params.type === "keyUp" && !pending) fail("MISSING_KEYDOWN");
      if (pending) same(pending, focus);
      const mapped: Record<string, unknown> = { ...params, modifiers: 4 };
      if (params.type === "keyUp") delete mapped.commands;
      else mapped.commands = ["selectAll"];
      const result = await deps.originalDispatch(method, mapped);
      if (generation !== currentGeneration) fail("NESTED_DISPATCH");
      await deps.assertOwned();
      const after = await deps.readFocus();
      same(focus, after);
      if (after.selectedLength !== after.textLength) fail("PARTIAL_SELECTION");
      deps.observe({ phase: String(params.type), applicable: true, textLength: after.textLength, selectedLength: after.selectedLength, fullSelection: true });
      pending = params.type === "keyUp" ? undefined : after;
      return result;
    } catch (error) { pending = undefined; throw error; }
    finally { busy = false; }
  };
}
