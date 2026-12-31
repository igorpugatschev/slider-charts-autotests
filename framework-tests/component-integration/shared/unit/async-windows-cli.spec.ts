import {mkdtemp,mkdir,writeFile,readFile,rm,access,realpath} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {ESLint} from 'eslint';
import {test,expect} from '@playwright/test';
import {runSubprocess} from '../../../../src/config/async-subprocess.js';
import {holdLicenseRunLock} from '../../../../src/r7/license-run-lock.js';

const root=process.cwd(),tsx=import.meta.resolve('tsx');
const simple=[
 ['percent-core','percent-core-runtime',null],
 ['percent-label-format','percent-label-format-regression',null],
 ['percent-label-layout','percent-label-layout-regression',null],
 ['percent-scale-range','percent-scale-range-regression',null],
 ['percent-xlsx-lifecycle','bar-xlsx-number-formats','100percent']
] as const;
const lifecycle=[
 ['percent-close-without-save','bar-close-without-save-diagnostic',false,'100percent'],
 ['percent-data-undo-redo','percent-data-undo-redo',false,null],
 ['percent-crash-recovery','percent-crash-recovery',false,null],
 ['percent-free-watermark','percent-free-watermark',false,null],
 ['percent-xlsx-break-restore','percent-xlsx-break-restore',true,null]
] as const;
const remaining=[
 ['percent-formulas',['test','--project=r7-desktop','--workers=1','tests/r7-desktop/bar-formulas-regression.spec.ts'],'SLIDER_FORMULA_CHART_TYPE'],
 ['percent-invalid-key',['test','--project=r7-desktop','tests/r7-desktop/bar-license-invalid-key.spec.ts'],'SLIDER_R7_CHART_TYPE'],
 ['percent-opened-workbook',['test','--project=r7-desktop','tests/r7-desktop/bar-opened-excel-workbook-link.spec.ts'],'SLIDER_OPENED_WORKBOOK_CHART_TYPE'],
 ['percent-visual',['test','--project=r7-desktop','tests/r7-desktop/percent-visual-baseline.spec.ts'],null],
 ['percent-xlsx-color-hash',['test','--project=r7-desktop','--workers=1','tests/r7-desktop/bar-xlsx-color-hash.spec.ts'],'SLIDER_XLSX_COLOR_CHART_TYPE'],
 ['percent-xlsx-format-matrix',['test','--project=r7-desktop','tests/r7-desktop/bar-xlsx-number-format-matrix.spec.ts'],'SLIDER_XLSX_CHART_TYPE'],
 ['percent-xlsx-formulas',['test','tests/r7-desktop/bar-xlsx-formulas.spec.ts','--project=r7-desktop','--workers=1'],'SLIDER_XLSX_FORMULA_CHART_TYPE'],
 ['percent-xlsx-local-link',['test','--project=r7-desktop','tests/r7-desktop/percent-xlsx-local-link.spec.ts'],null],
 ['percent-xlsx-path-change',['test','--project=r7-desktop','tests/r7-desktop/percent-xlsx-path-change.spec.ts'],null]
] as const;
const chartKeys=['SLIDER_FORMULA_CHART_TYPE','SLIDER_R7_CHART_TYPE','SLIDER_OPENED_WORKBOOK_CHART_TYPE','SLIDER_XLSX_COLOR_CHART_TYPE','SLIDER_XLSX_CHART_TYPE','SLIDER_XLSX_FORMULA_CHART_TYPE'];
const incomingChartEnv=Object.fromEntries(chartKeys.map(key=>[key,'line']));
const names=[...simple.map(([name])=>name),...lifecycle.map(([name])=>name),...remaining.map(([name])=>name),'regression'];
const stub=`const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{const env=process.env,role=env.SLIDER_R7_ROLE,active=path.join(env.STUB_WORKSPACE,'active'),journal=path.join(env.STUB_WORKSPACE,'journal.ndjson');
const held=await fs.open(active,'wx');await held.close();
const lock=await fs.readFile(path.join(env.SLIDER_R7_ARTIFACT_ROOT,'.r7-license-run.lock'),'utf8').then(JSON.parse,e=>{if(e.code==='ENOENT')return null;throw e;});
await fs.appendFile(journal,JSON.stringify({event:'start',role})+'\\n');
console.log(JSON.stringify({args:process.argv.slice(2),enabled:env.SLIDER_R7_RUNNER_ENABLED,role,type:env.SLIDER_XLSX_CHART_TYPE??null,closeType:env.SLIDER_CLOSE_CHART_TYPE??null,sentinel:env.STUB_SENTINEL,lock,...(env.STUB_CAPTURE_CHART_ENV==='true'?{cwd:process.cwd(),chartEnv:Object.fromEntries(${JSON.stringify(chartKeys)}.map(key=>[key,env[key]]))}:{})}));console.error('literal-stderr');
await new Promise(resolve=>setTimeout(resolve,20));await fs.appendFile(journal,JSON.stringify({event:'end',role})+'\\n');await fs.unlink(active);
process.exitCode=Number(env['STUB_EXIT_'+role]??env.STUB_EXIT??'0');})().catch(error=>{console.error(error);process.exitCode=1;});`;

