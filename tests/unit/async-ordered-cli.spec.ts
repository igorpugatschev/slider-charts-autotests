import {access,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {test,expect} from '@playwright/test';
import {runSubprocess} from '../../src/config/async-subprocess.js';
import {captureActivationProof,readFreshActivationStatus} from '../../scripts/lib/license-activation-proof.js';
import {waitForR7Idle} from '../../scripts/lib/wait-r7-idle.js';
const root=process.cwd(),tsx=import.meta.resolve('tsx');
const activation='bar-license-session-activation.spec.ts',cleanup='bar-license-session-cleanup.spec.ts',deactivation='bar-license-deactivation.spec.ts',expiry='bar-license-expiry.spec.ts';
const stub=`const fs=require('node:fs/promises'),p=require('node:path');(async()=>{const e=process.env,r=e.SLIDER_R7_ARTIFACT_ROOT,active=p.join(r,'active');await(await fs.open(active,'wx')).close();const name=p.basename(process.argv.find(x=>x.endsWith('.spec.ts')));const literalEnv=Object.fromEntries(Object.entries(e).filter(([key])=>/^SLIDER_(R7_RUNNER_ENABLED|R7_ROLE|R7_CHART_TYPE|R7_LICENSE_EXPIRY_PHASE|LABEL_LAYOUT_CHART_TYPE|LABEL_LAYOUT_CHART_NAME|COLLISION_CHART_TYPE|COLLISION_CHART_NAME|EXTERNAL_LEGEND_CHART_TYPE|EXTERNAL_LEGEND_CHART_NAME)$/.test(key)));const lock=JSON.parse(await fs.readFile(p.join(r,'.r7-license-run.lock'),'utf8').catch(x=>{if(x.code==='ENOENT')return 'null';throw x;}));await fs.appendFile(p.join(r,'journal.ndjson'),JSON.stringify({event:'start',name,args:process.argv.slice(2),environment:literalEnv,phase:e.SLIDER_R7_LICENSE_EXPIRY_PHASE??null,role:e.SLIDER_R7_ROLE??null,chart:e.SLIDER_R7_CHART_TYPE??null,lock:lock?.label??null})+'\\n');if(name==='bar-license-session-activation.spec.ts'&&['fresh','rejected'].includes(e.STUB_REPORT??'fresh')){const id=Date.now();await fs.writeFile(p.join(r,'bar-license-session-activation-'+id+'.json'),JSON.stringify({scenarioId:'bar.transition.license.session-activation',status:e.STUB_REPORT==='rejected'?'failed':'passed',initialRole:'FREE',finalRole:'ENTERPRISE',presentationPath:p.join(r,'bar-license-session-activation-'+id+'.pptx')}));}console.log('stub-done '+name);console.error('stub-stderr '+name);await fs.appendFile(p.join(r,'journal.ndjson'),JSON.stringify({event:'end',name})+'\\n');await fs.unlink(active);process.exitCode=name===e.STUB_FAIL_SPEC?7:0;})().catch(e=>{console.error(e);process.exitCode=1});`;
async function isolated(action:(dir:string)=>Promise<void>){const dir=await mkdtemp(path.join(os.tmpdir(),'ordered-cli-'));if(path.dirname(dir)!==os.tmpdir())throw Error('cleanup guard');try{const cli=path.join(dir,'node_modules/@playwright/test/cli.js');await mkdir(path.dirname(cli),{recursive:true});await writeFile(cli,stub);await action(dir);}finally{await rm(dir,{recursive:true,force:true});}}
function env(dir:string,extra:Record<string,string>={}){const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^SLIDER_|^PLAYWRIGHT_JSON_OUTPUT_|^NODE_OPTIONS$|^NODE_PATH$/.test(k)));return{...clean,SLIDER_R7_ARTIFACT_ROOT:dir,SLIDER_R7_ALLOW_EXPIRY_ARM:'true',...extra};}
function redirectImport(real:string,source:string):string{const replaced='data:text/javascript,'+encodeURIComponent(source);const loader='data:text/javascript,'+encodeURIComponent(`export async function resolve(s,c,n){const r=await n(s,c);if(r.url===${JSON.stringify(real)}&&c.parentURL!==${JSON.stringify(replaced)})return{url:${JSON.stringify(replaced)},shortCircuit:true};return r;}`);return'data:text/javascript,'+encodeURIComponent(`import{register}from'node:module';register(${JSON.stringify(loader)},import.meta.url);`);}
function idleImport():string{return redirectImport(pathToFileURL(path.join(root,'scripts/lib/wait-r7-idle.ts')).href,`import{appendFile}from'node:fs/promises';import path from'node:path';export async function waitForR7Idle(o){await appendFile(path.join(o.artifactRoot,'journal.ndjson'),JSON.stringify({event:'idle'})+'\\n');if(process.env.STUB_IDLE_FAIL==='true')throw Error('R7_IDLE_DEADLINE: controlled');}`);}
async function invoke(name:string,dir:string,args:string[]=[],extra:Record<string,string>={},imports:string[]=[]){return await runSubprocess(process.execPath,['--import',tsx,...imports.flatMap(i=>['--import',i]),path.join(root,'scripts/run-r7-'+name+'.ts'),...args],{cwd:dir,env:env(dir,extra)});}
interface JournalEvent {event:string;name?:string;args?:string[];environment?:Record<string,string>;phase?:string|null;role?:string|null;chart?:string|null;lock?:string|null}
async function journal(dir:string):Promise<JournalEvent[]>{return(await readFile(path.join(dir,'journal.ndjson'),'utf8')).trim().split('\n').map(l=>JSON.parse(l) as JournalEvent);}
async function released(dir:string){await expect(access(path.join(dir,'.r7-license-run.lock'))).rejects.toMatchObject({code:'ENOENT'});await expect(access(path.join(dir,'active'))).rejects.toMatchObject({code:'ENOENT'});}
async function stale(dir:string){await writeFile(path.join(dir,'bar-license-session-activation-1.json'),JSON.stringify({status:'passed',scenarioId:'bar.transition.license.session-activation',initialRole:'FREE',finalRole:'ENTERPRISE',presentationPath:path.join(dir,'bar-license-session-activation-1.pptx')}));}
test('enterprise: stale passed не разрешает regression без нового activation report',async()=>isolated(async dir=>{await stale(dir);const r=await invoke('enterprise-session',dir,[],{STUB_REPORT:'missing'});expect(r.code).toBe(1);expect((await journal(dir)).filter(x=>x.event==='start').map(x=>x.name)).toEqual([activation,cleanup]);await released(dir);}));
const workflows=[
 {name:'enterprise-session',args:[],specs:[activation,'bar-regression-smoke.spec.ts','bar-visual-baseline.spec.ts','bar-crash-recovery.spec.ts',deactivation]},
 {name:'percent-enterprise-session',args:[],specs:[activation,'percent-visual-baseline.spec.ts','percent-license-deactivation.spec.ts']},
 {name:'license-expiry-session',args:['arm'],specs:[activation,'bar-regression-smoke.spec.ts','bar-visual-baseline.spec.ts','bar-crash-recovery.spec.ts',expiry]},
 {name:'license-expiry-session',args:['verify'],specs:[expiry,cleanup]},
 {name:'percent-license-expiry-session',args:['arm'],specs:[activation,'percent-visual-baseline.spec.ts',expiry]},
 {name:'percent-license-expiry-session',args:['verify'],specs:[expiry]}
];
for(const flow of workflows)test(`${flow.name} ${flow.args.join('/')}: ordered success и собственный license lock`,async()=>isolated(async dir=>{const result=await invoke(flow.name,dir,flow.args);expect(result.code).toBe(0);const events=await journal(dir);expect(events.map(x=>x.event)).toEqual(flow.specs.flatMap(()=>['start','end']));const starts=events.filter(x=>x.event==='start');expect(starts.map(x=>x.name)).toEqual(flow.specs);expect(starts.every(x=>x.role==='ENTERPRISE'&&x.lock===flow.name)).toBe(true);for(const event of starts){expect(event.args).toEqual(['test','--project=r7-desktop','tests/r7-desktop/'+event.name]);expect(event.environment).toEqual({SLIDER_R7_RUNNER_ENABLED:'true',SLIDER_R7_ROLE:'ENTERPRISE',...(flow.name.startsWith('percent-license')?{SLIDER_R7_CHART_TYPE:'100percent'}:{}),...(event.name===expiry?{SLIDER_R7_LICENSE_EXPIRY_PHASE:flow.args[0]}:{})});}if(flow.name.startsWith('percent-license'))expect(starts.every(x=>x.chart==='100percent')).toBe(true);await released(dir);}));
for(const name of ['enterprise-session','percent-enterprise-session','license-expiry-session','percent-license-expiry-session'])for(const report of ['missing','rejected'])test(`${name}: ${report} activation report не даёт PASS`,async()=>isolated(async dir=>{const args=name.includes('expiry')?['arm']:[];const r=await invoke(name,dir,args,{STUB_REPORT:report});expect(r.code).toBe(1);expect((await journal(dir)).filter(x=>x.event==='start').map(x=>x.name)).toEqual([activation,cleanup]);await released(dir);}));
test('enterprise: deactivation failure запускает emergency cleanup и сохраняет nonzero',async()=>isolated(async dir=>{const r=await invoke('enterprise-session',dir,[],{STUB_FAIL_SPEC:deactivation});expect(r.code).toBe(7);expect((await journal(dir)).filter(x=>x.event==='start').map(x=>x.name)).toEqual([...workflows[0]!.specs,cleanup]);await released(dir);}));
test('percent enterprise: transition failure выполняет гарантированную deactivation',async()=>isolated(async dir=>{const r=await invoke('percent-enterprise-session',dir,[],{STUB_FAIL_SPEC:'percent-license-deactivation.spec.ts'});expect(r.code).toBe(7);expect((await journal(dir)).filter(x=>x.event==='start').map(x=>x.name)).toEqual([...workflows[1]!.specs,deactivation]);await released(dir);}));
for(const name of ['license-expiry-session','percent-license-expiry-session'])test(`${name}: failed arm regression не оставляет лицензию активной`,async()=>isolated(async dir=>{const failed=name.startsWith('percent')?'percent-visual-baseline.spec.ts':'bar-regression-smoke.spec.ts';const r=await invoke(name,dir,['arm'],{STUB_FAIL_SPEC:failed});expect(r.code).toBe(7);expect((await journal(dir)).filter(x=>x.event==='start').map(x=>x.name)).toEqual([activation,failed,name.startsWith('percent')?deactivation:cleanup]);await released(dir);}));
for(const [name,specs] of [
 ['grouped-bar-label-style-layout',['grouped-bar-label-composition.spec.ts','percent-label-layout-regression.spec.ts']],
 ['grouped-bar-labels-external-legend',['bar-label-collision.spec.ts','grouped-bar-label-group-visibility.spec.ts','percent-external-legend-regression.spec.ts']]
] as const){
 test(`${name}: dependent specs ждут реального idle-predicate`,async()=>isolated(async dir=>{const r=await invoke(name,dir,[],{},[idleImport()]);expect(r.code).toBe(0);const events=await journal(dir);expect(events.map(x=>x.event)).toEqual(specs.flatMap(()=>['start','end','idle']));for(const event of events.filter(x=>x.event==='start')){expect(event.args).toEqual(['test','--project=r7-desktop','tests/r7-desktop/'+event.name]);expect(event.environment).toEqual(name==='grouped-bar-label-style-layout'?{SLIDER_R7_RUNNER_ENABLED:'true',SLIDER_LABEL_LAYOUT_CHART_TYPE:'groupedBar',SLIDER_LABEL_LAYOUT_CHART_NAME:'Гистограмма с группировкой'}:{SLIDER_R7_RUNNER_ENABLED:'true',SLIDER_COLLISION_CHART_TYPE:'groupedBar',SLIDER_COLLISION_CHART_NAME:'Гистограмма с группировкой',SLIDER_EXTERNAL_LEGEND_CHART_TYPE:'groupedBar',SLIDER_EXTERNAL_LEGEND_CHART_NAME:'Гистограмма с группировкой'});expect(event.lock).toBeNull();}}));
 test(`${name}: busy resource останавливает цепочку`,async()=>isolated(async dir=>{const r=await invoke(name,dir,[],{STUB_IDLE_FAIL:'true'},[idleImport()]);expect(r.code).not.toBe(0);expect(r.stderr).toContain('R7_IDLE_DEADLINE');expect((await journal(dir)).map(x=>x.event)).toEqual(['start','end','idle']);}));
 test(`${name}: child failure не запускает следующий spec`,async()=>isolated(async dir=>{const r=await invoke(name,dir,[],{STUB_FAIL_SPEC:specs[0]},[idleImport()]);expect(r.code).toBe(7);expect((await journal(dir)).map(x=>x.event)).toEqual(['start','end']);}));
}
test('activation proof отвергает unchanged/multiple/wrong-identity reports',async()=>isolated(async dir=>{
 await stale(dir);const before=await captureActivationProof(dir);expect(await readFreshActivationStatus(before)).toBeUndefined();
 const id=Math.max(Date.now(),before.startedAt),file=path.join(dir,`bar-license-session-activation-${id}.json`);
 const valid={scenarioId:'bar.transition.license.session-activation',status:'passed',initialRole:'FREE',finalRole:'ENTERPRISE',presentationPath:path.join(dir,`bar-license-session-activation-${id}.pptx`)};
 await writeFile(file,JSON.stringify(valid));expect(await readFreshActivationStatus(before)).toBe('passed');
 await writeFile(file,JSON.stringify({...valid,presentationPath:path.join(dir,'other.pptx')}));expect(await readFreshActivationStatus(before)).toBeUndefined();
 await writeFile(file,JSON.stringify(valid));await writeFile(path.join(dir,`bar-license-session-activation-${id+1}.json`),JSON.stringify(valid));expect(await readFreshActivationStatus(before)).toBeUndefined();
}));
test('idle: busy→free наблюдается; deadline/error/unsupported не PASS',async()=>{
 let now=0,calls=0;const common={platform:'win32' as const,processes:async()=>++calls<2?[{pid:123}]:[],owner:async()=>undefined,present:async()=>false,now:()=>now,delay:async(ms:number)=>{now+=ms;}};
 await waitForR7Idle({artifactRoot:'.',debugPort:8080},1000,common);expect(calls).toBe(2);
 await expect(waitForR7Idle({artifactRoot:'.',debugPort:8080},1,{...common,processes:async()=>[{pid:123}]})).rejects.toThrow('R7_IDLE_DEADLINE');
 await expect(waitForR7Idle({artifactRoot:'.',debugPort:8080},100,{...common,owner:async()=>{throw Error('inspection failed');}})).rejects.toThrow('inspection failed');
 await expect(waitForR7Idle({artifactRoot:'.',debugPort:8080},100,{...common,platform:'linux'})).rejects.toThrow('TOOL_UNSUPPORTED');
});

