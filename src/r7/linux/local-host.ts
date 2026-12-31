import { runSubprocess } from "../../config/async-subprocess.js";
import type { CommandResult, LinuxHost, Tunnel } from "./host-contract.js";

/**
 * Транспорт «раннер внутри Linux»: команды выполняются локально через bash.
 * Тот же интерфейс, что у SshLinuxHost, поэтому сценарии и драйвер не меняются.
 */
export class LocalLinuxHost implements LinuxHost {
  async exec(command: string, options: { timeoutMs?: number } = {}): Promise<CommandResult> {
    const result = await runSubprocess("bash", ["-lc", command], {
      timeoutMs: options.timeoutMs ?? 120_000,
      maxOutputBytes: 4 * 1024 * 1024
    });
    return { code: result.code ?? -1, stdout: result.stdout, stderr: result.stderr };
  }

  async copyTo(localPath: string, remotePath: string): Promise<void> {
    const result = await runSubprocess("cp", ["-f", localPath, remotePath], { timeoutMs: 60_000 });
    if (result.code !== 0) throw new Error(`CP_FAILED: ${result.stderr.trim() || result.code}`);
  }

  async copyFrom(remotePath: string, localPath: string): Promise<void> {
    const result = await runSubprocess("cp", ["-f", remotePath, localPath], { timeoutMs: 60_000 });
    if (result.code !== 0) throw new Error(`CP_FAILED: ${result.stderr.trim() || result.code}`);
  }

  /** Внутри одной среды туннель не нужен: порт доступен напрямую. */
  async openTunnel(remotePort: number): Promise<Tunnel> {
    return { localPort: remotePort, close: async () => undefined };
  }
}
