import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {expect,test} from '@playwright/test';
import {runFastRegression,type FastSpawn,type FastProgress} from '../../../../src/config/fast-regression-runner.js';
async function isolated(run:(root:string)=>Promise<void>){const root=await mkdtemp(path.join(os.tmpdir(),'fast-regression-unit-'));if(path.dirname(root)!==os.tmpdir()||!path.basename(root).startsWith('fast-regression-unit-'))throw Error('cleanup guard');try{await run(root);}finally{await rm(root,{recursive:true,force:true});}}
function fake(statuses:string[],seen:string[]):FastSpawn{let release!:()=>void;const barrier=new Promise<void>(r=>{release=r;});return async(command,args,options)=>{expect(command).toBe(process.execPath);expect(args.some(x=>x.includes('desktop-office'))).toBe(false);const i=args.includes('--project=unit')?0:args.includes('--project=contract')?1:2,report=options.env.PLAYWRIGHT_JSON_OUTPUT_NAME!;seen.push(report);if(seen.length===3)release();await barrier;const status=statuses[i]??'pass';if(status==='missing')return{code:0,signal:null,log:'closed'};await mkdir(path.dirname(report),{recursive:true});await writeFile(report,JSON.stringify({stats:{expected:status==='skip'?0:1,unexpected:status==='fail'?1:0,flaky:0,skipped:status==='skip'?2:0},errors:[]}));return{code:status==='exit'?1:0,signal:null,log:'closed'};};}
test('fast runner: 3реальных childcontracts асинхронны, UUID outputs/report/log не пересекаются',async()=>isolated(async root=>{const seen:string[]=[],first=await runFastRegression({root},fake([],seen));expect(first.exitCode).toBe(0);for(const timing of [first,...first.results]){expect(timing.durationMs).toBeGreaterThanOrEqual(0);expect(Number.isFinite(Date.parse(timing.startedAt))).toBe(true);expect(Number.isFinite(Date.parse(timing.endedAt))).toBe(true);}expect(new Set(seen).size).toBe(3);for(const group of first.results)expect(await readFile(path.join(path.dirname(group.report),'process.log'),'utf8')).toBe('closed');const second=await runFastRegression({root},fake([],[]));expect(second.runRoot).not.toBe(first.runRoot);}));
for(const status of ['fail','exit','missing','skip'])test('fast runner: '+status+' отдельно отPASS',async()=>isolated(async root=>{const result=await runFastRegression({root},fake([status],[]));expect(result.exitCode).toBe(status==='skip'?2:1);expect(result.results[0]!.status).toBe(status==='skip'?'PARTIAL_SKIP':status==='missing'?'REPORT_MISSING':'FAIL');expect(result.results.slice(1).every(r=>r.status==='PASS')).toBe(true);}));
test('fast runner: общий worker budget отклоняет oversubscription до spawn',async()=>{await expect(runFastRegression({root:'.',workers:[8,8,8]},async()=>{throw Error('must not spawn');})).rejects.toThrow('10workers');});

