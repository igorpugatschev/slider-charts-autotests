import path from 'node:path';
import { test, expect } from '@playwright/test';
import { createWindowsNativeHostUi, buildWindowsNativeUiArgs } from '../../src/desktop-office/windows-native-host-ui.js';
import type { OwnedHostIdentity } from '../../src/desktop-office/owned-windows-host.js';
import type { SubprocessResult } from '../../src/config/async-subprocess.js';

const identity: OwnedHostIdentity = { pid: 42, executable: 'C:\\Office\\EXCEL.EXE', startedAt: '2026-10-29T01:02:03.1234560Z', document: 'C:\\runs\\own.xlsx', runRoot: 'C:\\runs', host: 'excel' };
const result = (data: unknown, patch: Partial<SubprocessResult> = {}): SubprocessResult => ({ code: 0, signal: null, pid: 100, stdout: JSON.stringify(data), stderr: '', log: '', truncated: false, timedOut: false, aborted: false, ...patch });
const receipt = { status: 'PASS', operation: 'assert', pid: 42, handle: '123', title: 'own.xlsx - Excel', startedAt: identity.startedAt, executable: identity.executable };

test('native UI принимает звёздочку несохранённого документа Р-7 с точным именем', async () => {
  const own = { ...identity, host: 'r7-presentation' as const, document: 'C:\\runs\\own.pptx' };
  const ui = (title: string) => createWindowsNativeHostUi({
    execute: async () => result({ ...receipt, title })
  });
  await expect(ui('*own.pptx - Р7-Офис').assertDocument(own)).resolves.toBeUndefined();
  await expect(ui('*other-own.pptx - Р7-Офис').assertDocument(own)).rejects.toThrow('NATIVE_UI_IDENTITY_MISMATCH');
  await expect(ui('*own.pptx.bak - Р7-Офис').assertDocument(own)).rejects.toThrow('NATIVE_UI_IDENTITY_MISMATCH');
});

test('native UI передаёт JSON literal argv и проверяет own identity', async () => {
  const calls: { command: string; args: readonly string[] }[] = [];
  const ui = createWindowsNativeHostUi({ execute: async (command, args) => { calls.push({command,args}); return result(receipt); } });
  await ui.assertDocument(identity);
  expect(calls).toHaveLength(1); expect(calls[0]!.command).toBe('pwsh');
  expect(calls[0]!.args.slice(0, 3)).toEqual(['-NoProfile', '-File', expect.stringMatching(/owned-host-ui\.ps1$/)]);
  expect(JSON.parse(calls[0]!.args.at(-1)!)).toEqual(identity);
  expect(buildWindowsNativeUiArgs('close', identity).slice(-4)).toEqual(['-Operation', 'close', '-IdentityJson', JSON.stringify(identity)]);
});

test('native UI close не превращает подменённые PID/start/title в успех', async () => {
  for (const patch of [{pid:43},{startedAt:'2026-10-29T01:02:04.1234560Z'},{title:'other.xlsx - Excel'},{handle:'0'},{executable:'C:\\other\\EXCEL.EXE'},{executable:undefined}]) {
    const ui=createWindowsNativeHostUi({execute:async()=>result({...receipt,...patch,operation:'close'})});
    await expect(ui.requestClose(identity)).rejects.toThrow('NATIVE_UI');
  }
});

test('native UI fail closed на неверный JSON, nonzero, abort, timeout и обрезанный вывод', async () => {
  for(const failure of [result({status:'SKIP'}),result(receipt,{code:7}),result(receipt,{signal:'SIGTERM'}),result(receipt,{timedOut:true}),result(receipt,{aborted:true}),result(receipt,{truncated:true}),result(receipt,{stdout:'not-json'})]) {
    const ui=createWindowsNativeHostUi({execute:async()=>failure});
    await expect(ui.assertDocument(identity)).rejects.toThrow();
  }
});

test('native UI отказывает до subprocess для чужого документа и неизвестного host', async () => {
  let calls=0;const ui=createWindowsNativeHostUi({execute:async()=>{calls++;return result(receipt);}});
  for(const patch of [{pid:0},{pid:NaN},{host:'other'},{executable:'relative.exe'},{document:'C:\\other\\own.xlsx'},{startedAt:'yesterday'}]) {
    await expect(ui.assertDocument({...identity,...patch} as OwnedHostIdentity)).rejects.toThrow('NATIVE_UI');
  }
  expect(calls).toBe(0);
});

