import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,realpath,lstat,mkdir,open,rename,unlink} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import {loadArchitectureRules,type FileRule} from '../src/config/test-architecture.js';
import {withResourceLifecycle} from '../src/desktop-office/resource-lifecycle.js';

type Move={legacyFile:string;physicalFile:string;originalSha256:string;migratedSha256:string};
type Plan=Move&{original:Buffer;body:string;thin:string};
export type MigrationReport={moved:Move[];deferred:Array<{legacyFile:string;reason:string}>};
const hash=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
function fail(reason:string):never{throw new Error('TEST_LAYOUT_'+reason);}
const physicalRoots=['framework-tests','product-tests','shared-tests'];
function relativeFile(value:unknown):string{
 if(typeof value!=='string'||!value||value.includes('\\')||path.posix.isAbsolute(value)||path.win32.isAbsolute(value)||value.includes('\0')||value.split('/').some(p=>!p||p==='.'||p==='..'))fail('INVALID_PATH');
 return value;
}
function contained(root:string,file:string){const p=path.relative(root,file);return p!==''&&!path.isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+path.sep);}
async function exists(file:string){try{await lstat(file);return true;}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}}
// Не следуем даже внутренним junction: два разных имени не должны владеть одним target.
async function safePath(root:string,relative:string,required=false):Promise<string>{
 relativeFile(relative);const parts=relative.split('/');let file=root;
 for(const part of parts){file=path.join(file,part);try{if((await lstat(file)).isSymbolicLink())fail('SYMLINK_PATH');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}}
 if(!contained(root,file))fail('OUTSIDE_ROOT');
 if(required&&!(await lstat(file)).isFile())fail('NOT_REGULAR_FILE');
 return file;
}
function destination(rule:FileRule){const platform=rule.platforms.length===2?'shared':rule.platforms[0]!;return `${rule.suite}-tests/${rule.layer}/${platform}/${rule.file.slice('tests/'.length)}`;}
function mixed(rule:FileRule){return(rule.overrides??[]).some(o=>o.suite!==undefined&&o.suite!==rule.suite||o.layer!==undefined&&o.layer!==rule.layer||o.platforms!==undefined&&JSON.stringify([...o.platforms].sort())!==JSON.stringify([...rule.platforms].sort()));}
function relocatedSpecifier(value:string,legacy:string,physical:string):string{
 if(!value.startsWith('.'))return value;
 const target=path.posix.normalize(path.posix.join(path.posix.dirname(legacy),value));
 if(target==='..'||target.startsWith('../')||path.posix.isAbsolute(target))fail('IMPORT_OUTSIDE_ROOT');
 const next=path.posix.relative(path.posix.dirname(physical),target);return next.startsWith('.')?next:'./'+next;
}
/** Позиционные AST edits сохраняют строки, комментарии и literal titles вне замен. */
export function relocateScenarioSource(source:string,legacy:string,physical:string):string{
 relativeFile(legacy);relativeFile(physical);
 const tree=ts.createSourceFile(legacy,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const diagnostics=(tree as ts.SourceFile&{parseDiagnostics:readonly ts.Diagnostic[]}).parseDiagnostics;
 if(diagnostics.length)fail('SOURCE_PARSE_ERROR');
 const edits:Array<{start:number;end:number;text:string}>=[];
 const literal=(node:ts.Expression)=>{
  if(!ts.isStringLiteralLike(node))fail('DYNAMIC_IMPORT_NOT_LITERAL');
  if(node.text.startsWith('.')){
   const target=relocatedSpecifier(node.text,legacy,physical);
   const quoted=node.getText(tree).startsWith("'")?"'"+target.replaceAll('\\','\\\\').replaceAll("'","\\'")+"'":JSON.stringify(target);
   edits.push({start:node.getStart(tree),end:node.getEnd(),text:quoted});
  }
 };
 const visit=(node:ts.Node):void=>{
  if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)){if(node.moduleSpecifier)literal(node.moduleSpecifier);}
  if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword){if(!node.arguments[0])fail('DYNAMIC_IMPORT_NOT_LITERAL');literal(node.arguments[0]);}
  if(ts.isImportEqualsDeclaration(node)&&ts.isExternalModuleReference(node.moduleReference)&&node.moduleReference.expression)literal(node.moduleReference.expression);
  if(ts.isPropertyAccessExpression(node)&&node.name.text==='url'&&ts.isMetaProperty(node.expression)&&node.expression.keywordToken===ts.SyntaxKind.ImportKeyword){
   const entry=relocatedSpecifier('./'+path.posix.basename(legacy),legacy,physical);
   edits.push({start:node.getStart(tree),end:node.getEnd(),text:`new URL(${JSON.stringify(entry)}, import.meta.url).href`});return;
  }
  ts.forEachChild(node,visit);
 };
 visit(tree);let result=source;
 for(const edit of edits.sort((a,b)=>b.start-a.start))result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
 return result;
}
function readMoves(value:unknown):Move[]{
 if(!value||typeof value!=='object'||Array.isArray(value))fail('INVALID_MAP');const record=value as Record<string,unknown>;
 if(record.version!==1||!Array.isArray(record.moves))fail('INVALID_MAP');const legacy=new Set<string>(),physical=new Set<string>();
 return record.moves.map((item:unknown)=>{
  if(!item||typeof item!=='object')fail('INVALID_MAP');const row=item as Move;
  relativeFile(row.legacyFile);relativeFile(row.physicalFile);
  if(!row.legacyFile.startsWith('tests/')||!physicalRoots.includes(row.physicalFile.split('/')[0]!))fail('INVALID_MAP');
  if(!/^[a-f0-9]{64}$/.test(row.originalSha256)||!/^[a-f0-9]{64}$/.test(row.migratedSha256))fail('INVALID_MAP_HASH');
  const old=row.legacyFile.toLowerCase(),next=row.physicalFile.toLowerCase();if(legacy.has(old)||physical.has(next))fail('DUPLICATE_MAP');legacy.add(old);physical.add(next);return row;
 });
}
async function replaceOwned(file:string,expected:Buffer|string,next:Buffer|string){
 if(hash(await readFile(file))!==hash(expected))fail('CONCURRENT_FILE_CHANGE');
 const temporary=file+'.migration-'+randomUUID();
 await withResourceLifecycle(async()=>{await writeFile(temporary,next,{flag:'wx'});if(hash(await readFile(file))!==hash(expected))fail('CONCURRENT_FILE_CHANGE');await rename(temporary,file);},[async()=>{if(await exists(temporary))await unlink(temporary);}]);
}

