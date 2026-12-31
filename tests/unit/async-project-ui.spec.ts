import {test, expect} from '@playwright/test';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {request} from 'node:http';
import {startProjectUi} from '../../src/config/project-ui.js';
import {runRegressionPlan, type RegressionPlan, type PlanSpawn} from '../../src/config/regression-plan.js';

const plan:RegressionPlan={version:1,concurrency:2,jobs:[{id:'chosen',command:'$node',args:['literal'],dependsOn:[],resources:[],report:'result.json',reportKind:'receipt',native:false}]};
const child={code:0,signal:null,pid:1,stdout:'',stderr:'',log:'safe',truncated:false,timedOut:false,aborted:false};
async function fixture(body:(root:string)=>Promise<void>){const root=await mkdtemp(path.join(os.tmpdir(),'project-ui-'));try{await body(root);}finally{await rm(root,{recursive:true,force:true});}}
async function session(url:string){const response=await fetch(url);expect(response.status).toBe(200);const html=await response.text();const nonce=html.match(/name="session-nonce" content="([a-f0-9]+)"/)?.[1];expect(nonce).toBeTruthy();return {nonce:nonce!,html};}
function post(url:string,nonce:string,extra:{origin?:string;body?:string;type?:string}={}){return fetch(url+'api/start',{method:'POST',headers:{origin:extra.origin??url.slice(0,-1),'content-type':extra.type??'application/json','x-session-nonce':nonce},body:extra.body??'{}'});}

test('HTTP GUI исполняет только выбранный startup plan и показывает строгий результат',async()=>{await fixture(async root=>{
 const seen:string[]=[];const spawn:PlanSpawn=async(_command,args,options)=>{seen.push(...args);options.onOutput?.({stream:'stdout',text:'live evidence'});await writeFile(options.env!.CHARTS_JOB_REPORT!,JSON.stringify({status:'PASS',expected:1,passed:1,failed:0,skipped:0,cleanup:{status:'PASS'}}));return child;};
 const ui=await startProjectUi({root,plan,execute:options=>runRegressionPlan(options,spawn)});
 try{const {nonce,html}=await session(ui.url);expect(html).toContain('Slider Diagram');expect((await post(ui.url,nonce)).status).toBe(202);await ui.waitForIdle();
  const state=await (await fetch(ui.url+'api/state')).json();expect(state.phase).toBe('COMPLETED');expect(state.result.status).toBe('PASS');expect(state.plan.jobs.map((job:{id:string})=>job.id)).toEqual(['chosen']);expect(seen).toEqual(['literal']);expect(state.events.some((event:{text?:string})=>event.text==='live evidence')).toBe(true);
 }finally{await ui.close();}
});});

test('POST требует origin, JSON, nonce и не принимает команды из HTTP',async()=>{await fixture(async root=>{
 let calls=0;const ui=await startProjectUi({root,plan,execute:async()=>{calls++;throw Error('must not run');}});
 try{const {nonce}=await session(ui.url);
  for(const origin of ['http://evil.invalid','http://localhost:123','null'])expect((await post(ui.url,nonce,{origin})).status).toBe(403);
  expect((await post(ui.url,'wrong')).status).toBe(403);
  expect((await post(ui.url,nonce,{type:'text/plain'})).status).toBe(415);
  expect((await post(ui.url,nonce,{body:JSON.stringify({command:'evil',jobs:[]})})).status).toBe(400);
  expect((await post(ui.url,nonce,{body:'broken'})).status).toBe(400);
  expect((await post(ui.url,nonce,{body:' '.repeat(2049)})).status).toBe(413);
  expect((await fetch(ui.url+'api/start',{method:'POST',headers:{'content-type':'application/json','x-session-nonce':nonce},body:'{}'})).status).toBe(403);expect(calls).toBe(0);
 }finally{await ui.close();}
});});

test('повторный start не пересекает прогон; close ждёт активный cleanup',async()=>{await fixture(async root=>{
 let release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});let completed=false;
 const ui=await startProjectUi({root,plan,execute:async options=>{await gate;completed=true;return runRegressionPlan(options,async(_c,_a,o)=>{await writeFile(o.env!.CHARTS_JOB_REPORT!,JSON.stringify({status:'FAIL',expected:1,passed:0,failed:1,skipped:0,cleanup:{status:'FAIL'}}));return {...child,code:7};});}});
 const {nonce}=await session(ui.url);expect((await post(ui.url,nonce)).status).toBe(202);expect((await post(ui.url,nonce)).status).toBe(409);
 let closed=false;const closing=ui.close().then(()=>{closed=true;});await Promise.resolve();expect(closed).toBe(false);expect(completed).toBe(false);release();await closing;expect(completed).toBe(true);expect(ui.snapshot().result?.status).toBe('FAIL');
});});

test('исключение runner отображается ERROR без ложного PASS, повтор допустим после завершения',async()=>{await fixture(async root=>{
 const ui=await startProjectUi({root,plan,execute:async()=>{throw Error('runner unavailable');}});
 try{const {nonce}=await session(ui.url);expect((await post(ui.url,nonce)).status).toBe(202);await ui.waitForIdle();const state=ui.snapshot();expect(state.phase).toBe('ERROR');expect(state.error).toContain('runner unavailable');expect(state.result).toBeUndefined();expect((await post(ui.url,nonce)).status).toBe(202);await ui.waitForIdle();}finally{await ui.close();}
});});

test('startup plan копируется до обработки HTTP; неизвестные GET закрыты',async()=>{await fixture(async root=>{
 const selected=structuredClone(plan);selected.jobs[0]!.env={PRIVATE_TOKEN:'fixture-value'};const ui=await startProjectUi({root,plan:selected});selected.jobs[0]!.id='changed';
 try{expect(ui.snapshot().plan.jobs[0]!.id).toBe('chosen');expect(JSON.stringify(ui.snapshot())).not.toContain('fixture-value');expect((await fetch(ui.url+'../secret')).status).toBe(404);expect((await fetch(ui.url+'api/start')).status).toBe(404);
  const status=await new Promise<number|undefined>((resolve,reject)=>{const req=request(ui.url,{headers:{host:'evil.invalid'}},response=>{response.resume();response.once('end',()=>resolve(response.statusCode));});req.once('error',reject);req.end();});expect(status).toBe(403);
 }finally{await ui.close();}
});});
