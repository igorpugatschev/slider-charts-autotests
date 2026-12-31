import {mkdir,readFile,readlink,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {createBlankPresentation} from '../../src/presentation/blank-presentation.js';
import {CdpClient} from '../../src/r7/cdp/cdp-client.js';
import {resolveLinuxR7Config,resolveLinuxRunOptions} from '../../src/r7/linux/linux-host.js';
import {LocalLinuxHost} from '../../src/r7/linux/local-host.js';
import {LinuxProcessBackend} from '../../src/r7/linux/process-backend.js';
import {LinuxTargetDiscovery} from '../../src/r7/linux/target-discovery.js';
import {withLinuxRunSessions} from '../../src/r7/linux/owned-session.js';
import {buildDisplayProbeCommand,isDisplayReady} from '../../src/r7/linux/display.js';
import {startOwnedQualificationDisplay,cleanupQualificationDisplay,type DisplayProcess} from '../qualify-r7-linux-host.js';

const root=fileURLToPath(new URL('../../',import.meta.url));
const run=resolveLinuxRunOptions(process.env,root),config=resolveLinuxR7Config({env:process.env});
const local=new LocalLinuxHost();
// Read-only shell probes имеют deadline; собственный host launcher не отменяется timeout.
const host={exec:(command:string,options?:{timeoutMs?:number})=>local.exec(command,{timeoutMs:command.startsWith('DISPLAY=')?options?.timeoutMs:Math.min(options?.timeoutMs??5000,5000)}),copyTo:(from:string,to:string)=>local.copyTo(from,to),copyFrom:(from:string,to:string)=>local.copyFrom(from,to)};
const backend=new LinuxProcessBackend(host,config),discovery=new LinuxTargetDiscovery(host,config);
const observations:Record<string,unknown>={nativeDiagnosticOnly:true,privateBusQualified:false,noticeAction:'NOT_RUN',publicSuccess:'NOT_RUN',publicBodyError:'NOT_RUN'};

async function awaitDisplay(display:DisplayProcess):Promise<void>{
 const deadline=Date.now()+5000;
 while(Date.now()<deadline){
  if(!display.identity||await backend.identityForPid(display.pid)!==display.identity)throw Error('DIAGNOSTIC_XVFB_NOT_RUNNING');
  const result=await host.exec(buildDisplayProbeCommand(config.display));if(isDisplayReady(result.stdout))return;
  await delay(100);
 }
 throw Error('DIAGNOSTIC_DISPLAY_NOT_READY');
}
async function captureOwnLog(pid:number,output:string):Promise<void>{
 const log=await readlink(`/proc/${pid}/fd/1`);
 if(!/^\/tmp\/r7-linux-\d+\.log$/.test(log))throw Error('DIAGNOSTIC_LOG_SCOPE_UNKNOWN');
 const metadata=await stat(log);if(metadata.uid!==process.getuid?.()||metadata.size>256*1024)throw Error('DIAGNOSTIC_LOG_OWNERSHIP_OR_SIZE_UNKNOWN');
 await writeFile(path.join(output,'owned-r7.log'),await readFile(log));
}
function isExpectedBodyError(mode:'success'|'body-error',reached:boolean,error:unknown,expected:Error):boolean{
 return mode==='body-error'&&reached&&error===expected;
}
async function assertOwnDocument(cdp:CdpClient,document:string):Promise<void>{
 const result=await cdp.evaluate<{title:string|null;doctype:string|null}>("(()=>{const url=new URL(location.href);return {title:url.searchParams.get('title'),doctype:url.searchParams.get('doctype')};})()");
 if(result.title!==path.basename(document)||result.doctype!=='presentation')throw Error('DIAGNOSTIC_FOREIGN_DOCUMENT');
}
async function editor(output:string,mode:'success'|'body-error'){
 const caseRoot=path.join(output,mode);await mkdir(caseRoot,{recursive:true});
 const document=path.join(caseRoot,'own-'+mode+'.pptx');await createBlankPresentation(document);
 const expected=Error('EXPECTED_OWNED_HOST_CDP_BODY_ERROR');let reached=false,expectedErrorObserved=false,bodyFailure:unknown;
 const processProof:Record<string,unknown>={};
 try{await withLinuxRunSessions({backend,artifactRoot:run.artifactRoot,executable:config.executable,debugPort:run.debugPort,
  onCleanupFailure:()=>{observations.sessionCleanupFailure=true;},
  owner:port=>discovery.owner(port),
  onOwnedProcess:async current=>{
   processProof.pid=current.pid;processProof.identity=current.processIdentity;
   try{await captureOwnLog(current.pid,caseRoot);}catch(error){processProof.logCapture=String(error);}
  },
  connect:async()=>{
   const target=await discovery.waitForPresentation(run.debugPort,20_000,path.basename(document));
   return CdpClient.connect(target.webSocketDebuggerUrl!,5000);
  }
 },session=>session(document,async current=>{
  await current.assertOwned();
  await assertOwnDocument(current.cdp,document);
  reached=true;
  if(mode==='body-error')throw expected;
 }));}catch(error){if(isExpectedBodyError(mode,reached,error,expected))expectedErrorObserved=true;else bodyFailure=error;}
 const cleanupPassed=!observations.sessionCleanupFailure&&(await backend.runningR7Processes()).length===0&&!await discovery.owner(run.debugPort);
 const passed=!bodyFailure&&reached&&cleanupPassed&&(mode==='success'||expectedErrorObserved);
 return {mode,status:passed?'PASS':'NOT_RUN',reachedOwnCdp:reached,expectedErrorObserved,processProof,cleanup:{status:cleanupPassed?'PASS':'FAIL'},error:bodyFailure?String(bodyFailure):undefined};
}
async function execute(output:string,claim:(display:DisplayProcess)=>void,cases:unknown[]):Promise<void>{
 if((await backend.runningR7Processes()).length)throw Error('R7_PROCESS_CONFLICT');
 if(await discovery.owner(run.debugPort))throw Error('CDP_PORT_OCCUPIED');
 const display=await startOwnedQualificationDisplay(config.display,backend,claim);await awaitDisplay(display);
 for(const mode of ['success','body-error'] as const){const result=await editor(output,mode);cases.push(result);if(result.status!=='PASS')break;}
}
function assertNativePermission():void{
 if(process.argv.length!==3||process.argv[2]!=='--allow-native'||process.platform!=='linux'||process.getuid?.()===0)throw Error('Нужен Linux non-root и явный --allow-native');
}
async function cleanupDisplay(display:DisplayProcess|undefined,output:string,errors:string[]):Promise<void>{
 if(!display)return;
 try{await cleanupQualificationDisplay(display,backend);}catch(error){observations.displayCleanupFailure=true;errors.push(String(error));}
 await writeFile(path.join(output,'xvfb.log'),display.output());
}
async function main():Promise<void>{
 assertNativePermission();
 const output=path.join(run.workspace,'startup-diagnostic-'+randomUUID());await mkdir(output,{recursive:true});
 let display:DisplayProcess|undefined;const errors:string[]=[],cases:Array<Awaited<ReturnType<typeof editor>>>=[];
 try{await execute(output,value=>{display=value;},cases);}catch(error){errors.push(String(error));}
 finally{await cleanupDisplay(display,output,errors);}
 const remaining=await backend.runningR7Processes(),owner=await discovery.owner(run.debugPort);
 const cleanupPassed=!observations.sessionCleanupFailure&&!observations.displayCleanupFailure&&remaining.length===0&&!owner&&(!display||!await backend.identityForPid(display.pid));
 const passed=cases.filter(item=>item.status==='PASS').length;
 const result={scope:'OWNED_HOST_CDP_LIFECYCLE_ONLY; private DBus/notice/OSUI/fullpublicCLI отдельно NOT_RUN; не продуктовый verdict',status:passed===2&&cleanupPassed&&!errors.length?'PASS':'TEST_ENV_GAP',expected:2,passed,notRun:2-passed,fullPublicCases:{success:'NOT_RUN',bodyError:'NOT_RUN'},platform:process.platform,node:process.version,display:config.display,debugPort:run.debugPort,output,observations,cases,errors,cleanup:{status:cleanupPassed?'PASS':'FAIL',remaining,owner:owner??null}};
 await writeFile(path.join(output,'diagnostic.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='PASS'?0:cleanupPassed?2:1;
}
await main();
