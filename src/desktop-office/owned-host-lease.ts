import {randomUUID} from 'node:crypto';
import {mkdir,writeFile,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
export interface HostLease {release():Promise<void>;quarantine(error:unknown):Promise<void>}
/** Межпроцессная fail-closed lease; quarantine требует ручного разбора, stale не удаляется. */
export async function acquireWindowsHostLease(family:string):Promise<HostLease>{
 const root=join(tmpdir(),'slider-windows-owned-host-leases');await mkdir(root,{recursive:true});
 const directory=join(root,family);await mkdir(directory).catch(error=>{throw Error(`TEST_PRECONDITION: host family lease занята: ${family}`,{cause:error});});
 return {release:async()=>{await rmdir(directory);},quarantine:async(error)=>{await writeFile(join(directory,'quarantine.json'),JSON.stringify({runId:randomUUID(),at:new Date().toISOString(),reason:error instanceof Error?error.message:'cleanup failed'}));}};
}
