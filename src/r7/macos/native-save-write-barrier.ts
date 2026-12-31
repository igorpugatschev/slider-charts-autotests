import path from "node:path";
export type NativeSaveFileMetadata={canonicalPath:string;isFile:boolean;isSymlink:boolean;mtimeNs:bigint;size:bigint};
export interface NativeSaveWriteDependencies {
  /** Проверяет PID/starttime/executable и canonical artifact root/document; ошибки не подавляются. */
  assertOwner():Promise<void>;
  readModified():Promise<unknown>;
  readMetadata(file:string):Promise<NativeSaveFileMetadata>;
  action():Promise<void>;
  now():number;
  sleep(milliseconds:number):Promise<void>;
}
export type NativeSaveWriteReceipt={
  status:"WRITE_OBSERVED"|"NOT_APPLICABLE"|"UNKNOWN"|"TIMED_OUT";
  expectedDocument:string;modifiedBefore:boolean|null;eligibilityReason:"MODIFIED_TRUE"|"MODIFIED_FALSE"|"GETTER_UNKNOWN"|"GETTER_FAILED";
  elapsedMs:number;actionElapsedMs:number;probeCount:number;missingProbes:number;ownerChecks:number;
  baseline:{mtimeNs:string;size:string};observed?:{mtimeNs:string;size:string};
};
const LIMIT_MS=60_000,INTERVAL_MS=250;
/**
 * Opt-in composition: await runNativeSaveWriteBarrier({documentPath,artifactRoot},
 * {assertOwner,readModified,readMetadata,action:originalNativeSave,now,sleep}).
 * WRITE_OBSERVED — только FS evidence; semantic disk/OLE/reopen assertions остаются у теста.
 * Метод не меняет SDK flags, не повторяет Save и не выполняет native действия сам.
 */
export async function runNativeSaveWriteBarrier(options:{documentPath:string;artifactRoot:string},deps:NativeSaveWriteDependencies):Promise<NativeSaveWriteReceipt>{
  const relative=path.relative(options.artifactRoot,options.documentPath);
  if(!path.isAbsolute(options.artifactRoot)||!path.isAbsolute(options.documentPath)||!relative||relative.startsWith("..")||path.isAbsolute(relative)||! /\.(pptx|xlsx)$/.test(options.documentPath))throw new Error("MAC_SAVE_WRITE_PATH_NOT_OWNED");
  let ownerChecks=0;
  const guard=async()=>{await deps.assertOwner();ownerChecks++;};
  const validate=(metadata:NativeSaveFileMetadata)=>{
    if(metadata.canonicalPath!==options.documentPath||metadata.isSymlink!==false||metadata.isFile!==true||typeof metadata.mtimeNs!=="bigint"||metadata.mtimeNs<0n||typeof metadata.size!=="bigint"||metadata.size<=0n)throw new Error("MAC_SAVE_WRITE_METADATA_UNSAFE");
    return metadata;
  };
  await guard();
  let modifiedBefore:boolean|null=null,eligibilityReason:NativeSaveWriteReceipt["eligibilityReason"]="GETTER_UNKNOWN";
  try{const modified=await deps.readModified();if(modified===true||modified===false){modifiedBefore=modified;eligibilityReason=modified?"MODIFIED_TRUE":"MODIFIED_FALSE";}}
  catch{eligibilityReason="GETTER_FAILED";}
  await guard();
  const baseline=Object.freeze({...validate(await deps.readMetadata(options.documentPath))}); // До action ENOENT всегда ошибка.
  await guard();
  const start=deps.now();if(!Number.isFinite(start))throw new Error("MAC_SAVE_WRITE_CLOCK_INVALID");
  await deps.action(); // Оригинальная ошибка native action сохраняется без обёртки.
  await guard();
  let last=start;
  const elapsed=()=>{const now=deps.now();if(!Number.isFinite(now)||now<last)throw new Error("MAC_SAVE_WRITE_CLOCK_INVALID");last=now;return now-start;};
  const actionElapsedMs=elapsed();
  const receipt:NativeSaveWriteReceipt={status:modifiedBefore===false?"NOT_APPLICABLE":modifiedBefore===true?"TIMED_OUT":"UNKNOWN",expectedDocument:path.basename(options.documentPath),modifiedBefore,eligibilityReason,elapsedMs:actionElapsedMs,actionElapsedMs,probeCount:0,missingProbes:0,ownerChecks,baseline:{mtimeNs:String(baseline.mtimeNs),size:String(baseline.size)}};
  if(modifiedBefore!==true)return receipt;
  while(elapsed()<=LIMIT_MS){
    await guard();receipt.ownerChecks=ownerChecks;
    let observed:NativeSaveFileMetadata|undefined;
    try{observed=validate(await deps.readMetadata(options.documentPath));}
    catch(error){if((error as {code?:string}|null)?.code!=="ENOENT")throw error;receipt.missingProbes++;}
    // Ownership ошибки находятся вне atomic-rename ENOENT retry.
    await guard();receipt.ownerChecks=ownerChecks;
    receipt.probeCount++;receipt.elapsedMs=elapsed();
    if(receipt.elapsedMs>LIMIT_MS)break;
    if(observed&&(observed.mtimeNs>baseline.mtimeNs||observed.size!==baseline.size)){
      receipt.status="WRITE_OBSERVED";receipt.observed={mtimeNs:String(observed.mtimeNs),size:String(observed.size)};return receipt;
    }
    if(receipt.elapsedMs>=LIMIT_MS)break;
    const previousElapsed=receipt.elapsedMs;
    await deps.sleep(Math.min(INTERVAL_MS,LIMIT_MS-receipt.elapsedMs));
    if(elapsed()<=previousElapsed)throw new Error("MAC_SAVE_WRITE_CLOCK_NOT_ADVANCING");
  }
  receipt.elapsedMs=elapsed();return receipt;
}
