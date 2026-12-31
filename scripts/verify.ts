import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative, resolve, sep } from 'node:path';
import { runSubprocess } from '../src/config/async-subprocess.js';
import { createBlankPresentation } from '../src/presentation/blank-presentation.js';

const caseId = 'SD-29150-03';
const replay = process.env.SLIDER_DIAGNOSTIC_SAVE_RECOVERY_ZIP;
const distro = process.env.SLIDER_VERIFY_REDOS_DISTRO ?? 'sd-redos8';
const user = process.env.SLIDER_VERIFY_REDOS_USER ?? 'slider';
const require = createRequire(import.meta.url);
const root = resolve('artifacts/verify');
await mkdir(root, { recursive: true });
const output = await mkdtemp(join(root, '29150-'));
const revision = (await runSubprocess('git', ['rev-parse', 'HEAD'])).stdout.trim();
const dirty = Boolean((await runSubprocess('git', ['status', '--porcelain'])).stdout.trim());

let archive = replay ? resolve(replay) : null;
let verdict = process.platform === 'darwin' && !replay ? 'NOT_RUN' : 'ERROR';
let nativeExitCode: number | null = null;
let runnerExitCode: number | null = null;
let report: string | null = null;

try {
  if (!replay && (process.platform === 'win32' || process.platform === 'linux')) {
    await createBlankPresentation(join(output, 'input.pptx'));
    const nativeArgs = [
      'timeout', '180', 'bash', 'scripts/linux/verify-29150-redos.sh',
      relative(process.cwd(), output).split(sep).join('/'),
    ];
    const native = process.platform === 'win32'
      ? await runSubprocess('wsl.exe', ['-d', distro, '-u', user, '--cd', process.cwd(), '--exec', ...nativeArgs])
      : await runSubprocess(nativeArgs[0]!, nativeArgs.slice(1));
    nativeExitCode = native.code;
    await writeFile(join(output, 'native.log'), native.log);
    if (native.code === 0) {
      archive = join(output, 'versions.zip');
    }
  }

  if (archive) {
    const run = await runSubprocess(process.execPath, [
      require.resolve('@playwright/test/cli'),
      'test', '--project=contract', '--retries=0', '--reporter=json',
      '--output', join(output, 'results'),
      'tests/contract/diagnostic-archive-save-recovery.spec.ts',
    ], { env: { ...process.env, SLIDER_DIAGNOSTIC_SAVE_RECOVERY_ZIP: archive } });
    runnerExitCode = run.code;
    report = join(output, 'playwright.json');
    await writeFile(report, run.stdout);
    if (run.stderr) process.stderr.write(run.stderr);

    const { stats, errors } = JSON.parse(run.stdout);
    if (!errors.length && !stats.skipped) {
      if (run.code === 0 && stats.expected === 1 && !stats.unexpected) verdict = 'PASS';
      if (run.code === 1 && stats.unexpected === 1 && !stats.expected) verdict = 'FAIL';
    }
  }
} catch (error) {
  await writeFile(join(output, 'verify-error.txt'), String(error) + '\n');
  process.stderr.write(String(error) + '\n');
}

const summary = {
  mode: 'observe',
  input: replay ? 'replay' : 'native',
  caseId,
  revision,
  dirty,
  host: replay ? null : 'Р-7 Презентации',
  distribution: !replay && process.platform === 'win32' ? distro : null,
  archive,
  verdict,
  nativeExitCode,
  runnerExitCode,
  report,
};
const result = JSON.stringify(summary, null, 2) + '\n';
await writeFile(join(output, 'summary.json'), result);
process.stdout.write(result);