test('fast runner: spawn rejection даёт RUN_ERROR, siblings завершаются и progress сохраняется',async()=>isolated(async root=>{
 const completed:string[]=[],events:FastProgress[]=[];
 const runner:FastSpawn=async(_command,args,options)=>{
  if(args.includes('--project=unit'))throw Object.assign(new Error('literal spawn failure'),{code:'ENOENT'});
  const group=args.includes('--project=contract')?'contract-inventory-config':'webview-chromium';
  await writeFile(options.env.PLAYWRIGHT_JSON_OUTPUT_NAME!,JSON.stringify({stats:{expected:1,unexpected:0,flaky:0,skipped:0},errors:[]}));
  completed.push(group);return{code:0,signal:null,log:'sibling completed'};
 };
 const summary=await runFastRegression({root,onProgress:event=>{events.push(event);}},runner);
 expect(summary.exitCode).toBe(1);
 expect(summary.results[0]).toMatchObject({group:'unit',status:'RUN_ERROR',code:null});
 expect(summary.results[0]!.error).toContain('literal spawn failure');
 expect(summary.results.slice(1).every(result=>result.status==='PASS')).toBe(true);
 expect(completed.sort()).toEqual(['contract-inventory-config','webview-chromium']);
 expect(events.filter(event=>event.type==='group-end')).toHaveLength(3);
 const stored=(await readFile(summary.progressFile,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 expect(stored).toEqual(events);
}));


test('progress: быстрый FAIL и output видны до медленной группы, NDJSON на диске',async()=>isolated(async root=>{
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const events: FastProgress[]=[];
 const runner:FastSpawn=async(_command,args,options)=>{
   const unit=args.includes('--project=unit');
   if(!unit)await gate;
   options.onOutput?.({stream:'stdout',text:unit?'early failure':'late result'});
   await mkdir(path.dirname(options.env.PLAYWRIGHT_JSON_OUTPUT_NAME!),{recursive:true});
   await writeFile(options.env.PLAYWRIGHT_JSON_OUTPUT_NAME!,JSON.stringify({stats:{expected:unit?0:1,unexpected:unit?1:0,flaky:0,skipped:0},errors:[]}));
   return{code:unit?1:0,signal:null,log:unit?'early failure':'late result'};
 };
 const summary=await runFastRegression({root,onProgress:event=>{events.push(event);if(event.type==='group-end'&&event.group==='unit'){
   expect(event.status).toBe('FAIL');expect(events.some(e=>e.type==='output'&&e.text==='early failure')).toBe(true);
   expect(events.some(e=>e.type==='group-end'&&e.group!=='unit')).toBe(false);release();
 }}},runner);
 expect(summary.exitCode).toBe(1);expect(summary.results.slice(1).every(r=>r.status==='PASS')).toBe(true);
 const stored=(await readFile(summary.progressFile,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 expect(stored).toEqual(events);expect(stored.filter(e=>e.type==='group-end')).toHaveLength(3);
}));
test('ошибка progress observer не даёт PASS и не отменяет siblings',async()=>isolated(async root=>{
 const result=await runFastRegression({root,onProgress:()=>{throw Error('BROKEN_PROGRESS');}},fake([],[]));
 expect(result.exitCode).toBe(1);expect(result.results.every(r=>r.status==='PASS')).toBe(true);
 expect(result.progressErrors.length).toBeGreaterThan(0);
}));

test('default subprocess исполняет безопасный stub pipeline и публикует реальные streams',async()=>isolated(async root=>{
 const cli=path.join(root,'node_modules/@playwright/test/cli.js');await mkdir(path.dirname(cli),{recursive:true});
 await writeFile(cli,'const fs=require("fs");console.log("literal-test-result");fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME,JSON.stringify({stats:{expected:1,unexpected:0,flaky:0,skipped:0},errors:[]}));');
 const events:FastProgress[]=[];
 const result=await runFastRegression({root,workers:[1,1,1],onProgress:event=>{events.push(event);}});
 expect(result.exitCode).toBe(0);expect(result.progressErrors).toEqual([]);
 for(const group of result.results){
  const start=events.findIndex(e=>e.group===group.group&&e.type==='group-start');
  const output=events.findIndex(e=>e.group===group.group&&e.type==='output'&&e.text?.includes('literal-test-result'));
  const end=events.findIndex(e=>e.group===group.group&&e.type==='group-end');
  expect(output).toBeGreaterThan(start);expect(end).toBeGreaterThan(output);
 }
}));

test('недоступный progress файл не даёт успешного summary',async()=>isolated(async root=>{
 const delegate=fake([],[]);let release!:()=>void;const siblings=new Promise<void>(resolve=>{release=resolve;});
 const run:FastSpawn=async(command,args,options)=>{
  const result=await delegate(command,args,options);
  if(args.includes('--project=unit')){
   const progress=path.join(path.dirname(path.dirname(options.env.PLAYWRIGHT_JSON_OUTPUT_NAME!)),'progress.ndjson');
   await expect.poll(async()=> (await readFile(progress,'utf8')).trim().split('\n').filter(Boolean).length).toBe(3);
   await rm(progress);await mkdir(progress);
  }else await siblings;
  return result;
 };
 const summary=await runFastRegression({root,onProgress:event=>{if(event.type==='group-end'&&event.group==='unit')release();}},run);
 expect(summary.exitCode).toBe(1);expect(summary.progressErrors.length).toBeGreaterThan(0);
 expect(summary.results.every(r=>r.status==='PASS')).toBe(true);
}));