test('native UI сохраняет ошибку OS-команды и отказ save prompt', async () => {
  const original=Error('CLEANUP_FAILED: save prompt');
  const ui=createWindowsNativeHostUi({execute:async()=>{throw original;}});
  await expect(ui.requestClose(identity)).rejects.toBe(original);
});

test('native inspector: literal own identity и отдельный read-only script', async () => {
  const module = await import('../../src/desktop-office/windows-native-host-ui.js');
  expect('inspectOwnedWindowsHost' in module).toBe(true);
  if (!('inspectOwnedWindowsHost' in module)) throw Error('inspector missing');
  const inspect = module.inspectOwnedWindowsHost as (identity: OwnedHostIdentity, options: {execute: (command: string, args: readonly string[]) => Promise<SubprocessResult>}) => Promise<unknown>;
  const calls: {command: string; args: readonly string[]}[] = [];
  const snapshot = {scope: 'OWNED_READ_ONLY_INSPECTION', pid: identity.pid, executable: identity.executable, startedAt: identity.startedAt, document: identity.document, output: 'C:\\runs\\inspection-123', windows: []};
  await expect(inspect(identity, {execute: async (command, args) => {calls.push({command,args});return result(snapshot);}})).resolves.toEqual(snapshot);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.command).toBe('pwsh');
  expect(calls[0]!.args.slice(0,3)).toEqual(['-NoProfile','-File',expect.stringMatching(/inspect-owned-host\.ps1$/)]);
  expect(JSON.parse(calls[0]!.args.at(-1)!)).toEqual(identity);
});

test('native inspector: чужой snapshot и неполный subprocess не принимаются', async () => {
  const module = await import('../../src/desktop-office/windows-native-host-ui.js');
  if (!('inspectOwnedWindowsHost' in module)) throw Error('inspector missing');
  const inspect = module.inspectOwnedWindowsHost as (identity: OwnedHostIdentity, options: {execute: () => Promise<SubprocessResult>}) => Promise<unknown>;
  const snapshot = {scope: 'OWNED_READ_ONLY_INSPECTION', pid: identity.pid, executable: identity.executable, startedAt: identity.startedAt, document: identity.document, output: 'C:\\runs\\inspection-123', windows: []};
  for (const patch of [{pid:43},{executable:'C:\\other\\EXCEL.EXE'},{startedAt:'2026-10-29T01:02:04.1234560Z'},{output:'C:\\other\\inspection'},{scope:'PASS'}]) {
    await expect(inspect(identity,{execute:async()=>result({...snapshot,...patch})})).rejects.toThrow('NATIVE_UI');
  }
  for (const failure of [result(snapshot,{code:1}),result(snapshot,{timedOut:true}),result(snapshot,{truncated:true})]) {
    await expect(inspect(identity,{execute:async()=>failure})).rejects.toThrow('NATIVE_UI');
  }
});


test('legacy R7 caller: injected notice hook выполняется на startup, CDP actions и cleanup', async () => {
  const {R7Application} = await import('../../src/r7/windows/r7-application.js');
  const {RecordingProcessBackend,RecordingTargetDiscovery,connector,options} = await import('../../shared-tests/shared/unit/r7/r7-application.support.js');
  const runRoot=test.info().outputPath('legacy-notice'),document=path.join(runRoot,'own.pptx');
  const seen: string[]=[];
  const factory=(context: {documentPath:string;artifactRoot:string;roots:number[]}) => {
    expect(context.documentPath).toBe(document);expect(context.artifactRoot).toBe(runRoot);expect(context.roots).toEqual([42]);
    return async () => { seen.push('check'); };
  };
  const app=Reflect.construct(R7Application,[{...options,artifactRoot:runRoot},new RecordingProcessBackend(),new RecordingTargetDiscovery(),connector,factory]) as InstanceType<typeof R7Application>;
  const session=await app.openPresentation(document);
  expect(seen.length).toBeGreaterThan(0);
  const before=seen.length;
  await session.cdp.evaluate('document.readyState');
  expect(seen.length).toBeGreaterThan(before);
  const beforeClose=seen.length;
  await session.close({save:false});
  expect(seen.length).toBeGreaterThan(beforeClose);
});

