import { withResourceLifecycle } from "../../desktop-office/resource-lifecycle.js";
import { acquireWindowsHostLease, type HostLease } from "../../desktop-office/owned-host-lease.js";
import type { RunningProcess } from "../windows/process-backend.js";
import { holdR7ApplicationRunLock, type ReleaseRunLock } from "../license-run-lock.js";

interface Connection { close(): Promise<void> }
export interface LinuxSessionBackend {
  runningR7Processes(): Promise<RunningProcess[]>;
  launch(executable: string, args: string[]): Promise<{ pid: number }>;
  identityForPid(pid: number): Promise<string | undefined>;
  terminate(pid: number, expectedIdentity?: string): Promise<void>;
}
export interface OwnedLinuxSession<T extends Connection> { pid: number; cdp: T; assertOwned(): Promise<void> }
export interface OwnedLinuxProcess {pid:number;processIdentity:string;document:string;phase:"startup"|"cleanup"}
export interface LinuxSessionDependencies<T extends Connection> {
  backend: LinuxSessionBackend;
  artifactRoot: string;
  executable: string;
  debugPort: number;
  owner(port: number): Promise<{ pid: number } | undefined>;
  connect(document: string): Promise<T>;
  onOwnedProcess?(owned:OwnedLinuxProcess):Promise<void>;
  onCleanupFailure?(): void;
}
export type LinuxSessionAction<T extends Connection> = <R>(document: string,
  body: (session: OwnedLinuxSession<T>) => Promise<R>) => Promise<R>;

interface RunState { active: boolean; busy: boolean; cleanupFailed: boolean }
interface ProcessState<T extends Connection> { pid?: number; identity?: string; connection?: T;document?:string }

async function assertProcessOwned<T extends Connection>(dependencies: LinuxSessionDependencies<T>, process: ProcessState<T>): Promise<void> {
  if (!process.pid || !process.identity || await dependencies.backend.identityForPid(process.pid) !== process.identity) {
    throw new Error("LINUX_SESSION_IDENTITY_CHANGED");
  }
}

async function notifyOwnedProcess<T extends Connection>(dependencies:LinuxSessionDependencies<T>,process:ProcessState<T>,phase:OwnedLinuxProcess["phase"]):Promise<void> {
  if(!dependencies.onOwnedProcess||!process.pid)return;
  if(phase==="cleanup"&&await dependencies.backend.identityForPid(process.pid)===undefined)return;
  await assertProcessOwned(dependencies,process);
  await dependencies.onOwnedProcess({pid:process.pid,processIdentity:process.identity!,document:process.document!,phase});
}

async function startSession<T extends Connection>(dependencies: LinuxSessionDependencies<T>, process: ProcessState<T>, document: string): Promise<OwnedLinuxSession<T>> {
  if ((await dependencies.backend.runningR7Processes()).length) throw new Error("R7_PROCESS_CONFLICT");
  if (await dependencies.owner(dependencies.debugPort)) throw new Error("CDP_PORT_OCCUPIED");
  const launched = await dependencies.backend.launch(dependencies.executable, [
    "--ascdesktop-support-debug-info", `--remote-debugging-port=${dependencies.debugPort}`,
    "--remote-debugging-address=127.0.0.1", document
  ]);
  process.pid = launched.pid;
  process.identity = await dependencies.backend.identityForPid(process.pid);
  await assertProcessOwned(dependencies, process);
  await notifyOwnedProcess(dependencies,process,"startup");
  await assertProcessOwned(dependencies,process);
  process.connection = await dependencies.connect(document);
  await assertProcessOwned(dependencies, process);
  if ((await dependencies.owner(dependencies.debugPort))?.pid !== process.pid) throw new Error("CDP_FOREIGN_OWNER");
  return { pid: process.pid, cdp: process.connection, assertOwned: async () => await assertProcessOwned(dependencies, process) };
}