async function temporary(action:(dir:string)=>Promise<void>){
 const dir=await mkdtemp(path.join(os.tmpdir(),'async-cli-windows-'));
 try{const cli=path.join(dir,'node_modules/@playwright/test/cli.js');await mkdir(path.dirname(cli),{recursive:true});await writeFile(cli,stub);await action(dir);}
 finally{await rm(dir,{recursive:true,force:true});}
}
function environment(dir:string,extra:NodeJS.ProcessEnv={}){return{...process.env,SLIDER_R7_ROLE:'FREE',SLIDER_R7_RUNNER_ENABLED:'false',SLIDER_XLSX_CHART_TYPE:undefined,SLIDER_CLOSE_CHART_TYPE:undefined,SLIDER_R7_ARTIFACT_ROOT:dir,STUB_WORKSPACE:dir,STUB_SENTINEL:'literal-parent-value',STUB_EXIT:'0',...extra};}
function invoke(name:string,dir:string,argv:string[]=[],extra:NodeJS.ProcessEnv={},imports:string[]=[]){return runSubprocess(process.execPath,['--import',tsx,...imports.flatMap(item=>['--import',item]),path.join(root,`scripts/run-r7-${name}.ts`),...argv],{cwd:dir,env:environment(dir,extra)});}
const rows=(stdout:string)=>stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line) as {args:string[];enabled:string;role:string;type:string|null;closeType:string|null;sentinel:string;lock:null|{label:string;pid:number};cwd?:string;chartEnv?:Record<string,string>});
async function absent(file:string){await expect(access(file)).rejects.toMatchObject({code:'ENOENT'});}

for(const [name,spec,type]of simple)for(const code of [0,7])test(`${name}: literal stub exit${code}, argv/env/streams`,async()=>temporary(async dir=>{
 const result=await invoke(name,dir,[],{STUB_EXIT:String(code)});
 expect(result.code).toBe(code);expect(result.stderr).toContain('literal-stderr');
 expect(rows(result.stdout)).toEqual([{args:['test','--project=r7-desktop',`tests/r7-desktop/${spec}.spec.ts`],enabled:'true',role:'FREE',type,closeType:null,sentinel:'literal-parent-value',lock:null}]);
 await absent(path.join(dir,'active'));await absent(path.join(dir,'.r7-license-run.lock'));
}));