test('enterprise: ошибки основного subprocess и cleanup сохраняются вместе, license lock освобождён', async () => isolated(async dir => {
  const real = pathToFileURL(path.join(root, 'src/config/async-subprocess.ts')).href;
  const intercepted = redirectImport(real, `import {runSubprocess as real} from ${JSON.stringify(real)};import path from 'node:path';export async function runSubprocess(command,args,options){const name=path.basename(args.find(x=>x.endsWith('.spec.ts'))??'');if(['bar-regression-smoke.spec.ts','bar-license-deactivation.spec.ts'].includes(name))command=path.join(process.env.SLIDER_R7_ARTIFACT_ROOT,'missing-'+name+'.exe');return await real(command,args,options);}`);
  const result = await invoke('enterprise-session', dir, [], {}, [intercepted]);
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain('AggregateError');
  expect(result.stderr).toContain('missing-bar-regression-smoke.spec.ts.exe');
  expect(result.stderr).toContain('missing-bar-license-deactivation.spec.ts.exe');
  expect((await journal(dir)).filter(x => x.event === 'start').map(x => x.name)).toEqual([activation]);
  await released(dir);
}));

for (const file of ['.r7-application-run.lock', '.r7-application-run.lock.mutation']) {
  test(`idle: настоящий ${file} блокирует следующий шаг до удаления`, async () => isolated(async dir => {
    const lock = path.join(dir, file);
    await writeFile(lock, 'owned fixture');
    let now = 0, checks = 0;
    await waitForR7Idle({artifactRoot: dir, debugPort: 8080}, 1000, {
      platform: 'win32', processes: async () => { checks++; return []; }, owner: async () => undefined,
      now: () => now, delay: async ms => { now += ms; await rm(lock); }
    });
    expect(checks).toBe(2);
  }));
}

