import type { R7Options } from "../../../../src/config/r7-options.js";
import type {
LaunchedProcess,
ProcessBackend
} from "../../../../src/r7/windows/process-backend.js";
import {
type CdpConnector,
type TargetDiscovery
} from "../../../../src/r7/windows/r7-application.js";

export const options: R7Options = {
  enabled: true,
  executablePath: "C:\\Program Files\\R7-Office\\DesktopEditors.exe",
  debugPort: 8080,
  artifactRoot: "artifacts",
  startupTimeoutMs: 100
};

export class RecordingProcessBackend implements ProcessBackend {
  lastArgs: string[] = [];
  launches: string[][] = [];
  killedPids: number[] = [];
  failTerminate = false;
  running: { pid: number; executable?: string }[] = [];
  parents = new Map<number, number>();

  async exists(): Promise<boolean> {
    return true;
  }

  async launch(_executable: string, args: string[]): Promise<LaunchedProcess> {
    this.lastArgs = args;
    this.launches.push(args);
    return { pid: 41 + this.launches.length };
  }

  async executableForPid(): Promise<string | undefined> {
    return undefined;
  }

  async parentPidForPid(pid: number): Promise<number | undefined> {
    return this.parents.get(pid);
  }

  async terminate(pid: number): Promise<void> {
    if (this.failTerminate) {
      throw new Error(`terminate failed: ${pid}`);
    }
    this.killedPids.push(pid);
  }

  async runningR7Processes(): Promise<{ pid: number; executable?: string }[]> {
    return this.running;
  }
}

export class RecordingTargetDiscovery implements TargetDiscovery {
  ownerExecutable?: string;
  ownerAfterLaunch?: { pid: number; executable: string };
  ownerCalls = 0;

  async owner(): Promise<{ pid: number; executable: string } | undefined> {
    this.ownerCalls += 1;
    if (this.ownerCalls > 1) {
      return this.ownerAfterLaunch ?? {
        pid: 84,
        executable: "C:\\R7\\editors.exe"
      };
    }
    return this.ownerExecutable
      ? { pid: 7, executable: this.ownerExecutable }
      : undefined;
  }

  async waitForPresentation(): Promise<{ webSocketDebuggerUrl: string }> {
    return { webSocketDebuggerUrl: "ws://127.0.0.1:8080/devtools/page/1" };
  }
}

export const connector: CdpConnector = async () => ({
  evaluate: async <T>() => "complete" as T,
  dispatchMouseMove: async () => undefined,
  dispatchMouseDown: async () => undefined,
  dispatchMouseUp: async () => undefined,
  dispatchMouseClick: async () => undefined,
  dispatchMouseContextClick: async () => undefined,
  insertText: async () => undefined,
  close: async () => undefined
});
