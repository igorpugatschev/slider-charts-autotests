import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { captureMsCfSnapshot, runCfCaptureCommand, MS_CF_DIRECT_READ, type CaptureDependencies, type CaptureOptions } from '../../../../src/desktop-office/ms-cf-capture.js';

async function isolated<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cf-capture-')), resolved = path.resolve(dir);
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('cf-capture-')) throw Error('cleanup path');
  try { return await run(dir); } finally { await rm(resolved, { recursive: true, force: true }); }
}
function browserFixture() {
  const model = { id: 'owned', chartType: 'bar', datasets: [{ values: [5], colors: [{ colors: [{ fromTable: true }] }] }, { values: [0], colors: [] }, { values: [0], colors: [] }], contexts: { colorCells: { colors: [['#FF0000']] }, style: { useGradient: false } }, dataLinks: [{ path: '', range: 'A1:B4' }] };
  const data = { id: 'owned', contexts: model.contexts, serialize: () => JSON.stringify(model) };
  const elements = [{ x: 40, width: 60, y: 10, base: 90, horizontal: false }];
  const chart = { width: 100, height: 100, canvas: { width: 100, height: 100 }, data: { datasets: [{ origin: { datasetIndex: 0, isSystem: false } }] }, isDatasetVisible: () => true, getDatasetMeta: () => ({ data: elements }), ctx: { getImageData: () => ({ data: [255, 0, 0, 255] }) } };
  const items = [{ chartEditor: { getChartController: () => ({ currentChartData: data, currentChart: chart }) } }];
  const read = () => runInNewContext('(' + MS_CF_DIRECT_READ + ').call(items,"owned")', { items }) as Record<string, unknown>;
  return { model, data, elements, chart, items, read };
}
async function protocolFixture(dir: string) {
  await mkdir(dir,{recursive:true});
  const source = path.join(dir, 'source.xlsx'); await writeFile(source, 'independent source');
  const b = browserFixture(); b.model.dataLinks[0]!.path = source;
  const options: CaptureOptions = { endpoint: 'http://127.0.0.1:9335', editorFile: 'C:/Installed/editor.html', chartId: 'owned', source, output: path.join(dir, 'own/capture.json'), guiSlotOwned: true,
    basis: { chartId: 'owned', sourcePath: source, sourceSha256: createHash('sha256').update(await readFile(source)).digest('hex'), range: 'A1:B4', values: [5], zeroRows: 2, cells: [{ color: '#FF0000', mode: 'exact' }] } };
  const calls: { method: string; params?: Record<string, unknown> }[] = [], targets = [{ id: 'own-target', type: 'page', url: 'file:///C:/Installed/editor.html?host=excel', webSocketDebuggerUrl: 'ws://127.0.0.1:9335/devtools/page/own' }];
  let closed = false;
  const deps: CaptureDependencies = { async listTargets() { return targets; }, async connect() { return {
    async call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
      calls.push({ method, params }); let value: unknown;
      if (method === 'Runtime.evaluate') value = { result: { objectId: 'prototype' } };
      else if (method === 'Runtime.queryObjects') value = { objects: { objectId: 'items' } };
      else if (method === 'Runtime.callFunctionOn') value = { result: { value: b.read() } };
      else if (method === 'Page.captureScreenshot') value = { data: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64') };
      else if (method === 'Runtime.releaseObjectGroup') value = {};
      else throw Error('Unexpected CDP method');
      return value as T;
    }, async close() { closed = true; }
  }; } };
  return { b, options, calls, targets, deps, isClosed: () => closed };
}

test('Read-only protocol capture: exact target, own ID, direct stable, sourceSHA, wx JSON/PNG', async () => isolated(async dir => {
  const f = await protocolFixture(dir), result = await captureMsCfSnapshot(f.options, f.deps);
  expect(result.verdict.status).toBe('PASS'); expect(result.verdict.nativeExecution).toBe('NOT_PROVEN_BY_REPLAY');
  expect(result.raw.directUnchanged).toBe(true); expect(f.isClosed()).toBe(true);
  expect(f.calls.map(c => c.method)).toEqual(['Runtime.evaluate', 'Runtime.queryObjects', 'Runtime.callFunctionOn', 'Page.captureScreenshot', 'Runtime.releaseObjectGroup']);
  expect(f.calls[2]!.params!.arguments).toEqual([{ value: 'owned' }]);
  expect(f.calls[0]!.params!.objectGroup).toBe(f.calls.at(-1)!.params!.objectGroup);
  const before = await readFile(f.options.output);
  await expect(captureMsCfSnapshot(f.options, f.deps)).rejects.toThrow(); expect(await readFile(f.options.output)).toEqual(before);
  expect((await readFile(f.options.output.replace('.json', '.png'))).length).toBeGreaterThan(0);
}));

