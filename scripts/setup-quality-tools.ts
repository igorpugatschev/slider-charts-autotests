import { access, lstat, mkdir, readFile, realpath, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { runSubprocess } from '../src/config/async-subprocess.js';

interface ToolPin { name:'crapper'|'dryer'; url:string; commit:string; }
interface NpmLock { name:string; version:string; packages:Record<string,{version?:string;integrity?:string;dependencies?:Record<string,string>}>; }
export interface QualityToolsLock { version:1; tools:ToolPin[]; pythonPackages:string[]; languages:string[]; c8:{version:string;integrity:string;packageLockSha256:string;packageLock:NpmLock}; }
interface Options { root:string; platform?:NodeJS.Platform; npmCli?:string; python?:string; dryRun?:boolean; }
type Execute=typeof runSubprocess;
const jsonHash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('QUALITY_SETUP_LOCK: ожидается объект');return value as Record<string,unknown>;}
function validateSourcePins(tools:unknown):void {
  if(!Array.isArray(tools)||tools.length!==2)throw Error('QUALITY_SETUP_LOCK: version/tools');
  for(const [index,name] of ['crapper','dryer'].entries()) {const tool=object(tools[index]);if(tool.name!==name||tool.url!==`https://github.com/unclebob/${name}.git`||typeof tool.commit!=='string'||!/^\b[0-9a-f]{40}$/.test(tool.commit))throw Error('QUALITY_SETUP_LOCK: source pin');}
}
function validStrings(value:unknown,pattern:RegExp):boolean {
  return Array.isArray(value)&&value.every(item=>typeof item==='string'&&pattern.test(item));
}
function validateC8Pin(c8:Record<string,unknown>):void {
  const npm=object(c8.packageLock),packages=object(npm.packages),item=object(packages['node_modules/c8']);
  if(typeof c8.version!=='string'||!/^\d+\.\d+\.\d+$/.test(c8.version)||item.version!==c8.version||typeof c8.integrity!=='string'||!c8.integrity.startsWith('sha512-')||item.integrity!==c8.integrity||jsonHash(npm)!==c8.packageLockSha256)throw Error('QUALITY_SETUP_LOCK: c8 pin/hash');
}
export function validateQualityToolsLock(raw:unknown):QualityToolsLock {
  const lock=object(raw);if(lock.version!==1)throw Error('QUALITY_SETUP_LOCK: version/tools');
  validateSourcePins(lock.tools);
  if(!validStrings(lock.pythonPackages,/^[a-z0-9-]+==\d+\.\d+\.\d+$/)||!validStrings(lock.languages,/^[a-z_]+$/))throw Error('QUALITY_SETUP_LOCK: Python pins/languages');
  validateC8Pin(object(lock.c8));
  return lock as unknown as QualityToolsLock;
}
export function planQualityTools(options:Options,lock:QualityToolsLock){
  const windows=(options.platform??process.platform)==='win32',paths=windows?path.win32:path.posix;
  const directory=paths.resolve(options.root,'tools','quality');
  const pythonCommand=options.python??(windows?'py':'python3');
  const pythonPrefix=options.python?[]:windows?['-3.12']:[];
  return {directory,tools:lock.tools.map(tool=>({...tool,directory:paths.join(directory,tool.name),python:paths.join(directory,tool.name,'.venv',windows?'Scripts':'bin',windows?'python.exe':'python'),pythonCommand,pythonPrefix})),c8:{directory:paths.join(directory,'c8'),version:lock.c8.version,command:process.execPath,args:[options.npmCli??'<npm-cli: запуск через npm run>', 'ci','--ignore-scripts','--no-audit','--no-fund']}};
}
async function exists(file:string):Promise<boolean>{return access(file).then(()=>true,error=>{if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;});}
async function scoped(directory:string):Promise<void>{if(await exists(directory)){const stat=await lstat(directory);if(!stat.isDirectory()||stat.isSymbolicLink()||(await realpath(directory)).toLowerCase()!==path.resolve(directory).toLowerCase())throw Error('QUALITY_SETUP: unsafe existing directory');}}
type SetupPlan=ReturnType<typeof planQualityTools>;
type PlannedTool=SetupPlan['tools'][number];
type Command=(executable:string,args:readonly string[],cwd?:string)=>Promise<string>;
function createCommand(root:string,execute:Execute):Command {
  const env={...process.env,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8'};
  return async(executable,args,cwd=root)=>{
    const result=await execute(executable,args,{cwd,env,maxOutputBytes:4*1024*1024});
    if(result.code!==0||result.signal||result.truncated||result.timedOut||result.aborted)throw Error(`QUALITY_SETUP: command failed ${executable}: ${result.stderr.slice(0,1000)}`);
    return result.stdout.trim();
  };
}
async function verifyExistingTool(tool:PlannedTool,command:Command):Promise<void> {
  await scoped(tool.directory);if(!await exists(tool.directory))return;
  const [top,url,sha,dirty]=await Promise.all([command('git',['-C',tool.directory,'rev-parse','--show-toplevel']),command('git',['-C',tool.directory,'remote','get-url','origin']),command('git',['-C',tool.directory,'rev-parse','HEAD']),command('git',['-C',tool.directory,'status','--porcelain'])]);
  if(path.resolve(top).toLowerCase()!==path.resolve(tool.directory).toLowerCase()||url!==tool.url||sha!==tool.commit||dirty)throw Error('QUALITY_SETUP: неверный или изменённый existing checkout');
}
async function verifyExistingDirectories(root:string,plan:SetupPlan,lock:QualityToolsLock,command:Command):Promise<void> {
  await scoped(root);await scoped(path.join(root,'tools'));await scoped(plan.directory);
  // Сначала все existing checkout проверяются read-only, до clone/pip/npm.
  for(const tool of plan.tools)await verifyExistingTool(tool,command);
  await scoped(plan.c8.directory);
  if(await exists(plan.c8.directory)){const installed=JSON.parse(await readFile(path.join(plan.c8.directory,'package-lock.json'),'utf8')) as unknown;if(jsonHash(installed)!==lock.c8.packageLockSha256)throw Error('QUALITY_SETUP: existing c8 lock отличается');}
}
async function cloneTool(tool:PlannedTool,command:Command):Promise<void> {
  if(await exists(tool.directory))return;
  await command('git',['clone','--no-checkout',tool.url,tool.directory]);
  await command('git',['-C',tool.directory,'checkout','--detach',tool.commit]);
  const actual=await command('git',['-C',tool.directory,'rev-parse','HEAD']);if(actual!==tool.commit)throw Error('QUALITY_SETUP: clone SHA mismatch');
}
async function installPython(tool:PlannedTool,plan:SetupPlan,lock:QualityToolsLock,command:Command):Promise<void> {
  if(await exists(path.dirname(path.dirname(tool.python))))return;
  await command(tool.pythonCommand,[...tool.pythonPrefix,'-m','venv',path.join(tool.directory,'.venv')]);
  await command(tool.python,['-m','pip','install',...lock.pythonPackages]);
  await command(tool.python,['-m','pip','install','--no-deps','-e',tool.directory]);
  const cache=path.join(plan.directory,'parser-cache');
  const customize=`import tree_sitter_language_pack as pack\npack.configure(pack.PackConfig(cache_dir=${JSON.stringify(cache)}))\n`;
  await command(tool.python,['-c','import pathlib,sysconfig,sys; pathlib.Path(sysconfig.get_path("purelib"),"sitecustomize.py").write_text(sys.argv[1],encoding="utf-8")',customize]);
  await command(tool.python,['-c','from tree_sitter_language_pack import download; import json,sys; download(json.loads(sys.argv[1]))',JSON.stringify(lock.languages)]);
}
async function verifyPython(tool:PlannedTool,plan:SetupPlan,lock:QualityToolsLock,command:Command):Promise<void> {
  await command(tool.python,['-c','import importlib.metadata as m,tree_sitter_language_pack as p,pathlib,sys; pins=dict(x.split("==") for x in sys.argv[1].split(",")); assert all(m.version(k)==v for k,v in pins.items()); assert pathlib.Path(p.cache_dir()).resolve().is_relative_to(pathlib.Path(sys.argv[2]).resolve())',lock.pythonPackages.join(','),plan.directory]);
  await command(tool.python,['-m',tool.name,'--help']);
}
async function installC8(plan:SetupPlan,lock:QualityToolsLock,command:Command):Promise<void> {
  if(!await exists(plan.c8.directory)){
    await mkdir(plan.c8.directory);const npm=lock.c8.packageLock;
    await writeFile(path.join(plan.c8.directory,'package.json'),JSON.stringify({name:npm.name,version:npm.version,private:true,dependencies:npm.packages['']!.dependencies},null,2)+'\n',{flag:'wx'});
    await writeFile(path.join(plan.c8.directory,'package-lock.json'),JSON.stringify(npm,null,2)+'\n',{flag:'wx'});
  }
  await command(plan.c8.command,plan.c8.args,plan.c8.directory);
  const version=JSON.parse(await readFile(path.join(plan.c8.directory,'node_modules/c8/package.json'),'utf8')) as {version:string};if(version.version!==lock.c8.version)throw Error('QUALITY_SETUP: c8 version mismatch');
}
/** Явная установка только в tools/quality. Не обновляет и не чистит чужие checkout. */
export async function setupQualityTools(options:Options,dependencies:{lock?:unknown;execute?:Execute}={}) {
  const root=path.resolve(options.root);
  const raw=dependencies.lock??JSON.parse(await readFile(path.join(root,'configs/quality-tools.lock.json'),'utf8')) as unknown;
  const lock=validateQualityToolsLock(raw),plan=planQualityTools({...options,root},lock);
  if(options.dryRun!==false)return {status:'DRY_RUN' as const,plan};
  if(options.platform&&options.platform!==process.platform)throw Error('QUALITY_SETUP: apply требует текущую ОС');
  const command=createCommand(root,dependencies.execute??runSubprocess);
  await verifyExistingDirectories(root,plan,lock,command);
  if(!options.npmCli||!await exists(options.npmCli))throw Error('QUALITY_SETUP: требуется npm CLI; запустите через npm run или --npm-cli');
  await mkdir(plan.directory,{recursive:true});
  const lease=path.join(plan.directory,'.setup.lock');await mkdir(lease);
  try {
    for(const tool of plan.tools){await cloneTool(tool,command);await installPython(tool,plan,lock,command);await verifyPython(tool,plan,lock,command);}
    await installC8(plan,lock,command);
    const receipt={status:'READY' as const,platform:process.platform,tools:lock.tools,c8:lock.c8.version,at:new Date().toISOString()};
    await writeFile(path.join(plan.directory,'setup-receipt.json'),JSON.stringify(receipt,null,2)+'\n');return receipt;
  }finally{await rmdir(lease);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const args=process.argv.slice(2);let dryRun=true,python:string|undefined,npmCli=process.env.npm_execpath;
  for(let index=0;index<args.length;index++){const flag=args[index];if(flag==='--apply')dryRun=false;else if(flag==='--dry-run')dryRun=true;else if(flag==='--python'||flag==='--npm-cli'){const value=args[++index];if(!value||value.startsWith('-'))throw Error('QUALITY_SETUP: нужен путь аргумента');if(flag==='--python')python=value;else npmCli=value;}else throw Error(`QUALITY_SETUP: неизвестный аргумент ${flag}`);}
  console.log(JSON.stringify(await setupQualityTools({root:fileURLToPath(new URL('../',import.meta.url)),dryRun,python,npmCli}),null,2));
}
