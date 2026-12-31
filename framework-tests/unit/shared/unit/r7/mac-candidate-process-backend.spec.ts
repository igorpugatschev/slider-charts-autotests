import {test, expect} from "@playwright/test";
import {WindowsProcessBackend, validateCandidateWorkbook, qualifyCandidateListener, type CandidateBackendDependencies, type CandidateOwner} from "../../../../../src/r7/macos/candidate-process-backend.js";
import {macR7Executable, MacConverterPending} from "../../../../../src/r7/macos/r7-application.js";
import path from "node:path";
const root = path.resolve("artifacts/owned"), file = path.join(root, "source.xlsx");
function setup() {
  const state = {identity: `${macR7Executable}\nstarted`, pids: [41], opened: [] as string[], closed: 0, registered: 0, now: 0, listener: 41 as number|undefined,
    targets: [{type: "page",title: "source.xlsx",url: "file:///index.html?doctype=spreadsheet&title=source.xlsx",webSocketDebuggerUrl: "ws://127.0.0.1:8080/devtools/page/1"}]};
  const owner: CandidateOwner = {pid: 41, identity: state.identity, artifactRoot: root, debugPort: 8080, async close() {state.closed++; state.identity = ""; state.pids = [];}};
  const deps: CandidateBackendDependencies = {async canonical(p) {return p;},async identity() {return state.identity || undefined;},async processes() {return state.pids;},async listener() {return state.listener;},async targets() {return state.targets;},async open(p) {state.opened.push(p);},async registration() {state.registered++;},async wait() {state.now += 1000;},now() {return state.now;}};
  return {state, owner, deps, backend: new WindowsProcessBackend(deps, () => owner)};
}
test("Mac workbook использует owned process и LaunchServices; закрывает lease штатно", async () => {
  const {backend,state} = setup();
  expect(await backend.launch(macR7Executable,[file])).toEqual({pid:41});
  expect(state.opened).toEqual([file]); expect(state.registered).toBe(1);
  await backend.terminate(41); expect(state.closed).toBe(1);
  await expect(backend.terminate(41)).rejects.toThrow("NOT_OWNED");
});
test("Mac workbook lease допускает уже закрытый original PID", async () => {
  const {backend,state} = setup(); await backend.launch(macR7Executable,[file]); state.identity="";
  await backend.terminate(41); expect(state.closed).toBe(0);
});
test("Mac workbook отвергает PID reuse до и после запуска", async () => {
  const before=setup(); before.state.identity += "different";
  await expect(before.backend.launch(macR7Executable,[file])).rejects.toThrow("IDENTITY_CHANGED"); expect(before.state.opened).toEqual([]);
  const after=setup(); await after.backend.launch(macR7Executable,[file]); after.state.identity += "different";
  await expect(after.backend.terminate(41)).rejects.toThrow("IDENTITY_CHANGED"); expect(after.state.closed).toBe(0);
});
test("Mac workbook запрещает чужой executable и произвольные launch args", async () => {
  for(const [executable,args] of [["/tmp/R7",[file]],[macR7Executable,[file,"--extra"]],[macR7Executable,[]]] as const) {
    const {backend,state}=setup(); await expect(backend.launch(executable,[...args])).rejects.toThrow("LAUNCH_NOT_ALLOWED"); expect(state.opened).toEqual([]);
  }
});
test("Mac workbook требует registered owner и точный artifact descendant", async () => {
  const {deps}=setup(); await expect(new WindowsProcessBackend(deps,()=>undefined).launch(macR7Executable,[file])).rejects.toThrow("OWNER_REQUIRED");
  for(const invalid of [root,path.resolve(root,"../outside.xlsx"),root+"-other/source.xlsx",path.join(root,"source.pptx")]) expect(()=>validateCandidateWorkbook(root,invalid)).toThrow("OUTSIDE_ARTIFACT_ROOT");
});
test("Mac workbook realpath запрещает symlink escape", async () => {
  const {backend,deps,state}=setup(); deps.canonical=async p=>p===file?path.resolve(root,"../outside.xlsx"):p;
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("OUTSIDE_ARTIFACT_ROOT"); expect(state.opened).toEqual([]);
});
test("Mac workbook требует единственный own PID и owner listener", async () => {
  for(const mode of ["foreign","listener"]){const {backend,state}=setup(); if(mode==="foreign")state.pids.push(42);else state.listener=42;
    await expect(backend.launch(macR7Executable,[file])).rejects.toThrow(mode==="foreign"?"FOREIGN_PROCESS":"CDP_OWNER_UNKNOWN"); expect(state.opened).toEqual([]);expect(state.closed).toBe(0);}
});
test("Mac workbook ошибка LaunchServices закрывает только owned session", async () => {
  const {backend,deps,state}=setup();deps.open=async()=>{throw new Error("open-failed");};
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("open-failed");expect(state.closed).toBe(1);
});
test("Mac workbook timeout проверяет target title и закрывает lease", async () => {
  const {backend,state}=setup();state.targets[0]!.url="file:///index.html?doctype=spreadsheet&title=foreign.xlsx";
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("TARGET_NOT_READY");expect(state.closed).toBe(1);
});
test("Mac workbook foreign websocket не принимается", async () => {
  const {backend,state}=setup();state.targets[0]!.webSocketDebuggerUrl="ws://10.0.0.1:8080/devtools/page/1";
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("ENDPOINT_UNKNOWN");expect(state.closed).toBe(1);
});
test("Mac workbook ambiguous target отклоняется", async () => {
  const {backend,state}=setup();state.targets.push({...state.targets[0]!});
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("AMBIGUOUS_TARGET");expect(state.closed).toBe(1);
});
test("Mac workbook unknown PID нельзя завершить", async () => {
  const {backend,state}=setup();await expect(backend.terminate(42)).rejects.toThrow("NOT_OWNED");expect(state.closed).toBe(0);
});

