import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import ExcelJS from "exceljs";

import { runSubprocess } from "../src/config/async-subprocess.js";
import { loadR7Options } from "../src/config/r7-options.js";
import { withMacWorkspace } from "../src/macos/scenario-workspace.js";
import { createBlankPresentation } from "../src/presentation/blank-presentation.js";
import { legacyExecutionPassed, qualificationObservations, type LegacyQualificationSummary } from "../src/qualification/legacy-qualification-adapter.js";
import { emitLegacyQualificationReceiptV1 } from "../src/qualification/qualification-emitter.js";
import type { QualificationObservation } from "../src/qualification/qualification-receipt.js";
import {
  assertMacDocumentIdentity,
  MacR7Application,
  macR7Executable,
  parseMacListener,
  type MacR7Session
} from "../src/r7/macos/r7-application.js";

type MacR7Host = "r7-presentations" | "r7-spreadsheets";
type Mode = "success" | "body-error";
type QualificationSource = { head: string; dirty: boolean; files: readonly (string | { file: string })[] };
export interface MacR7LifecycleObservation {
  pid: number;
  executable: typeof macR7Executable;
  processIdentity: string;
  documentPath: string;
  documentVerified: true;
  cdpReady: true;
  quit: { method: "NSRunningApplication.terminate"; identityVerified: true; forced: false };
  processAbsent: true;
  portFree: true;
}
type MacR7QualificationCase = MacR7LifecycleObservation & { mode: Mode; status: "PASS"; expectedErrorObserved: boolean };
type MacR7Legacy = LegacyQualificationSummary & { schemaVersion?: unknown; evidenceClass?: unknown; platform?: unknown; host?: unknown; cases?: unknown; errors?: unknown[] };

const validMode = (value: Partial<MacR7QualificationCase>): boolean =>
  value.mode === "success" || value.mode === "body-error";
const validIdentity = (value: Partial<MacR7QualificationCase>): boolean =>
  Number.isSafeInteger(value.pid) && Number(value.pid) > 0 &&
  value.executable === macR7Executable &&
  typeof value.processIdentity === "string" && value.processIdentity.length > 0 &&
  typeof value.documentPath === "string" && path.isAbsolute(value.documentPath);
const validQuit = (value: Partial<MacR7QualificationCase>): boolean =>
  value.quit?.method === "NSRunningApplication.terminate" &&
  value.quit.identityVerified === true && value.quit.forced === false;
const validPostconditions = (value: Partial<MacR7QualificationCase>): boolean =>
  value.documentVerified === true && value.cdpReady === true &&
  value.processAbsent === true && value.portFree === true;

const passedCase = (item: unknown): item is MacR7QualificationCase => {
  if (!item || typeof item !== "object") return false;
  const value = item as Partial<MacR7QualificationCase>;
  return value.status === "PASS" && validMode(value) && validIdentity(value) &&
    validQuit(value) && validPostconditions(value) &&
    (value.mode !== "body-error" || value.expectedErrorObserved === true);
};

export interface MacR7LifecycleDependencies {
  processIdentity(pid: number): Promise<string | undefined>;
  portOwner(port: number): Promise<number | undefined>;
  assertDocument(session: MacR7Session, documentPath: string): Promise<void>;
  readQuitEvidence(file: string): Promise<string>;
}

function parseQuitEvidence(text: string, pid: number): void {
  let value: unknown;
  try { value = JSON.parse(text); }
  catch (error) { throw new Error("MAC_QUALIFICATION_QUIT_EVIDENCE_INVALID", { cause: error }); }
  const evidence = value as { pid?: unknown; action?: unknown };
  const action = typeof evidence.action === "string" ? evidence.action : "";
  const completed = /^quit-(?:completed|discarded-one-test-document)-menus-cancelled-\d+$/.test(action);
  if (evidence.pid !== pid || (!completed && action !== "quit-requested")) {
    throw new Error("MAC_QUALIFICATION_QUIT_EVIDENCE_INVALID");
  }
}

