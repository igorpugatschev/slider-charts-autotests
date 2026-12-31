import {test,expect} from '@playwright/test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {analyzeSourceText,createResearchContext} from '../../src/config/research-context.js';
test('AST context отделяет импорт/символы/синтаксис вызова от dynamic runtime',()=>{
 const result=analyzeSourceText('src/a.ts',"import {b} from './b'; export function a(){ b(); obj.run(); factory()(); }");
 expect(result.imports).toEqual([{target:'./b',line:1}]);expect(result.symbols).toContainEqual({name:'a',line:1});expect(result.calls).toContainEqual({syntax:'<dynamic>',line:1,resolution:'DYNAMIC_RUNTIME'});
 expect(analyzeSourceText('Main.cs','public class X {}').limitation).toContain('AST_NOT_SUPPORTED');
});
test('Git packet читает точный head, исключает env и сохраняет dirty без вывода значений',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'research-'));
 try{const seen:string[][]=[];const result=await createResearchContext({source:root,base:'base',head:'target',artifactRoot:root},async(_c,args)=>{seen.push([...args]);const command=args[2];const stdout=command==='status'?' M src/a.ts\n':command==='diff'?'M\0src/a.ts\0M\0.env.local\0D\0removed.ts\0':command==='show'?"import './b'; function run(){call();}":args.includes('base^{commit}')?'base-sha\n':'head-sha\n';return {code:0,signal:null,pid:1,stdout,stderr:'',log:stdout,truncated:false,timedOut:false,aborted:false};});
 expect(result.status).toBe('CONTEXT_READY');expect(result.dirty).toBe(true);expect(result.modules).toHaveLength(1);expect(seen.filter(a=>a[2]==='show')[0]).toContain('head-sha:src/a.ts');expect(seen.filter(a=>a[2]==='diff')[0]).toEqual(['-C',root,'diff','--name-status','-z','base-sha','head-sha','--']);expect(seen.some(a=>a.join(' ').includes(':.env.local'))).toBe(false);expect(JSON.parse(await readFile(path.join(result.output,'context.json'),'utf8')).input).toBe('COMMITTED_GIT_BLOBS');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('ошибка Git или небезопасный ref не превращаются в готовый контекст',async()=>{
 await expect(createResearchContext({source:'.',base:'--wrong'})).rejects.toThrow('INVALID_REF');
 await expect(createResearchContext({source:'.',base:'base'},async()=>({code:7,signal:null,pid:1,stdout:'',stderr:'no',log:'no',truncated:false,timedOut:false,aborted:false}))).rejects.toThrow('GIT_FAILED');
});
for(const stage of ['refs','modules'] as const)test(`research ${stage} failure дожидается независимых Git siblings`,async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'research-siblings-'));
 let release:()=>void=()=>{},entered:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;}),slowEntered=new Promise<void>(resolve=>{entered=resolve;});let completed=0,settled=false;
 const task=createResearchContext({source:root,base:'base',artifactRoot:root},async(_command,args)=>{
  const command=args[2];const fail=stage==='refs'?command==='rev-parse'&&args.length===4:command==='show'&&args[3]?.endsWith(':first.ts');
  const slow=stage==='refs'?command==='status':command==='show'&&args[3]?.endsWith(':second.ts');
  if(slow){entered();await gate;completed++;}
  return {code:fail?7:0,signal:null,pid:1,stdout:command==='diff'?'M\0first.ts\0M\0second.ts\0':command==='show'?'function run(){return 1;}':command==='status'?'':'exact-sha',stderr:'',log:'',truncated:false,timedOut:false,aborted:false};
 }).then(value=>{settled=true;return value;},error=>{settled=true;return error as unknown;});
 try{await slowEntered;await new Promise<void>(resolve=>{setImmediate(resolve);});expect(settled).toBe(false);release();expect(await task).toBeInstanceOf(Error);expect(completed).toBe(1);}finally{release();await task;await rm(root,{recursive:true,force:true});}
});
