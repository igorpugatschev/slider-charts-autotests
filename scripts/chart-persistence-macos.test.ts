import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {factories,withMacPersistence,macPresentationSessions} from '../src/adapters/chart-persistence-macos.js';
import {chartFactory} from '../src/adapters/chart-persistence.js';
import {PARITY_PROFILES} from '../src/config/platform-parity.js';
import {sharedEntry} from '../src/config/shared-runner.js';
import {currentMacWorkspace} from '../src/macos/scenario-workspace.js';
import {createMacEvidenceWriter} from '../src/macos/evidence-writer.js';
import {macGui} from '../src/macos/gui-resource.js';

test('macOS: только Презентации Р-7, рабочий каталог обязателен',async()=>{
  const profiles=PARITY_PROFILES.filter(p=>p.platform==='macos');
  assert.deepEqual(profiles.filter(chartFactory).map(p=>p.id),['macos-r7-presentations','macos-r7-spreadsheets']);
  const profile=profiles.find(p=>p.host==='r7-presentations')!;
  await assert.rejects(chartFactory(profile)!(profile,'.'),/MAC_SCENARIO_WORKSPACE_REQUIRED|NOT_RUN/);
});

for(const failed of [1,2]) {
  test(`Отказ закрытия сессии ${failed}: без повторного закрытия и запуска после отказа`,async()=>{
    const calls:number[]=[];
    const sessions=macPresentationSessions(async()=>{
      const pid=calls.length===0?1:2;
      calls.push(pid);
      return {async close(options:{save:boolean}) {
        assert.equal(options.save,false);
        calls.push(-pid);
        if(pid===failed) throw Error('Ошибка закрытия');
      }};
    });
    await sessions.open();
    await assert.rejects(async()=>{
      await sessions.restart();
      await sessions.close();
    },/Ошибка закрытия/);
    await sessions.close();
    assert.deepEqual(calls,failed===1?[1,-1]:[1,-1,2,-2]);
  });
}

test('Отключённый профиль не вызывает сценарий',async()=>{
  const old=process.env.SLIDER_R7_MAC_ENABLED;
  try {
    delete process.env.SLIDER_R7_MAC_ENABLED;
    await assert.rejects(withMacPersistence('.',async()=>assert.fail('Запуск без разрешения')),/NOT_RUN/);
  } finally { restore(old); }
});

function restore(old:string|undefined) {
  if(old===undefined) delete process.env.SLIDER_R7_MAC_ENABLED;
  else process.env.SLIDER_R7_MAC_ENABLED=old;
}

test('Общий раннер: запрет запуска Р-7 Mac действует до создания адаптера',async()=>{
  const original=factories['r7-presentations'];
  const old=process.env.SLIDER_R7_MAC_ENABLED;
  const argv=process.argv;
  let created=false;
  try {
    delete process.env.SLIDER_R7_MAC_ENABLED;
    factories['r7-presentations']=async()=>{
      created=true;
      throw Error('Фабрика вызвана без разрешения');
    };
    process.argv=[...argv.slice(0,2),'--scope','macos-r7-presentations','--native','CHART-PERSISTENCE','bar'];
    await assert.rejects(sharedEntry('suite'),/NOT_RUN: требуется macOS и SLIDER_R7_MAC_ENABLED=true/);
    assert.equal(created,false);
    if(process.platform==='darwin') {
      process.env.SLIDER_R7_MAC_ENABLED='true';
      const failure=Error('Ошибка создания адаптера');
      factories['r7-presentations']=async()=>{
        currentMacWorkspace();
        await assert.rejects(macGui.run('nested',async()=>{}),/MAC_GUI_NESTED_CASE/);
        throw failure;
      };
      await assert.rejects(sharedEntry('suite'),error=>error instanceof AggregateError &&
        error.errors[0]===failure && /MAC_EVIDENCE_REQUIRED/.test(error.errors[1].message));
      assert.throws(currentMacWorkspace,/MAC_SCENARIO_WORKSPACE_REQUIRED/);
    }
  } finally {
    process.argv=argv;
    if(original) factories['r7-presentations']=original;
    else delete factories['r7-presentations'];
    restore(old);
  }
});

test('Р-7: единый каталог и блокировка, проверка файлов после обеих сессий', {skip:process.platform!=='darwin'},async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'mac-persistence-'));
  const old=process.env.SLIDER_R7_MAC_ENABLED;
  let folder='';
  try {
    process.env.SLIDER_R7_MAC_ENABLED='true';
    await withMacPersistence(root,async()=>{
      const run=currentMacWorkspace();
      folder=run.artifactRoot;
      await assert.rejects(macGui.run('nested',async()=>{}),/MAC_GUI_NESTED_CASE/);
      for(const pid of [101,102]) {
        const write=createMacEvidenceWriter(folder,run);
        await write(path.join(folder,'sample.startup.json'),JSON.stringify({pid}));
        await write(path.join(folder,'sample.quit.json'),JSON.stringify({pid}));
      }
    });
    assert.throws(currentMacWorkspace,/MAC_SCENARIO_WORKSPACE_REQUIRED/);
    const result=JSON.parse(await readFile(path.join(folder,'evidence-verification.json'),'utf8'));
    assert.equal(result.status,'VERIFIED');
    assert.equal(result.receipts.length,4);
    await assert.rejects(withMacPersistence(root,async()=>{}),/MAC_EVIDENCE_REQUIRED/);
    const original=Error('Сбой сценария');
    await assert.rejects(withMacPersistence(root,async()=>{throw original;}), error=>
      error instanceof AggregateError && error.errors[0]===original && /MAC_EVIDENCE_REQUIRED/.test(error.errors[1].message));
  } finally {
    restore(old);
    await rm(root,{recursive:true,force:true});
  }
});