test('legacy notice-only операция не снимает ограничения close чужого source fixture', async () => {
  const {handleOwnedR7RegistrationNotice}=await import('../../src/desktop-office/windows-native-host-ui.js');
  const external={...identity,host:'r7-presentation' as const,document:'C:\\fixtures\\source.pptx'};
  const calls: string[][]=[];
  await handleOwnedR7RegistrationNotice(external,{execute:async(_command,args)=>{calls.push([...args]);return result({...receipt,operation:'notice',title:'source.pptx - Р7-Офис',pid:external.pid,executable:external.executable});}});
  expect(calls[0]).toContain('notice');
  await expect(createWindowsNativeHostUi({execute:async()=>result(receipt)}).requestClose(external)).rejects.toThrow('NATIVE_UI_INVALID_IDENTITY');
  await expect(handleOwnedR7RegistrationNotice(identity,{execute:async()=>result(receipt)})).rejects.toThrow('NATIVE_UI_INVALID_OPERATION');
});

test('legacy Windows notice factory: exact new child, coalescing, throttle и эквивалентная точность stamp', async () => {
  const {createWindowsRegistrationNotice}=await import('../../src/r7/windows/registration-notice.js');
  const started='2026-10-29T01:02:03.1234560Z';let now=0,acks=0,reads=0;
  const process={pid:84,parentPid:42,executable:'C:\\R7\\editors.exe',startedAt:started};
  let finish:(()=>void)|undefined;const ready=new Promise<void>(resolve=>{finish=resolve;});
  const hook=createWindowsRegistrationNotice({documentPath:'C:\\fixtures\\own.pptx',artifactRoot:'C:\\runs',executablePath:'C:\\R7\\DesktopEditors.exe',roots:[42],launchedAt:Date.parse(started)}, {
    now:()=>now,running:async()=>{reads++;await ready;return[process];},inspect:async()=>({...process,startedAt:'2026-10-29T01:02:03.123456Z'}),acknowledge:async own=>{acks++;expect(own).toMatchObject({pid:84,startedAt:started,document:'C:\\fixtures\\own.pptx',runRoot:'C:\\runs',host:'r7-presentation'});}
  });
  const pending=Promise.all([hook(),hook()]);finish!();await pending;expect(reads).toBe(1);expect(acks).toBe(1);
  await hook();expect(acks).toBe(1);now=1001;await hook();expect(acks).toBe(2);
  const main={...process,pid:42,parentPid:7},renderer={...process,pid:85,parentPid:42};const chosen:number[]=[];
  const direct=createWindowsRegistrationNotice({documentPath:'C:\\runs\\direct.pptx',artifactRoot:'C:\\runs',executablePath:'C:\\R7\\editors.exe',roots:[42],launchedAt:Date.parse(started)}, {
    running:async()=>[main,renderer],inspect:async()=>main,acknowledge:async own=>{chosen.push(own.pid);}
  });
  await direct();expect(chosen).toEqual([42]);
});

test('legacy Windows notice factory: foreign/stale/ambiguous process не получает OK', async () => {
  const {createWindowsRegistrationNotice}=await import('../../src/r7/windows/registration-notice.js');
  const context={documentPath:'C:\\runs\\own.pptx',artifactRoot:'C:\\runs',executablePath:'C:\\R7\\DesktopEditors.exe',roots:[42],launchedAt:Date.parse('2026-10-29T00:00:01Z')};
  const valid={pid:84,parentPid:42,executable:'C:\\R7\\editors.exe',startedAt:'2026-10-29T00:00:02.0000000Z'};
  let acks=0;
  for(const invalid of [{...valid,parentPid:999},{...valid,startedAt:'2026-10-28T00:00:00Z'},{...valid,executable:'C:\\foreign\\editors.exe'}]){
    await createWindowsRegistrationNotice(context,{running:async()=>[invalid],acknowledge:async()=>{acks++;},inspect:async()=>invalid})();
  }
  expect(acks).toBe(0);
  await expect(createWindowsRegistrationNotice(context,{running:async()=>[valid,{...valid,pid:85}],acknowledge:async()=>{acks++;}})()).rejects.toThrow('AMBIGUOUS');
  expect(acks).toBe(0);
});