test('Endpoint/slot/target guards reject before connect, включая чужой websocket', async () => isolated(async dir => {
  const f = await protocolFixture(dir);
  const options = [{ ...f.options, endpoint: 'http://127.0.0.1:9336' }, { ...f.options, endpoint: 'http://127.0.0.1:8080' }, { ...f.options, endpoint: 'http://remote:9335' }, { ...f.options, guiSlotOwned: false }, { ...f.options, chartId: 'other' }];
  const results = await Promise.allSettled(options.map(o => captureMsCfSnapshot(o, f.deps)));
  expect(results.every(r => r.status === 'rejected')).toBe(true); expect(f.calls).toHaveLength(0);
  f.targets.push({ ...f.targets[0]! }); await expect(captureMsCfSnapshot(f.options, f.deps)).rejects.toThrow('not unique'); f.targets.pop();
  f.targets[0]!.webSocketDebuggerUrl = 'ws://remote:9335/target'; await expect(captureMsCfSnapshot(f.options, f.deps)).rejects.toThrow('websocket'); expect(f.calls).toHaveLength(0);
}));

test('Runtime exception releases object group и только свой socket', async () => isolated(async dir => {
  const f = await protocolFixture(dir); f.b.data.id = 'other';
  await expect(captureMsCfSnapshot(f.options, f.deps)).rejects.toThrow('WRONG_OWNED_CHART');
  expect(f.calls.at(-1)!.method).toBe('Runtime.releaseObjectGroup'); expect(f.isClosed()).toBe(true);
  expect(f.calls.map(c => c.method)).not.toContain('Page.captureScreenshot');
}));

test('Changed source during capture отклоняется до persistence', async () => isolated(async dir => {
  const f = await protocolFixture(dir), connect = f.deps.connect;
  f.deps.connect = async url => { const client = await connect(url), call = client.call.bind(client); client.call = async <T>(method: string, params?: Record<string, unknown>) => {
    const result = await call<T>(method, params); if (method === 'Page.captureScreenshot') await writeFile(f.options.source, 'changed'); return result;
  }; return client; };
  await expect(captureMsCfSnapshot(f.options, f.deps)).rejects.toThrow('source changed'); expect(f.isClosed()).toBe(true);
}));

test('Browser guards: unique editor/visible primary/own serialized ID и immutable data', () => {
  const wrongId = browserFixture(); wrongId.model.id = 'other'; expect(wrongId.read).toThrow('WRONG_SERIALIZED_CHART');
  const many = browserFixture(); many.items.push(many.items[0]!); expect(many.read).toThrow('EDITOR_NOT_UNIQUE');
  const hidden = browserFixture(); hidden.chart.isDatasetVisible = () => false; expect(hidden.read).toThrow('PRIMARY_NOT_UNIQUE');
  const duplicate = browserFixture(); duplicate.chart.data.datasets.push(duplicate.chart.data.datasets[0]!); expect(duplicate.read).toThrow('PRIMARY_NOT_UNIQUE');
  const changed = browserFixture(); let count = 0; changed.data.serialize = () => JSON.stringify({ ...changed.model, revision: count++ }); expect(changed.read).toThrow('DIRECT_STATE_CHANGED');
});

test('Browser geometry guards: opacity/unique probes/horizontal/zero exclusion', () => {
  const transparent = browserFixture(); transparent.chart.ctx.getImageData = () => ({ data: [255, 0, 0, 231] }); expect(transparent.read).toThrow('NON_OPAQUE');
  const narrow = browserFixture(); narrow.elements[0]!.width = 5; expect(narrow.read).toThrow('PROBES_NOT_UNIQUE');
  const horizontal = browserFixture(); horizontal.elements[0]!.horizontal = true; expect(horizontal.read).toThrow('HORIZONTAL');
  const zero = browserFixture(); zero.model.datasets[0]!.values = [0]; zero.elements[0]!.y = 90;
  zero.chart.ctx.getImageData = () => { throw Error('ZERO_RASTER_FORBIDDEN'); };
  expect((zero.read().samples as { pixels: unknown[] }[])[0]!.pixels).toEqual([]);
  zero.elements[0]!.y = 80; expect(zero.read).toThrow('ZERO_HAS_HEIGHT');
});

test('Capture CLI требует каждый flag/exact true/basis и не соединяется на parse failure', async () => isolated(async dir => {
  const f = await protocolFixture(dir), basis = path.join(dir, 'basis.json'); await writeFile(basis, JSON.stringify(f.options.basis));
  const args = ['--endpoint', f.options.endpoint, '--editor-file', f.options.editorFile, '--chart-id', f.options.chartId, '--source', f.options.source, '--basis', basis, '--output', f.options.output, '--gui-slot-owned', 'true'];
  const missing = await Promise.allSettled(Array.from({ length: 7 }, (_, i) => runCfCaptureCommand(args.filter((_, j) => j !== i * 2 && j !== i * 2 + 1), f.deps)));
  for (const r of missing) { expect(r.status).toBe('fulfilled'); if (r.status === 'fulfilled') expect(r.value).toBe(2); }
  expect(await runCfCaptureCommand([...args.slice(0, -1), 'false'], f.deps)).toBe(2);
  const duplicate = [...args]; duplicate[0] = '--source'; expect(await runCfCaptureCommand(duplicate, f.deps)).toBe(2);
  await writeFile(basis, JSON.stringify({ ...f.options.basis, offlineProtocol: 'legacy-direct-receipt-v1' }));
  expect(await runCfCaptureCommand(args, f.deps)).toBe(2); expect(f.calls).toHaveLength(0);
}));

