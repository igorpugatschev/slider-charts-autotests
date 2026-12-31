import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {emitOwnedWindowsQualificationV1,qualifyOwnedHostShutdown,type ShutdownCase} from '../src/scenarios/windows-owned-host-qualification.js';
import {createWindowsNativeHostUi,inspectOwnedWindowsHost} from '../src/desktop-office/windows-native-host-ui.js';
import {validateOwnedHostOptions} from './run-owned-windows-host.js';
import {runSubprocess} from '../src/config/async-subprocess.js';
import {runOptionalQualificationV1} from '../src/qualification/qualification-emitter.js';
if(process.platform!=='win32')throw Error('Квалификация требует Windows; остальные платформы не имитируются');
const args=process.argv.slice(2),manifest=args[0];
if(!manifest||args.length>2||args[1]&&!args[1].startsWith('--hosts='))throw Error('Использование: npm run qa:hosts:qualify -- manifest.json [--hosts=powerpoint,excel,r7-presentation,r7-sheet]');
const hosts=(args[1]?.slice('--hosts='.length)??'powerpoint,excel,r7-presentation,r7-sheet').split(',');
if(!hosts.length||new Set(hosts).size!==hosts.length||hosts.some(host=>!['powerpoint','excel','r7-presentation','r7-sheet'].includes(host)))throw Error('Неверные hosts');
const data=JSON.parse(await readFile(manifest,'utf8')) as {cases:ShutdownCase[]};
if(!Array.isArray(data.cases))throw Error('Неполный manifest');
const selected:ShutdownCase[]=[];
for(const host of hosts)for(const mode of ['success','body-error'] as const){const matches=data.cases.filter(item=>item.host===host&&item.mode===mode);if(matches.length!==1)throw Error('Неполный/повторный case');validateOwnedHostOptions(Object.fromEntries(Object.entries(matches[0]!).filter(([key])=>key!=='mode')));selected.push(matches[0]!);}
const ui=createWindowsNativeHostUi();
const groups=[['powerpoint'],['excel'],['r7-presentation','r7-sheet']];
const settled=await Promise.allSettled(groups.map(async group=>{const results=[];for(const item of selected.filter(item=>group.includes(item.host))){const receipt=await qualifyOwnedHostShutdown(item,ui,identity=>inspectOwnedWindowsHost(identity));results.push(receipt);if(receipt.status!=='PASS')break;}return results;}));
const receipts=settled.flatMap(result=>result.status==='fulfilled'?result.value:[]);
const result={scope:'OWNED_HOST_SHUTDOWN_ONLY; project-owned Windows adapter',expected:selected.length,status:receipts.length===selected.length&&receipts.every(receipt=>receipt.status==='PASS')&&settled.every(item=>item.status==='fulfilled')?'PASS':'FAIL',receipts,errors:settled.flatMap(item=>item.status==='rejected'?[String(item.reason)]:[])};
const runRoot=path.dirname(path.resolve(manifest)),legacyFile=path.join(runRoot,'native-adapter-qualification.json');
await writeFile(legacyFile,JSON.stringify(result,null,2)+'\n');
const root=fileURLToPath(new URL('../',import.meta.url));
await runOptionalQualificationV1(async()=>{
 const [head,dirty]=await Promise.all([runSubprocess('git',['--no-optional-locks','-C',root,'rev-parse','HEAD'],{maxOutputBytes:64*1024}),runSubprocess('git',['--no-optional-locks','-C',root,'status','--porcelain=v1'],{maxOutputBytes:256*1024})]);
 if([head,dirty].some(item=>item.code!==0||item.signal||item.truncated))throw Error('OWNED_QUALIFICATION_SOURCE_UNKNOWN');
 const source={head:head.stdout.trim(),dirty:Boolean(dirty.stdout.trim()),files:['scripts/qualify-owned-windows-host.ts','src/scenarios/windows-owned-host-qualification.ts','src/desktop-office/owned-windows-host.ts','src/desktop-office/windows-native-host-ui.ts']};
 for(const host of hosts){
 const hostReceipts=receipts.filter(receipt=>receipt.host===host),expected=selected.filter(item=>item.host===host).length,passed=hostReceipts.filter(receipt=>receipt.status==='PASS').length;
 const status=passed===expected?'PASS':'FAIL';
 await emitOwnedWindowsQualificationV1({root,runRoot,outputName:`native-adapter-qualification-${host}-v1.json`,legacyFile,legacy:{status,expected,passed,failed:expected-passed,skipped:0,cleanup:{status:status==='PASS'?'PASS':'FAIL'},receipts:hostReceipts},source,host:host as ShutdownCase['host']});
 }
});
console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='PASS'?0:1;