test('idle: занятый CDP owner не разрешает следующий шаг', async () => {
  let now = 0, calls = 0;
  await waitForR7Idle({artifactRoot: '.', debugPort: 8080}, 1000, {
    platform: 'win32', processes: async () => [], present: async () => false,
    owner: async port => { expect(port).toBe(8080); return ++calls === 1 ? {pid: 123} : undefined; },
    now: () => now, delay: async ms => { now += ms; }
  });
  expect(calls).toBe(2);
});

test('idle: освобождение после deadline не превращается в PASS', async () => {
  let now = 0;
  await expect(waitForR7Idle({artifactRoot: '.', debugPort: 8080}, 100, {
    platform: 'win32', processes: async () => { now = 101; return []; }, owner: async () => undefined,
    present: async () => false, now: () => now, delay: async () => undefined
  })).rejects.toThrow('R7_IDLE_DEADLINE');
});

test('idle: ошибка probe дожидается независимых sibling probes', async () => {
  let finish: (() => void) | undefined, completed = false;
  const sibling = new Promise<void>(resolve => { finish = resolve; });
  const pending = waitForR7Idle({artifactRoot: '.', debugPort: 8080}, 100, {
    platform: 'win32', processes: async () => { throw Error('controlled probe failure'); },
    owner: async () => { await sibling; completed = true; return undefined; },
    present: async () => false
  });
  let settled = false;
  const observed = pending.then(() => { settled = true; }, error => { settled = true; throw error; });
  await Promise.resolve(); await Promise.resolve();
  expect(settled).toBe(false);
  finish!();
  await expect(observed).rejects.toThrow('controlled probe failure');
  expect(completed).toBe(true);
});


