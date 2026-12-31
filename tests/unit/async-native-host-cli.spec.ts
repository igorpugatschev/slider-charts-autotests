import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runSubprocess } from '../../src/config/async-subprocess.js';
import { parseOwnedHostCli, validateOwnedHostOptions, runOwnedHostCli } from '../../scripts/run-owned-windows-host.js';

const config={host:'excel',executable:'C:\\Office\\EXCEL.EXE',document:'C:\\runs\\own.xlsx',runRoot:'C:\\runs'};
test('owned CLI поддерживает обычные два argv и прежний injected bridge',()=>{
  expect(parseOwnedHostCli(['config.json','scenario.ts'])).toEqual({configFile:'config.json',scenarioFile:'scenario.ts'});
  expect(parseOwnedHostCli(['config.json','bridge.ts','scenario.ts'])).toEqual({configFile:'config.json',bridgeFile:'bridge.ts',scenarioFile:'scenario.ts'});
  for(const args of [[],['one'],['a','b','c','d'],['a','--unknown'],['','b']])expect(()=>parseOwnedHostCli(args)).toThrow('Использование');
});
test('owned CLI отвергает unknown config, prototype, env и unsafe путь до import',async()=>{
  for(const bad of [null,[],{...config,extra:true},{...config,args:[1]},{...config,env:{PATH:1}},{...config,host:'not-host'},{...config,executable:'C:\\Office\\POWERPNT.EXE'},{...config,launcherExecutable:'C:\\Office\\DesktopEditors.exe'},{...config,document:'C:\\outside\\own.xlsx'},JSON.parse('{"__proto__":{},"host":"excel"}')])expect(()=>validateOwnedHostOptions(bad)).toThrow('CONFIG');
  let imported=false;await expect(runOwnedHostCli(['c','s'],{readOptions:async()=>({...config,extra:1}),importModule:async()=>{imported=true;return{};}})).rejects.toThrow('CONFIG');expect(imported).toBe(false);
});

test('owned CLI receipt различает ошибку body, cleanup и stale report',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'owned-report-'));
  try{
    const ui={assertDocument:async()=>{},requestClose:async()=>{}},original=Error('body failed');
    for(const mode of ['success','body','cleanup','both'] as const){
      const reportFile=path.join(directory,mode+'.json');
      const call=runOwnedHostCli(['c','s'],{reportFile,readOptions:async()=>config,createUi:()=>ui,importModule:async()=>({run:async()=>{if(mode==='body'||mode==='both')throw original;}}),runHost:async(o,u,body)=>{try{await body({pid:42,startedAt:'now',...o} as never);}catch(error){if(mode==='both')throw new AggregateError([error,Error('CLEANUP_FAILED')],'body + CLEANUP_FAILED',{cause:error});throw error;}if(mode==='cleanup')throw Error('CLEANUP_FAILED');}});
      if(mode==='success')await call;else await expect(call).rejects.toThrow(mode==='body'?'body failed':'CLEANUP_FAILED');
      const report:unknown=JSON.parse(await readFile(reportFile,'utf8'));
      expect(report).toEqual({status:mode==='success'?'PASS':'FAIL',expected:1,passed:mode==='success'?1:0,failed:mode==='success'?0:1,skipped:0,cleanup:{status:mode==='cleanup'||mode==='both'?'FAIL':'PASS'}});
    }
    const reportFile=path.join(directory,'stale.json');await writeFile(reportFile,'old receipt');
    await expect(runOwnedHostCli(['c','s'],{reportFile,readOptions:async()=>config,createUi:()=>ui,importModule:async()=>({run:async()=>{}}),runHost:async()=>{}})).rejects.toThrow();
    expect(await readFile(reportFile,'utf8')).toBe('old receipt');
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('owned CLI default не требует Sky/NodeRepl и await body/cleanup',async()=>{
  const events:string[]=[];
  const ui={assertDocument:async()=>{},requestClose:async()=>{}};
  await runOwnedHostCli(['c','s'],{readOptions:async()=>config,createUi:()=>ui,importModule:async()=>({run:async()=>{await Promise.resolve();events.push('body');}}),runHost:async(options,actual,body)=>{expect(options).toEqual(config);expect(actual).toBe(ui);await body({pid:42,startedAt:'now',...config} as never);events.push('cleanup');}});
  expect(events).toEqual(['body','cleanup']);
});
test('owned CLI legacy bridge сохраняет порядок, invalid module не запускает host',async()=>{
  const imports:string[]=[];let runs=0;
  await expect(runOwnedHostCli(['c','bridge','scenario'],{readOptions:async()=>config,importModule:async file=>{imports.push(file);return file==='bridge'?{ui:{assertDocument:async()=>{},requestClose:async()=>{}}}:{run:'wrong'};},runHost:async()=>{runs++;}})).rejects.toThrow('TESTABILITY_GAP');
  expect(imports).toEqual(['bridge','scenario']);expect(runs).toBe(0);
});

test('owned CLI настоящий Node stub сохраняет literal пути, success/nonzero и spawn error',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'owned-cli-'));
  try{
    const file=path.join(directory,'stub.mjs'),cli=pathToFileURL(path.resolve('scripts/run-owned-windows-host.ts')).href;
    await writeFile(file,`import {runOwnedHostCli} from ${JSON.stringify(cli)};const config=${JSON.stringify(config)};const ui={assertDocument:async()=>{},requestClose:async()=>{}};await runOwnedHostCli(process.argv.slice(2),{readOptions:async file=>{console.log(JSON.stringify({file}));return config;},createUi:()=>ui,importModule:async file=>({run:async()=>{console.log(JSON.stringify({scenario:file}));}}),runHost:async(o,u,body)=>{await body({pid:42,startedAt:'now',...o});console.error('cleanup');}});process.exitCode=Number(process.env.STUB_EXIT??0);`);
    for(const code of [0,7]){const result=await runSubprocess(process.execPath,['--import',import.meta.resolve('tsx'),file,'literal $() & config.json','literal scenario.ts'],{env:{...process.env,STUB_EXIT:String(code)}});expect(result.code).toBe(code);expect(result.stdout).toContain('literal $() & config.json');expect(result.stdout).toContain('literal scenario.ts');expect(result.stderr).toContain('cleanup');}
    await expect(runSubprocess(path.join(directory,'missing-executable'),[])).rejects.toMatchObject({code:'ENOENT'});
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('R7 launcher принимает эквивалентные slash/case пути и отвергает другой каталог',()=>{
 const r7={"host":"r7-presentation","executable":"C:/R7/Editors/editors.exe","launcherExecutable":"c:\\r7\\Editors\\DesktopEditors.exe","document":"C:\\runs\\own.pptx","runRoot":"C:\\runs"};
 expect(validateOwnedHostOptions(r7)).toEqual(r7);
 expect(()=>validateOwnedHostOptions({...r7,launcherExecutable:"C:\\Other\\DesktopEditors.exe"})).toThrow('CONFIG');
 expect(()=>validateOwnedHostOptions({...r7,launcherExecutable:"C:\\R7\\Editors\\DesktopEditors.exe\u0000"})).toThrow('CONFIG');
});
