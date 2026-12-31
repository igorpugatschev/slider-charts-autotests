import { macGui } from "../src/macos/gui-resource.js";
import {prepareWindowsCandidateSources} from '../src/r7/macos/windows-candidate-bundle.js';
import { recoverOwnedCandidateHang, type HangRecoveryResult } from "../src/r7/macos/candidate-hang-recovery.js";
import { readMacCandidateRun, readCandidateLocalJson } from "../src/r7/macos/candidate-run-reader.js";
import { planMacCandidateResume, macResumeTitleGrep } from "../src/r7/macos/candidate-resume-plan.js";
import { transformWindowsCandidate } from "../src/r7/macos/windows-candidate-source.js";
import { MAC_CANDIDATE_CONFIGURATIONS } from "../src/r7/macos/windows-candidate-configurations.js";
import { classifyMacCandidateResults, validateMacCandidateCli, planMacCandidateIsolatedSpecs, macCandidateExactSpecSelector, parseMacCandidateProcessPids, hasMacCandidateIsolationError } from "../src/r7/macos/windows-candidate-results.js";
import { macR7Executable } from "../src/r7/macos/r7-application.js";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {sharedEntry} from '../src/config/shared-runner.js';
import {candidateHangRecoveryEligible} from '../src/macos/candidate-recovery.js';
import {assertCandidate} from '../src/config/scenario-scope.js';
const dispatch=await sharedEntry('macos');
const target=dispatch?.candidate;
const root = fileURLToPath(new URL("../",import.meta.url));
const parent=path.join(root,"artifacts/r7-macos");
const selected=target?[target.file,'--grep',macResumeTitleGrep(`${target.file}:1:${target.title}`)]:process.argv.slice(2);
if(dispatch?.collectOnly) selected.push('--list');
const candidateEnv = { ...process.env };
// Вложенные collection/run не владеют JSON-отчётом вызывающего прогона.
for(const key of ["PLAYWRIGHT_JSON_OUTPUT_NAME","PLAYWRIGHT_JSON_OUTPUT_DIR","PLAYWRIGHT_JSON_OUTPUT_FILE"])delete candidateEnv[key];
// Opt-in: recovery очищает только доказанно свой hung process; failed case остаётся failed.
const recoverOwnedHangs=selected.includes("--recover-owned-hangs");
if(recoverOwnedHangs) selected.splice(selected.indexOf("--recover-owned-hangs"),1);
const resumeIndex=selected.indexOf("--resume-from");
const resumeFrom=resumeIndex<0?undefined:selected[resumeIndex+1];
if(resumeIndex>=0) {
  if(!resumeFrom||resumeFrom.startsWith("-"))throw new Error("MAC_RESUME_FOLDER_REQUIRED");
  selected.splice(resumeIndex,2);
  if(selected.some(arg=>arg!=="--list"))throw new Error("MAC_RESUME_CANNOT_COMBINE_SELECTORS");
}
const profileIndex=selected.indexOf("--configuration");
const isolateSpecs=selected.includes("--isolate-specs");
if(isolateSpecs&&profileIndex>=0) throw new Error("MAC_CONFIGURATION_ISOLATION_NOT_SUPPORTED");
if(isolateSpecs) selected.splice(selected.indexOf("--isolate-specs"),1);
const profileName=profileIndex<0?undefined:selected[profileIndex+1];
const profile=MAC_CANDIDATE_CONFIGURATIONS.find(item=>item.id===profileName);
if(profileIndex>=0) {
  if(!profile) throw new Error("MAC_CONFIGURATION_UNKNOWN");
  selected.splice(profileIndex,2);
  for(const name of new Set(MAC_CANDIDATE_CONFIGURATIONS.flatMap(item=>Object.keys(item.env)))) delete candidateEnv[name];
  Object.assign(candidateEnv,profile.env);
}
validateMacCandidateCli(selected);
const mode=selected.includes("--list")?"collection":"execution";
const enabled=process.platform==="darwin" && process.env.SLIDER_R7_MAC_ENABLED==="true";
await mkdir(parent,{recursive:true});
const output=await mkdtemp(path.join(parent,"windows-candidate-specs-"));
const casesRoot=path.join(output,"cases");
candidateEnv.SLIDER_MAC_CASES_ROOT=casesRoot;
const adapter=path.join(root,"src/r7/macos/windows-candidate-application.ts");
const fixtures=path.join(output,"r7-fixtures.ts");
await writeFile(fixtures,transformWindowsCandidate(await readFile(path.join(root,"src/fixtures/r7-fixtures.ts"),"utf8"),path.join(root,"src/fixtures/r7-fixtures.ts"),adapter,fixtures));
const files=(await readdir(path.join(root,"tests/r7-desktop"))).filter(f=>f.endsWith(".spec.ts")).sort();
const isolatedPlan=isolateSpecs?planMacCandidateIsolatedSpecs(selected,files):undefined;
const commonSelected=isolatedPlan?.commonArgs??selected;
const manifest: unknown[] = [];
for(const file of files) {
  const legacyOriginal=path.join(root,"tests/r7-desktop",file);
  const bundle=await prepareWindowsCandidateSources({root,legacyOriginal,output,adapter,fixtures});
  await Promise.all(bundle.modules.map(async item=>{await mkdir(path.dirname(item.generated),{recursive:true});await writeFile(item.generated,item.text);}));
  manifest.push({file,original:bundle.modules[0]!.original,legacyOriginal,sourceFiles:bundle.modules.map(item=>item.original),sourceSha256:bundle.sourceSha256,generatedSha256:bundle.generatedSha256,windowsExpectedFailures:bundle.windowsExpectedFailures});
}
await writeFile(path.join(output,"transform-manifest.json"),JSON.stringify({scope:"Windows candidates; assertions preserved; test.fail becomes annotation",configuration:profile??null,files:manifest},null,2));
const config=path.join(output,"playwright.config.ts");
async function configure(group:number) {
  await writeFile(config,`import { defineConfig } from ${JSON.stringify(path.join(root,"node_modules/@playwright/test/index.mjs"))};
export default defineConfig({testDir:${JSON.stringify(output)},testMatch:/.*\\.spec\\.ts/,testIgnore:["**/parts/**"],fullyParallel:false,workers:1,retries:0,
${isolateSpecs?"maxFailures:1,":""}
outputDir:${JSON.stringify(path.join(output,`results-${group}`))},reporter:[["line"],["json",{outputFile:${JSON.stringify(path.join(output,`group-${group}.json`))}}]]});`);
}
await configure(0);
const execute=promisify(execFile);
async function processGuard() {
  try {
    const snapshot=await execute("/bin/ps",["-ww","-axo","pid=,comm="],{maxBuffer:8*1024*1024});
    const pids=parseMacCandidateProcessPids(snapshot.stdout,macR7Executable);
    return {status:pids.length?"blocked":"clear",pids,executable:macR7Executable,checkedAt:new Date().toISOString()};
  } catch {
    return {status:"unavailable",pids:[] as number[],executable:macR7Executable,checkedAt:new Date().toISOString()};
  }
}
async function collection(configPath:string, project?:string, selectors:readonly string[]=[]) {
  const args=[path.join(root,"node_modules/@playwright/test/cli.js"),"test","--config",configPath,...selectors,"--list","--reporter=json"];
  if(project) args.push(`--project=${project}`);
  const result=await execute(process.execPath,args,{cwd:root,env:candidateEnv,maxBuffer:32*1024*1024});
  const report=JSON.parse(result.stdout);
  if(report.errors?.length) throw new Error("MAC_CANDIDATE_COLLECTION_ERRORS");
  const keys:string[]=[];
  const visit=(suite: {suites?:unknown[];specs?:Array<{file:string;line:number;title:string;tests:unknown[]}>}, offset:number) => {
    for(const spec of suite.specs??[]) for(const item of spec.tests) {
      void item;
      keys.push(`${path.basename(spec.file)}:${spec.line-offset}:${spec.title}`);
    }
    for(const nested of suite.suites??[]) visit(nested as typeof suite,offset);
  };
  visit(report,project?0:1);
  return keys.sort();
}
const original=await collection(path.join(root,"playwright.config.ts"),"r7-desktop");
const generated=await collection(config);
if(JSON.stringify(original)!==JSON.stringify(generated) || new Set(generated).size!==generated.length) {
  await writeFile(path.join(output,"collection-mismatch.json"),JSON.stringify({original,generated},null,2));
  throw new Error(`MAC_CANDIDATE_DENOMINATOR_MISMATCH: ${original.length}/${generated.length}; ${output}`);
}
await writeFile(path.join(output,"collection-parity.json"),JSON.stringify({originalCases:original.length,generatedCases:generated.length,mappedKeys:generated,cliSubset:selected},null,2));
console.log(`Collection parity: ${original.length}/${generated.length}; assertions preserved, Windows xfail disabled.`);
const previous=resumeFrom?await readMacCandidateRun(resumeFrom):undefined;
const previousSources=resumeFrom?(await readCandidateLocalJson(path.join(path.resolve(resumeFrom),"transform-manifest.json"))).value as {files: Array<{file:string;sourceSha256:string}>}:undefined;
const resumePlan=previous?planMacCandidateResume({previousBasis:previous.basis,audit:previous.audit,currentMappedKeys:generated,
 previousSourceHashes:previousSources!.files,currentSourceHashes:manifest as Array<{file:string;sourceSha256:string}>}):undefined;
