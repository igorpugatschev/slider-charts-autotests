import path from "node:path";

import type { CdpTarget } from "../cdp/cdp-targets.js";
import type { PortOwner, TargetDiscovery } from "../windows/r7-application.js";
import { parseSsListeners, type LinuxR7Config } from "./linux-host.js";
import type { LinuxHost } from "./host-contract.js";

const DOCUMENT_PARAM = /doctype=(presentation|spreadsheet)/;
const TITLE_PARAM = /title=([^&]+)/;

/** Владелец CDP-порта и document target в Linux; команды исполняются выбранным host transport. */
export class LinuxTargetDiscovery implements TargetDiscovery {
  constructor(
    private readonly host: LinuxHost,
    private readonly config: LinuxR7Config
  ) {}

  async owner(port: number): Promise<PortOwner | undefined> {
    const result = await this.host.exec(
      `ss -ltnpH 'sport = :${port}' 2>/dev/null || true`,
      { timeoutMs: 30_000 }
    );
    const listeners = parseSsListeners(result.stdout).filter(listener => listener.port === port);
    if (listeners.length === 0) return undefined;
    if (listeners.length > 1) {
      throw new Error(`CDP_OWNER_UNKNOWN: несколько владельцев порта ${port}`);
    }
    const listener = listeners[0]!;
    const executable = await this.host.exec(`readlink /proc/${listener.pid}/exe 2>/dev/null || true`);
    return { pid: listener.pid, executable: executable.stdout.trim() || listener.command };
  }

  async waitForPresentation(
    port: number,
    timeoutMs: number,
    expectedTitle?: string
  ): Promise<Pick<CdpTarget, "webSocketDebuggerUrl">> {
    const deadline = Date.now() + timeoutMs;
    let lastError = "нет ответа /json";
    while (Date.now() < deadline) {
      const result = await this.host.exec(
        `curl -fsS --max-time 3 http://127.0.0.1:${port}/json 2>/dev/null || true`,
        { timeoutMs: 15_000 }
      );
      const text = result.stdout.trim();
      if (text) {
        try {
          const targets = JSON.parse(text) as CdpTarget[];
          const match = selectDocumentTarget(targets, expectedTitle);
          if (match?.webSocketDebuggerUrl) return { webSocketDebuggerUrl: match.webSocketDebuggerUrl };
          lastError = `цель документа не найдена (${targets.length} целей)`;
        } catch (error) {
          lastError = `некорректный /json: ${String(error).slice(0, 120)}`;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error(`CDP_TARGET_NOT_READY: ${lastError}`);
  }
}

/** Цель презентации или таблицы по параметрам URL документа. */
export function selectDocumentTarget(
  targets: CdpTarget[],
  expectedTitle?: string
): CdpTarget | undefined {
  const pages = targets.filter(target => target.type === "page" && target.webSocketDebuggerUrl);
  const withDocument = pages.filter(target => DOCUMENT_PARAM.test(target.url));
  if (expectedTitle) {
    const expected = decodeURIComponent(path.posix.basename(expectedTitle));
    const exact = withDocument.filter(target => {
      const match = TITLE_PARAM.exec(target.url);
      return match ? decodeURIComponent(match[1]!) === expected : false;
    });
    return exact.length === 1 ? exact[0] : undefined;
  }
  return withDocument.length === 1 ? withDocument[0] : undefined;
}

