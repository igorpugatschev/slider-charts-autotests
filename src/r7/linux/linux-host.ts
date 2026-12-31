import path from "node:path";
import { homedir, tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

/** Параметры доступа к Linux-хосту (VM или WSL). */
export interface LinuxR7Config {
  host: string;
  port: number;
  user: string;
  keyPath: string;
  display: string;
  executable: string;
}

export interface SsListener {
  pid: number;
  address: string;
  port: number;
  command: string;
}

/**
 * Конфигурация Linux-хоста. Значения по умолчанию рассчитаны на VM с
 * пробросом 2201 → 22; ключ по умолчанию находится в домашнем каталоге пользователя.
 */
export function resolveLinuxR7Config(input: {
  env: Record<string, string | undefined>;
  repoRoot?: string;
}): LinuxR7Config {
  const env = input.env;
  const keyPath =
    env.SLIDER_R7_LINUX_KEY ??
    path.join(homedir(), ".ssh", "id_ed25519");
  const port = Number(env.SLIDER_R7_LINUX_PORT ?? "2201");
  return {
    host: env.SLIDER_R7_LINUX_HOST ?? "127.0.0.1",
    port: Number.isSafeInteger(port) && port > 0 && port < 65536 ? port : 2201,
    user: env.SLIDER_R7_LINUX_USER ?? "slider",
    keyPath,
    display: env.SLIDER_R7_LINUX_DISPLAY ?? ":99",
    executable: env.SLIDER_R7_LINUX_EXECUTABLE ?? "/usr/bin/r7-office-desktopeditors"
  };
}

const SSH_OPTIONS = [
  "-o", "StrictHostKeyChecking=no",
  "-o", "UserKnownHostsFile=/dev/null",
  "-o", "ConnectTimeout=15",
  "-o", "LogLevel=ERROR",
  "-o", "BatchMode=yes"
];

export function buildSshArgs(config: LinuxR7Config, command: string): string[] {
  return [
    "-i", config.keyPath,
    "-p", String(config.port),
    ...SSH_OPTIONS,
    `${config.user}@${config.host}`,
    command
  ];
}

export function buildScpArgs(config: LinuxR7Config, source: string, target: string): string[] {
  return [
    "-i", config.keyPath,
    "-P", String(config.port),
    "-o", "StrictHostKeyChecking=no",
    "-o", "UserKnownHostsFile=/dev/null",
    "-o", "LogLevel=ERROR",
    source,
    target.includes(":") ? target : `${config.user}@${config.host}:${target}`
  ];
}

/** Копирование из гостя: удалённый путь идёт источником. */
export function buildScpFromArgs(config: LinuxR7Config, remoteSource: string, localTarget: string): string[] {
  return [
    "-i", config.keyPath,
    "-P", String(config.port),
    "-o", "StrictHostKeyChecking=no",
    "-o", "UserKnownHostsFile=/dev/null",
    "-o", "LogLevel=ERROR",
    remoteSource.includes(":") ? remoteSource : `${config.user}@${config.host}:${remoteSource}`,
    localTarget
  ];
}

/** Запуск редактора в фоне под Xvfb-дисплеем; PID печатается в stdout. */
export function buildLaunchCommand(
  executable: string,
  args: readonly string[],
  display: string
): string {
  const log = `/tmp/r7-linux-${Date.now()}.log`;
  return `DISPLAY=${display} nohup ${[executable, ...args].join(" ")} >${log} 2>&1 & echo $!`;
}

const ADDRESS_PORT = /^(\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-fA-F:]+\]):(\d+)$/;
const LISTENER_PID = /users:\(\("([^"]+)",pid=(\d+),fd=\d+\)\)/;

/** Разбор `ss -ltnp`: только явные адреса с портом и владельцем. */
export function parseSsListeners(output: string): SsListener[] {
  const listeners: SsListener[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!/^LISTEN/.test(line.trim())) continue;
    const tokens = line.trim().split(/\s+/);
    const addressToken = tokens[3];
    if (!addressToken) continue;
    const match = ADDRESS_PORT.exec(addressToken);
    if (!match) continue;
    const owner = LISTENER_PID.exec(line);
    if (!owner) continue;
    listeners.push({
      pid: Number(owner[2]),
      address: addressToken,
      port: Number(match[2]),
      command: owner[1]!
    });
  }
  return listeners;
}

/** Разбор `ps -eo pid=,args=`: процессы, запущенные точным исполняемым файлом. */
export function parsePsProcesses(output: string, executable: string): number[] {
  const pids: number[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (!match) continue;
    const command = match[2]!.trim();
    if (command === executable || command.startsWith(`${executable} `)) {
      pids.push(Number(match[1]));
    }
  }
  return pids;
}

/** CDP-адрес гостя недоступен с хоста напрямую: порт переписывается на туннель. */
export function mapCdpUrl(webSocketUrl: string, localPort: number): string {
  const url = new URL(webSocketUrl);
  if (url.protocol !== "ws:" || url.hostname !== "127.0.0.1") {
    throw new Error(`CDP_ENDPOINT_UNKNOWN: ${webSocketUrl}`);
  }
  url.port = String(localPort);
  return url.toString();
}

/** Изолированный Linux-прогон не требует каталога и пользователя автора. */
export function resolveLinuxRunOptions(env: Record<string,string|undefined>, repoRoot: string) {
  const debugPort=Number(env.SLIDER_R7_LINUX_DEBUG_PORT??"8080");
  const limit=Number(env.SLIDER_LINUX_CHART_LIMIT??"0");
  if(!Number.isSafeInteger(debugPort)||debugPort<1||debugPort>65535)throw new Error("LINUX_DEBUG_PORT_INVALID");
  if(!Number.isSafeInteger(limit)||limit<0)throw new Error("LINUX_CHART_LIMIT_INVALID");
  const workspace=path.resolve(env.SLIDER_LINUX_WORKSPACE??path.join(repoRoot,"artifacts","r7-linux"));
  const explicitLockRoot=env.SLIDER_R7_ARTIFACT_ROOT;
  const sharedRoot=/^(?:[a-z]:[\\/]|\/mnt\/[a-z](?:\/|$)|[\\/]{2})/i;
  if(explicitLockRoot!==undefined&&(sharedRoot.test(explicitLockRoot)||sharedRoot.test(path.posix.normalize(explicitLockRoot))))throw new Error("LINUX_LOCK_ROOT_SHARED_WITH_WINDOWS");
  if(explicitLockRoot!==undefined&&!path.posix.isAbsolute(explicitLockRoot))throw new Error("LINUX_LOCK_ROOT_ABSOLUTE_REQUIRED");
  const artifactRoot=path.resolve(explicitLockRoot??path.join(tmpdir(),"slider-diagram-linux","application"));
  const runId=randomUUID();
  return {debugPort,limit,workspace,artifactRoot,runId,runDir:path.join(workspace,runId)};
}
