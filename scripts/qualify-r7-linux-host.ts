import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { runSubprocess } from "../src/config/async-subprocess.js";
import { createBlankPresentation } from "../src/presentation/blank-presentation.js";
import { CdpClient } from "../src/r7/cdp/cdp-client.js";
import { buildDisplayProbeCommand, displayNumber, isDisplayReady } from "../src/r7/linux/display.js";
import { resolveLinuxR7Config, resolveLinuxRunOptions } from "../src/r7/linux/linux-host.js";
import { LocalLinuxHost } from "../src/r7/linux/local-host.js";
import { withLinuxRunSessions, type LinuxSessionAction } from "../src/r7/linux/owned-session.js";
import { LinuxProcessBackend } from "../src/r7/linux/process-backend.js";
import { LinuxTargetDiscovery } from "../src/r7/linux/target-discovery.js";
import type { LinuxHost } from "../src/r7/linux/host-contract.js";
import { createLinuxNoticeObserver } from "../src/r7/linux/known-notice.js";
import { legacyExecutionPassed, qualificationObservations } from "../src/qualification/legacy-qualification-adapter.js";
import type { QualificationObservation } from "../src/qualification/qualification-receipt.js";
import { emitLegacyQualificationReceiptV1 } from "../src/qualification/qualification-emitter.js";
import type { LegacyQualificationSummary } from "../src/qualification/legacy-qualification-adapter.js";