/** Только явно перечисленные baseline specs; реальные host и test body не исполняются. */
export async function migrateTestLayout(root:string,files:readonly string[]):Promise<MigrationReport>{
 const base=await realpath(root);if(!files.length)fail('EXPLICIT_FILES_REQUIRED');
 const requested=files.map(relativeFile);if(new Set(requested.map(f=>f.toLowerCase())).size!==requested.length)fail('DUPLICATE_REQUEST');
 if(requested.some(f=>!f.startsWith('tests/')||!f.endsWith('.spec.ts')))fail('LEGACY_SPEC_REQUIRED');
 for(const group of ['unit','native','other'])await safePath(base,`configs/test-architecture-${group}.json`,true);
 const rules=await loadArchitectureRules(base),ruleMap=new Map(rules.map(r=>[r.file,r]));
 const baseline=JSON.parse(await readFile(await safePath(base,'configs/test-architecture-baseline.json',true),'utf8')) as {version?:unknown;nodes?:Array<{id?:unknown;legacyFile?:unknown}>};
 if(baseline.version!==1||!Array.isArray(baseline.nodes))fail('INVALID_BASELINE');
 const baselineFiles=new Set<string>(),ids=new Set<string>();
 for(const node of baseline.nodes){if(typeof node.id!=='string'||!node.id||ids.has(node.id))fail('INVALID_BASELINE_ID');ids.add(node.id);baselineFiles.add(relativeFile(node.legacyFile));}
 const mapFile=await safePath(base,'configs/test-migration-map.json',true),mapBytes=await readFile(mapFile),oldMoves=readMoves(JSON.parse(mapBytes.toString('utf8')));
 const report:MigrationReport={moved:[],deferred:[]},plans:Plan[]=[],destinations=new Set(oldMoves.map(row=>row.physicalFile.toLowerCase()));
 for(const legacyFile of requested){
  await safePath(base,legacyFile,true);
  if(!baselineFiles.has(legacyFile)){report.deferred.push({legacyFile,reason:'Новый сценарий отсутствует в immutable baseline; остаётся в legacy до отдельного решения.'});continue;}
  const rule=ruleMap.get(legacyFile);if(!rule)fail('CLASSIFICATION_MISSING');
  if(mixed(rule)){report.deferred.push({legacyFile,reason:'Сценарии файла имеют разные suite/layer/platform overrides; физический перенос отложен.'});continue;}
  if(oldMoves.some(row=>row.legacyFile.toLowerCase()===legacyFile.toLowerCase()))fail('ALREADY_MIGRATED');
  const physicalFile=destination(rule),target=await safePath(base,physicalFile);
  if(destinations.has(physicalFile.toLowerCase())||await exists(target))fail('DESTINATION_EXISTS');destinations.add(physicalFile.toLowerCase());
  const original=await readFile(path.join(base,legacyFile));if(/(?:^|\r?\n)\s*\/\/\s*TEST_MIGRATION_COMPAT_ENTRY\b/.test(original.toString('utf8')))fail('COMPAT_WITHOUT_MAP');
  let body:string;
  try{body=relocateScenarioSource(original.toString('utf8'),legacyFile,physicalFile);}
  catch(error){if(error instanceof Error&&error.message==='TEST_LAYOUT_DYNAMIC_IMPORT_NOT_LITERAL'){report.deferred.push({legacyFile,reason:'Неподдержанный dynamic import expression: семантика относительного разрешения требует отдельного анализа; файл не изменён.'});continue;}throw error;}
  const specifier=relocatedSpecifier('./'+path.posix.basename(physicalFile),physicalFile,legacyFile).replace(/\.ts$/,'.js');
  plans.push({legacyFile,physicalFile,originalSha256:hash(original),migratedSha256:hash(body),original,body,thin:`// TEST_MIGRATION_COMPAT_ENTRY\nimport ${JSON.stringify(specifier)};\n`});
 }
 if(!plans.length)return report;
 const lockFile=path.join(base,'configs/.test-layout-migration.lock'),lock=await open(lockFile,'wx');
 const created:Plan[]=[],replaced:Plan[]=[];let committed=false;
 return await withResourceLifecycle(async()=>{
  try{
   if(hash(await readFile(mapFile))!==hash(mapBytes))fail('CONCURRENT_MAP_CHANGE');
   for(const p of plans)if(hash(await readFile(path.join(base,p.legacyFile)))!==p.originalSha256)fail('CONCURRENT_FILE_CHANGE');
   for(const p of plans){const target=await safePath(base,p.physicalFile);await mkdir(path.dirname(target),{recursive:true});const handle=await open(target,'wx');created.push(p);await withResourceLifecycle(async()=>{await handle.writeFile(p.body);},[async()=>{await handle.close();}]);}
   for(const p of plans){await replaceOwned(path.join(base,p.legacyFile),p.original,p.thin);replaced.push(p);}
   const moves=plans.map(({legacyFile,physicalFile,originalSha256,migratedSha256})=>({legacyFile,physicalFile,originalSha256,migratedSha256}));
   await replaceOwned(mapFile,mapBytes,JSON.stringify({version:1,moves:[...oldMoves,...moves]},null,2)+'\n');committed=true;report.moved=moves;return report;
  }catch(error){
   const cleanup:unknown[]=[];
   for(const p of replaced.reverse())try{await replaceOwned(path.join(base,p.legacyFile),p.thin,p.original);}catch(rollback){cleanup.push(rollback);}
   for(const p of created.reverse())try{const target=path.join(base,p.physicalFile);if(hash(await readFile(target))!==p.migratedSha256)fail('ROLLBACK_TARGET_CHANGED');await unlink(target);}catch(rollback){cleanup.push(rollback);}
   if(cleanup.length)throw new AggregateError([error,...cleanup],'Ошибка миграции и безопасного rollback',{cause:error});throw error;
  }
 },[async()=>{await lock.close();},async()=>{await unlink(lockFile);if(!committed&&report.moved.length)fail('INCOMPLETE_COMMIT');}]);
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);if(args[0]!=='--files'||args.length<2||args.slice(1).some(a=>a.startsWith('--')))fail('CLI_EXPLICIT_FILES_REQUIRED');
 console.log(JSON.stringify(await migrateTestLayout(fileURLToPath(new URL('../',import.meta.url)),args.slice(1)),null,2));
}
