// Read-only MS editor capture. Свободный согласованный GUI/CDP слот обязателен.
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {WindowsTargetDiscovery} from '../r7/windows/r7-application.js';
import { CdpClient } from '../r7/cdp/cdp-client.js';
import { isCfInstalledEditorTarget, verifyCfArtifact, assertCfHostAssignment, assertCfHostBinding, type CfHostBinding, type CfHostProof, type ArtifactBasis, type ArtifactVerdict } from './ms-cf-artifact-verifier.js';

export const MS_CF_DIRECT_READ = `function(expectedId){
 if(this.length!==1)throw Error('EDITOR_NOT_UNIQUE');
 const c=this[0].chartEditor.getChartController(),d=c.currentChartData,chart=c.currentChart;
 if(d.id!==expectedId)throw Error('WRONG_OWNED_CHART');
 const before=d.serialize(),model=JSON.parse(before);
 if(model.id!==expectedId)throw Error('WRONG_SERIALIZED_CHART');
 const rows=chart.data.datasets.map((dataset,index)=>({dataset,index})).filter(x=>x.dataset.origin?.datasetIndex===0&&x.dataset.origin?.isSystem===false&&chart.isDatasetVisible(x.index));
 if(rows.length!==1)throw Error('PRIMARY_NOT_UNIQUE');
 if(![chart.width,chart.height,chart.canvas.width,chart.canvas.height].every(n=>Number.isFinite(n)&&n>0))throw Error('INVALID_CANVAS');
 const selected=rows[0],sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height;
 const elements=chart.getDatasetMeta(selected.index).data;
 if(elements.length!==model.datasets[0].values.length)throw Error('ELEMENT_COUNT');
 const samples=elements.map((el,i)=>{
 if(el.horizontal)throw Error('UNQUALIFIED_HORIZONTAL_GEOMETRY');
 const left=el.x-el.width/2,right=el.x+el.width/2,top=Math.min(el.y,el.base),bottom=Math.max(el.y,el.base);
 const geometry={left,right,top,bottom};
 if(!Object.values(geometry).every(Number.isFinite))throw Error('INVALID_GEOMETRY');
 if(model.datasets[0].values[i]===0){if(top!==bottom)throw Error('ZERO_HAS_HEIGHT');return{i,geometry,pixels:[]};}
 if(!(0<=left&&left<right&&right<=chart.width&&0<=top&&top<bottom&&bottom<=chart.height))throw Error('INVALID_RECT');
 const pixels=[.2,.25,.3].map(f=>{
 const x=Math.round((left+el.width*f)*sx),y=Math.floor((top+bottom)/2*sy);
 if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=chart.canvas.width||y>=chart.canvas.height||!(left*sx<x+.5&&x+.5<right*sx&&top*sy<y+.5&&y+.5<bottom*sy))throw Error('PROBE_OUTSIDE_INTERIOR');
 const rgba=[...chart.ctx.getImageData(x,y,1,1).data];
 if(rgba.length!==4||!rgba.every(n=>Number.isInteger(n)&&n>=0&&n<=255)||rgba[3]!==255)throw Error('NON_OPAQUE_PROBE');
 return{x,y,rgba};});
 if(new Set(pixels.map(p=>p.x+','+p.y)).size!==3)throw Error('PROBES_NOT_UNIQUE');
 return{i,geometry,pixels};});
 if(before!==d.serialize())throw Error('DIRECT_STATE_CHANGED');
 return{model,origin:{...selected.dataset.origin,visible:true,unique:true},stored:d.contexts.colorCells?.colors?.[0],
 canvas:{width:chart.canvas.width,height:chart.canvas.height,chartWidth:chart.width,chartHeight:chart.height},samples,directUnchanged:true};
}`;
type Protocol = { call<T>(method: string, params?: Record<string, unknown>): Promise<T>; close(): Promise<void> };
type Target = { id: string; type: string; url: string; webSocketDebuggerUrl: string };
export type CaptureOptions = { endpoint: string; editorFile: string; chartId: string; source: string; output: string; basis: ArtifactBasis; guiSlotOwned: boolean; hostBinding?:CfHostBinding };
export type CaptureDependencies = { listTargets(endpoint: URL): Promise<unknown>; connect(url: string): Promise<Protocol>; inspectOwner?:(port:number,binding:CfHostBinding)=>Promise<CfHostProof> };
async function inspectWindowsOwner(port:number,binding:CfHostBinding):Promise<CfHostProof>{
 if(process.platform!=='win32')throw Error('TEST_PRECONDITION: Windows owner proof required');
 const owner=await new WindowsTargetDiscovery().owner(port);if(!owner)throw Error('TEST_PRECONDITION: CDP port owner absent');
 const chain:CfHostProof['chain']=[];let pid=owner.pid;
 for(let depth=0;depth<16;depth++){if(!Number.isSafeInteger(pid)||pid<1)throw Error('TEST_PRECONDITION: owner PID');const {stdout}=await promisify(execFile)('pwsh',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object ProcessId,ParentProcessId,ExecutablePath | ConvertTo-Json -Compress`],{timeout:15000,windowsHide:true});const row=JSON.parse(stdout);chain.push({pid:Number(row.ProcessId),parentPid:Number(row.ParentProcessId),executable:String(row.ExecutablePath??'')});if(pid===binding.pid)break;pid=Number(row.ParentProcessId);}
 return{listenerPid:owner.pid,listenerExecutable:owner.executable,chain};
}
const defaults: CaptureDependencies = {
  async listTargets(endpoint) { const response = await fetch(new URL('/json/list', endpoint), { signal: AbortSignal.timeout(15000) }); if (!response.ok) throw Error('TARGET_DISCOVERY_FAILED'); return response.json() as Promise<unknown>; },
  connect: url => CdpClient.connect(url, 15000)
};
const sourceHash = async (file: string) => createHash('sha256').update(await readFile(file)).digest('hex');
function object(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('TEST_PRECONDITION: protocol object'); return value as Record<string, unknown>; }
function result(response: unknown): Record<string, unknown> {
  const r = object(response);
  if (r.exceptionDetails || object(r.result).subtype === 'error') throw Error('TEST_PRECONDITION: runtime exception');
  return object(r.result);
}
function endpointUrl(endpoint: string,binding?:CfHostBinding): URL {
  const e = new URL(endpoint);
  if (e.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(e.hostname) || e.port !== String(binding?(binding.host==='powerpoint'?9335:binding.host==='excel'?9336:0):9335) || e.username || e.password || e.search || e.hash || e.pathname !== '/') throw Error('TEST_PRECONDITION: только назначенный local MS CDP port');
  return e;
}
/** Только свой websocket закрывается; Browser.close/Target.close не используются. */
export async function captureMsCfSnapshot(options: CaptureOptions, deps: CaptureDependencies = defaults): Promise<{ raw: Record<string, unknown>; verdict: ArtifactVerdict }> {
  const e = endpointUrl(options.endpoint,options.hostBinding);
  if (options.guiSlotOwned !== true || !options.chartId?.trim() || !path.isAbsolute(options.output) || path.extname(options.output) !== '.json' || options.basis.chartId !== options.chartId || path.resolve(options.basis.sourcePath) !== path.resolve(options.source)) throw Error('TEST_PRECONDITION: capture ownership/options');
  if(options.hostBinding)assertCfHostAssignment(options.hostBinding,Number(e.port));
  const owner=options.hostBinding?await (deps.inspectOwner??inspectWindowsOwner)(Number(e.port),options.hostBinding):undefined;
  if(options.hostBinding)assertCfHostBinding(options.hostBinding,Number(e.port),owner!);
  const initial = await Promise.allSettled([sourceHash(options.source), deps.listTargets(e)]);
  for (const entry of initial) if (entry.status === 'rejected') throw entry.reason;
  const hashBefore = (initial[0] as PromiseFulfilledResult<string>).value;
  if (hashBefore.toLowerCase() !== options.basis.sourceSha256?.toLowerCase()) throw Error('TEST_PRECONDITION: source basis hash');
  const targets = (initial[1] as PromiseFulfilledResult<unknown>).value;
  if (!Array.isArray(targets)) throw Error('TEST_PRECONDITION: target list');
  const matches = targets.map(object).filter(t => t.type === 'page' && typeof t.url === 'string' && isCfInstalledEditorTarget(t.url, options.editorFile)) as Target[];
  if (matches.length !== 1) throw Error('TEST_PRECONDITION: installed editor target not unique');
  const target = matches[0]!, ws = new URL(target.webSocketDebuggerUrl);
  if (typeof target.id !== 'string' || !target.id || ws.protocol !== 'ws:' || !['127.0.0.1', 'localhost'].includes(ws.hostname) || ws.port !== e.port || ws.username || ws.password) throw Error('TEST_PRECONDITION: target websocket/identity');
  const cdp = await deps.connect(ws.href), group = 'ms-cf-readonly-' + randomUUID();
  let raw: Record<string, unknown>, png: Buffer;
  try {
    const prototype = result(await cdp.call('Runtime.evaluate', { expression: 'SliderChartEditor.prototype', objectGroup: group }));
    if (typeof prototype.objectId !== 'string' || !prototype.objectId) throw Error('TEST_PRECONDITION: no editor prototype');
    const queried = object(await cdp.call('Runtime.queryObjects', { prototypeObjectId: prototype.objectId, objectGroup: group }));
    const objects = object(queried.objects);
    if (typeof objects.objectId !== 'string' || !objects.objectId) throw Error('TEST_PRECONDITION: queryObjects');
    raw = object(result(await cdp.call('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: MS_CF_DIRECT_READ, arguments: [{ value: options.chartId }], returnByValue: true })).value);
    const screenshot = object(await cdp.call('Page.captureScreenshot', { format: 'png' }));
    if (typeof screenshot.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(screenshot.data)) throw Error('TEST_PRECONDITION: screenshot encoding');
    png = Buffer.from(screenshot.data, 'base64');
    if (!png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('TEST_PRECONDITION: screenshot PNG');
  } finally {
    try { await cdp.call('Runtime.releaseObjectGroup', { objectGroup: group }); }
    finally { await cdp.close(); }
  }
  if (await sourceHash(options.source) !== hashBefore) throw Error('TEST_PRECONDITION: source changed during capture');
  if(options.hostBinding){const after=await (deps.inspectOwner??inspectWindowsOwner)(Number(e.port),options.hostBinding);assertCfHostBinding(options.hostBinding,Number(e.port),after);if(JSON.stringify(owner)!==JSON.stringify(after))throw Error('TEST_PRECONDITION: Office owner changed during capture');Object.assign(raw,{hostBinding:options.hostBinding,hostProof:after});}
  Object.assign(raw, { timestampUtc: new Date().toISOString(), url: target.url, targetId: target.id, readOnly: 'direct serialize; no facade cache sync or setters', sourceSha256: hashBefore });
  const verdict = await verifyCfArtifact(raw, options.basis);
  await mkdir(path.dirname(options.output), { recursive: true });
  const outputs = [options.output, options.output.slice(0, -5) + '.png'];
  // Резервируем оба новых файла; при сбое partial own artifact остаётся диагностикой.
  const handles = await Promise.allSettled(outputs.map(file => open(file, 'wx')));
  try {
    for (const handle of handles) if (handle.status === 'rejected') throw handle.reason;
    const writes = await Promise.allSettled(handles.map((handle, i) => (handle as PromiseFulfilledResult<Awaited<ReturnType<typeof open>>>).value.writeFile(i === 0 ? JSON.stringify(raw, null, 2) + '\n' : png)));
    for (const write of writes) if (write.status === 'rejected') throw write.reason;
  } finally {
    await Promise.all(handles.filter((h): h is PromiseFulfilledResult<Awaited<ReturnType<typeof open>>> => h.status === 'fulfilled').map(h => h.value.close()));
  }
  return { raw, verdict };
}

/** Явный CLI: все inputs обязательны; legacy receipts для live capture запрещены. */
export async function runCfCaptureCommand(argv: string[], deps: CaptureDependencies = defaults): Promise<number> {
  try {
    const required = ['--endpoint', '--editor-file', '--chart-id', '--source', '--basis', '--output', '--gui-slot-owned'];
    if(argv.includes('--host'))required.push('--host','--host-pid','--host-executable');
    const args = new Map<string, string>();
    if (argv.length !== required.length * 2) return 2;
    for (let i = 0; i < argv.length; i += 2) {
      const flag = argv[i]!, value = argv[i + 1]!;
      if (!required.includes(flag) || args.has(flag) || !value.trim()) return 2;
      args.set(flag, value);
    }
    if (required.some(flag => !args.has(flag)) || args.get('--gui-slot-owned') !== 'true') return 2;
    const basis = object(JSON.parse((await readFile(args.get('--basis')!, 'utf8')).replace(/^\uFEFF/, '')));
    if (Object.hasOwn(basis, 'offlineProtocol')) return 2;
    const host=args.get('--host');if(host!==undefined&&!['powerpoint','excel'].includes(host))return 2;
    const hostBinding=host?{host:host as CfHostBinding['host'],pid:Number(args.get('--host-pid')),executable:args.get('--host-executable')!}:undefined;
    const result = await captureMsCfSnapshot({ endpoint: args.get('--endpoint')!, editorFile: args.get('--editor-file')!, chartId: args.get('--chart-id')!, source: args.get('--source')!, output: args.get('--output')!, guiSlotOwned: true, basis: basis as ArtifactBasis,...(hostBinding?{hostBinding}:{}) }, deps);
    return { PASS: 0, FAIL: 1, TEST_PRECONDITION: 2, QUANTIZATION_REVIEW: 3 }[result.verdict.status];
  } catch { return 2; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await runCfCaptureCommand(process.argv.slice(2));