test('legacy Windows notice factory: PID reuse и смена документа после observation не скрываются', async () => {
  const {createWindowsRegistrationNotice}=await import('../../src/r7/windows/registration-notice.js');
  const context={documentPath:'C:\\runs\\own.pptx',artifactRoot:'C:\\runs',executablePath:'C:\\R7\\DesktopEditors.exe',roots:[42],launchedAt:0};
  const valid={pid:84,parentPid:42,executable:'C:\\R7\\editors.exe',startedAt:'2026-10-29T00:00:02.0000000Z'};
  let now=0,changed=false,acks=0;
  const hook=createWindowsRegistrationNotice(context,{now:()=>now,running:async()=>[valid],inspect:async()=>changed?{...valid,startedAt:'2026-10-29T00:00:03Z'}:valid,acknowledge:async()=>{acks++;if(acks>1)throw Error('NATIVE_UI_COMMAND_FAILED: NATIVE_UI: окно другого документа');}});
  await hook();now=1001;await expect(hook()).rejects.toThrow('окно другого документа');
  changed=true;now=2002;await expect(hook()).rejects.toThrow('R7_NOTICE_OWNERSHIP_CHANGED');expect(acks).toBe(2);
});

test('default notice diagnostic сохраняет modal и ошибки до cleanup, injected dependency остаётся без native IO',async()=>{
  const {acknowledgeDefaultNotice,createWindowsRegistrationNotice}=await import('../../src/r7/windows/registration-notice.js');
  const own={...identity,host:'r7-presentation' as const};let inspections=0;
  const original=Error('NATIVE_UI_COMMAND_FAILED: CLEANUP_FAILED: own окно заблокировано неизвестным модальным диалогом');
  const inspect=async(actual:OwnedHostIdentity)=>{expect(actual).toEqual(own);inspections++;return {output:'C:\\runs\\inspection-own'};};
  await acknowledgeDefaultNotice(own,{acknowledge:async()=>{},inspect});expect(inspections).toBe(0);
  await expect(acknowledgeDefaultNotice(own,{acknowledge:async()=>{throw original;},inspect})).rejects.toMatchObject({cause:original,message:expect.stringContaining('inspection-own')});expect(inspections).toBe(1);
  const pending=Error('NATIVE_UI_COMMAND_FAILED: NATIVE_UI: own HWND отсутствует');
  await expect(acknowledgeDefaultNotice(own,{acknowledge:async()=>{throw pending;},inspect})).rejects.toBe(pending);expect(inspections).toBe(1);
  const diagnostic=Error('read-only capture failed');
  await expect(acknowledgeDefaultNotice(own,{acknowledge:async()=>{throw original;},inspect:async()=>{throw diagnostic;}})).rejects.toMatchObject({errors:[original,diagnostic],cause:diagnostic});
  const process={pid:42,executable:'C:\\R7\\editors.exe',startedAt:'2026-10-29T01:02:03Z'};
  await expect(createWindowsRegistrationNotice({documentPath:'C:\\runs\\own.pptx',artifactRoot:'C:\\runs',executablePath:process.executable,roots:[42],launchedAt:0},{running:async()=>[process],inspect:async()=>process,acknowledge:async()=>{throw original;}})()).rejects.toBe(original);
});
test('thin Windows qualification отдельно проверяет OS readiness после CDP без native dependency в unit',async()=>{
  const {verifyDefaultWindowsUi}=await import('../../scripts/qualify-r7-windows-default.js');
  const order:string[]=[],actual={pid:42,executable:identity.executable,startedAt:identity.startedAt};
  await verifyDefaultWindowsUi(42,identity.document,identity.runRoot,{inspectProcess:async()=>{order.push('process');return actual;},assertDocument:async own=>{order.push('UI readiness');expect(own).toMatchObject({...actual,document:identity.document,runRoot:identity.runRoot,host:'r7-presentation'});}});
  expect(order).toEqual(['process','UI readiness']);
  const blocked=Error('unknown update modal');
  await expect(verifyDefaultWindowsUi(42,identity.document,identity.runRoot,{inspectProcess:async()=>actual,assertDocument:async()=>{throw blocked;}})).rejects.toBe(blocked);
  let asserted=false;await expect(verifyDefaultWindowsUi(42,identity.document,identity.runRoot,{inspectProcess:async()=>null,assertDocument:async()=>{asserted=true;}})).rejects.toThrow('OWN_PROCESS_MISSING');expect(asserted).toBe(false);
});

