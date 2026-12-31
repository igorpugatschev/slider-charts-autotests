import { execFile } from "node:child_process";
import { access, realpath } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { ProcessBackend, RunningProcess } from "../windows/process-backend.js";
import { macR7Executable, parseMacProcesses, parseMacListener, readMacTargets, MacConverterPending, hasOnlyInheritedConverter, hasOnlyOwnedProcess } from "./r7-application.js";
import type { CdpTarget } from "../cdp/cdp-targets.js";

const command = promisify(execFile);
export interface CandidateOwner {
  pid: number;
  identity: string;
  artifactRoot: string;
  debugPort: number;
  close(options: { save: boolean }): Promise<void>;
}
export interface CandidateBackendDependencies {
  canonical(file: string): Promise<string>;
  identity(pid: number): Promise<string | undefined>;
  processes(): Promise<number[]>;
  listener(port: number, ownedPid?: number): Promise<number | undefined>;
  targets(port: number): Promise<CdpTarget[]>;
  open(file: string): Promise<void>;
  registration(pid: number, root: string): Promise<void>;
  wait(): Promise<void>;
  now(): number;
}
const native: CandidateBackendDependencies = {
  canonical: realpath,
  async identity(pid) {
    try {
      const executable = await command("/bin/ps", ["-p", String(pid), "-o", "comm="]);
      const started = await command("/bin/ps", ["-p", String(pid), "-o", "lstart="]);
      return `${executable.stdout.trim()}\n${started.stdout.trim()}`;
    } catch (error) { if ((error as { code?: number }).code === 1) return undefined; throw error; }
  },
  async processes() { return parseMacProcesses((await command("/bin/ps", ["-axo", "pid=,comm="])).stdout, macR7Executable); },
  async listener(port, ownedPid) {
    let stdout: string;
    try { stdout = (await command("/usr/sbin/lsof", ["-nP", "-a", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fpn"])).stdout; }
    catch (error) { if ((error as {code?: number; stdout?: string}).code === 1 && !(error as {stdout?: string}).stdout) return undefined; throw error; }
    try { return parseMacListener(stdout, port); }
    catch (error) {
      if (!ownedPid || !(error instanceof Error) || error.message !== "CDP_OWNER_UNKNOWN: несколько владельцев listener") throw error;
      const pids = [...stdout.matchAll(/^p([1-9]\d*)$/gm)].map(match => match[1]);
      const details = pids.length ? (await command("/bin/ps", ["-p", pids.join(","), "-o", "pid=,ppid=,stat=,comm="])).stdout : "";
      return qualifyCandidateListener(stdout, port, ownedPid, details);
    }
  },
  async targets(port) { return readMacTargets(port); },
  async open(file) { await command("/usr/bin/open", ["-a", "/Applications/R7-Office.app", file], {timeout: 5000}); },
  async registration(pid, root) { await command(path.join(root, "r7-registration-helper"), [String(pid), "probe-continue"], {timeout: 3000}); },
  async wait() { await new Promise(resolve => setTimeout(resolve, 200)); },
  now: Date.now
};
// Не выбираем owner при двух listener: разрешено лишь ожидать исчезновения своего converter.
export function qualifyCandidateListener(stdout: string, port: number, ownedPid: number, details: string): number | undefined {
  try { return parseMacListener(stdout, port); }
  catch (error) {
    if (error instanceof Error && error.message === "CDP_OWNER_UNKNOWN: несколько владельцев listener" &&
        (hasOnlyInheritedConverter(details, ownedPid) || hasOnlyOwnedProcess(details, ownedPid))) {
      throw new MacConverterPending("R7_CONVERTER_PENDING", {cause: error});
    }
    throw error;
  }
}
let registered: CandidateOwner | undefined;
/** Только launcher передаёт session с уже доказанными PID, identity и isolation. */
export async function registerMacCandidateOwner(owner: Omit<CandidateOwner, "identity">): Promise<() => void> {
  const identity = await native.identity(owner.pid);
  if (!identity?.startsWith(`${await native.canonical(macR7Executable)}\n`)) throw new Error("MAC_CANDIDATE_IDENTITY_UNKNOWN");
  const bound: CandidateOwner = {...owner, identity};
  registered = bound;
  return () => { if (registered === bound) registered = undefined; };
}
export function validateCandidateWorkbook(root: string, file: string): void {
  const relative = path.relative(root, file);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || path.extname(file) !== ".xlsx") {
    throw new Error("MAC_WORKBOOK_OUTSIDE_ARTIFACT_ROOT");
  }
}
/** Windows имя остаётся только совместимым import seam; taskkill здесь отсутствует. */
export class WindowsProcessBackend implements ProcessBackend {
  private readonly leases = new Map<number, {owner: CandidateOwner; identity: string}>();
  constructor(private readonly dependencies: CandidateBackendDependencies = native,
    private readonly owner: () => CandidateOwner | undefined = () => registered) {}
  async exists(file: string): Promise<boolean> { try { await access(file); return true; } catch { return false; } }
  async runningR7Processes(): Promise<RunningProcess[]> {
    return (await this.dependencies.processes()).map(pid => ({pid, executable: macR7Executable}));
  }
  async executableForPid(pid: number): Promise<string | undefined> {
    this.assertPid(pid); return (await this.dependencies.identity(pid))?.split("\n")[0];
  }
  /** Родитель процесса на macOS недоступен: смена владельца не подтверждается. */
  async parentPidForPid(): Promise<number | undefined> { return undefined; }
  async launch(executable: string, args: string[]): Promise<{pid: number}> {
    const deps = this.dependencies;
    if (await deps.canonical(executable) !== await deps.canonical(macR7Executable) || args.length !== 1 || !args[0]) {
      throw new Error("MAC_WORKBOOK_LAUNCH_NOT_ALLOWED");
    }
    const owner = this.owner();
    if (!owner) throw new Error("MAC_CANDIDATE_OWNER_REQUIRED");
    this.assertPid(owner.pid);
    if (!Number.isInteger(owner.debugPort) || owner.debugPort < 1 || owner.debugPort > 65535) throw new Error("MAC_CANDIDATE_PORT_INVALID");
    const root = await deps.canonical(owner.artifactRoot), file = await deps.canonical(args[0]);
    validateCandidateWorkbook(root, file);
    const identity = owner.identity;
    if (!identity?.startsWith(`${await deps.canonical(macR7Executable)}\n`)) throw new Error("MAC_CANDIDATE_IDENTITY_UNKNOWN");
    await this.check(owner, identity);
    this.leases.set(owner.pid, {owner, identity});
    try {
      await deps.open(file);
      const deadline = deps.now() + 30_000;
      while (deps.now() < deadline) {
        try { await this.check(owner, identity, true); }
        catch (error) {
          if (!(error instanceof MacConverterPending)) throw error;
          await deps.wait();
          continue;
        }
        await deps.registration(owner.pid, root);
        const matching = (await deps.targets(owner.debugPort)).filter(target => {
          try { const url = new URL(target.url); return target.type === "page" && url.searchParams.get("doctype") === "spreadsheet" &&
            url.searchParams.get("title") === path.basename(file) && !!target.webSocketDebuggerUrl; } catch { return false; }
        });
        if (matching.length > 1) throw new Error("MAC_WORKBOOK_AMBIGUOUS_TARGET");
        if (matching.length === 1) {
          const endpoint = new URL(matching[0]!.webSocketDebuggerUrl!);
          if (endpoint.protocol !== "ws:" || endpoint.hostname !== "127.0.0.1" || endpoint.port !== String(owner.debugPort)) throw new Error("MAC_WORKBOOK_CDP_ENDPOINT_UNKNOWN");
          return {pid: owner.pid};
        }
        await deps.wait();
      }
      throw new Error("MAC_WORKBOOK_TARGET_NOT_READY");
    } catch (error) {
      try { await this.terminate(owner.pid); }
      catch (cleanup) { throw new AggregateError([error, cleanup], "MAC_WORKBOOK_LAUNCH_CLEANUP_FAILED", {cause: cleanup}); }
      throw error;
    }
  }
  async terminate(pid: number): Promise<void> {
    this.assertPid(pid);
    const lease = this.leases.get(pid);
    if (!lease) throw new Error("MAC_WORKBOOK_PROCESS_NOT_OWNED");
    const current = await this.dependencies.identity(pid);
    if (current === undefined) { this.leases.delete(pid); return; }
    if (current !== lease.identity) throw new Error("MAC_WORKBOOK_PROCESS_IDENTITY_CHANGED");
    await lease.owner.close({save: false});
    if (await this.dependencies.identity(pid) !== undefined) throw new Error("MAC_WORKBOOK_PROCESS_DID_NOT_EXIT");
    this.leases.delete(pid);
  }
  private async check(owner: CandidateOwner, identity: string, allowConverterPending = false): Promise<void> {
    if (await this.dependencies.identity(owner.pid) !== identity) throw new Error("MAC_CANDIDATE_PROCESS_IDENTITY_CHANGED");
    const pids = await this.dependencies.processes();
    if (pids.length !== 1 || pids[0] !== owner.pid) throw new Error("MAC_WORKBOOK_FOREIGN_PROCESS_NEEDS_CLEANUP");
    if (await this.dependencies.listener(owner.debugPort, allowConverterPending ? owner.pid : undefined) !== owner.pid) throw new Error("MAC_WORKBOOK_CDP_OWNER_UNKNOWN");
  }
  private assertPid(pid: number): void { if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("MAC_CANDIDATE_PID_INVALID"); }
}
