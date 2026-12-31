/** Native smoke: собственный открытый редактор; без установки и активации лицензии. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { readMacPowerPointModels } from "../ooxml/mac-powerpoint-tags.js";
import { runSubprocess } from "../config/async-subprocess.js";
import { captureMacEvidence, verifyMacEvidenceReceipt, type MacEvidenceRun } from "../macos/evidence-verifier.js";
import {cancelKnownMacEditorDialog, type KnownDialogOwner} from "./ms-macos-known-dialog.js";
import { macGui } from "../macos/gui-resource.js";
import { officePythonHelper, type OfficeHelperResponse } from "./ms-macos-python-helper.js";
export interface LiveOfficeCase {
  host: "PowerPoint" | "Excel"; pid: number; document: string; evidenceRoot: string;
  value: number; modelId?: string; allowNative: boolean; allowGlobalInput: boolean;
}
type Model = Record<string, unknown> & {id: string; datasets: {values: unknown[]}[]};
type Observation = {focusedEditor: boolean; editorGeometry: number[][]; frontmostPid: number};
type NativeCall = (action: string, fields?: Record<string, unknown>) => Promise<OfficeHelperResponse>;
interface LiveRun {root: string; identity: MacEvidenceRun; call: NativeCall; step: (action: string, fields?: Record<string, unknown>) => Promise<unknown>}

export async function inspectMacOfficeDocument(host: LiveOfficeCase["host"], document: string) {
  if (host === "PowerPoint") return await readMacPowerPointModels(document);
  const receipt = await officePythonHelper({action: "inspect-xlsx", path: document});
  if (!receipt.ok) throw Error(receipt.error ?? "XLSX_READ_FAILED");
  const shapes = (receipt.result as {shapes: {name: string; metadata_present: boolean; model: Record<string, unknown> | null}[]}).shapes;
  const slider = shapes.filter(shape => shape.name.startsWith("SLIDERAI"));
  if (slider.some(shape => !shape.metadata_present || !shape.model)) throw Error("SLIDER_METADATA_MISSING");
  return slider.map(shape => shape.model!);
}
function validateCase(c: LiveOfficeCase) {
  if (c.allowNative !== true || c.allowGlobalInput !== true) throw Error("OFFICE_NATIVE_OPT_IN_REQUIRED");
  assert.ok(["PowerPoint", "Excel"].includes(c.host), "OFFICE_HOST_INVALID");
  assert.ok(Number.isSafeInteger(c.pid) && c.pid > 0, "OFFICE_PID_INVALID");
  assert.ok(Number.isSafeInteger(c.value), "OFFICE_VALUE_INVALID");
  assert.ok(path.isAbsolute(c.document) && path.isAbsolute(c.evidenceRoot), "OFFICE_PATH_INVALID");
  assert.equal(path.extname(c.document), c.host === "Excel" ? ".xlsx" : ".pptx", "OFFICE_SUFFIX_INVALID");
}
async function createRun(c: LiveOfficeCase): Promise<LiveRun> {
  const runId = randomUUID(), startedAt = new Date().toISOString();
  const root = path.join(c.evidenceRoot, runId);
  const identity = {runId, scenarioId: `MS-MAC-${c.host}-NATIVE-EDIT-SAVE`, artifactRoot: root, startedAt};
  await mkdir(root, {recursive: true});
  await writeFile(path.join(root, "case-identity.json"), JSON.stringify(identity), {flag: "wx"});
  const server = await officePythonHelper({action: "native-server-identity", host: c.host, pid: c.pid, path: c.document, allowNative: true});
  if (!server.ok) throw Error(server.error ?? "OFFICE_SERVER_IDENTITY_FAILED");
  const owner: KnownDialogOwner = {host: c.host, pid: c.pid, path: c.document, ...server.result as {serverPid: number; serverSha256: string}};
  await writeFile(path.join(root, "server-identity.json"), JSON.stringify(owner), {flag: "wx"});
  const journal: {action: string; at: string; result: OfficeHelperResponse}[] = [];
  const call: NativeCall = async (action, fields = {}) => {
    const handled = await cancelKnownMacEditorDialog(owner);
    journal.push({action: "known-dialog", at: new Date().toISOString(), result: {ok: handled.status !== "UNHANDLED", result: handled}});
    if (handled.status === "UNHANDLED") throw Error("OFFICE_DIALOG_UNHANDLED");
    const response = await officePythonHelper({action, host: c.host, pid: c.pid, path: c.document,
      allowNative: true, globalInput: true, ...fields});
    journal.push({action, at: new Date().toISOString(), result: response});
    await writeFile(path.join(root, "steps.json"), JSON.stringify(journal, null, 2));
    return response;
  };
  const step = async (action: string, fields?: Record<string, unknown>) => {
    const response = await call(action, fields);
    if (!response.ok) throw Error(response.error ?? "OFFICE_HELPER_FAILED");
    return response.result;
  };
  return {root, identity, call, step};
}
async function observeUntil(call: NativeCall, ready: (state: Observation) => boolean) {
  const deadline = Date.now() + 30_000;
  do {
    const response = await call("native-observe");
    if (response.ok && ready(response.result as Observation)) return;
    const transient = ["OFFICE_DOCUMENT_PATH_NOT_OWNED", "OFFICE_FOCUSED_WINDOW_NOT_OWNED"].includes(response.error ?? "");
    if (!response.ok && !transient) throw Error(response.error ?? "OFFICE_OBSERVATION_FAILED");
    await delay(150);
  } while (Date.now() < deadline);
  throw Error("OFFICE_READINESS_TIMEOUT");
}
async function readBaseline(c: LiveOfficeCase, run: LiveRun) {
  const snapshot = path.join(run.root, `before${path.extname(c.document)}`);
  await writeFile(snapshot, await readFile(c.document), {flag: "wx"});
  const before = await inspectMacOfficeDocument(c.host, snapshot);
  const targets = before.filter(model => !c.modelId || model.id === c.modelId);
  assert.equal(targets.length, 1, "SLIDER_TARGET_NOT_UNIQUE");
  const expected = structuredClone(targets[0]) as Model;
  assert.ok(expected?.id && Array.isArray(expected.datasets?.[0]?.values), "SLIDER_MODEL_MISSING_BEFORE");
  expected.datasets[0]!.values[0] = c.value;
  return {before, expected, initial: (targets[0] as Model).datasets[0]!.values[0]};
}
async function mutateEditor(c: LiveOfficeCase, run: LiveRun, initial: unknown) {
  const observed = await run.step("native-observe") as Observation; // PID/path до смены фокуса.
  assert.deepEqual(observed.editorGeometry.map(g => g.slice(2)), [[1026, 862]], "EDITOR_LAYOUT_NOT_QUALIFIED");
  const activation = await runSubprocess("/usr/bin/open", ["-b", c.host === "Excel" ? "com.microsoft.Excel" : "com.microsoft.Powerpoint"], {timeoutMs: 10_000});
  assert.equal(activation.code, 0, "OFFICE_ACTIVATION_FAILED");
  await run.step("native-focus-editor");
  await observeUntil(run.call, state => state.frontmostPid === c.pid && state.focusedEditor && state.editorGeometry.length === 1);
  await waitForMacEditorValue(async () => {
    await run.step("native-select-cell", {address: "B2"});
    return await run.step("native-read-value") as string;
  }, String(initial));
  await run.step("native-select-cell", {address: "B2"});
  await run.step("native-focus-value");
  await run.step("native-select-value");
  await run.step("native-type", {text: String(c.value)});
  await run.step("native-key", {keycode: 36});
  await run.step("native-select-cell", {address: "B2"});
  assert.equal(await run.step("native-read-value"), String(c.value), "EDITOR_INPUT_NOT_APPLIED");
  const click = await run.call("native-editor-button", {index: 5, expectedCount: 12});
  // Не повторяем mutation при потере закрывшегося AX окна: проверяем состояние и файл.
  if (!click.ok && click.error !== "AX_PRESS:-25205") throw Error(click.error ?? "OFFICE_SAVE_CLICK_FAILED");
  await observeUntil(run.call, state => state.editorGeometry.length === 0);
  return click;
}
function verifyModels(models: Record<string, unknown>[], before: Record<string, unknown>[], expected: Model) {
  assert.deepEqual(models.map(model => model.id).sort(), before.map(model => model.id).sort(), "SLIDER_MODEL_IDS_CHANGED");
  const model = models.find(model => model.id === expected.id) as Model;
  assert.deepEqual(model?.datasets, expected.datasets, "PERSISTED_DATASETS_MISMATCH");
  for (const previous of before.filter(model => model.id !== expected.id)) {
    assert.deepEqual(models.find(model => model.id === previous.id)?.datasets, previous.datasets, "NEIGHBOR_MODEL_CHANGED");
  }
  return model;
}
async function saveAndVerify(c: LiveOfficeCase, run: LiveRun, baseline: Awaited<ReturnType<typeof readBaseline>>, saveClick: OfficeHelperResponse) {
  await run.step("native-save");
  const bytes = await readFile(c.document), snapshot = path.join(run.root, path.basename(c.document));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await writeFile(snapshot, bytes, {flag: "wx"});
  const model = verifyModels(await inspectMacOfficeDocument(c.host, snapshot), baseline.before, baseline.expected);
  const result = {status: "PASS", scope: "native-edit-and-save", host: c.host, pid: c.pid,
    document: c.document, sha256, modelId: model.id, firstColumn: model.datasets.map(d => d.values[0]), runRoot: run.root,
    cleanup: "BORROWED_HOST_DOCUMENT_LEFT_OPEN", reopen: "NOT_RUN", saveClick};
  const observationPath = path.join(run.root, "observation.json");
  await writeFile(observationPath, JSON.stringify(result, null, 2), {flag: "wx"});
  const expected = {...run.identity, host: c.host, documentPath: snapshot, phase: "native-edit-and-save"};
  const reference = await captureMacEvidence(expected, observationPath);
  await verifyMacEvidenceReceipt(reference, expected);
  const verified = {...result, evidence: {reference, expected}, evidenceStatus: "VERIFIED"};
  await writeFile(path.join(run.root, "result.json"), JSON.stringify(verified, null, 2), {flag: "wx"});
  return verified;
}
export async function editAndSaveMacOffice(c: LiveOfficeCase) {
  validateCase(c);
  const run = await createRun(c);
  return await macGui.run(`ms-office-${c.host}`, async () => {
    try {
      const baseline = await readBaseline(c, run);
      const saveClick = await mutateEditor(c, run, baseline.initial);
      return await saveAndVerify(c, run, baseline, saveClick);
    } catch (error) {
      await writeFile(path.join(run.root, "result.json"), JSON.stringify({status: "INCOMPLETE_OR_FAILED",
        error: error instanceof Error ? error.message : String(error), host: c.host, runRoot: run.root,
        cleanup: "BORROWED_HOST_DOCUMENT_LEFT_OPEN"}, null, 2), {flag: "wx"});
      throw error;
    }
  });
}

export async function waitForMacEditorValue(read: () => Promise<string>, expected: string, options = {timeoutMs: 30_000, intervalMs: 150}): Promise<void> {
  const deadline = Date.now() + options.timeoutMs;
  do {
    if (await read() === expected) return;
    await delay(options.intervalMs);
  } while (Date.now() < deadline);
  throw Error("EDITOR_VALUE_NOT_READY");
}
