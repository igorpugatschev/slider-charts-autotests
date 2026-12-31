import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const canonicalRoot=fileURLToPath(new URL('../../',import.meta.url));
const compatComment=/(?:^|\r?\n)\s*\/\/\s*TEST_MIGRATION_COMPAT_ENTRY\b/;
const physicalRoots=new Set(['framework-tests','product-tests','shared-tests']);
type Move={legacyFile:string;physicalFile:string;additionalFiles:string[]};
function fail(reason:string):never{throw new Error('SCENARIO_SOURCE_'+reason);}
function inside(root:string,file:string){const relative=path.relative(root,file);return relative!==''&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep);}
function safeRelative(value:unknown):string{
 if(typeof value!=='string'||!value||value.includes('\\')||path.posix.isAbsolute(value)||path.win32.isAbsolute(value)||value.includes('\0'))fail('INVALID_PATH');
 if(value.split('/').some(part=>!part||part==='.'||part==='..'))fail('INVALID_PATH');
 return value;
}
function rejectSensitive(relative:string){
 const parts=relative.replace(/\\/g,'/').split('/');
 if(parts.some(part=>/^\.env(?:\.|$)/i.test(part)||['.git','.ssh','.local'].includes(part.toLowerCase())||/^(auth\.json|config\.toml)$/i.test(part)||/\.(pem|key|p12|pfx)$/i.test(part)))fail('SENSITIVE_PATH');
}
async function regularFile(root:string,relative:string):Promise<string>{
 rejectSensitive(relative);
 const candidate=path.resolve(root,relative),actual=await realpath(candidate);
 if(!inside(root,actual))fail('OUTSIDE_ROOT');
 rejectSensitive(path.relative(root,actual));
 if(!(await stat(actual)).isFile())fail('NOT_REGULAR_FILE');
 return actual;
}
function movesFrom(value:unknown):Move[]{
 if(!value||typeof value!=='object'||Array.isArray(value))fail('INVALID_MAP');
 const record=value as Record<string,unknown>;
 if(record.version!==1||!Array.isArray(record.moves))fail('INVALID_MAP');
 const legacy=new Set<string>(),physical=new Set<string>();
 return record.moves.map((row:unknown)=>{
  if(!row||typeof row!=='object'||Array.isArray(row))fail('INVALID_MAP_ROW');
  const fields=row as Record<string,unknown>,legacyFile=safeRelative(fields.legacyFile),physicalFile=safeRelative(fields.physicalFile);
  if(fields.additionalFiles!==undefined&&!Array.isArray(fields.additionalFiles))fail('INVALID_MAP_ROW');
  const additionalFiles=((fields.additionalFiles??[]) as unknown[]).map(safeRelative);
  rejectSensitive(legacyFile);
  if(!legacyFile.startsWith('tests/'))fail('INVALID_MAP_ROOT');
  const legacyKey=legacyFile.toLowerCase();
  if(legacy.has(legacyKey))fail('DUPLICATE_MAPPING');legacy.add(legacyKey);
  for(const file of [physicalFile,...additionalFiles]){
   rejectSensitive(file);if(!physicalRoots.has(file.split('/')[0]!))fail('INVALID_MAP_ROOT');
   const key=file.toLowerCase();if(physical.has(key))fail('DUPLICATE_MAPPING');physical.add(key);
  }
  return{legacyFile,physicalFile,additionalFiles};
 });
}

/** Читает актуальную карту при каждом вызове; не исполняет тонкий compat entry. */
export async function resolveScenarioSources(file:string,root=canonicalRoot):Promise<string[]>{
 const base=await realpath(root);
 const relative=path.isAbsolute(file)?path.relative(base,file).split(path.sep).join('/'):file;
 safeRelative(relative);rejectSensitive(relative);
 let mapBytes:string;
 try{mapBytes=await readFile(await regularFile(base,'configs/test-migration-map.json'),'utf8');}
 catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')throw new Error('SCENARIO_SOURCE_MAP_MISSING',{cause:error});throw error;}
 let parsed:unknown;try{parsed=JSON.parse(mapBytes);}catch(error){throw new Error('SCENARIO_SOURCE_INVALID_MAP',{cause:error});}
 const moves=movesFrom(parsed),move=moves.find(row=>row.legacyFile===relative);
 if(move)return await Promise.all([move.physicalFile,...move.additionalFiles].map(async part=>{
  const actual=await regularFile(base,part);
  if(compatComment.test(await readFile(actual,'utf8')))fail('COMPAT_PHYSICAL_SOURCE');
  return actual;
 }));
 const actual=await regularFile(base,relative);
 if(compatComment.test(await readFile(actual,'utf8')))fail('COMPAT_MAPPING_MISSING');
 return [actual];
}

/** Однофайловый consumer не должен молча терять остальные части mixed scenario. */
export async function resolveScenarioSource(file:string,root=canonicalRoot):Promise<string>{
 const files=await resolveScenarioSources(file,root);
 if(files.length!==1)fail('MULTIPLE_SOURCES');
 return files[0]!;
}

/** Обычные внутренние fixtures читаются без перенаправления; секреты исключены. */
export async function readScenarioSource(file:string,encoding:'utf8',root=canonicalRoot):Promise<string>{
 const files=await resolveScenarioSources(file,root);
 return (await Promise.all(files.map(part=>readFile(part,encoding)))).join('\n');
}
