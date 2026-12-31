import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,realpath} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {expect,test} from '@playwright/test';
import {resolveScenarioSource,resolveScenarioSources,readScenarioSource} from '../../src/config/scenario-source.js';

const legacy='tests/r7-desktop/example.spec.ts',physical='product-tests/component-integration/windows/example.spec.ts';
async function temporary(action:(root:string)=>Promise<void>){const root=await realpath(await mkdtemp(path.join(os.tmpdir(),'scenario-source-')));try{await mkdir(path.join(root,'configs'));await action(root);}finally{await rm(root,{recursive:true,force:true});}}
async function put(root:string,file:string,body:string){const actual=path.join(root,file);await mkdir(path.dirname(actual),{recursive:true});await writeFile(actual,body);return actual;}
async function map(root:string,moves:unknown[]=[]){await put(root,'configs/test-migration-map.json',JSON.stringify({version:1,moves}));}

test('перенесённый сценарий читается по legacy и физическому пути без выполнения compat entry',async()=>temporary(async root=>{
 await map(root,[{legacyFile:legacy,physicalFile:physical}]);await put(root,legacy,'// TEST_MIGRATION_COMPAT_ENTRY\nthrow Error("НЕ ИСПОЛНЯТЬ");');const target=await put(root,physical,'export const actualBody=42;');
 expect(await readFile(await resolveScenarioSource(legacy,root),'utf8')).toContain('actualBody');
 expect(await resolveScenarioSource(path.join(root,legacy),root)).toBe(target);
 expect(await resolveScenarioSource(physical,root)).toBe(target);
}));
test('обычный незарегистрированный файл сохраняется; два разных вызова не разделяют cache',async()=>temporary(async root=>{
 await map(root);const a=await put(root,'tests/fixtures/a.txt','первый'),b=await put(root,'tests/fixtures/b.txt','второй');
 expect(await resolveScenarioSource('tests/fixtures/a.txt',root)).toBe(a);expect(await resolveScenarioSource('tests/fixtures/b.txt',root)).toBe(b);
}));
test('изменение карты в том же процессе немедленно меняет target',async()=>temporary(async root=>{
 const second='shared-tests/component-integration/second.spec.ts';await put(root,physical,'первый');const expected=await put(root,second,'второй');await map(root,[{legacyFile:legacy,physicalFile:physical}]);
 expect(await readFile(await resolveScenarioSource(legacy,root),'utf8')).toBe('первый');await map(root,[{legacyFile:legacy,physicalFile:second}]);expect(await resolveScenarioSource(legacy,root)).toBe(expected);
}));
test('missing map и compat без mapping отклоняются',async()=>temporary(async root=>{
 await put(root,legacy,'// TEST_MIGRATION_COMPAT_ENTRY');await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('MAP_MISSING');await map(root);await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('COMPAT_MAPPING_MISSING');
}));
for(const bad of ['{','{}','{"version":2,"moves":[]}','{"version":1,"moves":[null]}'])test('невалидная карта отклоняется: '+bad,async()=>temporary(async root=>{
 await put(root,legacy,'body');await put(root,'configs/test-migration-map.json',bad);await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('INVALID_MAP');
}));
for(const kind of ['legacy','physical'] as const)test('повтор '+kind+' mapping отклоняется',async()=>temporary(async root=>{
 await map(root,[{legacyFile:legacy,physicalFile:physical},{legacyFile:kind==='legacy'?legacy:'tests/other.spec.ts',physicalFile:kind==='physical'?physical:'shared-tests/other.spec.ts'}]);await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('DUPLICATE_MAPPING');
}));
for(const bad of ['../outside.ts','/absolute.ts','C:/outside.ts','tests/../outside.ts','tests\\outside.ts'])test('traversal и absolute map path отклонены: '+bad,async()=>temporary(async root=>{
 await map(root,[{legacyFile:legacy,physicalFile:bad}]);await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('INVALID_PATH');
}));
test('неразрешённый physical root и чувствительный путь отклонены',async()=>temporary(async root=>{
 await map(root,[{legacyFile:legacy,physicalFile:'src/secret.ts'}]);await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('INVALID_MAP_ROOT');await map(root);await put(root,'.env','НЕ ЧИТАТЬ');await expect(resolveScenarioSource('.env',root)).rejects.toThrow('SENSITIVE_PATH');await expect(resolveScenarioSource('../outside.ts',root)).rejects.toThrow('INVALID_PATH');
}));
test('отсутствующий physical target не подменяется legacy stub',async()=>temporary(async root=>{
 await put(root,legacy,'// TEST_MIGRATION_COMPAT_ENTRY');await map(root,[{legacyFile:legacy,physicalFile:physical}]);await expect(resolveScenarioSource(legacy,root)).rejects.toMatchObject({code:'ENOENT'});
}));

test('mixed source читает все части и support, single consumer отвергает потерю покрытия',async()=>temporary(async root=>{
 const other='product-tests/ui/windows/example.spec.ts',support='shared-tests/windows/example.support.ts';
 await map(root,[{legacyFile:legacy,physicalFile:physical,additionalFiles:[other,support]}]);
 const expected=await Promise.all([put(root,physical,'first();'),put(root,other,'second();'),put(root,support,'function common() {}')]);
 expect(await resolveScenarioSources(legacy,root)).toEqual(expected);
 expect(await readScenarioSource(legacy,'utf8',root)).toBe('first();\nsecond();\nfunction common() {}');
 await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('MULTIPLE_SOURCES');
 expect(await resolveScenarioSource(other,root)).toBe(expected[1]);
}));
const invalidAdditional: unknown[] = [null, "not-array", ["../outside.ts"], ["shared-tests/.env"], [physical]];
for(const extra of invalidAdditional)test('mixed source отвергает additionalFiles '+JSON.stringify(extra),async()=>temporary(async root=>{
 await map(root,[{legacyFile:legacy,physicalFile:physical,additionalFiles:extra}]);
 await expect(resolveScenarioSources(legacy,root)).rejects.toThrow();
}));
test('mixed source missing part не превращается в неполный PASS',async()=>temporary(async root=>{
 await map(root,[{legacyFile:legacy,physicalFile:physical,additionalFiles:['shared-tests/missing.ts']}]);
 await put(root,physical,'available();');await expect(readScenarioSource(legacy,'utf8',root)).rejects.toMatchObject({code:'ENOENT'});
}));
test('symlink/junction parent за пределами root отклоняется без чтения target',async()=>temporary(async root=>{
 const outside=await mkdtemp(path.join(os.tmpdir(),'scenario-outside-'));
 try{await put(outside,'component-integration/windows/example.spec.ts','внешний');await map(root,[{legacyFile:legacy,physicalFile:physical}]);await symlink(outside,path.join(root,'product-tests'),process.platform==='win32'?'junction':'dir');
 await expect(resolveScenarioSource(legacy,root)).rejects.toThrow('OUTSIDE_ROOT');}finally{await rm(outside,{recursive:true,force:true});}
}));
