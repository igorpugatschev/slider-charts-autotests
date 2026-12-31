import { test, expect } from '@playwright/test';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { resolveQualityGateConfig } from '../../src/quality/gates.js';
import { planQualityTools, setupQualityTools, validateQualityToolsLock } from '../../scripts/setup-quality-tools.js';

const lock=JSON.parse(await readFile('configs/quality-tools.lock.json','utf8')) as unknown;
test('quality tools по умолчанию принадлежат проекту на Windows/macOS/Linux',()=>{
  expect(resolveQualityGateConfig({repoRoot:'C:\\repo\\tests',env:{},platform:'win32'}).toolsDir).toBe('C:\\repo\\tests\\tools\\quality');
  for(const platform of ['darwin','linux'] as const)expect(resolveQualityGateConfig({repoRoot:'/repo/tests',env:{},platform}).toolsDir).toBe('/repo/tests/tools/quality');
  expect(resolveQualityGateConfig({repoRoot:'/repo/tests',env:{UB_TOOLS_DIR:'/explicit/tools'},platform:'linux'}).toolsDir).toBe('/explicit/tools');
});
test('quality setup план использует исходные full SHA и Node npm CLI без shell',()=>{
  const plan=planQualityTools({root:'/repo/tests',platform:'linux',npmCli:'/node/npm-cli.js'},validateQualityToolsLock(lock));
  expect(plan.tools.map(t=>t.commit)).toEqual(['6fd92c4c9bcc56efb64a2f8743d5a2993bcfd42d','66ff6d21a42c04afcad89c78a80066176d1294b0']);
  expect(plan.tools.every(t=>t.directory.startsWith('/repo/tests/tools/quality/'))).toBe(true);
  expect(plan.c8.version).toBe('10.1.3');expect(plan.c8.command).toBe(process.execPath);expect(plan.c8.args[0]).toBe('/node/npm-cli.js');
  expect(plan.tools[0]!.python).toContain('/.venv/bin/python');
});
test('quality lock отвергает плавающий commit, подменённый URL и c8 lock',()=>{
  for(const mutate of [(v:Record<string,unknown>)=>{(v.tools as Record<string,unknown>[])[0]!.commit='main';},(v:Record<string,unknown>)=>{(v.tools as Record<string,unknown>[])[0]!.url='https://wrong.example/tool.git';},(v:Record<string,unknown>)=>{(v.c8 as Record<string,unknown>).version='latest';}]){
    const copy=structuredClone(lock) as Record<string,unknown>;mutate(copy);expect(()=>validateQualityToolsLock(copy)).toThrow('QUALITY_SETUP_LOCK');
  }
});
test('quality setup dry-run не вызывает subprocess и не создаёт каталог',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'quality-dry-'));let calls=0;
  try{const result=await setupQualityTools({root,dryRun:true,npmCli:'/node/npm-cli.js'}, {lock,execute:async()=>{calls++;throw Error('must not run');}});expect(result.status).toBe('DRY_RUN');expect(calls).toBe(0);await expect(readFile(path.join(root,'tools/quality/setup-receipt.json'),'utf8')).rejects.toMatchObject({code:'ENOENT'});}finally{await rm(root,{recursive:true,force:true});}
});
test('quality setup не меняет чужой или неверный existing checkout',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'quality-wrong-')),directory=path.join(root,'tools/quality/crapper');await mkdir(directory,{recursive:true});await writeFile(path.join(directory,'user-file'),'keep');
  const commands:string[][]=[];
  try{await expect(setupQualityTools({root,dryRun:false,npmCli:'/node/npm-cli.js'},{lock,execute:async(command,args)=>{commands.push([command,...args]);return {code:0,signal:null,pid:1,stdout:args.includes('origin')?'https://wrong.example/repo.git':'wrong',stderr:'',log:'',truncated:false,timedOut:false,aborted:false};}})).rejects.toThrow('QUALITY_SETUP');expect(await readFile(path.join(directory,'user-file'),'utf8')).toBe('keep');expect(commands.flat().some(a=>['clone','checkout','reset','clean','install'].includes(a))).toBe(false);}finally{await rm(root,{recursive:true,force:true});}
});
