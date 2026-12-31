import { readFile, readdir } from 'node:fs/promises';
import {chartFactory} from '../adapters/chart-persistence.js';
import path from 'node:path';
import type { ArchitectureNode } from './test-architecture.js';
import { USER_CHART_TYPE_CATALOG } from '../scenarios/charts/chart-type-catalog.js';
import { parseParityManifest, type ParityScenario, type TargetProfile } from './platform-parity.js';

export interface ScopeRow {
  shared?: boolean;
  exclusions?: Record<string,{reason:string;source:string;owner:string}>;
  caseId: string;
  variant: string;
  title: string;
  legacyIds: string[];
  sources: string[];
  dataIds: string[];
  gaps: string[];
  hosts: string[];
  platforms: string[];
  nodeId?: string;
  parameters?: Record<string,string>;
  bindings?: Record<string,string>;
  axes?: string[];
  cli?: string[];
  component?: string;
  candidate?: {file:string;title:string};
  chartVariant?: {type:string;ids:string[]};
}

export type Applicability = 'REQUIRED' | 'NOT_APPLICABLE' | 'UNKNOWN';

export function applicability(row:ScopeRow,profile:TargetProfile):Applicability {
  const exception=row.exclusions?.[profile.id];
  if (!exception) return row.shared ? 'REQUIRED' : 'UNKNOWN';
  if (![exception.reason,exception.source,exception.owner].every(value=>value?.trim()))
    throw Error(`Неполное исключение: ${row.caseId}/${row.variant} ${profile.id}`);
  return 'NOT_APPLICABLE';
}

function pairs(rows:ScopeRow[]) {
  const result=new Map<string,[string,string]>();
  for (const {caseId,variant} of rows) {
    const key=JSON.stringify([caseId,variant]);
    if (result.has(key)) throw Error(`Повтор: ${key}`);
    result.set(key,[caseId,variant]);
  }
  return result;
}

export function compareRoutes(rows:ScopeRow[],profile:TargetProfile,commands:ScopeRow[]) {
  const required=pairs(rows.filter(row=>applicability(row,profile)==='REQUIRED'));
  const unknown=pairs(rows.filter(row=>applicability(row,profile)==='UNKNOWN'));
  const executable=pairs(commands);
  const missing=[...required].filter(([key])=>!executable.has(key)).map(([,pair])=>pair);
  const extra=[...executable].filter(([key])=>!required.has(key)&&!unknown.has(key)).map(([,pair])=>pair);
  return {profile:profile.id,required:[...required.values()],unknown:[...unknown.values()],
    executable:[...executable.values()],missing,extra,
    status:missing.length||extra.length||unknown.size?'TESTABILITY_GAP':'NOT_RUN'};
}

export function checkRouteGaps(routes:ReturnType<typeof compareRoutes>,missing:string[][],unknown:string[][]) {
  function check(actual:string[][],expected:string[][]) {
    const remaining=new Set(expected.map(pair=>JSON.stringify(pair)));
    for(const pair of actual) {
      if(!remaining.delete(JSON.stringify(pair))) throw Error(`${routes.profile}: новый пробел ${pair}`);
    }
    if(remaining.size) throw Error(`${routes.profile}: удалить устаревшие пробелы ${[...remaining].join(', ')}`);
  }
  check(routes.extra,[]);
  check(routes.missing,missing);
  check(routes.unknown,unknown);
}

function unique(set: Set<string>, value: string, errors: string[], label: string) {
  if (!value.trim() || set.has(value)) errors.push(`${label}: ${value}`);
  set.add(value);
}

export function validateScope(rows: ScopeRow[], inventoryIds: string[], dataIds: string[]): string[] {
  const errors: string[] = [];
  const keys = new Set<string>(), seen = new Set<string>();
  const required = new Set(inventoryIds), data = new Set(dataIds);
  for (const row of rows) {
    unique(keys, `${row.caseId}/${row.variant}`, errors, 'Повтор');
    if (!row.sources.length || !row.legacyIds.length || !row.caseId.trim() || !row.variant.trim())
      errors.push(`Неполная запись: ${row.caseId}`);
    for (const id of row.legacyIds) {
      unique(seen, id, errors, 'Повтор источника');
      if (!required.has(id)) errors.push(`Неизвестный источник: ${id}`);
    }
    for (const id of row.dataIds) if (!data.has(id)) errors.push(`Нет входа: ${id}`);
  }
  for (const id of required) if (!seen.has(id)) errors.push(`Нет варианта: ${id}`);
  return errors;
}

