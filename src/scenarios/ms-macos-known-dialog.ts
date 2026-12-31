/** Политика известного системного предупреждения; неизвестное окно не закрывается. */
import {setTimeout as delay} from "node:timers/promises";
import {withOfficeHelperSession, type OfficeHelperResponse} from "./ms-macos-python-helper.js";
export const EDITOR_ALREADY_OPEN = "У вас уже есть открытое окно редактора. Хотите закрыть его с сохранением изменений?";
export interface KnownDialogOwner {host: "PowerPoint" | "Excel"; pid: number; path: string; serverPid: number; serverSha256: string}
type Call = (request: Record<string, unknown>) => Promise<OfficeHelperResponse>;
interface Snapshot {state: string; title?: string; message?: string; buttons?: string[]; scriptPid?: number}
function matches(snapshot: Snapshot) {
  return snapshot.state === "candidate" && snapshot.title === "Slider Diagram" && snapshot.message === EDITOR_ALREADY_OPEN &&
    JSON.stringify([...(snapshot.buttons ?? [])].sort()) === JSON.stringify(["Cancel", "Yes"]) &&
    Number.isSafeInteger(snapshot.scriptPid) && Number(snapshot.scriptPid) > 0;
}
export async function handleKnownEditorDialog(call: Call, owner: KnownDialogOwner) {
  const request = {...owner, allowNative: true, title: "Slider Diagram", message: EDITOR_ALREADY_OPEN};
  const snapshot = async () => {
    const response = await call({...request, action: "native-dialog-snapshot"});
    if (!response.ok) throw Error(response.error ?? "DIALOG_SNAPSHOT_FAILED");
    return response.result as Snapshot;
  };
  let before = await snapshot();
  const initialDeadline = Date.now() + 10_000;
  while (before.state === "pending" && Date.now() < initialDeadline) {
    await delay(100);
    before = await snapshot();
  }
  if (before.state === "absent") return {status: "ABSENT" as const};
  if (!matches(before)) return {status: "UNHANDLED" as const, state: before.state};
  const sent = await call({...request, action: "native-dialog-cancel", expectedScriptPid: before.scriptPid});
  if (!sent.ok) throw Error(sent.error ?? "DIALOG_CANCEL_FAILED");
  const deadline = Date.now() + 10_000;
  do {
    const after = await snapshot();
    if (after.state === "absent") return {status: "CANCELLED" as const, scriptPid: before.scriptPid};
    if (!matches(after) || after.scriptPid !== before.scriptPid) return {status: "UNHANDLED" as const, state: after.state};
    await delay(100);
  } while (Date.now() < deadline);
  throw Error("DIALOG_CANCEL_NOT_CONFIRMED");
}
export async function cancelKnownMacEditorDialog(owner: KnownDialogOwner) {
  return await withOfficeHelperSession(async call => await handleKnownEditorDialog(call, owner));
}
