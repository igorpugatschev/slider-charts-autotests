import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {BAR_TEST_CLAIMS,buildBarAlgorithmInventoryV3} from '../../src/scenarios/bar/bar-algorithm-inventory.js';

const legacy='tests/r7-desktop/bar-regression-smoke.spec.ts',physical='product-tests/component-integration/windows/r7-desktop/bar-regression-smoke.spec.ts';
async function fixture(action:(root:string)=>Promise<void>,body:string,map=true){
 const root=await realpath(await mkdtemp(path.join(os.tmpdir(),'bar-inventory-source-')));
 try{
  for(const file of [legacy,physical,'configs/test-migration-map.json'])await mkdir(path.dirname(path.join(root,file)),{recursive:true});
  await writeFile(path.join(root,legacy),'// TEST_MIGRATION_COMPAT_ENTRY\n// многослайдовый bar regression deck: marker в stub не является доказательством\nimport "../../physical.js";\n');
  await writeFile(path.join(root,physical),body);
  if(map)await writeFile(path.join(root,'configs/test-migration-map.json'),JSON.stringify({version:1,moves:[{legacyFile:legacy,physicalFile:physical}]}));
  await action(root);
 }finally{await rm(root,{recursive:true,force:true});}
}
test('inventory claim читает actual body после переноса, сохраняя ID/criteria/verdict',async()=>fixture(async root=>{
 const actual=(await buildBarAlgorithmInventoryV3(root)).testClaims.find(c=>c.id==='regression-deck');
 expect(actual).toEqual({...BAR_TEST_CLAIMS.find(c=>c.id==='regression-deck'),active:true});
 expect(await readFile(path.join(root,physical),'utf8')).toBe('test("многослайдовый bar regression deck",()=>{});');
},'test("многослайдовый bar regression deck",()=>{});'));
test('неверный actual marker не маскируется правильным marker в compat stub',async()=>fixture(async root=>{
 const actual=(await buildBarAlgorithmInventoryV3(root)).testClaims.find(c=>c.id==='regression-deck');
 expect(actual).toMatchObject({id:'regression-deck',active:false,missingReason:'marker not found: многослайдовый bar regression deck'});
},'test("другая проверка",()=>{});'));
test('missing map не даёт ложный active claim из compat marker',async()=>fixture(async root=>{
 const actual=(await buildBarAlgorithmInventoryV3(root)).testClaims.find(c=>c.id==='regression-deck');
 expect(actual).toMatchObject({id:'regression-deck',active:false,missingReason:'test file not found'});
},'test("многослайдовый bar regression deck",()=>{});',false));
