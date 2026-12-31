import { appendFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {checkInputs} from './regression-inputs.js';
import {coverageGaps,expectedProfiles} from './regression-coverage.js';
import { runSubprocess, type SubprocessOptions, type SubprocessResult } from './async-subprocess.js';

export type JobStatus = 'PASS' | 'FAIL' | 'INCOMPLETE' | 'NOT_RUN' | 'RUN_ERROR';
export interface RegressionJob {
  id: string; command: string; args: string[]; dependsOn: string[]; resources: string[];
  report: string; reportKind: 'playwright' | 'architecture' | 'receipt'; native: boolean;
  env?: Record<string, string>;
}
export interface RegressionPlan { version: 1; concurrency: number; jobs: RegressionJob[]; }
export interface JobResult { id: string; status: JobStatus; code: number | null; root: string; durationMs: number; error?: string; cleanupFailed?: boolean; waitMs?:number; waitReason?:string; }
export type PlanSpawn = (command: string, args: readonly string[], options: SubprocessOptions) => Promise<SubprocessResult>;
export type PlanEvent = { type: 'job-start' | 'output' | 'job-end'; id: string; at: string; text?: string; stream?: 'stdout' | 'stderr'; status?: JobStatus; };
type RecordValue = Record<string, unknown>;
type ReportVerdict = { status: JobStatus; cleanupFailed: boolean };
interface PlanOptions { root: string; plan: RegressionPlan; artifactRoot?: string; env?: NodeJS.ProcessEnv; onProgress?: (event: PlanEvent) => void | Promise<void>; }

function object(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('PLAN_OBJECT_REQUIRED');
  return value as RecordValue;
}
function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string' && item.trim().length > 0);
}
function only(value: RecordValue, keys: string[]): void {
  for (const key of Object.keys(value)) if (!keys.includes(key)) throw Error(`PLAN_UNKNOWN_FIELD:${key}`);
}
function validateHeader(plan: RecordValue): void {
  only(plan, ['version', 'concurrency', 'jobs']);
  if (plan.version !== 1 || !Number.isSafeInteger(plan.concurrency) || Number(plan.concurrency) < 1 || Number(plan.concurrency) > 8 || !Array.isArray(plan.jobs) || !plan.jobs.length) throw Error('PLAN_INVALID_HEADER');
}
function validateJobId(job: RecordValue, ids: Set<string>): void {
  if (typeof job.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(job.id) || ids.has(job.id)) throw Error('PLAN_INVALID_ID');
  ids.add(job.id);
}
function validateJobValues(job: RecordValue): void {
  if (typeof job.command !== 'string' || !job.command.trim() || !strings(job.args) || !strings(job.dependsOn) || !strings(job.resources) || typeof job.native !== 'boolean') throw Error('PLAN_INVALID_JOB');
  if (new Set(job.resources).size !== job.resources.length || new Set(job.dependsOn).size !== job.dependsOn.length || job.native && !job.resources.length) throw Error('PLAN_RESOURCE_REQUIRED');
  if (job.resources.some(key => key !== key.trim())) throw Error('PLAN_RESOURCE_WHITESPACE');
}
function validateReportPath(job: RecordValue): void {
  if (!['playwright', 'architecture', 'receipt'].includes(String(job.reportKind)) || typeof job.report !== 'string' || !job.report || path.isAbsolute(job.report) || /^[a-z]:/i.test(job.report) || job.report.replaceAll('\\', '/').split('/').includes('..')) throw Error('PLAN_INVALID_REPORT');
}
function validateJob(raw: unknown, ids: Set<string>): void {
  const job = object(raw);
  only(job, ['id', 'command', 'args', 'dependsOn', 'resources', 'report', 'reportKind', 'native', 'env']);
  validateJobId(job, ids);
  validateJobValues(job);
  validateReportPath(job);
  if (job.env !== undefined && !Object.values(object(job.env)).every(item => typeof item === 'string')) throw Error('PLAN_INVALID_ENV');
}
function visitDependency(id: string, jobs: RegressionJob[], visiting: Set<string>, done: Set<string>): void {
  if (done.has(id)) return;
  if (visiting.has(id)) throw Error('PLAN_CYCLE');
  visiting.add(id);
  const job = jobs.find(item => item.id === id);
  if (!job) throw Error(`PLAN_UNKNOWN_DEPENDENCY:${id}`);
  for (const dependency of job.dependsOn) visitDependency(dependency, jobs, visiting, done);
  visiting.delete(id);
  done.add(id);
}
export function parseRegressionPlan(value: unknown): RegressionPlan {
  const plan = object(value);
  validateHeader(plan);
  const ids = new Set<string>();
  for (const raw of plan.jobs as unknown[]) validateJob(raw, ids);
  const jobs = plan.jobs as RegressionJob[], visiting = new Set<string>(), done = new Set<string>();
  for (const id of ids) visitDependency(id, jobs, visiting, done);
  return plan as unknown as RegressionPlan;
}

