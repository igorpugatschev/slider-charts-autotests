import {execFile} from "node:child_process";
import {constants} from "node:fs";
import {open, readdir, realpath} from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {macR7Executable, parseMacProcesses} from "./r7-application.js";
const command=promisify(execFile);
export type HangRecoveryOptions={pid:number;artifactRoot:string;groupStartedAt:number;now:number;executable:string};
export type HangProcessSnapshot={identity:string;args:string};
export interface HangRecoveryDependencies {
  canonical(file:string):Promise<string>;
  receipts(root:string):Promise<string[]>;
  readReceipt(file:string):Promise<{data:unknown;mtimeMs:number;symlink:boolean}>;
  process(pid:number):Promise<HangProcessSnapshot|undefined>;
  processes():Promise<number[]>;
  sample(pid:number,file:string):Promise<void>;
  signal(pid:number,signal:"SIGTERM"|"SIGKILL"):Promise<void>;
  waitForExit(pid:number,timeoutMs:number):Promise<void>;
}
const native:HangRecoveryDependencies={
  canonical:realpath,
  async receipts(root){
    const result:string[]=[];
    for(const entry of await readdir(root,{withFileTypes:true})) {
      if(entry.isFile()&&/\.(pptx|xlsx)\.startup\.json$/.test(entry.name))result.push(path.join(root,entry.name));
      else if(entry.isDirectory()&&entry.name.startsWith("case-")) {
        const folder=path.join(root,entry.name);
        if(await realpath(folder)!==folder)throw new Error("RECEIPT_PATH_INVALID");
        for(const file of await readdir(folder))if(/\.(pptx|xlsx)\.startup\.json$/.test(file))result.push(path.join(folder,file));
      }
    }
    return result;
  },
  async readReceipt(file){
    if(await realpath(file)!==file)throw new Error("RECEIPT_SYMLINK");
    const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
    try{const stat=await handle.stat();if(!stat.isFile()||stat.size>65536||stat.nlink!==1)throw new Error("RECEIPT_INVALID");
      return{data:JSON.parse(await handle.readFile("utf8")),mtimeMs:stat.mtimeMs,symlink:false};}finally{await handle.close();}
  },
  async process(pid){
    try{const comm=(await command("/bin/ps",["-ww","-p",String(pid),"-o","comm="])).stdout.trim();
      const started=(await command("/bin/ps",["-ww","-p",String(pid),"-o","lstart="])).stdout.trim();
      const args=(await command("/bin/ps",["-ww","-p",String(pid),"-o","args="])).stdout.trim();return{identity:comm+"\n"+started,args};}
    catch(error){if((error as{code?:number}).code===1)return undefined;throw error;}
  },
  async processes(){return parseMacProcesses((await command("/bin/ps",["-axo","pid=,comm="])).stdout,macR7Executable);},
  async sample(pid,file){const reserved=await open(file,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);await reserved.close();await command("/usr/bin/sample",[String(pid),"3","-file",file],{timeout:10000});},
  async signal(pid,signal){await command("/bin/kill",[signal==="SIGTERM"?"-TERM":"-KILL",String(pid)],{timeout:3000});},
  async waitForExit(pid,timeout){const until=Date.now()+timeout;while(Date.now()<until){if(!await native.process(pid))return;await new Promise(resolve=>setTimeout(resolve,100));}}
};
type Receipt={pid:number;identity:string;documentPath:string;debugPort:number;capturedAt:string|number;executable:string};
export type HangRecoveryResult={recovered:boolean;reason:string;receipt?:{pid:number;documentPath:string;startupReceipt:string;samplePath:string;signals:string[]}};
/** Только opt-in runner после failed group; recovery никогда не означает функциональный PASS. */
export async function recoverOwnedCandidateHang(options:HangRecoveryOptions,deps:HangRecoveryDependencies=native):Promise<HangRecoveryResult>{
  const result:HangRecoveryResult={recovered:false,reason:"PROOF_REQUIRED"};
  try{
    if(!Number.isSafeInteger(options.pid)||options.pid<=0||!Number.isFinite(options.groupStartedAt)||!Number.isFinite(options.now)||options.groupStartedAt>options.now)throw new Error("OPTIONS_INVALID");
    const root=await deps.canonical(options.artifactRoot),executable=await deps.canonical(options.executable);
    if(executable!==macR7Executable||options.executable!==executable)throw new Error("EXECUTABLE_UNKNOWN");
    const candidates:Array<{receipt:Receipt;file:string}>=[];
    for(const file of await deps.receipts(root)){
      const receiptRoot=path.dirname(file),relative=path.relative(root,receiptRoot);
      if((relative&&(path.dirname(relative)!=="."||!path.basename(relative).startsWith("case-")))||! /\.(pptx|xlsx)\.startup\.json$/.test(file)||await deps.canonical(file)!==file)throw new Error("RECEIPT_PATH_INVALID");
      const read=await deps.readReceipt(file),r=read.data as Partial<Receipt>|null;
      if(!r||typeof r!=="object"||r.pid!==options.pid)continue;
      if(read.symlink||read.mtimeMs<options.groupStartedAt||read.mtimeMs>options.now)throw new Error("RECEIPT_STALE_OR_SYMLINK");
      const captured=typeof r.capturedAt==="number"?r.capturedAt:typeof r.capturedAt==="string"?Date.parse(r.capturedAt):NaN;
      if(!Number.isFinite(captured)||captured<options.groupStartedAt||captured>options.now||typeof r.documentPath!=="string"||typeof r.identity!=="string"||r.executable!==executable||!Number.isInteger(r.debugPort)||r.debugPort!<1||r.debugPort!>65535)throw new Error("RECEIPT_INVALID");
      if(path.dirname(r.documentPath)!==receiptRoot||! /\.(pptx|xlsx)$/.test(r.documentPath)||await deps.canonical(r.documentPath)!==r.documentPath||file!==r.documentPath+".startup.json")throw new Error("DOCUMENT_OUTSIDE_ARTIFACT_ROOT");
      if(!r.identity.startsWith(executable+"\n")||r.identity.slice(executable.length+1).trim().length===0)throw new Error("RECEIPT_IDENTITY_INVALID");
      candidates.push({receipt:r as Receipt,file});
    }
    if(candidates.length!==1)throw new Error("UNIQUE_RECEIPT_REQUIRED");
    const {receipt,file}=candidates[0]!,expectedArgs=executable+" --ascdesktop-support-debug-info --remote-debugging-port="+receipt.debugPort+" --remote-debugging-address=127.0.0.1 "+receipt.documentPath;
    const proof=async()=>{const current=await deps.process(options.pid),pids=await deps.processes();
      if(!current||current.identity!==receipt.identity||current.args!==expectedArgs)throw new Error("PROCESS_IDENTITY_OR_ARGS_CHANGED");
      if(pids.length!==1||pids[0]!==options.pid)throw new Error("SOLE_R7_PROCESS_REQUIRED");};
    await proof();
    const samplePath=receipt.documentPath+`.hang-sample-${options.pid}-${options.now}.txt`;
    result.receipt={pid:options.pid,documentPath:receipt.documentPath,startupReceipt:file,samplePath,signals:[]};
    await deps.sample(options.pid,samplePath);
    for(const signal of ["SIGTERM","SIGKILL"] as const){
      await proof();
      await deps.signal(options.pid,signal);result.receipt.signals.push(signal);
      await deps.waitForExit(options.pid,5000);
      if(!await deps.process(options.pid)){
        if((await deps.processes()).length!==0)throw new Error("R7_PROCESS_REMAINS");
        result.recovered=true;result.reason="OWNED_PROCESS_EXITED";return result;
      }
    }
    throw new Error("OWNED_PROCESS_DID_NOT_EXIT");
  }catch(error){result.reason=error instanceof Error&&/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:"RECOVERY_OPERATION_FAILED";return result;}
}
