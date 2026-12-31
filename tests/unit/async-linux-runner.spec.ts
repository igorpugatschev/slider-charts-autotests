import { homedir, tmpdir } from "node:os";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { resolveLinuxR7Config, resolveLinuxRunOptions } from "../../src/r7/linux/linux-host.js";
import { LinuxProcessBackend, parseLinuxProcessIdentity } from "../../src/r7/linux/process-backend.js";
import { withLinuxRunSessions, type LinuxSessionDependencies, type LinuxSessionAction } from "../../src/r7/linux/owned-session.js";
import { linuxJobReceipt } from "../../src/r7/linux/run-receipt.js";
import { buildStartDisplayCommand, buildScreenCaptureCommand } from "../../src/r7/linux/display.js";
import { holdR7ApplicationRunLock } from "../../src/r7/license-run-lock.js";
import { selectDocumentTarget } from "../../src/r7/linux/target-discovery.js";
import { cleanupQualificationDisplay, startOwnedQualificationDisplay, type DisplayProcess } from "../../scripts/qualify-r7-linux-host.js";
import { PassThrough } from "node:stream";
import { ChildProcess, type spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { downloadGitDebs, parseAptGitMetadata } from "../../scripts/linux/download-git-dependencies.js";

function fixture() {
  const calls: string[] = [];
  let alive = false, identity = "owned-exe:start-1";
  const connection = { close: async () => { calls.push("close"); } };
  const deps: LinuxSessionDependencies<typeof connection> = {
    executable: "/opt/r7/DesktopEditors", debugPort: 8080, artifactRoot:path.resolve("artifacts"),
    backend: {
      runningR7Processes: async () => [],
      launch: async () => { alive = true; calls.push("launch"); return { pid: 42 }; },
      identityForPid: async () => alive ? identity : undefined,
      terminate: async pid => { expect(pid).toBe(42); calls.push("terminate"); alive = false; }
    },
    owner: async () => alive ? { pid: 42 } : undefined,
    connect: async () => { calls.push("connect"); return connection; }
  };
  const lease = { release: async () => { calls.push("release"); }, quarantine: async () => { calls.push("quarantine"); } };
  return { deps, calls, connection, acquire: async () => lease, hold:async()=>async()=>{}, changeIdentity: () => { identity = "foreign-exe:start-2"; } };
}

test("Linux SSH key по умолчанию не зависит от соседнего control-plane", () => {
  const config = resolveLinuxR7Config({ env: {}, repoRoot: path.resolve("isolated-checkout") });
  expect(config.keyPath).toBe(path.join(homedir(), ".ssh", "id_ed25519"));
  expect(config.keyPath).not.toContain("slider-charts-control-plane");
});

test("Linux run paths используют свой checkout и уникальный run ID", () => {
  const root=path.resolve("isolated checkout");
  const first=resolveLinuxRunOptions({},root), second=resolveLinuxRunOptions({},root);
  expect(first.workspace).toBe(path.join(root,"artifacts","r7-linux"));
  expect(first.artifactRoot).toBe(path.join(tmpdir(),"slider-diagram-linux","application"));
  expect(first.artifactRoot).toBe(second.artifactRoot);
  expect(first.artifactRoot).not.toBe(first.runDir);
  expect(first.runDir).not.toBe(second.runDir);
  expect(resolveLinuxRunOptions({SLIDER_LINUX_WORKSPACE:path.join(root,"custom")},root).workspace).toBe(path.join(root,"custom"));
  expect(resolveLinuxRunOptions({SLIDER_R7_ARTIFACT_ROOT:"/var/tmp/slider-linux-lock"},root).artifactRoot).toBe(path.resolve("/var/tmp/slider-linux-lock"));
  for(const shared of ["/mnt/c/shared/locks","C:\\shared\\locks","//windows/share/locks","/var/tmp/../../mnt/c/shared/locks"]){
    expect(()=>resolveLinuxRunOptions({SLIDER_R7_ARTIFACT_ROOT:shared},root)).toThrow("LINUX_LOCK_ROOT_SHARED_WITH_WINDOWS");
  }
  expect(resolveLinuxR7Config({env:{SLIDER_R7_LINUX_KEY:"../custom-key"}}).keyPath).toBe("../custom-key");
});

test("Linux runtime отвергает неверные границы port и chart limit", () => {
  for(const value of ["0","65536","NaN","1.5"])expect(()=>resolveLinuxRunOptions({SLIDER_R7_LINUX_DEBUG_PORT:value},process.cwd())).toThrow("LINUX_DEBUG_PORT_INVALID");
  for(const value of ["-1","Infinity","1.5"])expect(()=>resolveLinuxRunOptions({SLIDER_LINUX_CHART_LIMIT:value},process.cwd())).toThrow("LINUX_CHART_LIMIT_INVALID");
  expect(resolveLinuxRunOptions({SLIDER_R7_LINUX_DEBUG_PORT:"1",SLIDER_LINUX_CHART_LIMIT:"0"},process.cwd()).debugPort).toBe(1);
  expect(resolveLinuxRunOptions({SLIDER_R7_LINUX_DEBUG_PORT:"65535"},process.cwd()).debugPort).toBe(65535);
});

test("Linux session ждёт cleanup между зависимыми запусками и освобождением lease", async () => {
  const f=fixture();
  await withLinuxRunSessions(f.deps,async session=>{
    await session("first.pptx",async current=>{await current.assertOwned();f.calls.push("body1");});
    await session("second.pptx",async()=>{f.calls.push("body2");});
  },f.acquire,f.hold);
  expect(f.calls).toEqual(["launch","connect","body1","close","terminate","launch","connect","body2","close","terminate","release"]);
});

test("Linux pre-existing процесс не заимствуется и не завершается", async () => {
  const f=fixture();f.deps.backend.runningR7Processes=async()=>[{pid:777}];
  await expect(withLinuxRunSessions(f.deps,session=>session("test.pptx",async()=>{}),f.acquire,f.hold)).rejects.toThrow("R7_PROCESS_CONFLICT");
  expect(f.calls).toEqual(["release"]);
});

test("Linux занятый CDP порт блокирует запуск до создания процесса", async () => {
  const f=fixture();f.deps.owner=async()=>({pid:777});
  await expect(withLinuxRunSessions(f.deps,session=>session("test.pptx",async()=>{}),f.acquire,f.hold)).rejects.toThrow("CDP_PORT_OCCUPIED");
  expect(f.calls).toEqual(["release"]);
});

test("Linux ошибка подключения не оставляет свой процесс", async () => {
  const f=fixture();f.deps.connect=async()=>{throw Error("connect failed");};
  await expect(withLinuxRunSessions(f.deps,session=>session("test.pptx",async()=>{}),f.acquire,f.hold)).rejects.toThrow("connect failed");
  expect(f.calls).toEqual(["launch","terminate","release"]);
});

test("Linux сохраняет ошибку сценария и очистки, quarantine блокирует повтор", async () => {
  const f=fixture();f.connection.close=async()=>{f.calls.push("close");throw Error("close failed");};
  await expect(withLinuxRunSessions(f.deps,async session=>{
    let error:unknown;
    try { await session("first.pptx",async()=>{throw Error("body failed");}); } catch(caught){error=caught;}
    expect(error).toBeInstanceOf(AggregateError);
    const aggregate=error as AggregateError;
    expect(String(aggregate.errors[0])).toContain("body failed");
    expect(String((aggregate.errors[1] as AggregateError).errors[0])).toContain("close failed");
    await expect(session("second.pptx",async()=>{})).rejects.toThrow("LINUX_RESOURCE_QUARANTINED");
  },f.acquire,f.hold)).rejects.toThrow("LINUX_SESSION_CLEANUP_FAILED");
  expect(f.calls).toEqual(["launch","connect","close","terminate","quarantine"]);
});

test("Linux cleanup не сигналит PID с изменившейся identity", async () => {
  const f=fixture();
  await expect(withLinuxRunSessions(f.deps,session=>session("test.pptx",async()=>{f.changeIdentity();}),f.acquire,f.hold)).rejects.toThrow("Ошибка очистки Linux session");
  expect(f.calls).toEqual(["launch","connect","close","quarantine"]);
});

test("Linux cleanup observer отмечает ошибку terminate и lease", async () => {
  const f=fixture();let failed=false;f.deps.onCleanupFailure=()=>{failed=true;};
  f.deps.backend.terminate=async()=>{throw Error("still alive");};
  await expect(withLinuxRunSessions(f.deps,session=>session("test.pptx",async()=>{}),f.acquire,f.hold)).rejects.toThrow("Ошибка очистки Linux session");
  expect(failed).toBe(true);expect(f.calls.at(-1)).toBe("quarantine");
});

test("Linux одновременные mutations не обходят одну session lease", async () => {
  const f=fixture();let finish!:()=>void;const gate=new Promise<void>(resolve=>{finish=resolve;});
  await withLinuxRunSessions(f.deps,async session=>{
    const first=session("first.pptx",async()=>{await gate;});
    await expect(session("second.pptx",async()=>{})).rejects.toThrow("LINUX_SESSION_CONCURRENT_MUTATION");
    finish();await first;
  },f.acquire,f.hold);
  expect(f.calls.filter(c=>c==="launch")).toHaveLength(1);
});

test("Linux session нельзя использовать после закрытия scope", async () => {
  const f=fixture();let escaped:LinuxSessionAction<typeof f.connection>|undefined;
  await withLinuxRunSessions(f.deps,async session=>{escaped=session;},f.acquire,f.hold);
  await expect(escaped!("late.pptx",async()=>{})).rejects.toThrow("LINUX_SESSION_SCOPE_EXPIRED");
  expect(f.calls).toEqual(["release"]);
});

test("Linux /proc identity различает start ticks и сложное имя процесса", () => {
  const tail=["S",...Array.from({length:18},()=>"0"),"12345","0"].join(" ");
  const identity=parseLinuxProcessIdentity(`/opt/r7/DesktopEditors\n42 (name ) with spaces) ${tail}`);
  expect(identity).toBe(JSON.stringify(["/opt/r7/DesktopEditors","12345"]));
  expect(parseLinuxProcessIdentity("/opt/r7/DesktopEditors\n")).toBeUndefined();
  expect(parseLinuxProcessIdentity("untrusted\n42 (x) S")).toBeUndefined();
});

test("Linux job receipt не скрывает неполный объём и cleanup failure", () => {
  expect(linuxJobReceipt(19,"PASS",true)).toEqual({status:"PASS",expected:19,passed:19,failed:0,skipped:0,cleanup:{status:"PASS"}});
  expect(linuxJobReceipt(19,"PASS",false)).toEqual({status:"FAIL",expected:19,passed:0,failed:19,skipped:0,cleanup:{status:"FAIL"}});
  expect(linuxJobReceipt(19,"ERROR",true).status).toBe("FAIL");
  expect(()=>linuxJobReceipt(0,"PASS",true)).toThrow("LINUX_EMPTY_CATALOG");
});

test("Linux pre-existing discovery видит R7 после exec штатного launcher", async () => {
  const host={copyTo:async()=>{},copyFrom:async()=>{},exec:async()=>({code:0,stdout:'42 /opt/r7-office/desktopeditors/DesktopEditors\n43 /usr/bin/r7-office-desktopeditors --own\n99 /usr/bin/other-editor',stderr:''})};
  const backend=new LinuxProcessBackend(host,resolveLinuxR7Config({env:{}}));
  expect((await backend.runningR7Processes()).map(item=>item.pid)).toEqual([42,43]);
});

test("Linux launch отвергает nonzero результат вместо принятия чужого PID", async () => {
  const host={copyTo:async()=>{},copyFrom:async()=>{},exec:async()=>({code:7,stdout:'42',stderr:'launch failed'})};
  const backend=new LinuxProcessBackend(host,resolveLinuxR7Config({env:{}}));
  await expect(backend.launch('/opt/custom editor/DesktopEditors',[])).rejects.toThrow('R7_LAUNCH_FAILED');
});

test("Linux launch сохраняет literal executable и путь документа с пробелами", async () => {
  let captured='';const host={copyTo:async()=>{},copyFrom:async()=>{},exec:async(command:string)=>{captured=command;return {code:0,stdout:'42',stderr:''};}};
  const backend=new LinuxProcessBackend(host,resolveLinuxR7Config({env:{}}));
  await backend.launch('/opt/custom editor/DesktopEditors',['/tmp/run with spaces/file.pptx']);
  expect(captured).toContain("'/opt/custom editor/DesktopEditors'");
  expect(captured).toContain("'/tmp/run with spaces/file.pptx'");
});

test("Linux Xvfb startup не удаляет существующие lock и socket", () => {
  const command=buildStartDisplayCommand(":99");
  expect(command).not.toContain("rm -f");
  expect(command).not.toContain("chmod");
  expect(command).toContain("XVFB_DISPLAY_OCCUPIED");
  expect(command).toContain("test -e /tmp/.X99-lock");
  expect(command).toContain("test -e /tmp/.X11-unix/X99");
});

test("Linux terminate проверяет переданный ownership до первого сигнала", async () => {
  const commands:string[]=[];let alive=true;
  const tail=["S",...Array.from({length:18},()=>"0"),"12345"].join(" ");
  const host={copyTo:async()=>{},copyFrom:async()=>{},exec:async(command:string)=>{
    commands.push(command);if(command.startsWith("kill"))alive=false;
    return {code:0,stdout:alive?(command.includes("/stat")?`/opt/r7/DesktopEditors\n42 (editor) ${tail}`:"/opt/r7/DesktopEditors"):"",stderr:""};
  }};
  const backend=new LinuxProcessBackend(host,resolveLinuxR7Config({env:{}}));
  await expect(backend.terminate(42,"foreign identity")).rejects.toThrow("LINUX_PROCESS_IDENTITY_CHANGED");
  expect(commands.some(command=>command.startsWith("kill"))).toBe(false);
});

test("Linux terminate не эскалирует SIGKILL после повторного использования PID", async () => {
  const commands:string[]=[];let now=0;
  const host={copyTo:async()=>{},copyFrom:async()=>{},exec:async(command:string)=>{
    commands.push(command);
    const ticks=now>=10_000?"54321":"12345";
    const tail=["S",...Array.from({length:18},()=>"0"),ticks].join(" ");
    return {code:0,stdout:command.includes("/stat")?`/opt/r7/DesktopEditors\n42 (editor) ${tail}`:"/opt/r7/DesktopEditors",stderr:""};
  }};
  const backend=new LinuxProcessBackend(host,resolveLinuxR7Config({env:{}}),{now:()=>now,sleep:async(milliseconds:number)=>{now+=milliseconds;}});
  await expect(backend.terminate(42)).rejects.toThrow("LINUX_PROCESS_IDENTITY_CHANGED");
  expect(commands.filter(command=>command.startsWith("kill -TERM"))).toHaveLength(1);
  expect(commands.some(command=>command.startsWith("kill -KILL"))).toBe(false);
});

test("Linux display отвергает shell-последовательности до запуска", () => {
  expect(()=>buildStartDisplayCommand(":99; echo injected")).toThrow("DISPLAY_INVALID");
  expect(()=>buildStartDisplayCommand(":99\nwhoami")).toThrow("DISPLAY_INVALID");
});

test("Linux screenshot использует literal пути и собственный stderr каждого файла", () => {
  const command=buildScreenCaptureCommand(":99","/tmp/run with spaces/editor.png");
  expect(command).toContain("import -window root '/tmp/run with spaces/editor.png'");
  expect(command).toContain("2>'/tmp/run with spaces/editor.png.stderr'");
  expect(command).not.toContain("/tmp/shot.log");
});

test("Linux entrypoint не обходит legacy application lock до появления процесса", async () => {
  const artifactRoot=await mkdtemp(path.join(tmpdir(),"linux-legacy-lock-"));
  const release=await holdR7ApplicationRunLock(artifactRoot,"legacy-before-launch");
  const before=await readFile(path.join(artifactRoot,".r7-application-run.lock"),"utf8");
  const f=fixture();Object.assign(f.deps,{artifactRoot});
  try {
    await expect(withLinuxRunSessions(f.deps,session=>session("own.pptx",async()=>{}),f.acquire)).rejects.toThrow("R7_APPLICATION_RUN_CONFLICT");
    expect(f.calls).toEqual(["release"]);
    expect(await readFile(path.join(artifactRoot,".r7-application-run.lock"),"utf8")).toBe(before);
  } finally { await release();await rm(artifactRoot,{recursive:true,force:true}); }
});

test("Linux удерживает общий application lock между restart и до финального cleanup", async () => {
  const artifactRoot=await mkdtemp(path.join(tmpdir(),"linux-owned-lock-"));
  const f=fixture();f.deps.artifactRoot=artifactRoot;
  try {
    await withLinuxRunSessions(f.deps,async session=>{
      await session("one.pptx",async()=>{});
      await expect(holdR7ApplicationRunLock(artifactRoot,"legacy-between-restarts")).rejects.toThrow("R7_APPLICATION_RUN_CONFLICT");
      await session("two.pptx",async()=>{});
    },f.acquire);
    const release=await holdR7ApplicationRunLock(artifactRoot,"legacy-after-cleanup");await release();
  } finally { await rm(artifactRoot,{recursive:true,force:true}); }
});

test("Linux сохраняет конфликт legacy lock и ошибку освобождения family lease", async () => {
  const artifactRoot=await mkdtemp(path.join(tmpdir(),"linux-lease-errors-"));
  const f=fixture();f.deps.artifactRoot=artifactRoot;
  const release=await holdR7ApplicationRunLock(artifactRoot,"legacy-before-launch");
  try {
    let caught:unknown;
    try { await withLinuxRunSessions(f.deps,async()=>{},async()=>({release:async()=>{throw Error("family release failed");},quarantine:async()=>{}})); }
    catch(error){caught=error;}
    expect(caught).toBeInstanceOf(AggregateError);
    const errors=(caught as AggregateError).errors;
    expect(String(errors[0])).toContain("R7_APPLICATION_RUN_CONFLICT");
    expect(String(errors[1])).toContain("family release failed");
  } finally { await release();await rm(artifactRoot,{recursive:true,force:true}); }
});

test("Linux ошибка application release сохраняет body error и quarantine", async () => {
  const f=fixture();let caught:unknown;
  try { await withLinuxRunSessions(f.deps,async()=>{throw Error("body error");},f.acquire,async()=>async()=>{throw Error("application release failed");}); }
  catch(error){caught=error;}
  expect(caught).toBeInstanceOf(AggregateError);
  const errors=(caught as AggregateError).errors;
  expect(String(errors[0])).toContain("body error");
  expect(String((errors[1] as AggregateError).errors[0])).toContain("application release failed");
  expect(f.calls).toEqual(["quarantine"]);
});

test("Linux cleanup failure не открывает legacy entrypoint и сохраняет свой application lock", async () => {
  const artifactRoot=await mkdtemp(path.join(tmpdir(),"linux-quarantine-lock-"));
  const f=fixture();f.deps.artifactRoot=artifactRoot;
  f.deps.backend.terminate=async()=>{throw Error("owned process remains");};
  let release:(()=>Promise<void>)|undefined;
  try {
    await expect(withLinuxRunSessions(f.deps,session=>session("one.pptx",async()=>{}),f.acquire,async(root,label)=>{
      release=await holdR7ApplicationRunLock(root,label);return release;
    })).rejects.toThrow("Ошибка очистки Linux session");
    await expect(holdR7ApplicationRunLock(artifactRoot,"legacy-after-bad-cleanup")).rejects.toThrow("R7_APPLICATION_RUN_CONFLICT");
    expect(f.calls.at(-1)).toBe("quarantine");
  } finally { await release?.();await rm(artifactRoot,{recursive:true,force:true}); }
});

test("Linux CDP target не подменяет exact документ единственным чужим", () => {
  const target={id:"foreign",type:"page",title:"foreign.pptx",url:"http://host/editor?doctype=presentation&title=foreign.pptx",webSocketDebuggerUrl:"ws://127.0.0.1:8080/devtools/foreign"};
  expect(selectDocumentTarget([target],"own.pptx")).toBeUndefined();
  expect(selectDocumentTarget([target],"foreign.pptx")).toEqual(target);
  expect(selectDocumentTarget([target])).toEqual(target);
  const own={...target,id:"own",title:"own.pptx",url:"http://host/editor?doctype=presentation&title=own.pptx"};
  expect(selectDocumentTarget([target,own],"own.pptx")).toEqual(own);
  expect(selectDocumentTarget([own,{...own,id:"ambiguous"}],"own.pptx")).toBeUndefined();
  const unicode={...target,id:"unicode",title:"График № 1",url:"http://host/editor?doctype=presentation&title="+encodeURIComponent("График № 1")};
  expect(selectDocumentTarget([target,unicode],"/tmp/График № 1")).toEqual(unicode);
});

test("Linux qualification сохраняет Xvfb handle до ошибки чтения identity", async () => {
  const child=Object.assign(new ChildProcess(),{pid:4242,stdout:new PassThrough(),stderr:new PassThrough(),exitCode:null,signalCode:null});
  const launch=(()=>{queueMicrotask(()=>child.emit("spawn"));return child;}) as typeof spawn;
  const original=Error("identity read failed");let captured:DisplayProcess|undefined;
  await expect(startOwnedQualificationDisplay(":119",{identityForPid:async()=>{throw original;},terminate:async()=>{}},value=>{captured=value;},launch)).rejects.toBe(original);
  expect(captured?.pid).toBe(4242);
  expect(captured?.identity).toBeUndefined();
});

test("Linux qualification unknown Xvfb identity не получает cleanup PASS и не сигналит PID", async () => {
  const child=Object.assign(new ChildProcess(),{pid:4243,stdout:new PassThrough(),stderr:new PassThrough(),exitCode:null,signalCode:null});
  const launch=(()=>{queueMicrotask(()=>child.emit("spawn"));return child;}) as typeof spawn;
  let captured:DisplayProcess|undefined,signals=0;
  const backend={identityForPid:async()=>undefined,terminate:async()=>{signals++;}};
  await expect(startOwnedQualificationDisplay(":119",backend,value=>{captured=value;},launch)).rejects.toThrow("XVFB_IDENTITY_UNKNOWN");
  expect(captured?.pid).toBe(4243);
  await expect(cleanupQualificationDisplay(captured!,backend)).rejects.toThrow("XVFB_CLEANUP_IDENTITY_UNKNOWN");
  expect(signals).toBe(0);
});

function gitMetadata() {
  const bytes=Buffer.from("git-deb"),sha=createHash("sha256").update(bytes).digest("hex");
  const text=["git","git-man","liberror-perl"].map(name=>`Package: ${name}\nVersion: 1.0\nArchitecture: ${name==="git"?"amd64":"all"}\nFilename: pool/main/g/git/${name}_1.0_${name==="git"?"amd64":"all"}.deb\nSHA256: ${sha}\nSize: ${bytes.length}`).join("\n\n");
  return {bytes,text,packages:parseAptGitMetadata(text)};
}
test("Linux Git bootstrap отклоняет foreign package, URL, version и неверный hash metadata", () => {
  const f=gitMetadata();expect(f.packages).toHaveLength(3);
  for(const text of [f.text.replace("Package: git\n","Package: other\n"),f.text.replace("pool/main/g/git/git_","https://evil.invalid/git_"),f.text.replace("Version: 1.0","Version: shell$()"),f.text.replace(/SHA256: [a-f0-9]{64}/,"SHA256: a")])expect(()=>parseAptGitMetadata(text)).toThrow("GIT_METADATA");
});
test("Linux Git download проверяет SHA256 и ждёт все независимые запросы", async () => {
  const directory=await mkdtemp(path.join(tmpdir(),"git-download-controls-"));
  try {
    const f=gitMetadata(),seen:string[]=[];
    const fetcher:typeof fetch=async(url,options)=>{expect(options?.redirect).toBe("error");expect(new URL(String(url)).origin).toBe("https://deb.debian.org");seen.push(String(url));await Promise.resolve();return new Response(f.bytes);};
    const good=await downloadGitDebs(f.packages,directory,fetcher);expect(good.status).toBe("PASS");expect(seen).toHaveLength(3);
    let completed=0;const bad=await downloadGitDebs(f.packages,directory,async()=>{await Promise.resolve();completed++;return new Response(Buffer.alloc(f.bytes.length));});
    expect(completed).toBe(3);expect(bad.status).toBe("FAIL");expect(bad.errors).toHaveLength(3);expect(JSON.parse(await readFile(path.join(bad.output,"download-receipt.json"),"utf8")).status).toBe("FAIL");
  } finally { await rm(directory,{recursive:true,force:true}); }
});

test("Linux owned notice hooks идут до CDP connect и перед terminate после close", async () => {
  const f=fixture();Object.assign(f.deps,{onOwnedProcess:async(owned:{pid:number;processIdentity:string;phase:string})=>{
    expect(owned.pid).toBe(42);expect(owned.processIdentity).toBe("owned-exe:start-1");f.calls.push(owned.phase);
  }});
  await withLinuxRunSessions(f.deps,session=>session("one.pptx",async()=>{f.calls.push("body");}),f.acquire,f.hold);
  expect(f.calls).toEqual(["launch","startup","connect","body","close","cleanup","terminate","release"]);
});

test("Linux ошибка cleanup notice observer не пропускает owned termination", async () => {
  const f=fixture();Object.assign(f.deps,{onOwnedProcess:async(owned:{phase:string})=>{if(owned.phase==="cleanup")throw Error("notice observer failed");}});
  await expect(withLinuxRunSessions(f.deps,session=>session("one.pptx",async()=>{}),f.acquire,f.hold)).rejects.toThrow("Ошибка очистки Linux session");
  expect(f.calls).toEqual(["launch","connect","close","terminate","quarantine"]);
});

test("Linux сохраняет family release и cleanup observer ошибки вместе", async () => {
  const f=fixture();f.deps.onCleanupFailure=()=>{throw Error("cleanup observer failed");};
  let caught:unknown;
  try{await withLinuxRunSessions(f.deps,async()=>{},async()=>({release:async()=>{throw Error("family release failed");},quarantine:async()=>{}}),f.hold);}catch(error){caught=error;}
  expect(caught).toBeInstanceOf(AggregateError);
  expect(String((caught as AggregateError).errors[0])).toContain("family release failed");
  expect(String((caught as AggregateError).errors[1])).toContain("cleanup observer failed");
});