test('WindowsProcessBackend: command seam сохраняет read-only selectors без запуска Windows', async () => {
  const {WindowsProcessBackend} = await import('../../src/r7/windows/process-backend.js');
  const calls: Array<[string, string[]]> = [];
  const backend = new WindowsProcessBackend(async (executable, args) => {
    calls.push([executable, args]);
    return {stdout: args.join(' ').includes('ConvertTo-Json') ? '[{"pid":123,"executable":"C:/R7/editors.exe"}]' : 'C:/R7/editors.exe\n'};
  });
  expect(await backend.runningR7Processes()).toEqual([{pid: 123, executable: 'C:/R7/editors.exe'}]);
  expect(await backend.executableForPid(123)).toBe('C:/R7/editors.exe');
  expect(calls.map(([exe]) => exe)).toEqual(['pwsh', 'pwsh']);
  expect(calls[0]![1].join(' ')).toContain('Get-Process -Name editors,DesktopEditors');
  expect(calls[1]![1].join(' ')).toContain('Get-Process -Id 123');
});

async function syntheticDefaultProbe(dir: string, extra: Record<string, string> = {}) {
  const real = pathToFileURL(path.join(root, 'src/config/async-subprocess.ts')).href;
  const intercepted = redirectImport(real, `import{appendFile}from'node:fs/promises';import path from'node:path';let owners=0;export async function runSubprocess(command,args,options){await appendFile(path.join(process.env.SLIDER_R7_ARTIFACT_ROOT,'probes.ndjson'),JSON.stringify({command,args,options})+'\\n');let stdout='[]';if(args.join(' ').includes('Get-NetTCPConnection')&&process.env.STUB_STATE0==='true'&&++owners===1)stdout=JSON.stringify([{LocalAddress:'127.0.0.1',LocalPort:8080,RemoteAddress:'0.0.0.0',RemotePort:0,Pid:123,State:0}]);if(args.join(' ').includes('Get-Process -Id'))stdout='C:/R7/editors.exe';const mode=process.env.STUB_QUERY_FAILURE;return{code:mode==='code'?7:0,signal:mode==='signal'?'SIGTERM':null,stdout,stderr:'',log:'',pid:123,truncated:mode==='truncated',timedOut:mode==='timedOut',aborted:mode==='aborted'};}`);
  const script = `import{waitForR7Idle}from${JSON.stringify(pathToFileURL(path.join(root, 'scripts/lib/wait-r7-idle.ts')).href)};let now=0;await waitForR7Idle({artifactRoot:process.env.SLIDER_R7_ARTIFACT_ROOT,debugPort:8080},5000,{platform:'win32',now:()=>now,delay:async ms=>{now+=ms;}});`;
  return await runSubprocess(process.execPath, ['--import', tsx, '--import', intercepted, '--input-type=module', '-e', script], {cwd: dir, env: env(dir, extra)});
}

