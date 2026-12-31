import fs from "node:fs";
import dns from "node:dns";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncBuiltinESMExports } from "node:module";

/** Среда отдельного framework child; исходный объект и значения не логируются. */
export function frameworkEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !/^SLIDER_|(?:CREDENTIAL|PASSWORD|PASSWD|TOKEN|SECRET|API_?KEY|PRIVATE_KEY|ACCESS_KEY|(?:^|_)AUTH(?:_|$))|(?:^|_)EMAIL$|^(?:NODE_OPTIONS|NODE_PATH|TEST_ENV|BASE_URL|UI_BASE_URL|DB_.*)$/i.test(key)));
}
export function isLoopbackHost(host: unknown): boolean {
  if (typeof host !== "string") return false;
  const value = host.toLowerCase().replace(/^\[|\]$/g, "");
  return value === "localhost" || value === "::1" || value.startsWith("127.") && net.isIP(value) === 4;
}
const denied = () => Object.assign(new Error("FRAMEWORK_ISOLATION: доступ запрещён"), { code: "FRAMEWORK_ISOLATION" });
/** Ограничение Node seams, не OS sandbox. Уже открытые fd и дочерние native процессы не контролируются. */
export function installFrameworkIsolation(root: string): () => void {
  const canonical = (value: string) => { const resolved = path.resolve(value); return process.platform === "win32" ? resolved.toLowerCase() : resolved; };
  const roots = [root, ...["slider-charts-core", "slider-charts-ms-office"].map(name => path.join(root, "..", name))];
  const blocked = new Set(roots.flatMap(dir => [".env", ".env.local"].map(name => canonical(path.join(dir, name)))));
  function guardFile(value: unknown) {
    const name = value instanceof URL ? fileURLToPath(value) : Buffer.isBuffer(value) ? value.toString() : value;
    if (typeof name === "string" && blocked.has(canonical(name))) throw denied();
  }
  const restore: (() => void)[] = [];
  function wrap(object: object, key: string, guard: (args: unknown[]) => void) {
    const record = object as Record<string, (...args: unknown[]) => unknown>;
    const original = record[key]!;
    record[key] = function (this: unknown, ...args: unknown[]) { guard(args); return Reflect.apply(original, this, args); };
    restore.push(() => { record[key] = original; });
  }
  for (const name of ["readFile", "readFileSync", "open", "openSync", "createReadStream"]) wrap(fs, name, args => guardFile(args[0]));
  for (const name of ["readFile", "open"]) wrap(fs.promises, name, args => guardFile(args[0]));
  wrap(net.Socket.prototype, "connect", args => {
    // Node normaliseArgs передаёт [options, callback] во внутренний connect.
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (first && typeof first === "object") {
      const options = first as { path?: string; host?: string };
      if (typeof options.path === "string" && options.path.length > 0) return; // Unix socket / Windows named pipe.
      if (options.host === undefined || isLoopbackHost(options.host)) return;
    } else if (typeof first === "string" && !/^\d+$/.test(first)) return; // IPC path overload.
    else if (args[1] === undefined || typeof args[1] === "function" || isLoopbackHost(args[1])) return;
    throw denied();
  });
  for (const api of [dns, dns.promises]) wrap(api, "lookup", args => { if (!isLoopbackHost(args[0])) throw denied(); });
  syncBuiltinESMExports();
  let active = true;
  return () => { if (!active) return; active = false; for (const undo of restore.reverse()) undo(); syncBuiltinESMExports(); };
}

