import {test,expect} from '@playwright/test';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import ExcelJS from 'exceljs';
import {createHash} from 'node:crypto';
import {parseRegressionPlan,regressionReportStatus,runRegressionPlan,type RegressionJob,type PlanSpawn} from '../../src/config/regression-plan.js';
const job=(id:string,extra:Partial<RegressionJob>={}):RegressionJob=>({id,command:'$node',args:['literal','A & B'],dependsOn:[],resources:[],report:'result.json',reportKind:'receipt',native:false,...extra});
const plan=(jobs:RegressionJob[],concurrency=2)=>({version:1 as const,concurrency,jobs});
const success={status:'PASS',expected:1,passed:1,failed:0,skipped:0,cleanup:{status:'PASS'}};
const child={code:0,signal:null,pid:1,stdout:'',stderr:'',log:'safe',truncated:false,timedOut:false,aborted:false};

for(const reason of ['DUPLICATE_PROFILE','EMPTY_MATRIX']){
 test(`матрица ${reason} останавливает задание до запуска процесса`,async()=>{
  await fixture(async root=>{
   const row={caseId:'P-28670-03',platform:'macos',product:'office',sourceHost:'Excel',targetHost:'PowerPoint',build:'99006'};
   const rows=reason==='EMPTY_MATRIX'?[]:[row,row];
   await writeFile(path.join(root,'matrix.json'),JSON.stringify(rows));
   let starts=0;
   const matrix=job('matrix',{env:{CHARTS_MATRIX:'matrix.json'}});
   const result=await runRegressionPlan({root,plan:plan([matrix])},async()=>{starts++;return child;});
   expect(starts).toBe(0);
   expect(result.results[0]?.status).toBe('NOT_RUN');
   expect(result.results[0]?.error).toContain(reason);
  });
 });
}

test('до запуска хоста видны все ошибки комплекта, независимое задание выполняется',async()=>{
 await fixture(async root=>{
  const book=new ExcelJS.Workbook();
  book.addWorksheet('Данные').getCell('B2').value=12;
  const bytes=await book.xlsx.writeBuffer();
  await writeFile(path.join(root,'data.xlsx'),new Uint8Array(bytes));
  const hash=createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
  const input={file:'data.xlsx',sheet:'Данные',range:'A1:B2',sha256:hash};
  const save=async(inputs:unknown[])=>writeFile(path.join(root,'inputs.json'),JSON.stringify({jobId:'cf',inputs}));
  await save([{...input,file:'missing.xlsx'},{...input,sheet:'Другой',oracle:true}]);
  await writeFile(path.join(root,'data.xlsx.oracle.json'),JSON.stringify({sourceSha256:'0'.repeat(64)}));
  const jobs=[job('cf',{native:true,resources:['focus'],env:{CHARTS_INPUTS:'inputs.json',SLIDER_R7_ARTIFACT_ROOT:root}}),job('unit')];
  const started:string[]=[];
  const run=()=>runRegressionPlan({root,plan:plan(jobs)},async(_,__,opts)=>{
   started.push(path.basename(opts.env!.CHARTS_RUN_ROOT!));
   await writeFile(opts.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));
   return child;
  });
  const result=await run();
  expect(started).toEqual(['unit']);
  expect(result.results.map(x=>x.status)).toEqual(['NOT_RUN','PASS']);
  for(const reason of ['missing.xlsx','SHEET','ORACLE_HASH'])expect(result.results[0]?.error).toContain(reason);
  await save([input]);
  expect((await run()).exitCode).toBe(0);
  expect(started).toContain('cf');
 });
});

test('один сценарий на двух сборках: счётчики не заменяют подтверждение каждой поставки',async()=>{
 await fixture(async root=>{
  const profile={caseId:'P-28670-03',platform:'macos',product:'office',sourceHost:'Excel',targetHost:'PowerPoint'};
  const old={...profile,build:'98998'},current={...profile,build:'99006'};
  await writeFile(path.join(root,'matrix.json'),JSON.stringify([old,current]));
  const run=(coverage:unknown)=>runRegressionPlan({root,plan:plan([job('builds',{env:{CHARTS_MATRIX:'matrix.json'}})])},async(_,__,opts)=>{
   await writeFile(opts.env!.CHARTS_JOB_REPORT!,JSON.stringify({...success,expected:2,passed:2,coverage}));
   return child;
  });
  const a={...old,status:'PASS'},b={...current,status:'PASS'};
  expect((await run([b,a])).status).toBe('PASS');
  for(const row of [a,{...b,targetHost:'Excel'},{...b,sourceHost:'PowerPoint'},{...b,product:'r7'},
   {...b,caseId:'P-28670-04'},...['SKIP','FAIL','NOT_RUN','TESTABILITY_GAP'].map(status=>({...b,status}))]){
   const result=await run([a,row]);
   expect(result.status).toBe('INCOMPLETE');
   expect(result.results[0]?.error).toContain('UNCONFIRMED:');
   expect(result.results[0]?.error).toMatch(/MISSING: .*99006/);
  }
  expect((await run([a,b,b])).results[0]?.error).toMatch(/UNCONFIRMED: .*99006/);
  expect((await run(undefined)).results[0]?.error).toBe('MISSING_COVERAGE');
  expect((await run([a,{...b,build:' '}])).results[0]?.error).toContain('INVALID_PROFILE');
 });
});