test('idle default probes: bounded query, State0 owner и отсутствие HTTP/native запусков', async () => isolated(async dir => {
  const result = await syntheticDefaultProbe(dir, {STUB_STATE0: 'true'});
  expect(result.code).toBe(0);
  const calls = (await readFile(path.join(dir, 'probes.ndjson'), 'utf8')).trim().split('\n').map(line => JSON.parse(line) as {command: string; args: string[]; options: {timeoutMs: number; killGraceMs: number; maxOutputBytes: number}});
  expect(calls.filter(call => call.args.join(' ').includes('Get-NetTCPConnection'))).toHaveLength(2);
  expect(calls.some(call => call.args.join(' ').includes('Get-Process -Id 123'))).toBe(true);
  expect(calls.every(call => call.command === 'pwsh' && call.options.timeoutMs > 0 && call.options.timeoutMs <= 1000 && call.options.killGraceMs === 100 && call.options.maxOutputBytes === 1048576)).toBe(true);
}));

for (const failure of ['code', 'signal', 'timedOut', 'aborted', 'truncated']) {
  test(`idle: ${failure} query не превращается в свободный ресурс`, async () => isolated(async dir => {
    const result = await syntheticDefaultProbe(dir, {STUB_QUERY_FAILURE: failure});
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain('R7_IDLE_PROBE_FAILED');
  }));
}

