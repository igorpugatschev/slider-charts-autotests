import {mkdtemp,mkdir,readFile,writeFile,rm,realpath,access,symlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect,test} from '@playwright/test';
import {migrateTestLayout,relocateScenarioSource} from '../../scripts/migrate-test-layout.js';
import type {FileRule} from '../../src/config/test-architecture.js';

const old='tests/unit/a.spec.ts',next='framework-tests/unit/shared/unit/a.spec.ts';
const rule=(file=old,extra:Partial<FileRule>={}):FileRule=>({file,suite:'framework',layer:'unit',platforms:['windows','macos'],hosts:['none'],component:null,lifecycle:'accepted_regression',evidence:'synthetic',reason:'Синтетическая проверка миграции',...extra});
const sha=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
async function put(root:string,file:string,value:string){const target=path.join(root,file);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,value);}
async function setup(action:(root:string)=>Promise<void>,rules:FileRule[]=[rule()]){const root=await realpath(await mkdtemp(path.join(os.tmpdir(),'layout-migration-')));try{
 await put(root,'configs/test-architecture-unit.json',JSON.stringify({version:1,files:rules}));for(const name of ['native','other'])await put(root,`configs/test-architecture-${name}.json`,JSON.stringify({version:1,files:[]}));
 await put(root,'configs/test-architecture-baseline.json',JSON.stringify({version:1,nodes:rules.map((r,i)=>({id:'immutable-id-'+i,legacyFile:r.file}))}));await put(root,'configs/test-migration-map.json',JSON.stringify({version:1,moves:[]}));await put(root,old,'test("неизменный title",()=>{});\n');await action(root);
 }finally{await rm(root,{recursive:true,force:true});}}
async function absent(root:string,file:string){await expect(access(path.join(root,file))).rejects.toMatchObject({code:'ENOENT'});}

