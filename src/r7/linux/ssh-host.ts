import { spawn } from "node:child_process";

import { runSubprocess } from "../../config/async-subprocess.js";
import type { CommandResult, LinuxHost, Tunnel } from "./host-contract.js";
import { buildScpArgs, buildScpFromArgs, buildSshArgs, type LinuxR7Config } from "./linux-host.js";

export type { CommandResult, Tunnel } from "./host-contract.js";

/**
 * Доступ к Linux-хосту по SSH. Все операции асинхронные: раннер остаётся
 * на хосте, продукт живёт в госте, а CDP-трафик идёт через SSH-туннель.
 */
export class SshLinuxHost implements LinuxHost {
  constructor(private readonly config: LinuxR7Config) {}

  async exec(command: string, options: { timeoutMs?: number } = {}): Promise<CommandResult> {
    const result = await runSubprocess("ssh", buildSshArgs(this.config, command), {
      timeoutMs: options.timeoutMs ?? 120_000,
      maxOutputBytes: 4 * 1024 * 1024
    });
    return {
      code: result.code ?? -1,
      stdout: result.stdout,
      stderr: result.stderr
    };
  }

  async copyTo(localPath: string, remotePath: string): Promise<void> {
    const result = await runSubprocess("scp", buildScpArgs(this.config, localPath, remotePath), {
      timeoutMs: 300_000,
      maxOutputBytes: 256 * 1024
    });
    if (result.code !== 0) {
      throw new Error(`SCP_TO_FAILED: ${result.stderr.trim() || result.code}`);
    }
  }

  async copyFrom(remotePath: string, localPath: string): Promise<void> {
    const result = await runSubprocess("scp", buildScpFromArgs(this.config, remotePath, localPath), {
      timeoutMs: 300_000,
      maxOutputBytes: 256 * 1024
    });
    if (result.code !== 0) {
      throw new Error(`SCP_FROM_FAILED: ${result.stderr.trim() || result.code}`);
    }
  }

  /** Локальный порт туннеля к loopback-порту гостя. */
  async openTunnel(remotePort: number, localPort: number): Promise<Tunnel> {
    const args = [
      ...buildSshArgs(this.config, "").slice(0, -1),
      "-N",
      "-L",
      `${localPort}:127.0.0.1:${remotePort}`,
      `${this.config.user}@${this.config.host}`
    ];
    const child = spawn("ssh", args, { stdio: "ignore", windowsHide: true });
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    await new Promise(resolve => setTimeout(resolve, 700));
    if (child.exitCode !== null) {
      throw new Error("SSH_TUNNEL_FAILED");
    }
    return {
      localPort,
      close: async () => {
        if (child.exitCode === null) child.kill();
      }
    };
  }
}
