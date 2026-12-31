import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {runArchitectureSuite} from './architecture-runner.js';
import {PARITY_PROFILES,chartPlacement,type TargetProfile} from './platform-parity.js';
import {chartFactory} from '../adapters/chart-persistence.js';
import {withMacPersistence} from '../adapters/chart-persistence-macos.js';
import {runChartPersistence} from '../scenarios/charts/chart-persistence.js';
import {checkLinuxRelease,loadScope,officeArgs,planScope,variantEnvironment,type ScopeDecision} from './scenario-scope.js';
import type {ArchitectureNode} from './test-architecture.js';

const root = process.cwd();

async function collect() {
  const result = await runArchitectureSuite({
    root,selection:{suite:'product',platform:'all',native:true},collectOnly:true
  });
  if (result.status !== 'COLLECT_ONLY') throw Error(result.error ?? 'Ошибка сбора');
  const nodes: ArchitectureNode[] = JSON.parse(await readFile(path.join(result.runRoot,'inventory.json'),'utf8'));
  const rows = await loadScope(root,nodes);
  return {rows,runRoot:result.runRoot};
}

async function writePlan(runRoot:string, profile:TargetProfile, plan:ScopeDecision[]) {
  const file = path.join(runRoot,`${profile.id}.json`);
  await writeFile(file,JSON.stringify({profile,plan},null,2)+'\n',{flag:'wx'});
  const selected = plan.filter(item=>item.status==='SELECTED').length;
  const gaps = plan.filter(item=>item.status==='TESTABILITY_GAP').length;
  return {profile:profile.id,total:plan.length,selected,gaps,notRun:plan.length-selected-gaps,file};
}

function checkPlatform(profile:TargetProfile) {
  const expected = {linux:'linux',windows:'win32',macos:'darwin'}[profile.platform];
  if (process.platform!==expected) throw Error(`Нужна платформа ${profile.platform}`);
}

async function runOne(profile:TargetProfile, row:ScopeDecision, runRoot:string,collectOnly:boolean) {
  if (profile.platform==='linux') {
    if (row.caseId!=='chart-save-reopen') throw Error('TESTABILITY_GAP: нет Linux-адаптера');
    if(collectOnly) return;
    checkLinuxRelease(profile.distro,await readFile('/etc/os-release','utf8'));
    return {type:row.variant,profile:profile.id};
  }
  if (!row.nodeId) throw Error('Нет исполняемого ID');
  const result = await runArchitectureSuite({
    root, selection:{suite:'product',platform:profile.platform,host:profile.host,native:true},
    collectOnly,nodeIds:[row.nodeId],chartVariant:row.chartVariant,
    env:variantEnvironment(process.env,row.axes??[],row.parameters??{})
  });
  await writeFile(path.join(runRoot,'execution.json'),JSON.stringify({profile,row,result},null,2),{flag:'wx'});
  if (result.exitCode) throw Error(result.error ?? result.status);
  console.log(JSON.stringify({profile:profile.id,caseId:row.caseId,variant:row.variant,result}));
  return undefined;
}

function parseScope(args:string[]) {
  const [flag,id,mode,caseId,variant]=args;
  const listing=mode==='--collect-only' && args.length===3;
  if (flag!=='--scope' || !(listing || ((mode==='--native'||mode==='--collect-only') && args.length===5 && id!=='all')))
    throw Error('Нужно --scope <профиль> --collect-only либо --scope <профиль> --native <ID> <вариант>');
  const profiles=PARITY_PROFILES.filter(p=>id==='all' || p.id===id);
  if (!profiles.length) throw Error(`Неизвестный профиль: ${id}`);
  return {profiles,listing,caseId,variant};
}

type Launcher='linux'|'macos'|'office'|'suite';
interface Dispatch {type?:string;profile?:string;args?:string[];candidate?:ScopeDecision['candidate'];collectOnly?:boolean}
/** До инициализации GUI. Обычные аргументы остаются у прежней команды. */
export async function sharedEntry(launcher:Launcher):Promise<Dispatch|undefined> {
  const args=process.argv.slice(2);
  if (!args.includes('--scope')) return;
  const {profiles,listing,caseId,variant}=parseScope(launcher==='office' && args[2]==='--native'?args.slice(0,5):args);
  const {rows,runRoot}=await collect();
  const plans=profiles.map(profile=>({profile,plan:planScope(rows,profile)}));
  const summaries=await Promise.all(plans.map(({profile,plan})=>writePlan(runRoot,profile,plan)));
  console.log(JSON.stringify({status:listing?'COLLECT_ONLY':'PLANNED',summaries}));
  if (listing) process.exit(0);
  const {profile,plan}=plans[0]!;
  const row=plan.find(r=>r.caseId===caseId && r.variant===variant);
  if (!row) throw Error(`Нет варианта: ${caseId}/${variant}`);
  return dispatch(launcher,profile,row,args,runRoot);
}

async function runPersistence(profile:TargetProfile,row:ScopeDecision,runRoot:string,collectOnly:boolean):Promise<never> {
  const factory=chartFactory(profile);
  if(!factory) throw Error(`TESTABILITY_GAP: ${profile.id}`);
  const run=async()=>{
    checkPlatform(profile);
    if(profile.platform==='linux') checkLinuxRelease(profile.distro,await readFile('/etc/os-release','utf8'));
    const adapter=await factory(profile,runRoot);
    if(adapter.placement!==chartPlacement(profile)) throw Error(`Неверное размещение: ${profile.id}`);
    await runChartPersistence(adapter,row.variant);
  };
  if(!collectOnly) {
    if(profile.id==='macos-r7-presentations') await withMacPersistence(runRoot,run);
    else await run();
  }
  process.exit(0);
}

async function dispatch(launcher:Launcher,profile:TargetProfile,row:ScopeDecision,args:string[],runRoot:string) {
  const collectOnly=args[2]==='--collect-only';
  if (row.status!=='SELECTED') throw Error(`${row.status}: ${row.reason}`);
  if (row.caseId==='CHART-PERSISTENCE') return runPersistence(profile,row,runRoot,collectOnly);
  if (!collectOnly) checkPlatform(profile);
  if (launcher==='office' && row.caseId==='office-live-edit') {
    if(collectOnly) process.exit(0);
    return {args:officeArgs(profile.host,args.slice(5))};
  }
  if (launcher==='macos' && profile.platform==='macos' && row.candidate)
    return {candidate:row.candidate,collectOnly};
  if (launcher!==profile.platform && !(launcher==='suite' && profile.platform==='windows'))
    throw Error(`Используйте раннер ${profile.platform}`);
  const type=await runOne(profile,row,runRoot,collectOnly);
  if (!type) process.exit(0);
  return type;
}
