import { access } from "node:fs/promises";
import path from "node:path";
import { WindowsProcessBackend } from "../../src/r7/windows/process-backend.js";
import { PortOwnerCdpNotReady, WindowsTargetDiscovery } from "../../src/r7/windows/r7-application.js";
import { runSubprocess } from "../../src/config/async-subprocess.js";

interface IdleOptions { artifactRoot: string; debugPort: number }
export interface R7IdleDependencies {
  platform: NodeJS.Platform;
  processes: () => Promise<readonly unknown[]>;
  owner: (port: number) => Promise<unknown>;
  present: (file: string) => Promise<boolean>;
  now: () => number;
  delay: (ms: number) => Promise<void>;
}

async function present(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

function remainingTime(deadline: number, now: () => number): number {
  const remaining = deadline - now();
  if (remaining <= 0) throw new Error("R7_IDLE_DEADLINE: процессы, порт или application lock не освобождены");
  return remaining;
}

function boundedQuery(deadline: number, now: () => number) {
  return async (executable: string, args: string[]): Promise<{ stdout: string }> => {
    // Timeout завершает только созданный read-only pwsh/netstat query, не дерево Office/Р7.
    const result = await runSubprocess(executable, args, {
      timeoutMs: Math.max(1, Math.ceil(Math.min(1000, remainingTime(deadline, now)))),
      killGraceMs: 100,
      maxOutputBytes: 1024 * 1024
    });
    if (result.code !== 0 || result.signal || result.timedOut || result.aborted || result.truncated) {
      throw new Error("R7_IDLE_PROBE_FAILED");
    }
    return { stdout: result.stdout };
  };
}

async function occupiedOwner(discovery: WindowsTargetDiscovery, port: number): Promise<unknown> {
  try {
    return await discovery.owner(port);
  } catch (error) {
    // Известный PID блокирует следующий launch даже при неготовом CDP; HTTP здесь не нужен.
    if (error instanceof PortOwnerCdpNotReady) return error.owner;
    throw error;
  }
}

function dependencies(deadline: number, now: () => number, overrides: Partial<R7IdleDependencies>): R7IdleDependencies {
  const command = boundedQuery(deadline, now);
  const backend = new WindowsProcessBackend(command);
  const discovery = new WindowsTargetDiscovery(command, pid => backend.executableForPid(pid), async () => false);
  return {
    platform: process.platform,
    processes: () => backend.runningR7Processes(),
    owner: port => occupiedOwner(discovery, port),
    present, now,
    delay: ms => new Promise(resolve => setTimeout(resolve, ms)),
    ...overrides
  };
}

async function resourcesFree(options: IdleOptions, deps: R7IdleDependencies): Promise<boolean> {
  const lock = path.join(options.artifactRoot, ".r7-application-run.lock");
  const probes = [deps.processes(), deps.owner(options.debugPort), deps.present(lock), deps.present(lock + ".mutation")] as const;
  // После ошибки также дожидаемся каждого начатого read-only probe.
  const [processes, owner, applicationLock, mutationLock] = await Promise.all(probes).finally(async () => {
    await Promise.allSettled(probes);
  });
  return processes.length === 0 && !owner && !applicationLock && !mutationLock;
}

/** Проверяет preconditions следующего Windows R7 launch; ничего не закрывает. */
export async function waitForR7Idle(options: IdleOptions, timeoutMs = 10_000, overrides: Partial<R7IdleDependencies> = {}): Promise<void> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error("R7_IDLE_INVALID_DEADLINE");
  const now = overrides.now ?? (() => performance.now());
  const deadline = now() + timeoutMs;
  const deps = dependencies(deadline, now, overrides);
  if (deps.platform !== "win32") throw new Error("TOOL_UNSUPPORTED: R7 idle probe требует Windows");
  while (true) {
    remainingTime(deadline, deps.now);
    const free = await resourcesFree(options, deps);
    const remaining = remainingTime(deadline, deps.now);
    if (free) return;
    await deps.delay(Math.min(100, remaining));
  }
}