if(resumePlan)await writeFile(path.join(output,"resume-plan.json"),JSON.stringify({resumeFrom:path.resolve(resumeFrom!),cases:resumePlan},null,2));
const groups=resumePlan?.map(item=>[`${item.file}:${item.line}`])??isolatedPlan?.groups??profile?.specGroups.map(group=>group.map(file=>path.basename(file)))??[[]];
const outcomes: unknown[]=[];
let failed=false;
let stoppedReason:string|undefined;
async function saveRunManifest() {
  await writeFile(path.join(output,"run-manifest.json"),JSON.stringify({casesRoot,configuration:profile??null,isolateSpecs,recoverOwnedHangs,resumeFrom:resumeFrom?path.resolve(resumeFrom):null,groups:outcomes,stoppedReason,notRunGroups:stoppedReason?groups.slice(outcomes.length):[]},null,2));
}
for(const [index,group] of groups.entries()) {
  const selectors=[...(resumePlan?[...group,"--grep",macResumeTitleGrep(resumePlan[index]!.caseID)]:isolateSpecs?group.map(macCandidateExactSpecSelector):group),...commonSelected];
  const keys=await collection(config,undefined,selectors);
  if(target) assertCandidate(target,keys);
  const expected=resumePlan?[resumePlan[index]!.caseID]:commonSelected.length?await collection(path.join(root,"playwright.config.ts"),"r7-desktop",selectors):
    group.length?original.filter(key=>group.some(file=>key.startsWith(`${file}:`))):original;
  if(JSON.stringify(keys)!==JSON.stringify(expected)) throw new Error("MAC_CONFIGURATION_COLLECTION_MISMATCH");
  await configure(index);
  console.log(`Mac ${profileName??"default"} group${index+1}/${groups.length}: ${keys.length} cases; ${output}`);
  const before=mode==="execution"&&enabled?await processGuard():undefined;
  if(before&&before.status!=="clear") {
    failed=true; stoppedReason="BLOCKED_PROCESS_BEFORE_GROUP";
    const blocked={group:index,files:group,mode,cases:keys.length,mappedKeys:keys,classification:{outcome:"BLOCKED_PROCESS",reason:stoppedReason},before,report:null};
    outcomes.push(blocked);
    await writeFile(path.join(output,`group-${index}.receipt.json`),JSON.stringify(blocked,null,2));
    await saveRunManifest();
    break;
  }
  const groupStartedAt=Date.now();
  const code=mode==="execution"&&!enabled?1:await new Promise<number>(resolve=>{
    const child=spawn(process.execPath,[path.join(root,"node_modules/@playwright/test/cli.js"),"test","--config",config,...selectors],{cwd:root,stdio:"inherit",env:candidateEnv});
    child.on("error",()=>resolve(1));
    child.on("exit",code=>resolve(code??1));
  });
  const reportPath=path.join(output,`group-${index}.json`);
  let report:unknown;
  let reportReadError:string|undefined;
  if(mode==="execution"&&enabled) {
    try { report=JSON.parse(await readFile(reportPath,"utf8")); }
    catch { reportReadError="Runtime JSON отсутствует или не разбирается"; }
  }
  const classification=classifyMacCandidateResults({mode,enabled,expectedCases:keys.length,exitCode:code,report});
  let after=mode==="execution"&&enabled?await processGuard():undefined;
  const isolationError=hasMacCandidateIsolationError(report);
  let recovery:HangRecoveryResult|undefined;
  const afterBeforeRecovery=after;
  if(candidateHangRecoveryEligible({flag:recoverOwnedHangs,mode,enabled,after,isolationError,report})) {
    try {
      recovery=await macGui.operation("r7-hang-recovery", async()=>await recoverOwnedCandidateHang({pid:after!.pids[0]!,artifactRoot:casesRoot,
        groupStartedAt,now:Date.now(),executable:macR7Executable}));
    } catch { recovery={recovered:false,reason:"MAC_GUI_RESOURCE_UNAVAILABLE"}; }
    if(recovery.recovered)after=await processGuard();
  }
  if(after&&after.status!=="clear") {
    classification.outcome="BLOCKED_PROCESS";
    classification.reason=recovery?"Recovery не подтвердил clear process guard; продолжение остановлено":"После группы остался Р-7 либо process guard недоступен; процесс не завершался принудительно";
    stoppedReason="BLOCKED_PROCESS_AFTER_GROUP";
  } else if(isolationError) {
    classification.outcome="BLOCKED_PROCESS";
    classification.reason="Actual report содержит R7/CDP owner isolation error";
    stoppedReason="BLOCKED_PROCESS_REPORT";
  }
  failed ||= code!==0 || (mode==="execution"&&classification.outcome!=="PASS");
  const outcome={group:index,files:group,mode,groupStartedAt,recovery,afterBeforeRecovery,cases:keys.length,mappedKeys:keys,exitCode:code,classification,report:mode==="execution"&&report?reportPath:null,reportReadError,before,after,isolationError};
  outcomes.push(outcome);
  await writeFile(path.join(output,`group-${index}.receipt.json`),JSON.stringify(outcome,null,2));
  console.log(`Mac group${index+1}: ${classification.outcome}; actual=${JSON.stringify(classification.counts)}`);
  await saveRunManifest();
  if(stoppedReason) break;
}
if(!profile && !isolateSpecs && !resumePlan && mode==="execution" && enabled) {
  const reportPath=path.join(output,"group-0.json");
  try { JSON.parse(await readFile(reportPath,"utf8")); await copyFile(reportPath,path.join(output,"windows-candidates-results.json")); }
  catch { failed=true; }
}
process.exitCode=failed?1:0;


/** Recovery eligibility не выводится из exitCode либо classifier с потерянными counts. */
export {candidateHangRecoveryEligible};
