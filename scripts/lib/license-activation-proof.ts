import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export interface ActivationProofSnapshot { root:string; startedAt:number; names:ReadonlySet<string> }
const pattern=/^bar-license-session-activation-(\d+)\.json$/;
/** До запуска child: старый passed-файл не доказывает новую активацию. */
export async function captureActivationProof(root:string):Promise<ActivationProofSnapshot>{
 const startedAt=Date.now(),names=await readdir(root);
 return {root:path.resolve(root),startedAt,names:new Set(names.filter(name=>pattern.test(name)))};
}
/** Только новый однозначный run с production scenario/role/presentation identity. */
export async function readFreshActivationStatus(before:ActivationProofSnapshot):Promise<string|undefined>{
 const names=(await readdir(before.root)).filter(name=>pattern.test(name)&&!before.names.has(name));
 if(names.length!==1)return undefined;
 const name=names[0]!,runId=Number(pattern.exec(name)![1]);
 if(!Number.isSafeInteger(runId)||runId<before.startedAt)return undefined;
 const raw:unknown=JSON.parse(await readFile(path.join(before.root,name),'utf8'));
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return undefined;
 const value=raw as Record<string,unknown>;
 if(value.scenarioId!=='bar.transition.license.session-activation'||value.initialRole!=='FREE'||value.finalRole!=='ENTERPRISE'||typeof value.presentationPath!=='string')return undefined;
 if(path.resolve(value.presentationPath)!==path.join(before.root,`bar-license-session-activation-${runId}.pptx`))return undefined;
 return typeof value.status==='string'?value.status:undefined;
}
