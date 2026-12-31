import {runSubprocess, type ProcessOutput} from './async-subprocess.js';
import {randomUUID} from 'node:crypto';
import {appendFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
export type FastGroupStatus='PASS'|'FAIL'|'PARTIAL_SKIP'|'NOT_RUN'|'REPORT_MISSING'|'RUN_ERROR';
export type FastChildResult={code:number|null;signal:string|null;log:string};
export type FastSpawn=(command:string,args:string[],options:{cwd:string;env:NodeJS.ProcessEnv;onOutput?:(output:ProcessOutput)=>void})=>Promise<FastChildResult>;
export type FastTiming={startedAt:string;endedAt:string;durationMs:number};
export type FastGroupResult=FastTiming&{group:string;status:FastGroupStatus;code:number|null;report:string;expected:number;unexpected:number;flaky:number;skipped:number;error?:string};
const LOG_LIMIT=1024*1024;
/** Без автоматической отмены дерева Playwright: desktop children сюда не входят. */
export const spawnFastChild:FastSpawn=async(command,args,options)=>{
 const result=await runSubprocess(command,args,options);
 if(result.aborted||result.timedOut)throw Error('FAST_CHILD_INTERRUPTED');
 return result;
};
export type FastProgress={type:'group-start'|'output'|'group-end';group:string;at:string;text?:string;stream?:'stdout'|'stderr';status?:FastGroupStatus};
export async function runFastRegression(options:{root:string;artifactRoot?:string;workers?:[number,number,number];env?:NodeJS.ProcessEnv;onProgress?:(event:FastProgress)=>void},run:FastSpawn=spawnFastChild){
 const runStartedAt=new Date().toISOString(),runStartedMonotonic=performance.now();
 const workers=options.workers??[6,2,2];if(workers.length!==3||!workers.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=8)||workers.reduce((a,b)=>a+b,0)>10)throw Error('TEST_PRECONDITION: максимум10workers,1..8на группу');
 const root=path.resolve(options.root),runRoot=path.join(path.resolve(options.artifactRoot??path.join(root,'artifacts/fast-regression')),randomUUID());await mkdir(runRoot,{recursive:true});
 const progressFile=path.join(runRoot,'progress.ndjson');
 await writeFile(progressFile,'',{flag:'wx'});
 let progressWrites=Promise.resolve();const progressErrors: string[]=[];
 const progress=(event:FastProgress)=>{
   progressWrites=progressWrites.then(()=>appendFile(progressFile,JSON.stringify(event)+'\n')).catch(error=>{progressErrors.push(String(error));});
   try{options.onProgress?.(event);}catch(error){progressErrors.push(String(error));}
 };
 const groups=[{name:'unit',projects:['unit']},{name:'contract-inventory-config',projects:['contract','inventory','config']},{name:'webview-chromium',projects:['webview-chromium']}];
 const clocks=groups.map(()=>({startedAt:new Date().toISOString(),endedAt:'',durationMs:0,monotonic:performance.now()}));
 const settled=await Promise.allSettled(groups.map((group,index)=>(async():Promise<FastGroupResult>=>{const dir=path.join(runRoot,group.name),report=path.join(dir,'report.json');await mkdir(dir,{recursive:true});const base={startedAt:clocks[index]!.startedAt,endedAt:'',durationMs:0,group:group.name,code:null,report,expected:0,unexpected:0,flaky:0,skipped:0};let child:FastChildResult;
 progress({type:'group-start',group:group.name,at:new Date().toISOString()});
 try{child=await run(process.execPath,[path.join(root,'node_modules/@playwright/test/cli.js'),'test',...group.projects.map(p=>'--project='+p),'--workers='+workers[index],'--reporter=line,json','--output='+path.join(dir,'results')],{cwd:root,env:{...(options.env??process.env),PLAYWRIGHT_JSON_OUTPUT_NAME:report},onOutput:output=>progress({type:'output',group:group.name,at:new Date().toISOString(),...output})});await writeFile(path.join(dir,'process.log'),child.log.slice(0,LOG_LIMIT),{flag:'wx'});}catch(error){return{...base,status:'RUN_ERROR',error:String(error)};}
 let stats:Record<string,unknown>,errors:unknown;try{const parsed=JSON.parse(await readFile(report,'utf8'));stats=parsed.stats;errors=parsed.errors;if(!stats||!['expected','unexpected','flaky','skipped'].every(k=>Number.isSafeInteger(stats[k])&&Number(stats[k])>=0))throw Error('Malformed stats');}catch(error){return{...base,code:child.code,status:'REPORT_MISSING',error:String(error)};}
 const counts={expected:Number(stats.expected),unexpected:Number(stats.unexpected),flaky:Number(stats.flaky),skipped:Number(stats.skipped)};
 const status:FastGroupStatus=child.code!==0||child.signal||counts.unexpected||counts.flaky||Array.isArray(errors)&&errors.length?'FAIL':counts.skipped?'PARTIAL_SKIP':counts.expected?'PASS':'NOT_RUN';return{...base,...counts,code:child.code,status};})().then(result=>{progress({type:'group-end',group:group.name,at:new Date().toISOString(),status:result.status});return result;}).finally(()=>{const clock=clocks[index]!;clock.endedAt=new Date().toISOString();clock.durationMs=performance.now()-clock.monotonic;})));
 const results=settled.map((value,index):FastGroupResult=>{const {startedAt,endedAt,durationMs}=clocks[index]!;return{...(value.status==='fulfilled'?value.value:{group:groups[index]!.name,status:'RUN_ERROR',code:null,report:path.join(runRoot,groups[index]!.name,'report.json'),expected:0,unexpected:0,flaky:0,skipped:0,error:String(value.reason)}),startedAt,endedAt,durationMs};});
 await progressWrites;
 const exitCode=progressErrors.length?1:results.some(r=>['FAIL','REPORT_MISSING','RUN_ERROR'].includes(r.status))?1:results.some(r=>r.status!=='PASS')?2:0;
 const summary={runRoot,progressFile,progressErrors,workers,results,exitCode,startedAt:runStartedAt,endedAt:new Date().toISOString(),durationMs:performance.now()-runStartedMonotonic};await writeFile(path.join(runRoot,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});return summary;
}
