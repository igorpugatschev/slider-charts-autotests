import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";

export type ProcessOutput = { stream: "stdout" | "stderr"; text: string };
export interface SubprocessOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  maxOutputBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  killGraceMs?: number;
  onOutput?: (output: ProcessOutput) => void;
}
export interface SubprocessResult {
  code: number | null; signal: NodeJS.Signals | null; pid: number | undefined;
  stdout: string; stderr: string; log: string; truncated: boolean;
  timedOut: boolean; aborted: boolean;
}
/** Только собственный прямой child; дерево процессов/GUI leases контролирует caller. */
export async function runSubprocess(command: string, args: readonly string[], options: SubprocessOptions = {}): Promise<SubprocessResult> {
  const limit = options.maxOutputBytes ?? 1024 * 1024;
  const grace = options.killGraceMs ?? 1000;
  if (!Number.isSafeInteger(limit) || limit < 0 || !Number.isSafeInteger(grace) || grace < 0 ||
      (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0))) {
    throw new Error("SUBPROCESS_INVALID_LIMIT");
  }
  if (options.signal?.aborted) throw new Error("SUBPROCESS_ABORTED_BEFORE_START");
  return await new Promise((resolve, reject) => {
    const child = spawn(command, [...args], { cwd: options.cwd, env: options.env ? { ...options.env } : undefined,
      windowsHide: true, shell: false, stdio: ["ignore", "pipe", "pipe"] });
    let bytes = 0, log = "", stdout = "", stderr = "", truncated = false;
    let timedOut = false, aborted = false, failure: unknown;
    let timer: ReturnType<typeof setTimeout> | undefined, escalation: ReturnType<typeof setTimeout> | undefined;
    const decoders = { stdout: new StringDecoder("utf8"), stderr: new StringDecoder("utf8") };
    const stop = () => {
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
      child.kill("SIGTERM");
      escalation ??= setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); }, grace);
    };
    const emit = (stream: "stdout" | "stderr", text: string) => {
      if (!text) return;
      log += text;
      if (stream === "stdout") stdout += text; else stderr += text;
      try { options.onOutput?.({ stream, text }); }
      catch (error) { failure ??= error; stop(); }
    };
    const append = (stream: "stdout" | "stderr", data: Buffer) => {
      const allowed = Math.min(data.length, Math.max(0, limit - bytes));
      if (allowed < data.length) truncated = true;
      bytes += allowed;
      emit(stream, decoders[stream].write(data.subarray(0, allowed)));
    };
    child.stdout.on("data", (data: Buffer) => append("stdout", data));
    child.stderr.on("data", (data: Buffer) => append("stderr", data));
    const abort = () => { aborted = true; stop(); };
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) abort();
    if (options.timeoutMs !== undefined) timer = setTimeout(() => { timedOut = true; stop(); }, options.timeoutMs);
    child.once("error", error => { failure ??= error; });
    child.once("close", (code, signal) => {
      clearTimeout(timer); clearTimeout(escalation);
      options.signal?.removeEventListener("abort", abort);
      if (!truncated) { emit("stdout", decoders.stdout.end()); emit("stderr", decoders.stderr.end()); }
      if (failure !== undefined) reject(failure);
      else resolve({ code, signal, pid: child.pid, stdout, stderr, log, truncated, timedOut, aborted });
    });
  });
}