for (const changed of [{scenarioId: 'other'}, {initialRole: 'ENTERPRISE'}, {finalRole: 'FREE'}]) {
  test(`activation proof: неподходящий ${Object.keys(changed)[0]} не разрешает regression`, async () => isolated(async dir => {
    const before = await captureActivationProof(dir), id = Math.max(Date.now(), before.startedAt);
    await writeFile(path.join(dir, `bar-license-session-activation-${id}.json`), JSON.stringify({scenarioId: 'bar.transition.license.session-activation', status: 'passed', initialRole: 'FREE', finalRole: 'ENTERPRISE', presentationPath: path.join(dir, `bar-license-session-activation-${id}.pptx`), ...changed}));
    expect(await readFreshActivationStatus(before)).toBeUndefined();
  }));
}

test('activation proof: overwrite прежнего имени не считается новым run', async () => isolated(async dir => {
  await stale(dir);
  const before = await captureActivationProof(dir);
  await writeFile(path.join(dir, 'bar-license-session-activation-1.json'), JSON.stringify({scenarioId: 'bar.transition.license.session-activation', status: 'passed', initialRole: 'FREE', finalRole: 'ENTERPRISE', presentationPath: path.join(dir, 'bar-license-session-activation-1.pptx'), changed: true}));
  expect(await readFreshActivationStatus(before)).toBeUndefined();
}));


