/** Узкий асинхронный транспорт к техническим Python helpers. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { macGui } from "../macos/gui-resource.js";
export interface OfficeHelperResponse { ok: boolean; result?: unknown; error?: string }

/** Promise завершается только после close: timeout не отдаёт GUI следующему до выхода helper. */
export async function runJsonHelper(executable: string, args: string[], request: Record<string, unknown>,
  limits = { timeoutMs: 15_000, outputBytes: 2_000_000 }): Promise<OfficeHelperResponse> {
  const input = JSON.stringify(request); // Ошибка сериализации — до spawn.
  return await new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ["pipe", "pipe", "pipe"], shell: false });
    let output = "", bytes = 0, failure: Error | undefined;
    const abort = (error: Error) => {
      if (failure) return;
      failure = error;
      child.kill("SIGKILL");
    };
    const timeout = setTimeout(() => abort(new Error("PYTHON_HELPER_TIMEOUT")), limits.timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > limits.outputBytes) abort(new Error("PYTHON_HELPER_OUTPUT_LIMIT"));
      else output += chunk;
    });
    child.stderr.resume(); // Не публикуем локальные данные stderr.
    child.once("error", error => { failure ??= error; });
    child.once("close", code => {
      clearTimeout(timeout);
      if (failure) { reject(failure); return; }
      if (code !== 0) { reject(new Error(`PYTHON_HELPER_EXIT:${code}`)); return; }
      try {
        const value: unknown = JSON.parse(output);
        if (!value || typeof value !== "object" || Array.isArray(value) || typeof (value as OfficeHelperResponse).ok !== "boolean") throw new Error("PYTHON_HELPER_PROTOCOL");
        resolve(value as OfficeHelperResponse);
      } catch (error) { reject(error); }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
export async function officePythonHelper(request: Record<string, unknown>): Promise<OfficeHelperResponse> {
  request = JSON.parse(JSON.stringify(request)) as Record<string, unknown>;
  const helper = fileURLToPath(new URL("../../scripts/macos/office/helper.py", import.meta.url));
  const action = () => runJsonHelper(process.env.SLIDER_PYTHON ?? "python3", ["-B", helper], request);
  // Native-действия делят общую GUI lane; opt-in и owner проверяет helper до изменения окна.
  const native = (request.action === "validate-owner" || String(request.action).startsWith("native-")) && ["Excel", "PowerPoint"].includes(String(request.host)) &&
    Number.isSafeInteger(request.pid) && Number(request.pid) > 0;
  // Отрицательные preflight-запросы проверяет Python до frameworks; GUI им не нужен.
  const keyboard = new Set(["native-select-cell", "native-focus-value", "native-select-value", "native-key", "native-type", "native-preview-click", "native-addin-control"]);
  const rejectedPreflight = String(request.action).startsWith("native-") &&
    (request.allowNative !== true || (keyboard.has(String(request.action)) && request.globalInput !== true));
  return native && !rejectedPreflight ? await macGui.operation("office-native-helper", action) : await action();
}

/** Одна GUI lease на чтение, проверку и Cancel; вложенные операции не создаются. */
export async function withOfficeHelperSession<T>(action: (call: (request: Record<string, unknown>) => Promise<OfficeHelperResponse>) => Promise<T>): Promise<T> {
  const helper = fileURLToPath(new URL("../../scripts/macos/office/helper.py", import.meta.url));
  return await macGui.operation("office-known-dialog", async () => await action(async request =>
    await runJsonHelper(process.env.SLIDER_PYTHON ?? "python3", ["-B", helper], request)));
}
