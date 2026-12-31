import {readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {PARITY_PROFILES} from '../src/config/platform-parity.js';
import {checkRouteGaps,compareRoutes,loadScope,planScope,reportReferences,type ScopeDecision} from '../src/config/scenario-scope.js';
import {chartFactory} from '../src/adapters/chart-persistence.js';
import {selectArchitectureNodes,type ArchitectureNode} from '../src/config/test-architecture.js';
import {USER_CHART_TYPE_CATALOG} from '../src/scenarios/charts/chart-type-catalog.js';

const [input,mode]=process.argv.slice(2);
const baseline=mode==='--ci'?JSON.parse(await readFile('configs/runner-parity-gaps.json','utf8')):undefined;
const root=baseline&&input?path.dirname(JSON.parse(await readFile(input,'utf8')).summaries[0].file):input;
if(!root) throw Error('Укажите каталог сборки всех профилей');
const read=async (name:string)=>JSON.parse(await readFile(path.join(root,name),'utf8'));
const nodes:ArchitectureNode[]=await read('inventory.json');
const rows=await loadScope('.',nodes);
const decisions=rows.map(({caseId,variant,legacyIds,sources,dataIds,title})=>({
  caseId,variant,legacyIds,sources,dataIds,title,profiles:{} as Record<string,{status:string;reason:string}>
}));
const plans=await Promise.all(PARITY_PROFILES.map(async profile=>{
  const saved=await read(`${profile.id}.json`);
  assert.deepEqual(saved.profile,profile);
  assert.deepEqual(saved.plan,JSON.parse(JSON.stringify(planScope(rows,profile))));
  for(const [i,row] of saved.plan.entries()) {
    decisions[i]!.profiles[profile.id]={status:row.status,reason:row.reason};
  }
  const selected:ScopeDecision[]=saved.plan.filter((r:ScopeDecision)=>r.status==='SELECTED');
  const ids=new Set(profile.platform==='linux'||!selected.some(r=>r.shared&&r.nodeId)
    ? [] : selectArchitectureNodes(nodes,{suite:'product',platform:profile.platform,host:profile.host,native:true}).map(n=>n.id));
  const commands=selected.filter(row=>{
    if(!row.shared) return false;
    if(row.caseId==='CHART-PERSISTENCE') return !!chartFactory(profile);
    if(profile.platform==='linux') return row.caseId==='chart-save-reopen' && row.variant!=='gantt'
      && USER_CHART_TYPE_CATALOG.some(item=>item.chartType===row.variant);
    return !!row.nodeId && ids.has(row.nodeId) && row.bindings?.[profile.platform]===row.nodeId;
  });
  const routes=compareRoutes(rows,profile,commands);
  await writeFile(path.join(root,`${profile.id}.routes.json`),JSON.stringify(routes,null,2)+'\n');
  if(baseline) {
    const expected=baseline.profiles[profile.id];
    assert.equal(expected.owner,profile.owner);
    checkRouteGaps(routes,expected.missing,baseline.unknown);
  }
  return {id:profile.id,selected:selected.length,required:routes.required.length,
    executable:routes.executable.length,missing:routes.missing.length,extra:routes.extra.length,unknown:routes.unknown.length};
}));

// Раздел без прямой ссылки на сценарий остаётся кандидатом на ручную сверку.
const sources=new Set(rows.flatMap(r=>r.sources));
await Promise.all([...sources].filter(file=>file.endsWith('.md')).map(file=>readFile(file,'utf8')));
const catalog:{path:string;id:string}[]=JSON.parse(await readFile('data/catalog.json','utf8'));
const reports=[];
for(const dir of ['docs/qa','docs/bugs']) {
  for(const name of (await readdir(dir)).sort()) {
    if(!name.endsWith('.md') || name==='shared-scenarios.md') continue;
    const file=`${dir}/${name}`;
    const text=await readFile(file,'utf8');
    const sections=text.split(/\r?\n/).filter(line=>/^#{1,4} /.test(line));
    const references=reportReferences(text,rows);
    reports.push({file,sections,linked:sources.has(file),references,dataIds:catalog.filter(r=>text.includes(r.path)).map(r=>r.id)});
  }
}
const components=[...new Set(nodes.filter(n=>n.suite==='product').map(n=>n.component))].map(component=>{
  const members=nodes.filter(n=>n.suite==='product' && n.component===component);
  const ids=new Set(members.map(n=>n.id));
  const variants=rows.filter(r=>r.legacyIds.some(id=>ids.has(id.split(':')[0]!)));
  return {component,nodes:members.length,variants:variants.length,files:[...new Set(members.map(n=>n.file))]};
});
const pending=decisions.filter(r=>!Object.values(r.profiles).some(d=>d.status==='SELECTED'));
const summary={profiles:plans,variants:rows.length,pending:pending.length,components:components.length,reports:reports.length,
  linked:reports.filter(r=>r.linked).length,
  referencesOnly:reports.filter(r=>!r.linked && r.references.length).length,
  unlinked:reports.filter(r=>!r.linked && !r.references.length).length};
await writeFile(path.join(root,'coverage.json'),JSON.stringify({summary,components,reports},null,2)+'\n');
await writeFile(path.join(root,'scenarios.json'),JSON.stringify(decisions,null,2)+'\n');
await writeFile(path.join(root,'pending.json'),JSON.stringify(pending,null,2)+'\n');
console.log(JSON.stringify(summary));