function count(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw Error('REPORT_INVALID_COUNT');
  return Number(value);
}
function architectureReportStatus(data: RecordValue): ReportVerdict {
  if (data.status !== 'PASS' || count(data.selected) === 0) return { status: data.status === 'COLLECT_ONLY' ? 'INCOMPLETE' : 'FAIL', cleanupFailed: false };
  if (data.exitCode !== 0) throw Error('REPORT_EXIT_MISMATCH');
  if (!Array.isArray(data.ids) || data.ids.length !== data.selected || new Set(data.ids).size !== data.ids.length) throw Error('REPORT_IDS_MISSING');
  return { status: 'PASS', cleanupFailed: false };
}
function validatePassedTest(raw: unknown): void {
  const test = object(raw);
  if (test.expectedStatus !== 'passed' || test.status !== 'expected' || !Array.isArray(test.results) || !test.results.length || test.results.some(result => object(result).status !== 'passed')) throw Error('REPORT_NON_PASS_TEST');
}
function countSpecTests(raw: unknown, ids: Set<string>): number {
  const spec = object(raw);
  if (typeof spec.id !== 'string' || ids.has(spec.id) || !Array.isArray(spec.tests) || !spec.tests.length) throw Error('REPORT_INVALID_SPEC');
  ids.add(spec.id);
  for (const test of spec.tests) validatePassedTest(test);
  return spec.tests.length;
}
function countSuiteTests(raw: unknown, ids: Set<string>): number {
  const suite = object(raw);
  let executed = 0;
  for (const spec of (suite.specs ?? []) as unknown[]) executed += countSpecTests(spec, ids);
  for (const child of (suite.suites ?? []) as unknown[]) executed += countSuiteTests(child, ids);
  return executed;
}
function validatePlaywrightResults(data: RecordValue, passed: number): void {
  if (!Array.isArray(data.suites) || !data.suites.length) throw Error('REPORT_SUITES_MISSING');
  let executed = 0;
  const ids = new Set<string>();
  for (const suite of data.suites) executed += countSuiteTests(suite, ids);
  if (executed !== passed) throw Error('REPORT_TEST_COUNT_MISMATCH');
}
function reportCounts(data: RecordValue, kind: RegressionJob['reportKind']) {
  const stats = kind === 'playwright' ? object(data.stats) : data;
  return {
    passed: count(kind === 'playwright' ? stats.expected : stats.passed),
    failed: count(kind === 'playwright' ? stats.unexpected : stats.failed),
    skipped: count(stats.skipped), flaky: kind === 'playwright' ? count(stats.flaky) : 0
  };
}
function hasReportFailure(data: RecordValue, kind: RegressionJob['reportKind'], failed: number, flaky: number): boolean {
  return Boolean(failed || flaky || kind === 'playwright' && (!Array.isArray(data.errors) || data.errors.length) || kind === 'receipt' && data.status !== 'PASS');
}
export function regressionReportStatus(value: unknown, job: Pick<RegressionJob, 'reportKind' | 'native'>): ReportVerdict {
  const data = object(value);
  const cleanupFailed = (job.native || data.cleanup !== undefined) && object(data.cleanup ?? {}).status !== 'PASS';
  if (cleanupFailed) return { status: 'FAIL', cleanupFailed: true };
  if (job.reportKind === 'architecture') return architectureReportStatus(data);
  const { passed, failed, skipped, flaky } = reportCounts(data, job.reportKind);
  if (hasReportFailure(data, job.reportKind, failed, flaky)) return { status: 'FAIL', cleanupFailed: false };
  if (skipped || passed === 0) return { status: 'INCOMPLETE', cleanupFailed: false };
  if (job.reportKind === 'playwright') validatePlaywrightResults(data, passed);
  if (job.reportKind === 'receipt' && count(data.expected) !== passed) throw Error('REPORT_EXPECTED_MISMATCH');
  return { status: 'PASS', cleanupFailed: false };
}