test('owned updater opt-in передаёт literal version и identity, подтверждает только Skip этой версии',async()=>{
  const {skipOwnedR7Update}=await import('../../src/desktop-office/windows-owned-updater.js');
  const own={...identity,host:'r7-presentation' as const},version='2026.3.1.3617';
  const data={status:'SKIPPED_VERSION',action:'OWNED_BM_CLICK_SKIP_VERSION',pid:own.pid,executable:own.executable,startedAt:own.startedAt,document:own.document,targetVersion:version,mainHandle:'100',dialogHandle:'200',buttonHandle:'300'};
  const calls:{command:string;args:readonly string[]}[]=[];
  await expect(skipOwnedR7Update(own,version,{execute:async(command,args)=>{calls.push({command,args});return result(data);}})).resolves.toEqual(data);
  expect(calls).toHaveLength(1);expect(calls[0]!.command).toBe('pwsh');
  expect(calls[0]!.args.slice(0,3)).toEqual(['-NoProfile','-File',expect.stringMatching(/owned-r7-updater\.ps1$/)]);
  expect(calls[0]!.args.slice(-4)).toEqual(['-IdentityJson',JSON.stringify(own),'-TargetVersion',version]);
  await expect(skipOwnedR7Update(own,version,{execute:async()=>result({...data,status:'NOT_OBSERVED',action:'NONE',dialogHandle:undefined,buttonHandle:undefined})})).resolves.toMatchObject({status:'NOT_OBSERVED',action:'NONE'});
});

test('owned updater reject before action и не принимает unknown/чужой/неполный receipt',async()=>{
  const {skipOwnedR7Update}=await import('../../src/desktop-office/windows-owned-updater.js');
  const own={...identity,host:'r7-presentation' as const},version='2026.3.1.3617';let calls=0;
  const execute=async()=>{calls++;return result({});};
  for(const invalid of ['', '2027.1.1.1','2026.3.1.3617;download'])await expect(skipOwnedR7Update(own,invalid,{execute})).rejects.toThrow('UPDATER_INVALID_TARGET_VERSION');
  await expect(skipOwnedR7Update({...own,host:'excel'},version,{execute})).rejects.toThrow('UPDATER_INVALID_HOST');
  await expect(skipOwnedR7Update({...own,pid:0},version,{execute})).rejects.toThrow('NATIVE_UI_INVALID_IDENTITY');expect(calls).toBe(0);
  const data={status:'SKIPPED_VERSION',action:'OWNED_BM_CLICK_SKIP_VERSION',pid:own.pid,executable:own.executable,startedAt:own.startedAt,document:own.document,targetVersion:version,mainHandle:'100',dialogHandle:'200',buttonHandle:'300'};
  for(const patch of [{pid:43},{startedAt:'2026-10-29T01:02:04Z'},{document:'C:\\other.xlsx'},{targetVersion:'2027.1.1.1'},{action:'DOWNLOAD'},{status:'PASS'},{dialogHandle:'0'},{mainHandle:'0'},{executable:'C:\\foreign.exe'}])await expect(skipOwnedR7Update(own,version,{execute:async()=>result({...data,...patch})})).rejects.toThrow('UPDATER_INVALID_RECEIPT');
  for(const patch of [{code:7},{truncated:true},{timedOut:true},{aborted:true},{signal:'SIGTERM' as const},{stdout:'not-json'}])await expect(skipOwnedR7Update(own,version,{execute:async()=>result(data,patch)})).rejects.toThrow();
  const failure=Error('transport failed');await expect(skipOwnedR7Update(own,version,{execute:async()=>{throw failure;}})).rejects.toBe(failure);
});