test('перенос создаёт физическое body и thin import; baseline IDs и titles не меняются',async()=>setup(async root=>{
 const source=await readFile(path.join(root,old),'utf8'),baseline=await readFile(path.join(root,'configs/test-architecture-baseline.json'));
 const result=await migrateTestLayout(root,[old]);expect(result.deferred).toEqual([]);expect(result.moved).toEqual([{legacyFile:old,physicalFile:next,originalSha256:sha(source),migratedSha256:sha(source)}]);
 expect(await readFile(path.join(root,next),'utf8')).toBe(source);expect(await readFile(path.join(root,old),'utf8')).toBe('// TEST_MIGRATION_COMPAT_ENTRY\nimport "../../framework-tests/unit/shared/unit/a.spec.js";\n');
 expect(await readFile(path.join(root,'configs/test-architecture-baseline.json'))).toEqual(baseline);expect(JSON.parse(await readFile(path.join(root,'configs/test-migration-map.json'),'utf8')).moves).toEqual(result.moved);await absent(root,'configs/.test-layout-migration.lock');
}));
test('AST переписывает import/export/dynamic literals и import.meta.url, сохраняя строковый title',()=>{
 const source='import x from "../../src/x.js";\nexport {y} from "./b.js";\nconst z=import("../data.js");\nconst own=import.meta.url;\nconst title="import.meta.url не код";\n';
 const rewritten=relocateScenarioSource(source,old,next);
 expect(rewritten).toContain('"../../../../src/x.js"');expect(rewritten).toContain('"../../../../tests/unit/b.js"');expect(rewritten).toContain('import("../../../../tests/data.js")');
 expect(rewritten).toContain('new URL("../../../../tests/unit/a.spec.ts", import.meta.url).href');expect(rewritten).toContain('"import.meta.url не код"');expect(rewritten.split('\n')).toHaveLength(source.split('\n').length);
});
test('package imports остаются неизменными; dynamic nonliteral и outside import отклонены',()=>{
 expect(relocateScenarioSource('import ts from "typescript";',old,next)).toBe('import ts from "typescript";');expect(()=>relocateScenarioSource('import(name);',old,next)).toThrow('DYNAMIC_IMPORT_NOT_LITERAL');expect(()=>relocateScenarioSource('import "../../../outside.js";',old,next)).toThrow('IMPORT_OUTSIDE_ROOT');
});
test('preflight всего списка: missing second source не изменяет первый',async()=>setup(async root=>{
 const before=await readFile(path.join(root,old));await expect(migrateTestLayout(root,[old,'tests/unit/missing.spec.ts'])).rejects.toMatchObject({code:'ENOENT'});expect(await readFile(path.join(root,old))).toEqual(before);await absent(root,next);await absent(root,'configs/.test-layout-migration.lock');
}));
test('существующий destination не перезаписывается',async()=>setup(async root=>{
 await put(root,next,'чужая работа');const before=await readFile(path.join(root,old));await expect(migrateTestLayout(root,[old])).rejects.toThrow('DESTINATION_EXISTS');expect(await readFile(path.join(root,next),'utf8')).toBe('чужая работа');expect(await readFile(path.join(root,old))).toEqual(before);
}));
test('mixed layer override остаётся legacy с явным deferred',async()=>setup(async root=>{
 const result=await migrateTestLayout(root,[old]);expect(result.moved).toEqual([]);expect(result.deferred[0]?.reason).toContain('разные suite/layer/platform');await absent(root,next);
},[rule(old,{overrides:[{title:'другой',layer:'ui',reason:'Смешанный файл'}]})]));
test('новый тест вне immutable baseline не переносится',async()=>setup(async root=>{
 await put(root,'configs/test-architecture-baseline.json',JSON.stringify({version:1,nodes:[]}));expect((await migrateTestLayout(root,[old])).deferred[0]?.reason).toContain('immutable baseline');await absent(root,next);
}));
test('Windows product располагается отдельно от shared framework',async()=>setup(async root=>{
 const result=await migrateTestLayout(root,[old]);expect(result.moved[0]?.physicalFile).toBe('product-tests/ui/windows/unit/a.spec.ts');
},[rule(old,{suite:'product',layer:'ui',platforms:['windows'],component:'labels',lifecycle:'release_delta',evidence:'native'})]));
test('повторный перенос и duplicate request отклоняются',async()=>setup(async root=>{
 await expect(migrateTestLayout(root,[old,old])).rejects.toThrow('DUPLICATE_REQUEST');await migrateTestLayout(root,[old]);await expect(migrateTestLayout(root,[old])).rejects.toThrow('ALREADY_MIGRATED');
}));
test('небезопасный legacy path отклоняется до изменений',async()=>setup(async root=>{
 for(const file of ['../outside.spec.ts','/absolute.spec.ts','C:/outside.spec.ts','tests/../outside.spec.ts'])await expect(migrateTestLayout(root,[file])).rejects.toThrow('INVALID_PATH');await absent(root,next);
}));
test('занятый migration lock сохраняется и не даёт записать body',async()=>setup(async root=>{
 await put(root,'configs/.test-layout-migration.lock','чужой');await expect(migrateTestLayout(root,[old])).rejects.toMatchObject({code:'EEXIST'});expect(await readFile(path.join(root,'configs/.test-layout-migration.lock'),'utf8')).toBe('чужой');await absent(root,next);
}));
test('ошибка AST второго файла обнаруживается до изменения первого',async()=>setup(async root=>{
 const second='tests/unit/b.spec.ts';await put(root,second,'import( ;');const original=await readFile(path.join(root,old));await expect(migrateTestLayout(root,[old,second])).rejects.toThrow('SOURCE_PARSE_ERROR');expect(await readFile(path.join(root,old))).toEqual(original);await absent(root,next);
},[rule(),rule('tests/unit/b.spec.ts')]));
test('внешний junction назначения отклоняется до записи',async()=>setup(async root=>{
 const outside=await mkdtemp(path.join(os.tmpdir(),'layout-outside-'));
 try{await symlink(outside,path.join(root,'framework-tests'),process.platform==='win32'?'junction':'dir');const before=await readFile(path.join(root,old));await expect(migrateTestLayout(root,[old])).rejects.toThrow('SYMLINK_PATH');expect(await readFile(path.join(root,old))).toEqual(before);await absent(outside,'unit/shared/unit/a.spec.ts');}finally{await rm(outside,{recursive:true,force:true});}
}));
test('dynamic expression откладывает только свой файл; literal сосед переносится',async()=>setup(async root=>{
 const second='tests/unit/b.spec.ts',source='const model=await import(pathToFileURL(sourcePath).href);';await put(root,second,source);
 const result=await migrateTestLayout(root,[old,second]);expect(result.moved.map(row=>row.legacyFile)).toEqual([old]);expect(result.deferred).toEqual([{legacyFile:second,reason:expect.stringContaining('dynamic import expression')}]);expect(await readFile(path.join(root,second),'utf8')).toBe(source);await absent(root,'framework-tests/unit/shared/unit/b.spec.ts');
},[rule(),rule('tests/unit/b.spec.ts')]));