function createProgressWriter(progressFile: string, observer: PlanOptions['onProgress']) {
  let writes = Promise.resolve();
  const errors: string[] = [];
  const emit = (event: PlanEvent): void => {
    writes = writes.then(async () => {
      await appendFile(progressFile, JSON.stringify(event) + '\n');
      await observer?.(event);
    }).catch(error => { errors.push(String(error)); });
  };
  return { emit, errors, flush: async () => await writes };
}
interface RunContext {
  matrices:Map<string,Set<string>>;
  waiting:Map<string,{since:number;reason:string}>;
  root: string; runRoot: string; env: NodeJS.ProcessEnv | undefined; spawn: PlanSpawn;
  emit: (event: PlanEvent) => void;
  results: Map<string, JobResult>; running: Map<string, Promise<void>>; busy: Set<string>; quarantine: Set<string>;
}
function finishJob(context: RunContext, result: JobResult): void {
  context.results.set(result.id, result);
  context.emit({ type: 'job-end', id: result.id, status: result.status, at: new Date().toISOString() });
}
function jobEnvironment(job: RegressionJob, jobRoot: string, report: string, base: NodeJS.ProcessEnv | undefined): NodeJS.ProcessEnv {
  const expand = (text: string) => text.replaceAll('{runRoot}', jobRoot);
  const env: NodeJS.ProcessEnv = { ...(base ?? process.env), ...Object.fromEntries(Object.entries(job.env ?? {}).map(([key, value]) => [key, expand(value)])), CHARTS_RUN_ROOT: jobRoot, CHARTS_JOB_REPORT: report, PLAYWRIGHT_JSON_OUTPUT_NAME: report };
  delete env.PLAYWRIGHT_JSON_OUTPUT_DIR;
  delete env.PLAYWRIGHT_JSON_OUTPUT_FILE;
  return env;
}
async function readJobReport(report: string, jobRoot: string, job: RegressionJob, expected?:Set<string>): Promise<ReportVerdict & {error?:string}> {
  const actual = await realpath(report), relative = path.relative(await realpath(jobRoot), actual);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw Error('REPORT_OUTSIDE_JOB');
  const data=JSON.parse(await readFile(report, 'utf8'));
  const verdict=regressionReportStatus(data,job);
  if(!expected||verdict.status!=='PASS')return verdict;
  const gaps=coverageGaps(expected,data.coverage);
  return gaps.length?{...verdict,status:'INCOMPLETE',error:gaps.join('\n')}:verdict;
}
function childFailed(child: SubprocessResult): boolean {
  return Boolean(child.code !== 0 || child.signal || child.aborted || child.timedOut || child.truncated);
}
async function executeJob(job: RegressionJob, context: RunContext): Promise<void> {
  const clock = performance.now(), jobRoot = path.join(context.runRoot, job.id);
  const result: JobResult = { id: job.id, status: 'RUN_ERROR', code: null, root: jobRoot, durationMs: 0 };
  const wait=context.waiting.get(job.id);
  if(wait)Object.assign(result,{waitMs:clock-wait.since,waitReason:wait.reason});
  try {
    await mkdir(jobRoot, { recursive: true });
    const report = path.join(jobRoot, job.report);
    await mkdir(path.dirname(report), { recursive: true });
    context.emit({ type: 'job-start', id: job.id, at: new Date().toISOString() });
    const child = await context.spawn(job.command === '$node' ? process.execPath : job.command, job.args.map(text => text.replaceAll('{runRoot}', jobRoot)), {
      cwd: context.root, env: jobEnvironment(job, jobRoot, report, context.env), maxOutputBytes: 8 * 1024 * 1024,
      onOutput: output => context.emit({ type: 'output', id: job.id, at: new Date().toISOString(), ...output })
    });
    result.code = child.code;
    await writeFile(path.join(jobRoot, 'process.log'), child.log, { flag: 'wx' });
    Object.assign(result, await readJobReport(report, jobRoot, job,context.matrices.get(job.id)));
    if (childFailed(child)) result.status = 'FAIL';
  } catch (error) {
    result.status = 'RUN_ERROR';
    result.error = String(error);
    if (job.native) result.cleanupFailed = true;
  } finally {
    result.durationMs = performance.now() - clock;
    if (result.cleanupFailed) for (const key of job.resources) context.quarantine.add(key);
    for (const key of job.resources) context.busy.delete(key);
    finishJob(context, result);
  }
}
function jobReadiness(job: RegressionJob, context: RunContext, concurrency: number): 'blocked' | 'waiting' | 'ready' {
  const dependencies = job.dependsOn.map(id => context.results.get(id));
  if (job.resources.some(key => context.quarantine.has(key)) || dependencies.some(dependency => dependency && dependency.status !== 'PASS')) return 'blocked';
  if (dependencies.some(dependency => !dependency) || context.running.size >= concurrency || job.resources.some(key => context.busy.has(key))) return 'waiting';
  return 'ready';
}
function scheduleJobs(plan: RegressionPlan, context: RunContext): void {
  for (const job of plan.jobs) {
    if (context.results.has(job.id) || context.running.has(job.id)) continue;
    const readiness = jobReadiness(job, context, plan.concurrency);
    if (readiness === 'blocked') {
      finishJob(context, { id: job.id, status: 'NOT_RUN', code: null, root: path.join(context.runRoot, job.id), durationMs: 0, error: 'DEPENDENCY_OR_RESOURCE_UNAVAILABLE' });
      continue;
    }
    if (readiness === 'waiting') {
      recordWait(job,context);
      continue;
    }
    for (const key of job.resources) context.busy.add(key);
    const task = executeJob(job, context).finally(() => { context.running.delete(job.id); });
    context.running.set(job.id, task);
  }
}
function recordWait(job:RegressionJob,context:RunContext) {
  if(context.waiting.has(job.id)||job.dependsOn.some(id=>!context.results.has(id)))return;
  const reason=job.resources.filter(key=>context.busy.has(key)).join(',')||'concurrency';
  context.waiting.set(job.id,{since:performance.now(),reason});
}