test('enterprise visual candidates: literal grep/update args только у visual spec', async () => isolated(async dir => {
  const result = await invoke('enterprise-session', dir, ['--visual-candidates']);
  expect(result.code).toBe(0);
  const starts = (await journal(dir)).filter(event => event.event === 'start');
  for (const event of starts) {
    const extra = event.name === 'bar-visual-baseline.spec.ts' ? ['--grep', 'канонический visual|visual baseline граничных|visual baseline осей', '--update-snapshots=missing'] : [];
    expect(event.args).toEqual(['test', '--project=r7-desktop', `tests/r7-desktop/${event.name}`, ...extra]);
  }
  await released(dir);
}));

for (const name of ['license-expiry-session', 'percent-license-expiry-session']) {
  for (const phase of ['invalid', 'arm']) {
    test(`${name}: ${phase} без разрешения не запускает child и освобождает lock`, async () => isolated(async dir => {
      const result = await invoke(name, dir, [phase], {SLIDER_R7_ALLOW_EXPIRY_ARM: 'false'});
      expect(result.code).not.toBe(0);
      expect(result.stderr).toContain(phase === 'arm' ? 'LICENSE_EXPIRY_ARM_NOT_APPROVED' : 'ожидается фаза');
      await expect(access(path.join(dir, 'journal.ndjson'))).rejects.toMatchObject({code: 'ENOENT'});
      await released(dir);
    }));
  }
}

for (const name of ['enterprise-session', 'percent-enterprise-session', 'license-expiry-session', 'percent-license-expiry-session']) {
  test(`${name}: nonzero activation с новым passed report не запускает regression`, async () => isolated(async dir => {
    const result = await invoke(name, dir, name.includes('expiry') ? ['arm'] : [], {STUB_FAIL_SPEC: activation});
    expect(result.code).toBe(7);
    expect((await journal(dir)).filter(event => event.event === 'start').map(event => event.name)).toEqual([activation, cleanup]);
    await released(dir);
  }));
}

test('ordered CLI/helpers/backend: реальные typed и blocking ESLint controls', async () => {
  test.setTimeout(90000);
  const {ESLint} = await import('eslint');
  const eslint = new ESLint({cwd: root});
  const files = ['run-r7-enterprise-session', 'run-r7-percent-enterprise-session', 'run-r7-license-expiry-session', 'run-r7-percent-license-expiry-session', 'run-r7-grouped-bar-label-style-layout', 'run-r7-grouped-bar-labels-external-legend'].map(name => `scripts/${name}.ts`);
  files.push('scripts/lib/license-activation-proof.ts', 'scripts/lib/wait-r7-idle.ts', 'src/r7/windows/process-backend.ts');
  const controls = [
    ['Promise.resolve(1);', '@typescript-eslint/no-floating-promises'],
    ['[1].forEach(async () => { await Promise.resolve(); });', '@typescript-eslint/no-misused-promises'],
    ["import {expect} from '@playwright/test'; expect(Promise.resolve(1)).resolves.toBe(1);", '@typescript-eslint/no-floating-promises'],
    ["import {spawnSync as run} from 'node:child_process'; run('controlled', []);", 'async-safety/no-blocking-io']
  ] as const;
  for (const file of files) {
    const options = {filePath: path.join(root, file)};
    for (const [source, rule] of controls) {
      const result = await eslint.lintText(source, options);
      expect(result.flatMap(value => value.messages).some(message => message.ruleId === rule), `${file}: ${rule}`).toBe(true);
    }
    const result = await eslint.lintText('await Promise.all([Promise.resolve(1)]);', options);
    expect(result.flatMap(value => value.messages).filter(message => message.severity === 2), file).toEqual([]);
  }
});
