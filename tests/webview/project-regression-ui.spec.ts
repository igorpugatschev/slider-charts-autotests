import {test,expect} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {startProjectUi} from '../../src/config/project-ui.js';
import {ChartEditorPage} from '../../src/pages/chart-editor-page.js';
import {runRegressionPlan,type RegressionPlan} from '../../src/config/regression-plan.js';

function barrier(){let release:()=>void=()=>{};const pending=new Promise<void>(resolve=>{release=resolve;});return {pending,release};}

test('Локальный HTTP: проверка доступности отличает 404 и отключённый сервер от работающей страницы',async({page,request})=>{
 const previous=process.env.SLIDER_EDITOR_BASE_URL;
 const ui=await startProjectUi({root:process.cwd(),plan:previewPlan()});
 try{
  const editor=new ChartEditorPage(page);
  process.env.SLIDER_EDITOR_BASE_URL=ui.url+'missing';
  expect(await editor.isAvailable(request)).toBe(false);
  process.env.SLIDER_EDITOR_BASE_URL=ui.url;
  expect(await editor.isAvailable(request)).toBe(true);
  await editor.open();
  await editor.waitForDocumentReady();
  await expect(page).toHaveURL(ui.url);
  await ui.close();
  expect(await editor.isAvailable(request)).toBe(false);
 }finally{
  if(previous===undefined)delete process.env.SLIDER_EDITOR_BASE_URL;
  else process.env.SLIDER_EDITOR_BASE_URL=previous;
  await ui.close();
 }
});

function previewPlan():RegressionPlan{
 return {version:1,concurrency:1,jobs:[{id:'preview',command:'$node',args:['stub-only'],dependsOn:[],resources:[],report:'result.json',reportKind:'receipt',native:false}]};
}

test('Запуск с клавиатуры: после ошибки доступен повтор, устаревшее сообщение исчезает',async({page})=>{
 let attempts=0;
 const ui=await startProjectUi({root:process.cwd(),plan:previewPlan(),execute:async()=>{
  throw Error(`попытка ${++attempts}`);
 }});
 try{
  await page.goto(ui.url);
  const start=page.getByRole('button',{name:'Запустить выбранный план',exact:true});
  await expect(page.locator('#status')).toHaveText('IDLE');
  for(const [index,key] of ['Enter','Space'].entries()){
   for(let step=0;step<2 && !await start.evaluate(button=>document.activeElement===button);step++){
    await page.keyboard.press('Tab');
   }
   await expect(start).toBeFocused();
   await page.keyboard.press(key);
   await expect(page.getByRole('alert')).toHaveText(`Error: попытка ${index+1}`);
   await expect(page.locator('#status')).toHaveText('ERROR');
   await expect(start).toBeEnabled();
   await expect(page.locator('#result')).not.toContainText('PASS');
  }
  expect(attempts).toBe(2);
 }finally{await ui.close();}
});

test('проектный GUI: кнопка, live progress, PASS/FAIL, evidence и literal HTML без XSS',async({page},testInfo)=>{
 const plan:RegressionPlan={version:1,concurrency:2,jobs:[{id:'browser-controlled',command:'$node',args:['stub-only'],dependsOn:[],resources:[],report:'result.json',reportKind:'receipt',native:false}]};
 const gates=[barrier(),barrier()],artifactRoot=testInfo.outputPath('isolated-plans');let calls=0;
 const payload='<img src=x onerror="globalThis.__projectUiXss=\'executed\'">';
 const browserErrors:string[]=[];page.on('pageerror',error=>{browserErrors.push(error.message);});
 const ui=await startProjectUi({root:process.cwd(),plan,artifactRoot,execute:options=>{
  const index=calls++;return runRegressionPlan(options,async(_command,args,subprocess)=>{
   expect(args).toEqual(['stub-only']);subprocess.onOutput?.({stream:'stdout',text:payload});
   await gates[index]!.pending;
   await writeFile(subprocess.env!.CHARTS_JOB_REPORT!,JSON.stringify({status:index===0?'PASS':'FAIL',expected:1,passed:index===0?1:0,failed:index===0?0:1,skipped:0,cleanup:{status:'PASS'}}));
   return {code:index===0?0:7,signal:null,pid:4242,stdout:payload,stderr:'',log:payload,truncated:false,timedOut:false,aborted:false};
  });
 }});
 try{
  await page.goto(ui.url);
  const start=page.getByRole('button',{name:'Запустить выбранный план',exact:true});
  await expect(page.locator('#status')).toHaveText('IDLE');await expect(page.locator('#jobs')).toContainText('browser-controlled');
  await start.click();await expect(page.locator('#status')).toHaveText('RUNNING');await expect(start).toBeDisabled();
  await expect(page.locator('#progress')).toContainText(payload);await expect(page.locator('#progress img')).toHaveCount(0);
  expect(await page.evaluate('globalThis.__projectUiXss ?? null')).toBeNull();
  gates[0]!.release();await expect(page.locator('#status')).toHaveText('PASS');await expect(start).toBeEnabled();
  const first=ui.snapshot().result!;expect(first.status).toBe('PASS');expect(path.relative(artifactRoot,first.runRoot)).not.toMatch(/^\.\./);
  expect(JSON.parse(await page.locator('#result').innerText()).runRoot).toBe(first.runRoot);await expect(page.locator('#jobs')).toContainText('PASS');
  expect(JSON.parse(await readFile(path.join(first.runRoot,'summary.json'),'utf8')).status).toBe('PASS');
  await start.click();await expect(page.locator('#status')).toHaveText('RUNNING');await expect(page.locator('#result')).not.toContainText('"status": "PASS"');
  gates[1]!.release();await expect(page.locator('#status')).toHaveText('FAIL');await expect(page.locator('#jobs')).toContainText('FAIL');
  const second=ui.snapshot().result!;expect(second.runRoot).not.toBe(first.runRoot);expect(second.exitCode).toBe(1);
  expect(JSON.parse(await page.locator('#result').innerText()).runRoot).toBe(second.runRoot);await expect(page.locator('#progress img')).toHaveCount(0);
  expect(await page.evaluate('globalThis.__projectUiXss ?? null')).toBeNull();expect(calls).toBe(2);expect(browserErrors).toEqual([]);
  const qualification=testInfo.outputPath('browser-qualification.json');
  await writeFile(qualification,JSON.stringify({scope:'FRAMEWORK_BROWSER_ONLY',platform:process.platform,node:process.version,browser:page.context().browser()?.version(),passedRun:first.runRoot,failedRun:second.runRoot,status:'PASS'},null,2)+'\n');
  await testInfo.attach('browser-qualification',{path:qualification,contentType:'application/json'});
 }finally{for(const gate of gates)gate.release();await ui.close();}
});