async function cleanupProcess<T extends Connection>(dependencies: LinuxSessionDependencies<T>, process: ProcessState<T>): Promise<void> {
  if (!process.pid) return;
  if (await dependencies.backend.identityForPid(process.pid) === undefined) return;
  await assertProcessOwned(dependencies, process);
  await dependencies.backend.terminate(process.pid, process.identity);
  if (await dependencies.backend.identityForPid(process.pid)) throw new Error("LINUX_CLEANUP_PROCESS_REMAINS");
}

async function cleanupSession<T extends Connection>(dependencies: LinuxSessionDependencies<T>, process: ProcessState<T>, state: RunState): Promise<void> {
  const errors: unknown[] = [];
  try { await process.connection?.close(); } catch (error) { errors.push(error); }
  try { await notifyOwnedProcess(dependencies,process,"cleanup"); } catch (error) { errors.push(error); }
  try { await cleanupProcess(dependencies, process); } catch (error) { errors.push(error); }
  if (errors.length) {
    state.cleanupFailed = true;
    try { dependencies.onCleanupFailure?.(); } catch (error) { errors.push(error); }
    throw new AggregateError(errors, "Ошибка очистки Linux session");
  }
}

function sessionAction<T extends Connection>(dependencies: LinuxSessionDependencies<T>, state: RunState): LinuxSessionAction<T> {
  return async (document, action) => {
    if (!state.active) throw new Error("LINUX_SESSION_SCOPE_EXPIRED");
    if (state.cleanupFailed) throw new Error("LINUX_RESOURCE_QUARANTINED");
    if (state.busy) throw new Error("LINUX_SESSION_CONCURRENT_MUTATION");
    state.busy = true;
    const process: ProcessState<T> = {document};
    try {
      return await withResourceLifecycle(async () => await action(await startSession(dependencies, process, document)),
        [async () => await cleanupSession(dependencies, process, state)]);
    } finally { state.busy = false; }
  };
}

async function releaseScope<T extends Connection>(dependencies: LinuxSessionDependencies<T>, state: RunState, lease: HostLease): Promise<void> {
  state.active = false;
  try {
    if (state.cleanupFailed) await lease.quarantine(new Error("LINUX_SESSION_CLEANUP_FAILED"));
    else await lease.release();
  } catch (error) {
    const errors:unknown[]=[error];
    try { dependencies.onCleanupFailure?.(); } catch(observerError) { errors.push(observerError); }
    if(errors.length>1)throw new AggregateError(errors,"Ошибка освобождения Linux family lease",{cause:error});
    throw error;
  }
}

async function releaseApplicationScope<T extends Connection>(dependencies: LinuxSessionDependencies<T>, state: RunState, release: ReleaseRunLock | undefined): Promise<void> {
  if (!release || state.cleanupFailed) return;
  try { await release(); }
  catch (error) {
    state.cleanupFailed = true;
    const errors: unknown[] = [error];
    try { dependencies.onCleanupFailure?.(); } catch (observerError) { errors.push(observerError); }
    throw new AggregateError(errors, "Ошибка освобождения Linux application lock", { cause: error });
  }
}

/** Одна lease на startup/restart/cleanup; общее приложение нельзя использовать параллельно. */
export async function withLinuxRunSessions<T extends Connection, R>(dependencies: LinuxSessionDependencies<T>,
  body: (session: LinuxSessionAction<T>) => Promise<R>,
  acquire: () => Promise<HostLease> = () => acquireWindowsHostLease("linux-r7"),
  holdApplication: typeof holdR7ApplicationRunLock = holdR7ApplicationRunLock): Promise<R> {
  const lease = await acquire();
  const state: RunState = { active: true, busy: false, cleanupFailed: false };
  let releaseApplication: ReleaseRunLock | undefined;
  return await withResourceLifecycle(async () => {
    releaseApplication = await holdApplication(dependencies.artifactRoot, "linux-r7-session");
    const result = await body(sessionAction(dependencies, state));
    if (state.cleanupFailed) throw new Error("LINUX_SESSION_CLEANUP_FAILED");
    return result;
  }, [async () => await releaseApplicationScope(dependencies, state, releaseApplication),
    async () => await releaseScope(dependencies, state, lease)]);
}