test('thin updater opt-in strict CLI и порядок own-process → skip → OS readiness',async()=>{
  const {parseDefaultWindowsQualificationArgs,verifyDefaultWindowsUi}=await import('../../scripts/qualify-r7-windows-default.js');
  expect(parseDefaultWindowsQualificationArgs(['--allow-native'])).toBeUndefined();
  expect(parseDefaultWindowsQualificationArgs(['--allow-native','--skip-update-version=2026.3.1.3617'])).toBe('2026.3.1.3617');
  for(const argv of [[],['--skip-update-version=2026.3.1.3617'],['--allow-native','--skip-update-version=2027.1.1.1'],['--allow-native','--skip-update-version=2026.3.1.3617','--other']])expect(()=>parseDefaultWindowsQualificationArgs(argv)).toThrow();
  const order:string[]=[],actual={pid:42,executable:identity.executable,startedAt:identity.startedAt};
  const skip={status:'NOT_OBSERVED' as const,action:'NONE' as const,...actual,document:identity.document,targetVersion:'2026.3.1.3617',mainHandle:'100'};
  const dependencies={inspectProcess:async()=>{order.push('process');return actual;},assertDocument:async()=>{order.push('ready');},skipUpdate:async(_own:OwnedHostIdentity,version:string)=>{order.push('skip:'+version);return skip;}};
  await expect(verifyDefaultWindowsUi(42,identity.document,identity.runRoot,dependencies,'2026.3.1.3617')).resolves.toEqual(skip);
  expect(order).toEqual(['process','skip:2026.3.1.3617','ready']);order.length=0;
  await verifyDefaultWindowsUi(42,identity.document,identity.runRoot,dependencies);expect(order).toEqual(['process','ready']);
  const failure=Error('wrong updater');order.length=0;
  await expect(verifyDefaultWindowsUi(42,identity.document,identity.runRoot,{...dependencies,skipUpdate:async()=>{throw failure;}},'2026.3.1.3617')).rejects.toBe(failure);expect(order).toEqual(['process']);
});

test('legacy custom backend не включает Windows OS notice автоматически', async () => {
  const {R7Application}=await import('../../src/r7/windows/r7-application.js');
  const {RecordingProcessBackend,RecordingTargetDiscovery,connector,options}=await import('../../shared-tests/shared/unit/r7/r7-application.support.js');
  const app=new R7Application({...options,artifactRoot:test.info().outputPath('custom-no-native')},new RecordingProcessBackend(),new RecordingTargetDiscovery(),connector);
  const session=await app.launchNewPresentation();await session.cdp.evaluate('document.readyState');await session.close({save:false});
});


test('legacy notice guard сохраняет instanceof, private getters и расширенный CDP public surface', async () => {
  const {R7Application}=await import('../../src/r7/windows/r7-application.js');
  const {RecordingProcessBackend,RecordingTargetDiscovery,connector,options}=await import('../../shared-tests/shared/unit/r7/r7-application.support.js');
  const delegate=await connector('fixture');let checks=0;
  class Client {
    #value=0;
    get value(){return this.#value;}
    async evaluate<T>():Promise<T>{this.#value++;return 'complete' as T;}
    async call(){this.#value++;return this.#value;}
    onConsole(){this.#value++;return 'observer';}
    async nativeDocumentSave(){this.#value++;}
    dispatchMouseMove=delegate.dispatchMouseMove;dispatchMouseDown=delegate.dispatchMouseDown;dispatchMouseUp=delegate.dispatchMouseUp;dispatchMouseClick=delegate.dispatchMouseClick;dispatchMouseContextClick=delegate.dispatchMouseContextClick;insertText=delegate.insertText;close=delegate.close;
  }
  const client=new Client();
  const app=Reflect.construct(R7Application,[{...options,artifactRoot:test.info().outputPath('cdp-surface')},new RecordingProcessBackend(),new RecordingTargetDiscovery(),async()=>client,()=>async()=>{checks++;}]) as InstanceType<typeof R7Application>;
  const session=await app.launchNewPresentation();
  try{
    expect(session.cdp instanceof Client).toBe(true);
    expect(session.cdp.constructor).toBe(Client);
    const guarded=session.cdp as Client;
    expect(guarded.value).toBe(client.value);
    const beforeCall=checks;await guarded.call();expect(checks).toBe(beforeCall+1);
    const beforeObserver=checks;expect(guarded.onConsole()).toBe('observer');expect(checks).toBe(beforeObserver);
    const beforeSave=checks;await guarded.nativeDocumentSave();expect(checks).toBe(beforeSave+1);
    expect(guarded.value).toBe(client.value);
  }finally{await session.close({save:false});}
});