for(const [name,spec,projectFirst,closeType]of lifecycle)for(const role of ['FREE','ENTERPRISE'])for(const code of [0,7])test(`${name}: ${role} exit${code}, порядок argv и inherited env`,async()=>temporary(async dir=>{
 const result=await invoke(name,dir,[],{STUB_EXIT:String(code),SLIDER_R7_ROLE:role});
 const args=projectFirst?['test','--project=r7-desktop',`tests/r7-desktop/${spec}.spec.ts`]:['test',`tests/r7-desktop/${spec}.spec.ts`,'--project=r7-desktop','--workers=1'];
 expect(result.code).toBe(code);expect(result.stderr).toContain('literal-stderr');
 expect(rows(result.stdout)).toEqual([{args,enabled:'true',role,type:null,closeType,sentinel:'literal-parent-value',lock:null}]);
 expect((await readFile(path.join(dir,'journal.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))).toEqual([{event:'start',role},{event:'end',role}]);
 await absent(path.join(dir,'active'));await absent(path.join(dir,'.r7-license-run.lock'));
}));

for(const [name,args,chartKey]of remaining)for(const role of ['FREE','ENTERPRISE'])for(const code of [0,7])test(`${name}: ${role} exit${code}, literal args/cwd и env collision`,async()=>temporary(async dir=>{
 const result=await invoke(name,dir,[],{...incomingChartEnv,STUB_CAPTURE_CHART_ENV:'true',SLIDER_R7_ROLE:role,STUB_EXIT:String(code)});
 const expectedChart={...incomingChartEnv,...(chartKey?{[chartKey]:'100percent'}:{})};
 expect(result.code).toBe(code);expect(result.stderr).toContain('literal-stderr');
 expect(rows(result.stdout)).toEqual([{args,enabled:'true',role,type:expectedChart.SLIDER_XLSX_CHART_TYPE,closeType:null,sentinel:'literal-parent-value',lock:null,cwd:await realpath(dir),chartEnv:expectedChart}]);
 expect((await readFile(path.join(dir,'journal.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))).toEqual([{event:'start',role},{event:'end',role}]);
 await absent(path.join(dir,'active'));await absent(path.join(dir,'.r7-license-run.lock'));
}));

for(const role of ['FREE','ENTERPRISE'])for(const code of [0,7])test(`percent-visual: --missing один раз, прочие flags не пересылаются; ${role} exit${code}`,async()=>temporary(async dir=>{
 const result=await invoke('percent-visual',dir,['--missing','--ignored','--missing'],{SLIDER_R7_ROLE:role,STUB_EXIT:String(code)});
 expect(result.code).toBe(code);expect(rows(result.stdout)).toHaveLength(1);
 expect(rows(result.stdout)[0]!.args).toEqual(['test','--project=r7-desktop','tests/r7-desktop/percent-visual-baseline.spec.ts','--update-snapshots=missing']);
 expect(rows(result.stdout)[0]!.role).toBe(role);expect(result.stderr).toContain('literal-stderr');await absent(path.join(dir,'active'));
}));

test('ordered roles: default FREE→ENTERPRISE, без overlap; lock только ENTERPRISE',async()=>temporary(async dir=>{
 const result=await invoke('regression',dir);expect(result.code).toBe(0);
 const actual=rows(result.stdout);expect(actual.map(row=>row.role)).toEqual(['FREE','ENTERPRISE']);
 for(const row of actual){expect(row.args).toEqual(['test','--project=r7-desktop','tests/r7-desktop/bar-regression-smoke.spec.ts']);expect(row.enabled).toBe('true');expect(row.sentinel).toBe('literal-parent-value');}
 expect(actual[0]!.lock).toBeNull();expect(actual[1]!.lock).toMatchObject({label:'enterprise-functional-active',pid:result.pid});
 expect((await readFile(path.join(dir,'journal.ndjson'),'utf8')).trim().split('\n').map(line=>JSON.parse(line))).toEqual([{event:'start',role:'FREE'},{event:'end',role:'FREE'},{event:'start',role:'ENTERPRISE'},{event:'end',role:'ENTERPRISE'}]);
 await absent(path.join(dir,'active'));await absent(path.join(dir,'.r7-license-run.lock'));
}));
for(const failed of ['FREE','ENTERPRISE'])test(`ordered roles: ${failed} exit7 останавливает цепочку и освобождает lock`,async()=>temporary(async dir=>{
 const result=await invoke('regression',dir,[],{['STUB_EXIT_'+failed]:'7'});expect(result.code).toBe(7);
 expect(rows(result.stdout).map(row=>row.role)).toEqual(failed==='FREE'?['FREE']:['FREE','ENTERPRISE']);await absent(path.join(dir,'.r7-license-run.lock'));
}));
test('роли нормализуются; invalid input не запускает child',async()=>temporary(async dir=>{
 const result=await invoke('regression',dir,['enterprise']);expect(result.code).toBe(0);expect(rows(result.stdout).map(row=>row.role)).toEqual(['ENTERPRISE']);
 await rm(path.join(dir,'journal.ndjson'));const invalid=await invoke('regression',dir,['FREE','unknown']);expect(invalid.code).not.toBe(0);expect(invalid.stderr).toContain('Неизвестная роль');await absent(path.join(dir,'journal.ndjson'));
}));
test('занятый enterprise lock: нет child, чужой owner не удаляется',async()=>temporary(async dir=>{
 const release=await holdLicenseRunLock(dir,'stub-owner');
 try{const before=await readFile(path.join(dir,'.r7-license-run.lock'),'utf8');const result=await invoke('regression',dir,['ENTERPRISE']);expect(result.code).not.toBe(0);expect(result.stderr).toContain('R7_LICENSE_RUN_CONFLICT');expect(await readFile(path.join(dir,'.r7-license-run.lock'),'utf8')).toBe(before);await absent(path.join(dir,'journal.ndjson'));}
 finally{await release();}
}));

// Сравниваем resolved URL: tsx может переписать .js в .ts до нашего loader.
// Loader меняет только executable у настоящего общего helper; ENOENT не имитируется.
function missingExecutableImport(dir:string){
 const real=pathToFileURL(path.join(root,'src/config/async-subprocess.ts')).href;
 const failed='data:text/javascript,'+encodeURIComponent(`import {runSubprocess as real} from ${JSON.stringify(real)};export const runSubprocess=(_command,args,options)=>real(${JSON.stringify(path.join(dir,'missing-executable'))},args,options);`);
 const loader='data:text/javascript,'+encodeURIComponent(`export async function resolve(specifier,context,nextResolve){const resolved=await nextResolve(specifier,context);if(resolved.url===${JSON.stringify(real)}&&context.parentURL!==${JSON.stringify(failed)})return{url:${JSON.stringify(failed)},shortCircuit:true};return resolved;}`);
 return'data:text/javascript,'+encodeURIComponent(`import{register}from'node:module';register(${JSON.stringify(loader)},import.meta.url);`);
}
for(const name of names)test(`${name}: настоящий spawn ENOENT не даёт success, lock очищен`,async()=>temporary(async dir=>{
 const result=await invoke(name,dir,name==='regression'?['ENTERPRISE']:[],{},[missingExecutableImport(dir)]);
 expect(result.code).not.toBe(0);expect(result.stderr).toContain('ENOENT');expect(result.stderr).toContain(path.join(dir,'missing-executable'));expect(result.stdout).toBe('');await absent(path.join(dir,'journal.ndjson'));await absent(path.join(dir,'.r7-license-run.lock'));
}));
test('missing Playwright CLI — MODULE_NOT_FOUND nonzero, отдельно от spawn ENOENT',async()=>temporary(async dir=>{
 await rm(path.join(dir,'node_modules/@playwright/test/cli.js'));
 const result=await invoke('regression',dir,['ENTERPRISE']);expect(result.code).not.toBe(0);expect(result.stderr).toContain('MODULE_NOT_FOUND');await absent(path.join(dir,'.r7-license-run.lock'));
}));

for(const [name]of [...lifecycle,...remaining])test(`${name}: missing CLI — MODULE_NOT_FOUND, child не дошёл до stub`,async()=>temporary(async dir=>{
 await rm(path.join(dir,'node_modules/@playwright/test/cli.js'));
 const result=await invoke(name,dir);expect(result.code).not.toBe(0);expect(result.stderr).toContain('MODULE_NOT_FOUND');expect(result.stdout).toBe('');
 await absent(path.join(dir,'journal.ndjson'));await absent(path.join(dir,'active'));await absent(path.join(dir,'.r7-license-run.lock'));
}));

test('lifecycle: независимые close и break-restore имеют раздельные данные и PID',async()=>temporary(async first=>temporary(async second=>{
 const results=await Promise.all([invoke('percent-close-without-save',first),invoke('percent-xlsx-break-restore',second)]);
 expect(results.map(r=>r.code)).toEqual([0,0]);expect(new Set(results.map(r=>r.pid)).size).toBe(2);
 for(const dir of [first,second]){await absent(path.join(dir,'active'));expect((await readFile(path.join(dir,'journal.ndjson'),'utf8')).trim().split('\n')).toHaveLength(2);}
})));

test('оставшиеся CLI: formulas и visual изолированы при параллельном stub запуске',async()=>temporary(async first=>temporary(async second=>{
 const results=await Promise.all([invoke('percent-formulas',first),invoke('percent-visual',second,['--missing'])]);
 expect(results.map(r=>r.code)).toEqual([0,0]);expect(new Set(results.map(r=>r.pid)).size).toBe(2);
 for(const dir of [first,second]){await absent(path.join(dir,'active'));expect((await readFile(path.join(dir,'journal.ndjson'),'utf8')).trim().split('\n')).toHaveLength(2);}
})));
test('два независимых wrapper invocation имеют отдельные temp data и PID',async()=>temporary(async first=>temporary(async second=>{
 const results=await Promise.all([invoke('percent-core',first),invoke('percent-core',second)]);expect(results.map(r=>r.code)).toEqual([0,0]);expect(new Set(results.map(r=>r.pid)).size).toBe(2);for(const dir of [first,second]){await absent(path.join(dir,'active'));expect(await readFile(path.join(dir,'journal.ndjson'),'utf8')).toContain('end');}
})));
test('все20CLI Windows batches защищены настоящим typed ESLint positive/negative control',async()=>{
 test.setTimeout(90000);const eslint=new ESLint({cwd:root});
 for(const name of names){const options={filePath:path.join(root,`scripts/run-r7-${name}.ts`)};
  const bad=await eslint.lintText('Promise.resolve(1);',options);expect(bad.flatMap(r=>r.messages).some(m=>m.ruleId==='@typescript-eslint/no-floating-promises'),name).toBe(true);
  const good=await eslint.lintText('await Promise.all([Promise.resolve(1)]);',options);expect(good.flatMap(r=>r.messages).filter(m=>m.severity===2),name).toEqual([]);
 }
});