interface SourceGroup {
  ids: string[];
  sources: string[];
  dataIds: string[];
  variants?: string[];
}

function reportedRows(group: SourceGroup): ScopeRow[] {
  return group.ids.flatMap(caseId => (group.variants ?? ['default']).map(variant => ({
    caseId, variant, title: caseId, sources: group.sources, dataIds: group.dataIds,
    legacyIds: [`report:${caseId}:${variant}`], hosts: [], platforms: [],
    gaps: ['Требуется сопоставление с исполняемым сценарием'],
  })));
}

type CatalogEntry={id:string;path:string};
const manualFile='docs/bugs/MANUAL-REPRODUCTION.md';

function archiveCase(caseId:string,variant:string,file:string,text:string,catalog:CatalogEntry[]):ScopeRow {
  const title=text.match(/^#+\s+(.+)$/m)?.[1]??caseId;
  const dataIds=catalog.filter(entry=>text.includes(entry.path)).map(entry=>entry.id);
  const [row]=reportedRows({ids:[caseId],variants:[variant],sources:[file],dataIds});
  const withdrawn=/отозван|ложноположительн/i.test(title);
  return {...row!,title,gaps:[withdrawn?'Отозвано: прежний критерий не применять':
    'Историческая проверка: требуется сверка действий и критерия с действующим сценарием']};
}

export function manualCases(text:string,catalog:CatalogEntry[]) {
  return text.split(/(?=^## )/m).flatMap(section=>{
    const id=/^## (MR-[A-Z]+-\d+)\b/.exec(section)?.[1];
    return id?[archiveCase(id,'manual',manualFile,section,catalog)]:[];
  });
}

export async function archiveRows(root:string,catalog:CatalogEntry[]) {
  const read=(file:string)=>readFile(path.join(root,file),'utf8');
  const names=(await readdir(path.join(root,'docs/bugs'))).sort();
  const bugs=await Promise.all(names.flatMap(name=>{
    const match=/^(BUG-(?:MAC|R7-[A-Z]+)-\d+|MAC-R7-[A-Z0-9-]+|WIN-29182-UPGRADE)(?:-(.+))?\.md$/.exec(name);
    if(!match) return [];
    const file=`docs/bugs/${name}`;
    return [read(file).then(text=>archiveCase(match[1]!,match[2]??'default',file,text,catalog))];
  }));
  return [...bugs,...manualCases(await read(manualFile),catalog)];
}

function executableRows(node: ArchitectureNode, scenario?: ParityScenario): ScopeRow[] {
  if (node.title.startsWith('29182/B8-2:') && /\/linked-formula-(clear-release|move)\.spec\.ts$/.test(node.file)) {
    return [{
      caseId:'29182/B8-2',variant:node.platforms.includes('macos')?'save-restart':'apply',
      nodeId:node.id,bindings:{[node.platforms[0]!]:node.id},title:node.title,
      legacyIds:[`${node.id}:default`],sources:[node.legacyFile,node.file,'src/scenarios/data-links/linked-formulas.ts'],
      dataIds:['common-xlsx-bar-xlsx-formulas-xlsx'],hosts:node.hosts,platforms:node.platforms,gaps:[],component:'data-links'
    }];
  }
  const variants = scenario?.variants ?? [{id:'default', dimensions:{}}];
  return variants.map(({id:variant,dimensions}) => ({
    nodeId:node.id, parameters:dimensions, component:node.component??'other',
    candidate:node.project==='r7-desktop' && variant==='default' && node.hosts.join()==='r7-presentations'
      ? {file:path.basename(node.file),title:node.title} : undefined,
    axes:[...new Set(variants.flatMap(v=>Object.keys(v.dimensions)))],
    caseId: scenario?.scenarioId ?? node.id, variant, title: node.title,
    legacyIds: [`${node.id}:${variant}`],
    sources: [...new Set([node.legacyFile, node.file, ...scenario?.entrypoints ?? []])],
    hosts: node.hosts, platforms: node.platforms, dataIds: [], gaps: [],
  }));
}

export interface ScopeDecision extends ScopeRow {
  status: 'SELECTED' | 'TESTABILITY_GAP' | 'NOT_RUN';
  reason: string;
}

function persistenceType(row: ScopeRow) {
  if (row.variant !== 'default') return;
  if (row.sources.includes('tests/r7-macos/chart-types.spec.ts'))
    return /^Mac-type-(.+)-save-reopen$/.exec(row.title)?.[1];
  if (row.sources.includes('tests/r7-desktop/chart-family-runtime-smoke.spec.ts'))
    return /: сохраняет и гидратирует (\S+)$/.exec(row.title)?.[1];
}

export function mergeChartCases(rows: ScopeRow[]): ScopeRow[] {
  const index = new Map<string,ScopeRow>();
  const result: ScopeRow[] = [];
  for (const row of rows) {
    const type = persistenceType(row);
    if (!type) { result.push(row); continue; }
    const platform = row.platforms[0]!;
    if (!row.nodeId || !USER_CHART_TYPE_CATALOG.some(c=>c.chartType===type))
      throw Error(`Неизвестная привязка типа ${type}`);
    const item: ScopeRow = index.get(type) ?? {
      shared:true, caseId:'chart-save-reopen', variant:type, title:`Сохранение и открытие: ${type}`,
      sources:[],legacyIds:[],platforms:[],hosts:['r7-presentations'],bindings:{},dataIds:[],gaps:[]
    };
    if (item.bindings![platform]) throw Error(`Два запуска ${type} на ${platform}`);
    item.bindings![platform]=row.nodeId;
    item.platforms.push(platform);
    item.sources.push(...row.sources);
    item.legacyIds.push(...row.legacyIds);
    index.set(type,item);
  }
  for (const item of index.values()) {
    if (item.variant !== 'gantt') {
      item.platforms.push('linux');
      item.sources.push('scripts/run-r7-linux-chart-types.ts');
    }
    result.push(item);
  }
  return result;
}

function availability(row: ScopeRow, profile: TargetProfile): Pick<ScopeDecision,'status'|'reason'> {
  if (row.gaps.length) return {status:'TESTABILITY_GAP',reason:row.gaps.join('; ')};
  if (row.caseId==='CHART-PERSISTENCE') return pilotAvailability(profile);
  if (!row.hosts.includes(profile.host))
    return {status:'NOT_RUN',reason:`Другой контекст запуска: ${row.hosts.join(', ')}`};
  if (profile.platform==='macos' && row.candidate)
    return {status:'SELECTED',reason:'Адаптер кандидатов Mac; до запуска требуется точное совпадение одного теста'};
  if (profile.platform==='macos' && row.caseId==='office-live-edit')
    return {status:'SELECTED',reason:'Только собственный открытый редактор и два явных разрешения'};
  if (!row.platforms.includes(profile.platform) || (!row.nodeId && !row.bindings))
    return {status:'TESTABILITY_GAP',reason:'Нет привязки к платформе в реестре'};
  if (profile.scopeStatus === 'DISCOVERY_REQUIRED')
    return {status:'TESTABILITY_GAP',reason:profile.reason};
  if (row.variant !== 'default' && !row.bindings && !supportedParameters(row))
    return {status:'NOT_RUN',reason:'Требуется отдельная конфигурация варианта'};
  return {status:'SELECTED',reason:'Есть точка запуска; готовность хоста проверяется отдельно'};
}

function pilotAvailability(profile:TargetProfile):Pick<ScopeDecision,'status'|'reason'> {
  return chartFactory(profile)
    ? {status:'SELECTED',reason:'Есть адаптер сохранения B2'}
    : {status:'TESTABILITY_GAP',reason:`Нет адаптера сохранения B2: ${profile.id}`};
}

const supportedAxes=new Map([
  ['CF_RELEASE_PROFILE_RECOVERY',['false']],
  ['SLIDER_ROUNDING_SAVE',['keyboard','false']],
  ['SLIDER_R7_ROLE',['ENTERPRISE','FREE']],
  ['SLIDER_UNAVAILABLE_LINK_TASK',['false']],
  ['SLIDER_LINK_COUNT',['2','false']],
  ['SLIDER_R7_CLICK_SLIDE_BEFORE_SAVE',['true','false']],
  ['SLIDER_R7_SAVE_WITH_KEYBOARD',['true','false']]
]);
function supportedParameters(row: ScopeRow) {
  if(row.chartVariant) return true;
  const entries=Object.entries(row.parameters??{});
  return entries.length>0 && entries.every(([key,value])=>supportedAxes.get(key)?.includes(value));
}

function bindChartVariant(row:ScopeRow,scenarios:ParityScenario[]) {
  const entries=Object.entries(row.parameters??{});
  const axis=entries.find(([name])=>name.endsWith('_CHART_TYPE'));
  if (!axis || axis[0]==='SLIDER_R7_CHART_TYPE' || axis[0]==='SLIDER_ROUNDING_LEGACY_CHART_TYPE') return;
  if (entries.some(([key,value])=>key!==axis[0] && !supportedAxes.get(key)?.includes(value))) return;
  const chart=USER_CHART_TYPE_CATALOG.find(c=>c.chartType===axis[1]);
  if(!chart) return;
  const ids=scenarios.filter(s=>s.variants.some(v=>axis[0] in v.dimensions)).map(s=>s.legacyId);
  const name=axis[0].replace(/_TYPE$/,'_NAME');
  row.chartVariant={type:chart.chartType,ids};
  row.axes=[...row.axes??[],name];
  row.parameters={...row.parameters,[name]:chart.displayName};
}

export function checkLinuxRelease(distro:string,release:string) {
  const id=/^ID=["']?([\w-]+)["']?$/m.exec(release)?.[1];
  const major=/^VERSION_ID=["']?(\d+)(?:\.\d+)*["']?$/m.exec(release)?.[1];
  const supported:Record<string,string>={'debian12':'debian:12','alt11-p11':'altlinux:11','redos8':'redos:8'};
  if (supported[distro]!==`${id}:${major}`) throw Error(`LINUX_PROFILE_MISMATCH: ${distro}, ${id}:${major}`);
}

export function variantEnvironment(env:NodeJS.ProcessEnv, axes:string[], values:Record<string,string>) {
  const result={...env};
  for (const axis of axes) {
    if (!/^(?:SLIDER_[A-Z0-9_]+|CF_RELEASE_PROFILE_RECOVERY)$/.test(axis)) throw Error(`Недопустимая ось: ${axis}`);
    delete result[axis];
  }
  for (const [key,value] of Object.entries(values)) {
    if (!axes.includes(key)) throw Error(`Посторонний параметр: ${key}`);
    result[key]=value;
  }
  return result;
}

const openedBook='product-tests/e2e/windows/r7-desktop/bar-opened-excel-workbook-link.spec.ts';
function bookInput(row:ScopeRow) {
  if(!row.sources.includes(openedBook)) return row;
  const dataIds=[...new Set([...row.dataIds,'common-xlsx-bar-number-format-matrix-xlsx'])];
  return {...row,dataIds};
}

function planOpenedBooks(plan:ScopeDecision[],profile:TargetProfile) {
  const books=plan.filter(r=>r.status==='SELECTED' && r.sources.includes(openedBook));
  const plain=books.filter(r=>r.parameters?.SLIDER_R7_CLICK_SLIDE_BEFORE_SAVE==='false' &&
    r.parameters.SLIDER_R7_SAVE_WITH_KEYBOARD==='false');
  const explicit=new Map(plain.filter(r=>r.parameters?.SLIDER_OPENED_WORKBOOK_CHART_TYPE==='bar')
    .map(r=>[r.nodeId,r.variant]));
  for(const item of books) {
    if(profile.host==='r7-spreadsheets') {
      item.status='NOT_RUN';
      item.reason='Таблицы — источник. Сценарий выполняется в профиле Презентаций.';
    } else if(plain.includes(item) && !item.parameters?.SLIDER_OPENED_WORKBOOK_CHART_TYPE && explicit.has(item.nodeId)) {
      item.status='NOT_RUN';
      item.reason=`Те же параметры сохранения и тип bar: ${explicit.get(item.nodeId)}`;
    }
  }
}

export function planScope(rows: ScopeRow[], profile: TargetProfile): ScopeDecision[] {
  const plan=rows.map(row=>({...bookInput(row),nodeId:row.bindings?.[profile.platform] ?? row.nodeId,...availability(row,profile)}));
  planOpenedBooks(plan,profile);
  const seen=new Set<string>();
  for(const item of plan) {
    if(item.status!=='SELECTED' || !item.nodeId) continue;
    const key=JSON.stringify([item.nodeId,Object.entries(item.parameters??{}).sort()]);
    if(seen.has(key)) throw Error(`Повтор запуска ${profile.id}: ${key}`);
    seen.add(key);
  }
  return plan;
}

export function reportReferences(text:string,rows:Pick<ScopeRow,'sources'|'cli'|'caseId'|'variant'>[]) {
  const refs=new Set(text.match(/[\w-]+\.spec\.ts\b|run-[\w-]+\.ts\b/g)??[]);
  return rows.filter(row=>[...row.sources,...row.cli??[]].some(file=>refs.has(path.basename(file))))
    .map(row=>`${row.caseId}/${row.variant}`);
}

export function assertCandidate(target:{file:string;title:string},keys:string[]) {
  const match=/^([^:]+):\d+:([\s\S]+)$/.exec(keys[0]??'');
  if (keys.length!==1 || match?.[1]!==target.file || match[2]!==target.title)
    throw Error(`MAC_SCOPE_MISMATCH: ${target.file}: ${target.title}`);
}

export function officeArgs(host:string,args:string[]) {
  if (!['excel','powerpoint'].includes(host) || args[0]?.toLowerCase()!==host ||
      !args.includes('--allow-native') || !args.includes('--allow-global-input'))
    throw Error('OFFICE_SCOPE_OR_PERMISSION_MISMATCH');
  return args;
}

interface Coverage {legacy:string[];cli:string[]}
export function checkCoverage(reference:Coverage,actual:Coverage) {
  for (const key of ['legacy','cli'] as const) {
    const missing=new Set(reference[key]);
    for (const id of actual[key]) missing.delete(id);
    if (missing.size) throw Error(`Потеря ${key}: ${[...missing].join(', ')}`);
  }
}

function liveOffice():ScopeRow {
  return {caseId:'office-live-edit',variant:'B2',title:'Изменить B2 в открытом редакторе и сохранить',
    legacyIds:['cli:run-ms-macos-live:B2'],sources:['scripts/run-ms-macos-live.ts','src/scenarios/ms-macos-live.ts',
      'docs/ms-macos-native-smoke.md'],hosts:['excel','powerpoint'],platforms:['macos'],dataIds:[],gaps:[],
    cli:['scripts/run-ms-macos-live.ts'],component:'data-table'};
}

export async function loadScope(root: string, inventory: ArchitectureNode[]): Promise<ScopeRow[]> {
  const read = async (name: string) => JSON.parse(await readFile(path.join(root, name), 'utf8'));
  const manifest = parseParityManifest(await read('configs/platform-parity-manifest.json'));
  const groups: SourceGroup[] = await read('configs/scenario-sources.json');
  const data: CatalogEntry[] = await read('data/catalog.json');
  const scenarios = new Map(manifest.scenarios.map(s => [s.legacyId, s]));
  const product = inventory.filter(n => n.suite === 'product');
  const rows = mergeChartCases(product.flatMap(n => executableRows(n, scenarios.get(n.id)))).map(bookInput);
  for (const row of rows) {
    bindChartVariant(row,manifest.scenarios);
    const ids = row.legacyIds.map(id=>scenarios.get(id.split(':')[0]!)?.scenarioId);
    row.cli=manifest.cliEntries.filter(entry=>entry.scenarioIds.some(id=>ids.includes(id))).map(entry=>entry.file);
    if (row.platforms.includes('linux')) row.cli.push('scripts/run-r7-linux-chart-types.ts');
    if (row.title.startsWith('CF-AVERAGE-INCLUSIVE-001:')) row.dataIds.push('conditional-formatting-cf-extra-boundaries-xlsx');
    if (row.title.startsWith('CF-TOP-PERCENT-001:')) row.dataIds.push('conditional-formatting-cf-edge-boundaries-xlsx');
  }
  const pilot:ScopeRow={shared:true,caseId:'CHART-PERSISTENCE',variant:'bar',
    title:'Изменить B2 с 1 на 8 и проверить документ после открытия',
    sources:['src/scenarios/charts/chart-persistence.ts'],legacyIds:['shared:CHART-PERSISTENCE:bar'],
    hosts:[],platforms:[],dataIds:[],gaps:[],cli:['scripts/run-test-suite.ts']};
  const reports = [...groups.flatMap(reportedRows),...await archiveRows(root,data),liveOffice(),pilot];
  const expected = [
    ...manifest.scenarios.flatMap(s => s.variants.map(v => `${s.legacyId}:${v.id}`)),
    ...product.filter(n => !scenarios.has(n.id)).map(n => `${n.id}:default`),
    ...reports.flatMap(row => row.legacyIds),
  ];
  rows.push(...reports);
  const errors = validateScope(rows, expected, data.map(item => item.id));
  if (errors.length) throw Error(errors.join('\n'));
  checkCoverage(await read('configs/scenario-baseline.json'),{
    legacy:rows.flatMap(row=>row.legacyIds),cli:rows.flatMap(row=>row.cli??[])
  });
  return rows;
}
