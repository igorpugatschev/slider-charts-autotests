import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import type {ScopeRow} from '../src/config/scenario-scope.js';
import type {ArchitectureNode} from '../src/config/test-architecture.js';

type Key={file:string;title:string};
type Suite={specs:(Key & {tests:unknown[]})[];suites?:Suite[]};
type Report={errors:unknown[];suites:Suite[]};
type FileEntry={file:string;sourceFiles:string[]};
type Row=ScopeRow & {candidate?:Key;status:string};

type Pair=Pick<ScopeRow,'caseId'|'variant'>;
export function matchSelection(selected:Pair[],expected:Pair[]){
  const keys=(rows:Pair[])=>rows.map(x=>JSON.stringify([x.caseId,x.variant])).sort();
  assert.deepEqual(keys(selected),keys(expected));
}

export function indexCandidates(report:Report){
  assert.deepEqual(report.errors,[]);
  const counts=new Map<string,number>();
  const key=(x:Key)=>JSON.stringify([path.basename(x.file),x.title]);
  function visit(s:Suite){
    for(const spec of s.specs) counts.set(key(spec),(counts.get(key(spec))??0)+spec.tests.length);
    s.suites?.forEach(visit);
  }
  report.suites.forEach(visit);
  return (x:Key)=>{
    const count=counts.get(key(x));
    assert.equal(count,1,key(x));
    return count;
  };
}

export function inputs(text:string){
  const joined=text.replace(/(['"])\s*,\s*['"](?=(?:common|xlsx|pptx|fonts|[\w-]+\.(?:xlsx|pptx|eot))['"])/g,'/');
  const paths=Array.from(joined.matchAll(/['"](data\/[^'"\n]+?\.(?:xlsx|pptx|eot))['"]/g),m=>m[1]!);
  if(text.includes('developer-cf-fixtures')) paths.push('data/regression/28554/test_ruls.xlsx','data/regression/28554/rule_cell_ref.xlsx');
  return [...new Set(paths)].sort();
}

async function json<T>(dir:string,file:string):Promise<T>{
  return JSON.parse(await readFile(path.join(dir,file),'utf8'));
}

async function inspect(file:string,generated:string,catalog:Set<string>){
  const [text,adapted]=await Promise.all([file,generated].map(f=>readFile(f,'utf8'))) as [string,string];
  const paths=inputs(text);
  const missing=paths.filter(p=>!catalog.has(p));
  const external=text.includes('SLIDER_PIVOT_BOOKS');
  const windows=[...new Set(adapted.match(/(?:C:[/\\]|python\.exe|\/windows\/|win32|\.ps1\b|SLIDER_MS_EXCEL_EXECUTABLE)/gi)??[])];
  const input=external?'SLIDER_PIVOT_BOOKS':missing.length?'MISSING':paths.length?'CATALOG':'NO_DIRECT_FILE';
  return {input,paths,missing,windows};
}

async function audit(root:string,bundle:string){
  const inventory=await json<ArchitectureNode[]>(root,'inventory.json');
  const {plan}=await json<{plan:Row[]}>(root,'macos-r7-presentations.json');
  const {files}=await json<{files:FileEntry[]}>(bundle,'transform-manifest.json');
  const find=indexCandidates(await json<Report>(bundle,'group-0.json'));
  const catalog=new Set((await json<{path:string}[]>('data','catalog.json')).map(x=>x.path));
  const selected=plan.filter(x=>x.status==='SELECTED');
  const scenarios=await json<(ScopeRow & {profiles:Record<string,{status:string}>})[]>(root,'scenarios.json');
  matchSelection(selected,scenarios.filter(x=>x.profiles['macos-r7-presentations']?.status==='SELECTED'));
  const native=inventory.filter(x=>x.project==='r7-macos').map(x=>x.id).sort();
  assert.deepEqual(selected.filter(x=>!x.candidate).map(x=>x.nodeId).sort(),native);
  const bodies=new Map<string,Promise<Awaited<ReturnType<typeof inspect>>>>();
  const rows=selected.map(row=>{
    const node=inventory.find(x=>x.id===row.nodeId);
    assert.ok(node && row.sources.includes(node.file),row.caseId);
    if(row.candidate){
      find(row.candidate);
      const name=row.candidate.file;
      const entry=files.find(x=>x.file===name);
      assert.ok(entry && entry.sourceFiles.includes(path.resolve(node.file)),node.file);
      const relative=entry.sourceFiles.length>1?path.join('parts',node.file):name;
      if(!bodies.has(node.file)) bodies.set(node.file,inspect(node.file,path.join(bundle,relative),catalog));
    }
    return [row.caseId,row.variant,node.id,node.file,row.candidate?'candidate':'mac',node.title];
  });
  assert.equal(new Set(rows.map(x=>JSON.stringify(x.slice(0,2)))).size,rows.length);
  const checks=await Promise.all([...bodies].map(async ([file,result])=>[file,await result] as const));
  return {rows:rows.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1),bodies:Object.fromEntries(checks)};
}

if(process.argv[1]?.endsWith('check-macos-parity.ts')){
  const [root,bundle,mode]=process.argv.slice(2);
  assert.ok(root && bundle && (!mode||mode==='--write'));
  const result=await audit(root,bundle);
  const target='docs/qa/parity-macos.json';
  if(mode==='--write') await writeFile(target,JSON.stringify(result,null,2)+'\n');
  else assert.deepEqual(result,await json('.',target));
  console.log({rows:result.rows.length,bodies:Object.keys(result.bodies).length});
}