type Mode = "success" | "body-error";
interface CaseReceipt { mode: Mode; status: "PASS"; pid: number; document: string; expectedErrorObserved: boolean; processAbsent: true; portFree: true }
export interface DisplayProcess { child: ChildProcess; pid: number; identity: string | undefined; closed: Promise<unknown>; output(): string }
type DisplayBackend = Pick<LinuxProcessBackend, "identityForPid" | "terminate">;
type LinuxQualificationLegacy=LegacyQualificationSummary&{platform?:unknown;cases?:unknown;signals?:unknown};
/** Linux lifecycle наблюдает TERM/KILL, но не штатный Quit/save/reopen. */
export const linuxQualificationObservations = (legacy:LinuxQualificationLegacy,evidenceId: string): QualificationObservation[] => {
  const cases=Array.isArray(legacy.cases)?legacy.cases:[],signals=Array.isArray(legacy.signals)?legacy.signals:[];
  const runtime=legacyExecutionPassed(legacy)&&legacy.platform==='linux'&&cases.length===legacy.expected&&cases.every(item=>Boolean(item)&&typeof item==='object'&&(item as {status?:unknown}).status==='PASS');
  const cleanup=runtime&&signals.length>0&&cases.every(item=>(item as {processAbsent?:unknown}).processAbsent===true&&(item as {portFree?:unknown}).portFree===true);
  return qualificationObservations(evidenceId,[...(runtime?['ADAPTER_RUNTIME'] as const:[]),...(cleanup?['FORCED_CLEANUP'] as const:[])]);
};
type LinuxQualificationTarget={profileId:"linux-debian12-r7-presentations"|"linux-alt11-p11-r7-presentations"|"linux-redos8-r7-presentations";payloadKind:"r7-linux-deb"|"r7-linux-rpm-alt"|"r7-linux-rpm-redos"};
interface QualificationSource {head:string;dirty:boolean;files:readonly (string|{file:string})[]}
export function resolveLinuxQualificationTarget(osRelease:string):LinuxQualificationTarget{
 const values=Object.fromEntries(osRelease.split(/\r?\n/).flatMap(line=>{const index=line.indexOf('=');return index>0?[[line.slice(0,index),line.slice(index+1).replace(/^['"]|['"]$/g,'')]]:[]}));
 const id=(values.ID??'').toLowerCase(),version=values.VERSION_ID??'';
 if(id==='debian'&&/^12(?:\.\d+)?$/.test(version))return {profileId:'linux-debian12-r7-presentations',payloadKind:'r7-linux-deb'};
 if(id==='altlinux'&&/^11(?:\.\d+)?$/.test(version))return {profileId:'linux-alt11-p11-r7-presentations',payloadKind:'r7-linux-rpm-alt'};
 if(id==='redos'&&/^8(?:\.\d+){0,2}$/.test(version))return {profileId:'linux-redos8-r7-presentations',payloadKind:'r7-linux-rpm-redos'};
 throw Error('LINUX_QUALIFICATION_TARGET_UNKNOWN');
}
export async function emitLinuxQualificationV1(input:{root:string;runRoot:string;outputName?:string;legacyFile:string;legacy:LegacyQualificationSummary;source:QualificationSource;target:LinuxQualificationTarget;recordedAt?:string}){
 return emitLegacyQualificationReceiptV1({
  frameworkRoot:input.root,manifestFile:path.join(input.root,'configs/platform-parity-manifest.json'),outputFile:path.join(input.runRoot,input.outputName??'qualification-v1.json'),legacyFile:input.legacyFile,
  receiptId:`linux-lifecycle-${randomUUID()}`,recordedAt:input.recordedAt??new Date().toISOString(),producer:{platform:'linux'},target:{platform:'linux',profileId:input.target.profileId,host:'r7-presentations',payloadKind:input.target.payloadKind},
  capability:{id:'r7-process-backend',adapter:{file:'src/r7/linux/process-backend.ts',symbol:'LinuxProcessBackend'}},framework:{sha:input.source.head,dirty:input.source.dirty,files:input.source.files.map(file=>typeof file==='string'?file:file.file)},legacy:input.legacy,
   observations:linuxQualificationObservations(input.legacy,'legacy'),limitations:[{claim:'NORMAL_QUIT',detail:'Linux lifecycle применяет TERM/KILL, а не штатный Quit'},{claim:'SAVE_BARRIER',detail:'Save barrier не входит в lifecycle qualification'},{claim:'REOPEN_NEW_PID',detail:'Reopen новым PID не входит в lifecycle qualification'}],
  payloadBinding:{status:'UNBOUND',reason:'TRUST_ANCHOR_MISSING',detail:'Runner не получил подтверждённый trusted payload provenance'}
 });
}

async function absent(file: string): Promise<boolean> {
  try { await lstat(file); return false; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return true; throw error; }
}
async function sourceIdentity(root: string) {
  const args=["--no-optional-locks","-c", `safe.directory=${path.resolve(root)}`, "-C", root];
  const settled = await Promise.allSettled([
    runSubprocess("git", [...args,"rev-parse", "HEAD"], { maxOutputBytes: 64 * 1024 }),
    runSubprocess("git", [...args,"status","--porcelain=v1","--untracked-files=normal"], { maxOutputBytes: 256 * 1024 })
  ]);
  const errors=settled.flatMap(result=>result.status==="rejected"?[result.reason as unknown]:[]);
  if(errors.length)throw new AggregateError(errors,"LINUX_QUALIFICATION_SOURCE_UNKNOWN");
  const [git,status]=settled.map(result=>{if(result.status!=="fulfilled")throw Error("LINUX_QUALIFICATION_SOURCE_UNKNOWN");return result.value;});
  if(!git||!status)throw Error("LINUX_QUALIFICATION_SOURCE_UNKNOWN");
  const failed=[git,status].find(result=>result.code!==0||result.truncated||result.signal||result.aborted||result.timedOut);
  if (failed) throw Error(`LINUX_QUALIFICATION_SOURCE_UNKNOWN: code=${failed.code}; truncated=${failed.truncated}; ${failed.stderr.trim().slice(0,400)}`);
  const files = ["scripts/qualify-r7-linux-host.ts", "src/r7/linux/owned-session.ts", "src/r7/linux/process-backend.ts", "src/r7/linux/target-discovery.ts","configs/known-ui-notices.json","src/r7/linux/known-notice.ts","scripts/linux/known-r7-notice.py"];
  const hashes = await Promise.all(files.map(async file => ({ file, sha256: createHash("sha256").update(await readFile(path.join(root, file))).digest("hex") })));
  return { head: git.stdout.trim(), dirty:Boolean(status.stdout.trim()),dirtyEntries:status.stdout.trim().split(/\r?\n/).filter(Boolean).length,statusSha256:createHash("sha256").update(status.stdout).digest("hex"),statusTruncated:false,files: hashes };
}
async function preflight(host: LinuxHost, backend: LinuxProcessBackend, discovery: LinuxTargetDiscovery, executable: string, display: string, port: number) {
  if (process.getuid?.() === 0) throw Error("LINUX_QUALIFICATION_REQUIRES_NON_ROOT");
  if (!await backend.exists(executable)) throw Error("LINUX_QUALIFICATION_EXECUTABLE_MISSING");
  if ((await backend.runningR7Processes()).length) throw Error("R7_PROCESS_CONFLICT");
  if (await discovery.owner(port)) throw Error("CDP_PORT_OCCUPIED");
  const number = displayNumber(display);
  if (!await absent(`/tmp/.X${number}-lock`) || !await absent(`/tmp/.X11-unix/X${number}`)) throw Error("XVFB_DISPLAY_OCCUPIED");
  const environment = await host.exec("uname -srm; dpkg-query -W -f='${Package}=${Version}\\n' r7-office slider-diagram 2>/dev/null", { timeoutMs: 10_000 });
  return { uid: process.getuid?.(), versions: environment.stdout.trim(), executable, display, debugPort: port };
}
export async function startOwnedQualificationDisplay(display: string, backend: DisplayBackend, claim: (state: DisplayProcess) => void, launch: typeof spawn = spawn): Promise<DisplayProcess> {
  const child = launch("Xvfb", [display, "-screen", "0", "1920x1080x24", "-nolisten", "tcp"], { stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  const capture = (chunk: Buffer) => { output = (output + chunk.toString("utf8")).slice(-128 * 1024); };
  child.stdout?.on("data", capture); child.stderr?.on("data", capture);
  const closed = new Promise(resolve => { child.once("close", (code, signal) => resolve({ code, signal })); });
  const state:DisplayProcess = { child, pid:child.pid??0, identity:undefined, closed, output: () => output };
  claim(state);
  await once(child, "spawn");
  state.pid = child.pid??0;
  if (!state.pid) throw Error("XVFB_PID_MISSING");
  state.identity = await backend.identityForPid(state.pid);
  if (!state.identity) throw Error("XVFB_IDENTITY_UNKNOWN");
  return state;
}
export async function cleanupQualificationDisplay(display:DisplayProcess,backend:DisplayBackend):Promise<void> {
  if (!display.identity && display.child.exitCode === null && display.child.signalCode === null) throw Error("XVFB_CLEANUP_IDENTITY_UNKNOWN");
  if (display.identity) await backend.terminate(display.pid, display.identity);
  const closed=await Promise.race([display.closed.then(()=>true),delay(2000,false,{ref:false})]);
  if(!closed)throw Error("XVFB_CHILD_CLOSE_TIMEOUT");
}
async function waitForDisplay(host: LinuxHost, backend: LinuxProcessBackend, display: string, owned: DisplayProcess): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (!owned.identity) throw Error("XVFB_IDENTITY_UNKNOWN");
    if (await backend.identityForPid(owned.pid) !== owned.identity) throw Error("XVFB_IDENTITY_CHANGED");
    const probe = await host.exec(buildDisplayProbeCommand(display), { timeoutMs: 3000 });
    if (isDisplayReady(probe.stdout) && await backend.identityForPid(owned.pid) === owned.identity) return;
    await delay(100);
  }
  throw Error("XVFB_NOT_READY");
}
async function qualifyCase(mode: Mode, document: string, session: LinuxSessionAction<CdpClient>, backend: LinuxProcessBackend, discovery: LinuxTargetDiscovery, port: number): Promise<CaseReceipt> {
  await createBlankPresentation(document);
  const expectedError = Error("LINUX_QUALIFICATION_EXPECTED_BODY_ERROR");
  let pid = 0, expectedErrorObserved = false;
  try {
    await session(document, async current => {
      pid = current.pid;
      await current.assertOwned();
      const actual = await current.cdp.evaluate<{ title: string | null; doctype: string | null }>("(()=>{const url=new URL(location.href);return {title:url.searchParams.get('title'),doctype:url.searchParams.get('doctype')};})()");
      if (actual.title !== path.basename(document) || actual.doctype !== "presentation") throw Error("LINUX_QUALIFICATION_DOCUMENT_MISMATCH");
      if (mode === "body-error") throw expectedError;
    });
  } catch (error) {
    if (mode !== "body-error" || error !== expectedError) throw error;
    expectedErrorObserved = true;
  }
  if (!pid || mode === "body-error" && !expectedErrorObserved) throw Error("LINUX_QUALIFICATION_CASE_NOT_EXECUTED");
  if (await backend.identityForPid(pid) || await discovery.owner(port) || (await backend.runningR7Processes()).length) throw Error("LINUX_QUALIFICATION_PROCESS_REMAINS");
  return { mode, status: "PASS", pid, document, expectedErrorObserved, processAbsent: true, portFree: true };
}
function tracedHost(signals: Array<{ command: string; at: string }>): LinuxHost {
  const local = new LocalLinuxHost();
  return {
    exec: async (command, options) => {
      if (/^kill -(?:TERM|KILL) /.test(command)) signals.push({ command, at: new Date().toISOString() });
      return await local.exec(command, options);
    },
    copyTo: (from, to) => local.copyTo(from, to), copyFrom: (from, to) => local.copyFrom(from, to)
  };
}
/** Только lifecycle: реальный пустой own PPTX/CDP, success + body-error; без тестирования продукта. */
export async function qualifyLinuxHost() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const qualificationTarget=resolveLinuxQualificationTarget(await readFile('/etc/os-release','utf8'));
  const run = resolveLinuxRunOptions(process.env, root), config = resolveLinuxR7Config({ env: process.env });
  const runRoot = path.join(run.workspace, `lifecycle-${randomUUID()}`);
  await mkdir(runRoot, { recursive: true });
  const signals: Array<{ command: string; at: string }> = [], cases: CaseReceipt[] = [], errors: string[] = [];
  const notices:unknown[]=[];
  const host = tracedHost(signals), backend = new LinuxProcessBackend(host, config), discovery = new LinuxTargetDiscovery(host, config);
  let display: DisplayProcess | undefined, started = false, cleanupPassed = true, environment: unknown, source: Awaited<ReturnType<typeof sourceIdentity>>|undefined;
  try {
    if (process.platform !== "linux") throw Error("LINUX_REQUIRED");
    environment = await preflight(host, backend, discovery, config.executable, config.display, run.debugPort);
    source = await sourceIdentity(root);
    display = await startOwnedQualificationDisplay(config.display, backend, value => { display = value; started = true; });
    await waitForDisplay(host, backend, config.display, display);
    await withLinuxRunSessions({ backend, artifactRoot: run.artifactRoot, executable: config.executable, debugPort: run.debugPort,
      onOwnedProcess:createLinuxNoticeObserver(config.display,event=>{notices.push(event);}),
      owner: port => discovery.owner(port), onCleanupFailure: () => { cleanupPassed = false; },
      connect: async document => {
        const target = await discovery.waitForPresentation(run.debugPort, 60_000, path.basename(document));
        return await CdpClient.connect(target.webSocketDebuggerUrl!, 15_000);
      }
    }, async session => {
      for (const mode of ["success", "body-error"] as const) cases.push(await qualifyCase(mode, path.join(runRoot, mode + ".pptx"), session, backend, discovery, run.debugPort));
    });
  } catch (error) { errors.push(String(error)); }
  finally {
    if (display) {
      try { await cleanupQualificationDisplay(display,backend); }
      catch (error) { cleanupPassed = false; errors.push(String(error)); }
      await writeFile(path.join(runRoot, "xvfb.log"), display.output(), { flag: "wx" });
    }
  }
  const status = errors.length ? started ? "FAIL" : "NOT_RUN" : cases.length === 2 && cleanupPassed ? "PASS" : "FAIL";
  const receipt = { status, expected: 2, passed: cases.length, failed: status === "FAIL" ? 2 - cases.length : 0, skipped: 0,
    cleanup: { status: cleanupPassed ? "PASS" : "FAIL" }, platform: process.platform, node: process.version, runRoot, environment, source, cases, signals, errors,notices,
    display: display ? { pid: display.pid, identity: display.identity, owned: true, cleanupPassed } : { owned: false },
    scope: "LINUX_OWNED_PID_LIFECYCLE_ONLY; TERM/KILL по подтверждённому PID, не штатный Quit; success/body-error; продукт/дерево процессов не квалифицированы" };
  const legacyFile=path.join(runRoot,"qualification.json");await writeFile(legacyFile, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  if(source)try{await emitLinuxQualificationV1({root,runRoot,legacyFile,legacy:receipt,source,target:qualificationTarget});}catch{console.error('QUALIFICATION_V1_NOT_WRITTEN');}
  return receipt;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const receipt = await qualifyLinuxHost(); console.log(JSON.stringify(receipt, null, 2)); process.exitCode = receipt.status === "PASS" ? 0 : receipt.status === "NOT_RUN" ? 2 : 1;
}
