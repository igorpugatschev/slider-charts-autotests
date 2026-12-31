import type {
  LaunchedProcess,
  ProcessBackend,
  RunningProcess
} from "../windows/process-backend.js";
import { buildLaunchCommand, parsePsProcesses, type LinuxR7Config } from "./linux-host.js";
import type { LinuxHost } from "./host-contract.js";

/** Процессы Linux через выбранный транспорт; GUI принадлежит только своему PID. */
export class LinuxProcessBackend implements ProcessBackend {
  constructor(
    private readonly host: LinuxHost,
    private readonly config: LinuxR7Config,
    private readonly clock = { now: () => Date.now(), sleep: async (milliseconds: number): Promise<void> => { await new Promise(resolve => setTimeout(resolve, milliseconds)); } }
  ) {}

  async exists(guestPath: string): Promise<boolean> {
    const result = await this.host.exec(`test -f ${quote(guestPath)} && echo yes || echo no`);
    return result.stdout.trim() === "yes";
  }

  async launch(executable: string, args: string[]): Promise<LaunchedProcess> {
    const command = buildLaunchCommand(
      quote(executable),
      args.map(quote),
      this.config.display
    );
    const result = await this.host.exec(command, { timeoutMs: 60_000 });
    const pid = Number(result.stdout.trim().split(/\r?\n/).pop());
    if (result.code !== 0 || !Number.isSafeInteger(pid) || pid <= 0) {
      throw new Error(`R7_LAUNCH_FAILED: ${result.stdout.trim()} ${result.stderr.trim()}`);
    }
    return { pid };
  }

  async runningR7Processes(): Promise<RunningProcess[]> {
    const result = await this.host.exec("ps -eo pid=,args=", { timeoutMs: 30_000 });
    if(result.code!==0)throw new Error("LINUX_PROCESS_DISCOVERY_FAILED");
    const configured=new Set(parsePsProcesses(result.stdout,this.config.executable));
    return result.stdout.split(/\r?\n/).flatMap(line=>{
      const match=/^\s*(\d+)\s+(\S+)/.exec(line);
      if(!match)return [];
      const pid=Number(match[1]), executable=match[2]!;
      const canonical=/\/r7-office\/.*\/(?:DesktopEditors|editors)$/.test(executable);
      return configured.has(pid)||canonical?[{pid,executable:configured.has(pid)?this.config.executable:executable}]:[];
    });
  }

  async executableForPid(pid: number): Promise<string | undefined> {
    const result = await this.host.exec(`readlink /proc/${pid}/exe 2>/dev/null || true`);
    const value = result.stdout.trim();
    return value || undefined;
  }

  async parentPidForPid(pid: number): Promise<number | undefined> {
    const result = await this.host.exec(`ps -o ppid= -p ${pid} 2>/dev/null || true`);
    const value = result.stdout.trim();
    if (!/^\d+$/.test(value)) return undefined;
    const parent = Number(value);
    return Number.isSafeInteger(parent) && parent > 0 ? parent : undefined;
  }

  /** /proc start ticks входят в identity и выявляют повторное использование PID. */
  async identityForPid(pid: number): Promise<string | undefined> {
    if(!Number.isSafeInteger(pid)||pid<=0)throw new Error("LINUX_PID_INVALID");
    const result=await this.host.exec(`readlink /proc/${pid}/exe 2>/dev/null; cat /proc/${pid}/stat 2>/dev/null || true`);
    return parseLinuxProcessIdentity(result.stdout);
  }

  async terminate(pid: number, expectedIdentity?: string): Promise<void> {
    const identity=expectedIdentity??await this.identityForPid(pid);
    if(!identity){
      if(await this.executableForPid(pid))throw new Error("LINUX_PROCESS_IDENTITY_UNKNOWN");
      return;
    }
    const alive=async()=>{
      const current=await this.identityForPid(pid);
      if(!current){
        if(await this.executableForPid(pid))throw new Error("LINUX_PROCESS_IDENTITY_UNKNOWN");
        return false;
      }
      if(current!==identity)throw new Error("LINUX_PROCESS_IDENTITY_CHANGED");
      return true;
    };
    const signal=async(value:"TERM"|"KILL")=>{
      if(await alive())await this.host.exec(`kill -${value} ${pid} 2>/dev/null || true`,{timeoutMs:20_000});
    };
    await signal("TERM");
    const deadline=this.clock.now()+10_000;
    while(this.clock.now()<deadline){
      if(!await alive())return;
      await this.clock.sleep(200);
    }
    // Повторный ownership check обязателен и перед эскалацией; чужой PID не сигналим.
    await signal("KILL");
    const hardDeadline=this.clock.now()+10_000;
    while(this.clock.now()<hardDeadline){
      if(!await alive())return;
      await this.clock.sleep(200);
    }
    throw new Error(`R7_PROCESS_DID_NOT_EXIT: ${pid}`);
  }
}

/** Минимальное экранирование literal аргументов shell в Linux. */
export function quote(value: string): string {
  if (/^[A-Za-z0-9_./:=@-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}


/** В stat имя процесса в скобках может содержать пробелы и закрывающую скобку. */
export function parseLinuxProcessIdentity(output: string): string | undefined {
  const [executable, stat]=output.trim().split(/\r?\n/);
  if(!executable?.startsWith("/")||!stat)return undefined;
  const match=/^(\d+) \((.*)\) (.*)$/.exec(stat);
  const startTicks=match?.[3]?.trim().split(/\s+/)[19];
  return startTicks&&/^\d+$/.test(startTicks)?JSON.stringify([executable,startTicks]):undefined;
}
