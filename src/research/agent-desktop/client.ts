/**
 * Типизированный вызов CLI agent-desktop.
 * Обёртка не содержит модели и не принимает решений: observe → act → verify остаётся за сценарием.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AdEnvelope } from "./envelope.js";
import { AdProtocolError, parseEnvelope, requireOk } from "./envelope.js";
import type { EvidenceRun } from "./evidence.js";

const execFileAsync = promisify(execFile);

export interface AgentDesktopClientOptions {
  binPath?: string;
  evidence?: EvidenceRun;
  defaultTimeoutMs?: number;
  maxBufferBytes?: number;
}

export interface RunOptions {
  timeoutMs?: number;
}

export interface AdSnapshotData {
  app: string;
  complete: boolean;
  ref_count: number;
  snapshot_id: string;
  tree: { role?: string; children?: unknown[]; [key: string]: unknown };
  [key: string]: unknown;
}

export interface AdVersionData {
  os: string;
  target: string;
  version: string;
}

export interface AdPermissionState {
  state?: string;
  [key: string]: unknown;
}

export interface AdPermissionsData {
  accessibility?: AdPermissionState;
  screen_recording?: AdPermissionState;
  automation?: AdPermissionState;
  [key: string]: unknown;
}

export class AgentDesktopUnavailableError extends Error {
  constructor(binPath: string, detail: string) {
    super(`AGENT_DESKTOP_UNAVAILABLE: ${binPath} — ${detail}`);
    this.name = "AgentDesktopUnavailableError";
  }
}

export class AgentDesktopClient {
  readonly binPath: string;
  private readonly evidence: EvidenceRun | undefined;
  private readonly defaultTimeoutMs: number;
  private readonly maxBufferBytes: number;

  constructor(options: AgentDesktopClientOptions = {}) {
    this.binPath = options.binPath ?? process.env.AGENT_DESKTOP_BIN ?? "agent-desktop";
    this.evidence = options.evidence;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 120_000;
    this.maxBufferBytes = options.maxBufferBytes ?? 64 * 1024 * 1024;
  }

  /** Один вызов CLI. Ошибка процесса не превращается в «пустой результат». */
  async run(argv: string[], options: RunOptions = {}): Promise<AdEnvelope> {
    const startedAt = Date.now();
    let stdout: string;
    let stderr: string;
    let exitCode = 0;
    try {
      const result = await execFileAsync(this.binPath, argv, {
        timeout: options.timeoutMs ?? this.defaultTimeoutMs,
        maxBuffer: this.maxBufferBytes,
        encoding: "utf8",
        env: process.env
      });
      stdout = result.stdout;
      stderr = result.stderr;
    } catch (error) {
      const failure = error as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      if (typeof failure.code === "string") {
        throw new AgentDesktopUnavailableError(this.binPath, failure.message ?? failure.code);
      }
      stdout = failure.stdout ?? "";
      stderr = failure.stderr ?? "";
      exitCode = typeof failure.code === "number" ? failure.code : 1;
    }
    const durationMs = Date.now() - startedAt;
    let envelope: AdEnvelope;
    try {
      envelope = parseEnvelope(stdout);
    } catch (error) {
      if (this.evidence) {
        await this.evidence.recordCommand({
          ts: new Date().toISOString(),
          argv,
          ok: false,
          code: "ENVELOPE_INVALID",
          durationMs,
          stdoutBytes: Buffer.byteLength(stdout, "utf8")
        });
      }
      if (error instanceof AdProtocolError) throw error;
      throw new AdProtocolError("UNKNOWN", String(error));
    }
    if (this.evidence) {
      await this.evidence.recordCommand({
        ts: new Date().toISOString(),
        argv,
        ok: envelope.ok,
        code: envelope.ok ? null : envelope.error.code ?? "UNKNOWN",
        durationMs,
        stdoutBytes: Buffer.byteLength(stdout, "utf8")
      });
    }
    if (exitCode !== 0 && envelope.ok) {
      throw new AdProtocolError("EXIT_MISMATCH", `exit ${exitCode} при ok:true; stderr=${stderr.slice(0, 200)}`);
    }
    return envelope;
  }

  async runOk<T = unknown>(argv: string[], options: RunOptions = {}): Promise<T> {
    const envelope = await this.run(argv, options);
    return requireOk(envelope as AdEnvelope<T>);
  }

  version(): Promise<AdVersionData> {
    return this.runOk<AdVersionData>(["version"]);
  }

  permissions(): Promise<AdPermissionsData> {
    return this.runOk<AdPermissionsData>(["permissions"]);
  }

  listWindows(): Promise<unknown> {
    return this.runOk(["list-windows"]);
  }

  /** Skeleton-снимок: обязательный первый шаг для больших CEF-деревьев. */
  snapshotSkeleton(app: string, extra: string[] = []): Promise<AdSnapshotData> {
    const argv = ["snapshot", "--app", app, "--skeleton", "--compact", ...extra];
    return this.runOk<AdSnapshotData>(argv);
  }

  /** Точечный обход: продолжение дерева от известного ref. */
  snapshotRoot(ref: string, maxDepth: number): Promise<AdSnapshotData> {
    const argv = ["snapshot", "--root", ref, "--max-depth", String(maxDepth), "--compact"];
    return this.runOk<AdSnapshotData>(argv);
  }

  find(query: string[], app?: string): Promise<unknown> {
    const argv = ["find", ...(app ? ["--app", app] : []), ...query];
    return this.runOk(argv);
  }

  click(ref: string): Promise<unknown> {
    return this.runOk(["click", ref]);
  }

  focusWindow(app: string): Promise<unknown> {
    return this.runOk(["focus-window", "--app", app]);
  }

  press(keys: string): Promise<unknown> {
    return this.runOk(["press", keys]);
  }

  screenshot(app: string, path: string): Promise<unknown> {
    return this.runOk(["screenshot", "--app", app, path]);
  }

  closeApp(app: string): Promise<unknown> {
    return this.runOk(["close-app", app]);
  }
}