test('Capture CLI mock PASS относится только к предоставленному protocol, не продукту', async () => isolated(async dir => {
  const f = await protocolFixture(dir), basis = path.join(dir, 'basis.json'); await writeFile(basis, JSON.stringify(f.options.basis));
  const args = ['--endpoint', f.options.endpoint, '--editor-file', f.options.editorFile, '--chart-id', f.options.chartId, '--source', f.options.source, '--basis', basis, '--output', f.options.output, '--gui-slot-owned', 'true'];
  expect(await runCfCaptureCommand(args, f.deps)).toBe(0);
  expect(f.isClosed()).toBe(true); expect(await runCfCaptureCommand(args, f.deps)).toBe(2);
}));

test('Явные PP9335/Excel9336 снимаются параллельно с OS host proof',async()=>isolated(async dir=>{
 const fixtures=await Promise.all([protocolFixture(path.join(dir,'pp')),protocolFixture(path.join(dir,'excel'))]);
 const hosts=['powerpoint','excel'] as const;let owners=0,listed=0;let release!:()=>void;const bothListed=new Promise<void>(resolve=>{release=resolve;});
 for(const [i,f]of fixtures.entries()){const list=f.deps.listTargets;f.deps.listTargets=async endpoint=>{listed++;if(listed===2)release();await bothListed;return list(endpoint);};const host=hosts[i]!,port=host==='powerpoint'?9335:9336,pid=100+i,executable='C:/Office/'+(host==='powerpoint'?'POWERPNT.EXE':'EXCEL.EXE');f.options.endpoint='http://127.0.0.1:'+port;f.options.hostBinding={host,pid,executable};f.targets[0]!.webSocketDebuggerUrl='ws://127.0.0.1:'+port+'/target';f.deps.inspectOwner=async()=>{owners++;return{listenerPid:200+i,listenerExecutable:'C:/WebView/msedgewebview2.exe',chain:[{pid:200+i,parentPid:pid,executable:'C:/WebView/msedgewebview2.exe'},{pid,parentPid:1,executable}]};};}
 const results=await Promise.allSettled(fixtures.map(f=>captureMsCfSnapshot(f.options,f.deps)));expect(results.every(r=>r.status==='fulfilled')).toBe(true);expect(owners).toBe(4);
}));
test('Host proof: wrong PID/exe/port и смена owner fail closed',async()=>isolated(async dir=>{
 const f=await protocolFixture(dir);f.options.hostBinding={host:'powerpoint',pid:100,executable:'C:/Office/POWERPNT.EXE'};let changed=false;
 f.deps.inspectOwner=async()=>({listenerPid:200,listenerExecutable:'C:/WebView/msedgewebview2.exe',chain:[{pid:200,parentPid:changed?101:100,executable:'C:/WebView/msedgewebview2.exe'},{pid:changed?101:100,parentPid:1,executable:'C:/Office/POWERPNT.EXE'}]});
 changed=true;await expect(captureMsCfSnapshot(f.options,f.deps)).rejects.toThrow('wrong Office owner');expect(f.calls).toHaveLength(0);
 changed=false;const connect=f.deps.connect;f.deps.connect=async url=>{const client=await connect(url);changed=true;return client;};await expect(captureMsCfSnapshot(f.options,f.deps)).rejects.toThrow();expect(f.isClosed()).toBe(true);
 f.options.endpoint='http://127.0.0.1:9336';await expect(captureMsCfSnapshot(f.options,f.deps)).rejects.toThrow('port');
}));

test('Host allowlist: exact exe/host/port, malformed или unrelated parent chain отклонены',async()=>{
 const {assertCfHostBinding}=await import('../../../../src/desktop-office/ms-cf-artifact-verifier.js');
 const binding={host:'excel' as const,pid:100,executable:'C:/Office/EXCEL.EXE'},proof={listenerPid:200,listenerExecutable:'C:/WebView/msedgewebview2.exe',chain:[{pid:200,parentPid:100,executable:'C:/WebView/msedgewebview2.exe'},{pid:100,parentPid:1,executable:'C:/Office/EXCEL.EXE'}]};
 expect(()=>assertCfHostBinding(binding,9336,proof)).not.toThrow();
 for(const mutate of [(p:typeof proof)=>{p.chain[1]!.executable='C:/Other/EXCEL.EXE';},(p:typeof proof)=>{p.chain[0]!.parentPid=999;},(p:typeof proof)=>{p.chain[1]!.pid=200;},(p:typeof proof)=>{p.listenerExecutable='C:/WebView/chrome.exe';}]){const wrong=structuredClone(proof);mutate(wrong);expect(()=>assertCfHostBinding(binding,9336,wrong)).toThrow('TEST_PRECONDITION');}
 expect(()=>assertCfHostBinding(binding,9335,proof)).toThrow('host binding/port');
 expect(()=>assertCfHostBinding({...binding,pid:NaN},9336,proof)).toThrow('host binding/port');
});