test("Mac workbook не закрывает новый PID с прежним номером при launch failure", async () => {
  const {backend,deps,state}=setup();deps.open=async()=>{state.identity += "-reused";};
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("LAUNCH_CLEANUP_FAILED");expect(state.closed).toBe(0);
});
test("Mac workbook второй процесс не принимается и не завершается вслепую", async () => {
  const {backend,deps,state}=setup();deps.open=async()=>{state.pids.push(42);};
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("FOREIGN_PROCESS_NEEDS_CLEANUP");expect(state.closed).toBe(1);
});


test("Mac workbook допускает bounded converter retry только после open", async () => {
  const {backend,deps,state}=setup(); let calls=0;
  deps.listener=async(_port,ownedPid)=>{calls++; if(calls===2){expect(ownedPid).toBe(41);throw new MacConverterPending("R7_CONVERTER_PENDING");}return 41;};
  expect(await backend.launch(macR7Executable,[file])).toEqual({pid:41});expect(calls).toBe(3);expect(state.now).toBe(1000);expect(state.closed).toBe(0);
});
test("Mac workbook prelaunch converter ambiguity остаётся строгой", async () => {
  const {backend,deps,state}=setup();deps.listener=async(_port,ownedPid)=>{expect(ownedPid).toBeUndefined();throw new MacConverterPending("R7_CONVERTER_PENDING");};
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("CONVERTER_PENDING");expect(state.opened).toEqual([]);expect(state.closed).toBe(0);
});
test("Mac workbook converter timeout закрывает owned session", async () => {
  const {backend,deps,state}=setup();let opened=false;deps.open=async()=>{opened=true;};deps.listener=async()=>{if(opened)throw new MacConverterPending("R7_CONVERTER_PENDING");return 41;};
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("TARGET_NOT_READY");expect(state.now).toBe(30000);expect(state.closed).toBe(1);
});
test("Mac workbook listener ошибки другого типа не повторяются", async () => {
  const {backend,deps,state}=setup();let opened=false;deps.open=async()=>{opened=true;};deps.listener=async()=>{if(opened)throw new Error("CDP_OWNER_UNKNOWN: foreign");return 41;};
  await expect(backend.launch(macR7Executable,[file])).rejects.toThrow("CDP_OWNER_UNKNOWN");expect(state.now).toBe(0);expect(state.closed).toBe(1);
});
test("Mac workbook converter retry не обходит PID identity и process guards", async () => {
  for(const reuse of [true,false]){const {backend,deps,state}=setup();deps.open=async()=>{if(reuse)state.identity+="-reused";else state.pids.push(42);};
    await expect(backend.launch(macR7Executable,[file])).rejects.toThrow(reuse?"CLEANUP_FAILED":"FOREIGN_PROCESS");expect(state.now).toBe(0);}
});
test("Mac workbook квалифицирует только прямого converter или исчезнувший converter", () => {
  const socket="p41\nn127.0.0.1:8080\np42\nn127.0.0.1:8080",owner=`41 10 S ${macR7Executable}`;
  for(const details of [owner,owner+"\n42 41 S /Applications/R7-Office.app/Contents/Resources/converter/x2t",owner+"\n42 41 Z <defunct>"]) {
    expect(()=>qualifyCandidateListener(socket,8080,41,details)).toThrow(MacConverterPending);
  }
  for(const details of [owner+"\n42 99 S /Applications/R7-Office.app/Contents/Resources/converter/x2t",owner+"\n42 41 S /tmp/foreign",owner+`\n42 41 S ${macR7Executable}`]) {
    try{qualifyCandidateListener(socket,8080,41,details);throw new Error("expected failure");}catch(error){expect(error).not.toBeInstanceOf(MacConverterPending);expect(String(error)).toContain("CDP_OWNER_UNKNOWN");}
  }
});

test("Mac workbook wildcard/foreign-address listener не становится converter pending", () => {
  const owner=`41 10 S ${macR7Executable}`;
  for(const socket of ["p41\nn*:8080", "p41\nn10.0.0.1:8080", "p41\nn127.0.0.1:8081", "p0\nn127.0.0.1:8080"]) {
    try{qualifyCandidateListener(socket,8080,41,owner);throw new Error("expected failure");}catch(error){expect(error).not.toBeInstanceOf(MacConverterPending);expect(String(error)).toContain("CDP_OWNER_UNKNOWN");}
  }
});