async function processIdentity(pid: number): Promise<string | undefined> {
  const [executable, started] = await Promise.all([
    runSubprocess("/bin/ps", ["-p", String(pid), "-o", "comm="], { maxOutputBytes: 64 * 1024 }),
    runSubprocess("/bin/ps", ["-p", String(pid), "-o", "lstart="], { maxOutputBytes: 64 * 1024 })
  ]);
  if ([executable, started].every(result => result.code === 1 && !result.stdout.trim())) return undefined;
  if ([executable, started].some(result => result.code !== 0 || result.signal || result.truncated || result.timedOut)) {
    throw new Error("MAC_QUALIFICATION_PROCESS_IDENTITY_UNKNOWN");
  }
  return `${executable.stdout.trim()}\n${started.stdout.trim()}`;
}

async function portOwner(port: number): Promise<number | undefined> {
  const result = await runSubprocess("/usr/sbin/lsof", ["-nP", "-a", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fpn"], { maxOutputBytes: 64 * 1024 });
  if (result.code === 1 && !result.stdout) return undefined;
  if (result.code !== 0 || result.signal || result.truncated || result.timedOut) throw new Error("MAC_QUALIFICATION_PORT_STATE_UNKNOWN");
  return parseMacListener(result.stdout, port);
}

const lifecycleDependencies: MacR7LifecycleDependencies = {
  processIdentity,
  portOwner,
  assertDocument: async (session, documentPath) => assertMacDocumentIdentity(session.cdp, documentPath),
  readQuitEvidence: file => readFile(file, "utf8")
};

/** Наблюдает существующий adapter: preconditions до close, immutable quit evidence и postconditions после close. */
export async function observeMacR7Lifecycle(
  session: MacR7Session,
  documentPath: string,
  debugPort: number,
  dependencies: MacR7LifecycleDependencies = lifecycleDependencies
): Promise<MacR7LifecycleObservation> {
  let identity: string | undefined;
  try {
    identity = await dependencies.processIdentity(session.pid);
    if (!identity?.startsWith(`${macR7Executable}\n`)) throw new Error("MAC_QUALIFICATION_PROCESS_IDENTITY_UNKNOWN");
    await dependencies.assertDocument(session, documentPath);
  } catch (error) {
    try { await session.close({ save: false }); }
    catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Mac lifecycle precondition и cleanup завершились ошибкой", { cause: cleanupError });
    }
    throw error;
  }
  await session.close({ save: false });
  parseQuitEvidence(await dependencies.readQuitEvidence(`${documentPath}.quit.json`), session.pid);
  if (await dependencies.processIdentity(session.pid)) throw new Error("MAC_QUALIFICATION_PROCESS_REMAINS");
  if (await dependencies.portOwner(debugPort)) throw new Error("MAC_QUALIFICATION_PORT_REMAINS");
  return {
    pid: session.pid, executable: macR7Executable, processIdentity: identity, documentPath,
    documentVerified: true, cdpReady: true,
    quit: { method: "NSRunningApplication.terminate", identityVerified: true, forced: false },
    processAbsent: true, portFree: true
  };
}

/** Claims выводятся только из полного native contract, а не из общего PASS. */
export function macR7QualificationObservations(legacy: MacR7Legacy, evidenceId: string): QualificationObservation[] {
  const cases = Array.isArray(legacy.cases) ? legacy.cases : [];
  const runtime = legacyExecutionPassed(legacy) && legacy.schemaVersion === 1 && legacy.evidenceClass === "R7_MACOS_LIFECYCLE_V1" &&
    legacy.platform === "darwin" && (legacy.host === "r7-presentations" || legacy.host === "r7-spreadsheets") &&
    cases.length === 2 && cases.every(passedCase) && new Set(cases.map(item => item.pid)).size === 2 &&
    new Set(cases.map(item => item.mode)).size === 2;
  return qualificationObservations(evidenceId, runtime ? ["ADAPTER_RUNTIME", "NORMAL_QUIT"] : []);
}

export function buildMacR7QualificationCase(mode: Mode, observation: MacR7LifecycleObservation, expectedErrorObserved: boolean): MacR7QualificationCase {
  const candidate = { mode, status: "PASS" as const, ...observation, expectedErrorObserved };
  if (!passedCase(candidate)) throw new Error(mode === "body-error" && !expectedErrorObserved
    ? "MAC_QUALIFICATION_BODY_ERROR_NOT_OBSERVED" : "MAC_QUALIFICATION_OBSERVATION_INCOMPLETE");
  return candidate;
}

export function parseMacR7QualificationArgs(args: string[]): MacR7Host {
  if (args.length === 2 && args[0] === "--allow-native") {
    const host = args[1]?.replace(/^--host=/, "");
    if (host === "r7-presentations" || host === "r7-spreadsheets") return host;
  }
  throw new Error("Использование: tsx scripts/qualify-r7-macos-host.ts --allow-native --host=r7-presentations|r7-spreadsheets");
}

export async function emitMacR7QualificationV1(input: {
  root: string; runRoot: string; outputName?: string; legacyFile: string; legacy: LegacyQualificationSummary;
  source: QualificationSource; host: MacR7Host; recordedAt?: string;
}) {
  return emitLegacyQualificationReceiptV1({
    frameworkRoot: input.root,
    manifestFile: path.join(input.root, "configs/platform-parity-manifest.json"),
    outputFile: path.join(input.runRoot, input.outputName ?? "qualification-v1.json"),
    legacyFile: input.legacyFile,
    receiptId: `macos-r7-${randomUUID()}`,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    producer: { platform: "macos" },
    target: { platform: "macos", profileId: `macos-${input.host}`, host: input.host, payloadKind: "r7-macos-pkg" },
    capability: { id: "r7-macos-application", adapter: { file: "src/r7/macos/r7-application.ts", symbol: "MacR7Application" } },
    framework: { sha: input.source.head, dirty: input.source.dirty, files: input.source.files.map(file => typeof file === "string" ? file : file.file) },
    legacy: input.legacy,
    observations: macR7QualificationObservations(input.legacy, "legacy"),
    limitations: [
      { claim: "SAVE_BARRIER", detail: "Lifecycle qualification не выполняет Save" },
      { claim: "REOPEN_NEW_PID", detail: "Lifecycle qualification не выполняет reopen" },
      { claim: "FORCED_CLEANUP", detail: "Mac adapter использует только штатный NSRunningApplication.terminate" }
    ],
    payloadBinding: { status: "UNBOUND", reason: "TRUST_ANCHOR_MISSING", detail: "Runner не получил подтверждённый trusted payload provenance" }
  });
}

async function sourceIdentity(root: string): Promise<QualificationSource> {
  const files = ["scripts/qualify-r7-macos-host.ts", "src/r7/macos/r7-application.ts", "src/macos/scenario-workspace.ts", "scripts/macos/r7-registration.swift"];
  const [head, status] = await Promise.all([
    runSubprocess("git", ["--no-optional-locks", "-C", root, "rev-parse", "HEAD"], { maxOutputBytes: 64 * 1024 }),
    runSubprocess("git", ["--no-optional-locks", "-C", root, "status", "--porcelain=v1"], { maxOutputBytes: 256 * 1024 })
  ]);
  if ([head, status].some(result => result.code !== 0 || result.signal || result.truncated || result.timedOut)) throw new Error("MAC_QUALIFICATION_SOURCE_UNKNOWN");
  await Promise.all(files.map(async file => createHash("sha256").update(await readFile(path.join(root, file))).digest("hex")));
  return { head: head.stdout.trim(), dirty: Boolean(status.stdout.trim()), files };
}

async function createDocument(file: string): Promise<void> {
  if (path.extname(file) === ".pptx") { await createBlankPresentation(file); return; }
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Qualification");
  await workbook.xlsx.writeFile(file);
}

async function qualifyCase(mode: Mode, host: MacR7Host, parent: string, debugPort: number, startupTimeoutMs: number): Promise<MacR7QualificationCase> {
  return withMacWorkspace(parent, { scenarioId: `r7-macos-lifecycle-${host}-${mode}`, retry: 0, repeatEachIndex: 0, project: "qualification" }, async workspace => {
    const extension = host === "r7-presentations" ? ".pptx" : ".xlsx";
    const document = path.join(workspace.artifactRoot, mode + extension);
    await createDocument(document);
    const application = new MacR7Application({ enabled: true, executablePath: macR7Executable, debugPort, artifactRoot: workspace.artifactRoot, startupTimeoutMs });
    const expected = new Error("MAC_QUALIFICATION_EXPECTED_BODY_ERROR");
    let session: Awaited<ReturnType<MacR7Application["openPresentation"]>> | undefined;
    let expectedErrorObserved = false;
    let observation: MacR7LifecycleObservation | undefined;
    try {
      session = await application.openPresentation(document);
      if (mode === "body-error") throw expected;
    } catch (error) {
      if (mode !== "body-error" || error !== expected) throw error;
      expectedErrorObserved = true;
    } finally {
      if (session) observation = await observeMacR7Lifecycle(session, document, debugPort);
    }
    if (!observation) throw new Error("MAC_QUALIFICATION_CASE_NOT_EXECUTED");
    return buildMacR7QualificationCase(mode, observation, expectedErrorObserved);
  });
}

export async function qualifyMacR7Host(host: MacR7Host): Promise<MacR7Legacy> {
  if (process.platform !== "darwin") throw new Error("NOT_RUN: требуется настоящий macOS host");
  const root = fileURLToPath(new URL("../", import.meta.url));
  const options = loadR7Options();
  const parent = path.resolve(process.env.SLIDER_MAC_QUALIFICATION_ROOT ?? path.join(options.artifactRoot, "r7-macos-qualification"));
  const runRoot = path.join(parent, `${host}-${randomUUID()}`);
  await mkdir(runRoot, { recursive: true });
  const cases: MacR7QualificationCase[] = [], errors: string[] = [];
  let source: QualificationSource | undefined;
  try {
    source = await sourceIdentity(root);
    for (const mode of ["success", "body-error"] as const) cases.push(await qualifyCase(mode, host, runRoot, options.debugPort, options.startupTimeoutMs));
  } catch (error) { errors.push(String(error)); }
  const status = errors.length ? cases.length ? "FAIL" : "NOT_RUN" : cases.length === 2 ? "PASS" : "FAIL";
  const receipt: MacR7Legacy = {
    schemaVersion: 1, evidenceClass: "R7_MACOS_LIFECYCLE_V1", platform: process.platform, host,
    status, expected: 2, passed: cases.length, failed: status === "FAIL" ? 2 - cases.length : 0, skipped: status === "NOT_RUN" ? 2 : 0,
    cleanup: { status: status === "PASS" ? "PASS" : "FAIL" }, cases, errors
  };
  const legacyFile = path.join(runRoot, "qualification.json");
  await writeFile(legacyFile, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  if (source) {
    try { await emitMacR7QualificationV1({ root, runRoot, legacyFile, legacy: receipt, source, host }); }
    catch { console.error("QUALIFICATION_V1_NOT_WRITTEN"); }
  }
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const receipt = await qualifyMacR7Host(parseMacR7QualificationArgs(process.argv.slice(2)));
  console.log(JSON.stringify(receipt, null, 2));
  process.exitCode = receipt.status === "PASS" ? 0 : receipt.status === "NOT_RUN" ? 2 : 1;
}