async function prepareJob(job:RegressionJob,context:RunContext) {
  const root=path.join(context.runRoot,job.id);
  try {
    const matrix=job.env?.CHARTS_MATRIX;
    if(matrix!==undefined)context.matrices.set(job.id,await expectedProfiles(path.resolve(context.root,matrix)));
    if(job.env?.CHARTS_INPUTS===undefined)return;
    const issues=await checkInputs(job,context.root,jobEnvironment(job,root,path.join(root,job.report),context.env));
    if(issues.length)throw Error(issues.join('\n'));
  } catch(error) {
    finishJob(context,{id:job.id,status:'NOT_RUN',root,code:null,durationMs:0,error:String(error)});
  }
}

function planExitCode(results: JobResult[], progressErrors: string[]): number {
  if (progressErrors.length || results.some(result => ['FAIL', 'RUN_ERROR'].includes(result.status))) return 1;
  return results.some(result => result.status !== 'PASS') ? 2 : 0;
}
/** Готовые независимые jobs исполняются параллельно; outer ресурсы не заменяют host/license leases. */
export async function runRegressionPlan(options: PlanOptions, spawn: PlanSpawn = runSubprocess) {
  const plan = parseRegressionPlan(options.plan), started = performance.now(), root = path.resolve(options.root);
  const runRoot = path.join(path.resolve(options.artifactRoot ?? path.join(root, 'artifacts/regression-plan')), randomUUID());
  await mkdir(runRoot, { recursive: true });
  const progressFile = path.join(runRoot, 'progress.ndjson');
  await writeFile(progressFile, '', { flag: 'wx' });
  const progress = createProgressWriter(progressFile, options.onProgress);
  const context: RunContext = { root, runRoot, env: options.env, spawn, emit: progress.emit, results: new Map(), running: new Map(), busy: new Set(), quarantine: new Set(), matrices:new Map(),waiting:new Map() };
  await Promise.all(plan.jobs.map(job=>prepareJob(job,context)));
  while (context.results.size < plan.jobs.length) {
    scheduleJobs(plan, context);
    if (context.running.size) await Promise.race(context.running.values());
    else if (context.results.size < plan.jobs.length) throw Error('PLAN_NO_PROGRESS');
  }
  await Promise.allSettled(context.running.values());
  await progress.flush();
  const ordered = plan.jobs.map(job => context.results.get(job.id)!);
  const exitCode = planExitCode(ordered, progress.errors);
  const summary = { runRoot, progressFile, results: ordered, progressErrors: progress.errors, exitCode, status: exitCode === 0 ? 'PASS' : exitCode === 2 ? 'INCOMPLETE' : 'FAIL', platform: process.platform, node: process.version, durationMs: performance.now() - started };
  await writeFile(path.join(runRoot, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  return summary;
}
