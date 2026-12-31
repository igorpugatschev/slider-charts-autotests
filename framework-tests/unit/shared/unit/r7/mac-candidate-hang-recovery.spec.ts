import {test,expect} from "@playwright/test";
import path from "node:path";
import {recoverOwnedCandidateHang,type HangRecoveryDependencies,type HangProcessSnapshot} from "../../../../../src/r7/macos/candidate-hang-recovery.js";
import {macR7Executable} from "../../../../../src/r7/macos/r7-application.js";
function setup(){
 const root=path.resolve("artifacts/own"),doc=path.join(root,"own.pptx"),file=doc+".startup.json",identity=macR7Executable+"\nThu Oct 15 12:00:00 2026";
 const receipt={pid:41,identity,documentPath:doc,debugPort:8080,capturedAt:1100 as string|number,executable:macR7Executable};
 const state={receipt,files:[file],mtimeMs:1200,symlink:false,process:{identity,args:macR7Executable+" --ascdesktop-support-debug-info --remote-debugging-port=8080 --remote-debugging-address=127.0.0.1 "+doc} as HangProcessSnapshot|undefined,pids:[41],signals:[] as string[],samples:[] as string[],waits:[] as number[],exitOn:"SIGTERM"};
 const deps:HangRecoveryDependencies={async canonical(p){return p;},async receipts(){return state.files;},async readReceipt(){return{data:state.receipt,mtimeMs:state.mtimeMs,symlink:state.symlink};},async process(){return state.process;},async processes(){return state.pids;},async sample(_pid,file){state.samples.push(file);},async signal(_pid,signal){state.signals.push(signal);},async waitForExit(_pid,timeout){state.waits.push(timeout);if(state.signals.at(-1)===state.exitOn){state.process=undefined;state.pids=[];}}};
 return{root,doc,file,state,deps,options:{pid:41,artifactRoot:root,groupStartedAt:1000,now:2000,executable:macR7Executable}};
}
test("Mac recovery TERM exit сохраняет failed classification вне helper",async()=>{
 const {state,deps,options,doc}=setup();const result=await recoverOwnedCandidateHang(options,deps);
 expect(result).toMatchObject({recovered:true,reason:"OWNED_PROCESS_EXITED",receipt:{pid:41,documentPath:doc,signals:["SIGTERM"]}});expect(state.samples).toHaveLength(1);expect(state.waits).toEqual([5000]);
});
test("Mac recovery KILL только после неуспешного TERM и повторного proof",async()=>{
 const {state,deps,options}=setup();state.exitOn="SIGKILL";let reads=0;const read=deps.process;deps.process=async pid=>{reads++;return read(pid);};
 expect((await recoverOwnedCandidateHang(options,deps)).recovered).toBe(true);expect(state.signals).toEqual(["SIGTERM","SIGKILL"]);expect(reads).toBeGreaterThanOrEqual(5);
});
for(const mutation of ["pid","time","port","receipt-pid","capture","missing-identity","executable"]){test("Mac recovery запрещает invalid proof: "+mutation,async()=>{
 const {state,deps,options}=setup();if(mutation==="pid")options.pid=0;if(mutation==="time")options.groupStartedAt=2001;if(mutation==="port")state.receipt.debugPort=65536;if(mutation==="receipt-pid")state.receipt.pid=42;if(mutation==="capture")state.receipt.capturedAt="invalid";if(mutation==="missing-identity")state.receipt.identity="";if(mutation==="executable")options.executable="/tmp/R7";
 expect((await recoverOwnedCandidateHang(options,deps)).recovered).toBe(false);expect(state.signals).toEqual([]);expect(state.samples).toEqual([]);
});}
for(const mutation of ["identity","args","two-processes","stale","future","symlink","outside","receipt-symlink","duplicate"]){test("Mac recovery failclosed: "+mutation,async()=>{
 const {state,deps,options,doc,file,root}=setup();if(mutation==="identity")state.process!.identity+="reused";if(mutation==="args")state.process!.args+=" --extra";if(mutation==="two-processes")state.pids.push(42);if(mutation==="stale")state.mtimeMs=999;if(mutation==="future")state.mtimeMs=2001;if(mutation==="symlink")state.symlink=true;if(mutation==="outside")state.receipt.documentPath=path.resolve(root,"../user.pptx");if(mutation==="receipt-symlink")deps.canonical=async p=>p===file?doc:p;if(mutation==="duplicate")state.files.push(file);
 const result=await recoverOwnedCandidateHang(options,deps);expect(result.recovered).toBe(false);expect(state.signals).toEqual([]);
});}
test("Mac recovery повторный proof блокирует PID reuse/args после sample",async()=>{
 for(const args of [true,false]){const {state,deps,options}=setup();deps.sample=async()=>{if(args)state.process!.args+=" changed";else state.process!.identity+="reused";};expect((await recoverOwnedCandidateHang(options,deps)).recovered).toBe(false);expect(state.signals).toEqual([]);}
});
test("Mac recovery PID reuse после TERM запрещает KILL",async()=>{
 const {state,deps,options}=setup();deps.waitForExit=async()=>{state.process!.identity+="reused";};const result=await recoverOwnedCandidateHang(options,deps);expect(result.reason).toBe("PROCESS_IDENTITY_OR_ARGS_CHANGED");expect(state.signals).toEqual(["SIGTERM"]);
});
test("Mac recovery второй R7 после TERM запрещает KILL",async()=>{
 const {state,deps,options}=setup();deps.waitForExit=async()=>{state.pids.push(42);};expect((await recoverOwnedCandidateHang(options,deps)).reason).toBe("SOLE_R7_PROCESS_REQUIRED");expect(state.signals).toEqual(["SIGTERM"]);
});
test("Mac recovery sample/permission errors не разрешают signals",async()=>{
 for(const stage of ["sample","identity"]){const {state,deps,options}=setup();if(stage==="sample")deps.sample=async()=>{throw new Error("EPERM private details");};else deps.process=async()=>{throw new Error("EPERM private details");};const result=await recoverOwnedCandidateHang(options,deps);expect(result).toMatchObject({recovered:false,reason:"RECOVERY_OPERATION_FAILED"});expect(JSON.stringify(result)).not.toContain("private details");expect(state.signals).toEqual([]);}
});
test("Mac recovery отказ KILL и незавершившийся process остаются failed",async()=>{
 for(const refusal of [true,false]){const {state,deps,options}=setup();state.exitOn="never";if(refusal)deps.signal=async(_pid,signal)=>{if(signal==="SIGKILL")throw new Error("EPERM");state.signals.push(signal);};const result=await recoverOwnedCandidateHang(options,deps);expect(result.recovered).toBe(false);expect(result.reason).toBe(refusal?"EPERM":"OWNED_PROCESS_DID_NOT_EXIT");}
});
test("Mac recovery не объявляет clear пока другой R7 остался",async()=>{
 const {state,deps,options}=setup();deps.waitForExit=async()=>{state.process=undefined;state.pids=[42];};expect((await recoverOwnedCandidateHang(options,deps)).reason).toBe("R7_PROCESS_REMAINS");expect(state.signals).toEqual(["SIGTERM"]);
});


test("Mac recovery принимает только непосредственную case-папку текущего run",async()=>{
  const {state,deps,options,root}=setup();
  const doc=path.join(root,"case-owned","own.pptx");state.receipt.documentPath=doc;state.files=[doc+".startup.json"];
  state.process!.args=macR7Executable+" --ascdesktop-support-debug-info --remote-debugging-port=8080 --remote-debugging-address=127.0.0.1 "+doc;
  expect((await recoverOwnedCandidateHang(options,deps)).recovered).toBe(true);
  const foreign=setup();foreign.state.files=[path.join(foreign.root,"../case-foreign/own.pptx.startup.json")];
  expect((await recoverOwnedCandidateHang(foreign.options,foreign.deps)).recovered).toBe(false);
  expect(foreign.state.signals).toEqual([]);
});