test('две успешные строки одной сборки не заменяют второй профиль',async()=>{
 await fixture(async root=>{
  const row={caseId:'CF',platform:'windows',product:'office',sourceHost:'Excel',targetHost:'PowerPoint',build:'12'};
  const other={...row,platform:'macos'};
  await writeFile(path.join(root,'matrix.json'),JSON.stringify([row,other]));
  const run=(rows:unknown[])=>runRegressionPlan({root,plan:plan([job('profiles',{env:{CHARTS_MATRIX:'matrix.json'}})])},async(_,__,opts)=>{
   await writeFile(opts.env!.CHARTS_JOB_REPORT!,JSON.stringify({...success,expected:2,passed:2,coverage:rows}));
   return child;
  });
  const pass={...row,status:'PASS'},mac={...other,status:'PASS'};
  expect((await run([pass,pass])).status).toBe('INCOMPLETE');
  expect((await run([pass,{...mac,build:'11'}])).status).toBe('INCOMPLETE');
  expect((await run([pass,mac])).status).toBe('PASS');
 });
});
async function fixture(run:(root:string)=>Promise<void>){const root=await mkdtemp(path.join(os.tmpdir(),'regression-plan-'));try{await run(root);}finally{await rm(root,{recursive:true,force:true});}}
for(const [name,value] of Object.entries({empty:plan([]),duplicate:plan([job('a'),job('a')]),cycle:plan([job('a',{dependsOn:['b']}),job('b',{dependsOn:['a']})]),unknownDependency:plan([job('a',{dependsOn:['missing']})]),nativeNoResource:plan([job('a',{native:true})]),unsafeReport:plan([job('a',{report:'../shared.json'})]),unknownField:{...plan([job('a')]),typo:true},badConcurrency:plan([job('a')],0)}))test(`plan отклоняет ${name}`,()=>{expect(()=>parseRegressionPlan(value)).toThrow();});
test('неизменяемые literal аргументы и собственный report',async()=>{await fixture(async root=>{
 const original=plan([job('a',{env:{SAFE:'{runRoot}',PLAYWRIGHT_JSON_OUTPUT_DIR:'wrong'}})]);const before=JSON.stringify(original);
 const run:PlanSpawn=async(command,args,options)=>{expect(command).toBe(process.execPath);expect(args).toEqual(['literal','A & B']);expect(options.timeoutMs).toBeUndefined();expect(options.signal).toBeUndefined();expect(options.env!.SAFE).toBe(options.env!.CHARTS_RUN_ROOT);expect(options.env).not.toHaveProperty('PLAYWRIGHT_JSON_OUTPUT_DIR');await writeFile(options.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));return child;};
 const result=await runRegressionPlan({root,plan:original},run);expect(result.status).toBe('PASS');expect(JSON.stringify(original)).toBe(before);
 expect(await readFile(result.progressFile,'utf8')).toContain('job-start');
});});
test('независимые jobs запускаются до завершения siblings',async()=>{await fixture(async root=>{
 let started=0;let release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});
 const result=await runRegressionPlan({root,plan:plan([job('a'),job('b')])},async(_c,_a,options)=>{if(++started===2)release();await gate;await writeFile(options.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));return child;});
 expect(started).toBe(2);expect(result.results.map(r=>r.status)).toEqual(['PASS','PASS']);
});});
test('одинаковый ресурс и зависимые шаги сохраняют порядок',async()=>{await fixture(async root=>{
 const events:string[]=[];let active=0;
 const result=await runRegressionPlan({root,plan:plan([job('a',{resources:['desktop']}),job('b',{resources:['desktop']}),job('c',{dependsOn:['a','b']})],3)},async(_c,_a,options)=>{expect(active).toBe(0);active++;events.push(path.basename(options.env!.CHARTS_RUN_ROOT!));await writeFile(options.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));active--;return child;});
 expect(events).toEqual(['a','b','c']);expect(result.status).toBe('PASS');
});});
test('ошибка не отменяет независимый sibling, зависимый NOT_RUN',async()=>{await fixture(async root=>{
 const seen:string[]=[];const result=await runRegressionPlan({root,plan:plan([job('bad'),job('sibling'),job('dependent',{dependsOn:['bad']})])},async(_c,_a,o)=>{const id=path.basename(o.env!.CHARTS_RUN_ROOT!);seen.push(id);if(id==='bad')throw Error('ENOENT');await writeFile(o.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));return child;});
 expect([...seen].sort()).toEqual(['bad','sibling']);expect(result.results.map(r=>r.status)).toEqual(['RUN_ERROR','PASS','NOT_RUN']);expect(result.exitCode).toBe(1);
});});
test('cleanup FAIL quarantines конфликтующий ресурс, но не соседний',async()=>{await fixture(async root=>{
 const result=await runRegressionPlan({root,plan:plan([job('bad',{native:true,resources:['desktop']}),job('blocked',{resources:['desktop']}),job('independent')])},async(_c,_a,o)=>{const id=path.basename(o.env!.CHARTS_RUN_ROOT!);await writeFile(o.env!.CHARTS_JOB_REPORT!,JSON.stringify(id==='bad'?{...success,cleanup:{status:'FAIL'}}:success));return child;});
 expect(result.results.map(r=>r.status)).toEqual(['FAIL','NOT_RUN','PASS']);
});});
for(const mode of ['missing','skip','zero','nonzero','signal','truncated','observer'] as const)test(`не получает PASS: ${mode}`,async()=>{await fixture(async root=>{
 const result=await runRegressionPlan({root,plan:plan([job('a')]),onProgress:()=>{if(mode==='observer')throw Error('observer failed');}},async(_c,_a,o)=>{if(mode!=='missing')await writeFile(o.env!.CHARTS_JOB_REPORT!,JSON.stringify(mode==='skip'?{...success,skipped:1}:mode==='zero'?{...success,passed:0,expected:0}:success));return {...child,...(mode==='nonzero'?{code:7}:mode==='signal'?{signal:'SIGTERM' as const}:mode==='truncated'?{truncated:true}:{})};});expect(result.status).not.toBe('PASS');
});});
test('report guards отличают collection, partial и настоящий PASS',()=>{
 expect(regressionReportStatus({status:'COLLECT_ONLY',selected:2,exitCode:0},{reportKind:'architecture',native:false}).status).toBe('INCOMPLETE');
 expect(regressionReportStatus({status:'PASS',selected:2,ids:['a','b'],exitCode:0},{reportKind:'architecture',native:false}).status).toBe('PASS');
 expect(regressionReportStatus(success,{reportKind:'receipt',native:true}).status).toBe('PASS');
 expect(regressionReportStatus({...success,cleanup:undefined},{reportKind:'receipt',native:true}).cleanupFailed).toBe(true);
 expect(()=>regressionReportStatus({...success,expected:2},{reportKind:'receipt',native:false})).toThrow('EXPECTED_MISMATCH');
});
test('Playwright stats без реальных passed results не считаются PASS',()=>{
 const valid={errors:[],stats:{expected:1,unexpected:0,flaky:0,skipped:0},suites:[{specs:[{id:'one',tests:[{expectedStatus:'passed',status:'expected',results:[{status:'passed'}]}]}]}]};
 expect(regressionReportStatus(valid,{reportKind:'playwright',native:false}).status).toBe('PASS');
 for(const patch of [{suites:undefined},{suites:[]},{stats:{...valid.stats,expected:2}},{suites:[{specs:[{id:'one',tests:[]}]}]},{suites:[{specs:[{id:'one',tests:[{expectedStatus:'failed',status:'expected',results:[{status:'failed'}]}]}]}]}])expect(()=>regressionReportStatus({...valid,...patch},{reportKind:'playwright',native:false})).toThrow();
 expect(regressionReportStatus({...success,cleanup:{status:'FAIL'}},{reportKind:'receipt',native:false}).status).toBe('FAIL');
});
test('ресурс с краевыми пробелами не создаёт независимый lock',()=>{
 for(const key of [' desktop','desktop ','\tdesktop','desktop\n'])expect(()=>parseRegressionPlan(plan([job('a',{resources:[key]})]))).toThrow('RESOURCE');
 expect(parseRegressionPlan(plan([job('a',{resources:['desktop-input']})])).jobs[0]!.resources).toEqual(['desktop-input']);
});
test('async observer завершается по порядку событий до summary',async()=>{await fixture(async root=>{
 const events:string[]=[];let release:()=>void=()=>{},entered:()=>void=()=>{};
 const gate=new Promise<void>(resolve=>{release=resolve;}),first=new Promise<void>(resolve=>{entered=resolve;});
 const result=await runRegressionPlan({root,plan:plan([job('a')]),onProgress:async event=>{events.push('begin:'+event.type);if(event.type==='job-start'){entered();await gate;}await Promise.resolve();events.push('end:'+event.type);}},async(_c,_a,options)=>{await first;options.onOutput?.({stream:'stdout',text:'live'});release();await writeFile(options.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));return child;});
 expect(result.status).toBe('PASS');expect(events).toEqual(['begin:job-start','end:job-start','begin:output','end:output','begin:job-end','end:job-end']);
});});
test('async observer rejection сохраняется и запрещает общий PASS',async()=>{await fixture(async root=>{
 let release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});
 const failure=gate.then(()=>{throw Error('async observer failed');});failure.catch(()=>{});
 const result=await runRegressionPlan({root,plan:plan([job('a')]),onProgress:event=>event.type==='job-start'?failure:undefined},async(_c,_a,options)=>{release();await writeFile(options.env!.CHARTS_JOB_REPORT!,JSON.stringify(success));return child;});
 expect(result.status).toBe('FAIL');expect(result.exitCode).toBe(1);expect(result.progressErrors).toContain('Error: async observer failed');expect(result.results[0]!.status).toBe('PASS');
});});
