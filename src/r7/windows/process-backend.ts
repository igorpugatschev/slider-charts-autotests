import { execFile, spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface LaunchedProcess {
  pid: number;
}

export interface RunningProcess {
  pid: number;
  executable?: string;
}

export interface ProcessBackend {
  exists(path: string): Promise<boolean>;
  launch(executable: string, args: string[]): Promise<LaunchedProcess>;
  runningR7Processes(): Promise<RunningProcess[]>;
  executableForPid(pid: number): Promise<string | undefined>;
  parentPidForPid(pid: number): Promise<number | undefined>;
  terminate(pid: number): Promise<void>;
}

export class WindowsProcessBackend implements ProcessBackend {
  constructor(private readonly command: (executable: string, args: string[]) => Promise<{ stdout: string }> = async (executable, args) => execFileAsync(executable, args)) {}

  async exists(path: string): Promise<boolean> {
    try {
      await access(path);
      return true;
    } catch {
      return false;
    }
  }

  async launch(executable: string, args: string[]): Promise<LaunchedProcess> {
    const child = spawn(executable, args, {
      cwd: dirname(executable),
      detached: false,
      stdio: "ignore",
      windowsHide: false
    });
    if (child.pid === undefined) {
      throw new Error("Р‑7 не вернул PID после запуска");
    }
    child.unref();
    return { pid: child.pid };
  }

  async executableForPid(pid: number): Promise<string | undefined> {
    assertPid(pid);
    try {
      const { stdout } = await this.command("pwsh", [
        "-NoProfile",
        "-Command",
        `(Get-Process -Id ${pid} -ErrorAction Stop).Path`
      ]);
      return stdout.trim() || undefined;
    } catch {
      return undefined;
    }
  }

  /** Родитель процесса по CIM; undefined, если процесс не найден или ответ не однозначен. */
  async parentPidForPid(pid: number): Promise<number | undefined> {
    assertPid(pid);
    try {
      const { stdout } = await this.command("pwsh", [
        "-NoProfile",
        "-Command",
        `$p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction Stop; if($p -and $p.ParentProcessId -gt 0){$p.ParentProcessId}`
      ]);
      const value = stdout.trim();
      if (!/^\d+$/.test(value)) return undefined;
      const parent = Number(value);
      return Number.isSafeInteger(parent) && parent > 0 ? parent : undefined;
    } catch {
      return undefined;
    }
  }

  async terminate(pid: number): Promise<void> {
    assertPid(pid);
    try {
      await this.command("taskkill.exe", ["/PID", String(pid), "/T", "/F"]);
    } catch (error) {
      const deadline = Date.now() + 1_000;
      while (Date.now() < deadline) {
        if (!await this.executableForPid(pid)) {
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      if (!await this.executableForPid(pid)) return;
      throw error;
    }
  }

  async runningR7Processes(): Promise<RunningProcess[]> {
    const command =
      "@(Get-Process -Name editors,DesktopEditors -ErrorAction SilentlyContinue | " +
      "ForEach-Object { [PSCustomObject]@{ pid = $_.Id; executable = $_.Path } }) " +
      "| ConvertTo-Json -Compress";
    const { stdout } = await this.command("pwsh", [
      "-NoProfile", "-Command", command
    ]);
    const parsed = JSON.parse(stdout.trim() || "[]") as RunningProcess[];
    return Array.isArray(parsed) ? parsed : [parsed];
  }
}

function assertPid(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`Некорректный PID: ${pid}`);
  }
}
