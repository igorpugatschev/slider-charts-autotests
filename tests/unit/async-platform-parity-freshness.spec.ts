import { expect, test } from '@playwright/test';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runSubprocess } from '../../src/config/async-subprocess.js';
import { changedContentGroups, manifestContentKey, parseParityReceipt, type ParityManifest } from '../../src/config/platform-parity.js';

/**
 * Регрессионный контроль проверки свежести манифеста (D5) и её изоляция (D8).
 *
 * Направление (a): на чистом дереве `--check` даёт FRESH и exit 0 — коммит
 * манифеста меняет HEAD, но не содержимое, поэтому ложный DRIFT недопустим.
 * Направление (b): изменение входного файла даёт DRIFT с именем затронутой
 * группы — «0 gaps» не заменяет проверку содержимого.
 *
 * Проверка идёт на **изолированной копии** входов: иначе параллельные
 * тесты, временно подменяющие каталоги (например, тест миграции раскладки),
 * дают ложный DRIFT. Копия дополнительно доказывает переносимость дайджеста:
 * ревизия копии совпадает с ревизией исходного checkout.
 */
const root = process.cwd();
const tsx = import.meta.resolve('tsx');
const inputDirectories = ['configs', 'scripts', 'src', 'tests', 'shared-tests', 'fixtures', 'data', 'framework-tests', 'product-tests'];
const inputFiles = ['package.json', 'tsconfig.json'];

interface AuditResult { status: string; changedGroups: string[]; code: number; revision: string; }

async function runAuditProcess(cwd: string): Promise<{ stdout: string; stderr: string; code: number }> {
  const result = await runSubprocess(
    process.execPath,
    ['--import', tsx, 'scripts/audit-platform-parity.ts', '--check'],
    { cwd }
  );
  return { stdout: result.stdout, stderr: result.stderr, code: result.code ?? -1 };
}

async function runAudit(cwd: string): Promise<AuditResult> {
  const result = await runAuditProcess(cwd);
  const report = JSON.parse(result.stdout.trim()) as { freshness: { status: string; changedGroups: string[] }; summary: { revision: string } };
  return {
    status: report.freshness.status,
    changedGroups: report.freshness.changedGroups ?? [],
    code: result.code ?? -1,
    revision: report.summary.revision
  };
}

/** Изолированная копия входов репозитория. */
async function withIsolatedInputs<T>(action: (copyRoot: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'parity-freshness-'));
  try {
    const copyRoot = path.join(directory, 'checkout');
    await mkdir(copyRoot, { recursive: true });
    for (const relative of inputDirectories) {
      const source = path.join(root, relative);
      await cp(source, path.join(copyRoot, relative), { recursive: true, force: true }).catch(() => undefined);
    }
    for (const relative of inputFiles) {
      await cp(path.join(root, relative), path.join(copyRoot, relative), { force: true }).catch(() => undefined);
    }
    await symlink(path.join(root, 'node_modules'), path.join(copyRoot, 'node_modules'), 'junction');
    return await action(copyRoot);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('направления (a) и (b): свежесть проверяется на изолированной копии входов', async () => {
  // Три полных аудита занимают около 4,6 мин в одиночку; default unit-набор
  // запускает их параллельно с другими тяжёлыми проверками digest.
  test.setTimeout(600_000);
  await withIsolatedInputs(async copyRoot => {
    const clean = await runAudit(copyRoot);
    expect(clean.status).toBe('FRESH');
    expect(clean.changedGroups).toEqual([]);
    expect(clean.code).toBe(0);
    const original = JSON.parse(await readFile(path.join(root, 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
    expect(clean.revision).toBe(original.revision);
    const probe = path.join(copyRoot, 'data/.parity-freshness-probe.json');
    await writeFile(probe, JSON.stringify({ probe: 'freshness-direction-b' }), 'utf8');
    try {
      const changed = await runAudit(copyRoot);
      expect(changed.status).toBe('DRIFT');
      expect(changed.changedGroups).toContain('shared');
      expect(changed.code).toBe(1);
    } finally {
      await rm(probe, { force: true });
    }
    const restored = await runAudit(copyRoot);
    expect(restored.status).toBe('FRESH');
    expect(restored.code).toBe(0);
  });
});

test('D19: audit не выдаёт FRESH без валидного обязательного reference', async () => {
  test.setTimeout(600_000);
  await withIsolatedInputs(async copyRoot => {
    const reference = path.join(copyRoot, 'configs/platform-parity-variant-reference-2026-10-30.json');
    const originalReference = JSON.parse(await readFile(reference, 'utf8')) as {
      revision: string; variants: number; scenarios: Record<string, Record<string, Record<string, string>>>;
    };
    await rm(reference, { force: true });
    const missing = await runAuditProcess(copyRoot);
    expect(missing.code).not.toBe(0);
    expect(missing.stderr).toContain('VARIANT_REFERENCE_MISSING');
    expect(missing.stdout).not.toContain('"status": "FRESH"');

    await writeFile(reference, '{ invalid json', 'utf8');
    const invalid = await runAuditProcess(copyRoot);
    expect(invalid.code).not.toBe(0);
    expect(invalid.stderr).toContain('VARIANT_REFERENCE_INVALID');
    expect(invalid.stdout).not.toContain('"status": "FRESH"');

    const scenarioId = 'reference-only:scenario';
    const referenceOnly = {
      ...originalReference,
      variants: originalReference.variants + 2,
      scenarios: {
        ...originalReference.scenarios,
        [scenarioId]: {
          'SLIDER_MODE=one': { SLIDER_MODE: 'one' },
          'SLIDER_MODE=two': { SLIDER_MODE: 'two' }
        }
      }
    };
    await writeFile(reference, `${JSON.stringify(referenceOnly, null, 2)}\n`, 'utf8');
    const missingScenario = await runAuditProcess(copyRoot);
    expect(missingScenario.code).not.toBe(0);
    const audit = JSON.parse(missingScenario.stdout) as {
      freshness: { status: string };
      reconciliation: { normalizedExpected: number; normalizedMissing: number; normalizedExtra: number };
    };
    expect(audit.freshness.status).toBe('REFERENCE_MISMATCH');
    expect(audit.reconciliation.normalizedMissing).toBe(2);
    const reconciliation = JSON.parse(await readFile(path.join(copyRoot, '.reports/platform-parity-reconciliation.json'), 'utf8')) as {
      scenarios: Array<{ scenarioId: string; removed: Array<{ id: string }> }>;
    };
    expect(reconciliation.scenarios.find(item => item.scenarioId === scenarioId)?.removed.map(item => item.id)).toEqual([
      'SLIDER_MODE=one', 'SLIDER_MODE=two'
    ]);
  });
});

test('D5: изменение базового коммита исходников не делает receipt устаревшим', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
  const receipt = {
    version: 2,
    frameworkSha: 'f'.repeat(40),
    manifestRevision: manifest.revision,
    cells: [{
      scenarioId: manifest.scenarios[0]!.scenarioId,
      variantId: manifest.scenarios[0]!.variants[0]!.id,
      profileId: 'linux-debian12-r7-presentations',
      criterion: manifest.scenarios[0]!.criteria[0]!,
      payload: { packageId: 'slider-r7-linux-deb', packageSha256: 'd'.repeat(64), payloadKind: 'r7-linux-deb', hostVersion: '2026.3.1', sourceRef: 'src/product-tests' },
      status: 'PASS', cleanup: { status: 'PASS' }, evidenceSha256: 'e'.repeat(64),
      attempts: [{ status: 'PASS', at: '2026-10-30T10:00:00.000Z' }]
    }]
  };
  expect(() => parseParityReceipt(receipt, manifest)).not.toThrow();
  const stale = { ...receipt, manifestRevision: 'rev-other' };
  let thrown: unknown;
  try { parseParityReceipt(stale, manifest); } catch (error) { thrown = error; }
  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as Error).message).toContain('PARITY_RECEIPT_STALE');
});

test('D5: смена базового коммита исходников не меняет ключ содержимого манифеста', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
  const moved = { ...manifest, frameworkSha: 'f'.repeat(40) };
  expect(manifestContentKey(manifest)).toBe(manifestContentKey(moved));
  expect(changedContentGroups(manifest, moved)).toEqual([]);
});

test('D5: изменение входной группы называет затронутую группу', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'configs/platform-parity-manifest.json'), 'utf8')) as ParityManifest;
  const touched = {
    ...manifest,
    contentInputs: manifest.contentInputs.map(group => group.path === 'spec' ? { ...group, sha256: 'a'.repeat(64) } : group)
  };
  expect(changedContentGroups(manifest, touched)).toEqual(['spec']);
});

test('исполняемые negative controls этапа contracts проходят на реальном манифесте', async () => {
  test.setTimeout(180_000);
  const result = await runSubprocess(process.execPath, ['--import', tsx, 'scripts/audit-platform-parity-negative.ts'], { cwd: root });
  expect(result.stdout).toContain('negative controls:');
  expect(result.code).toBe(0);
  const report = JSON.parse(await readFile(path.join(root, '.reports/platform-parity-negative-controls.json'), 'utf8')) as { total: number; passed: number; failed: number; controls: Array<{ code: string; ok: boolean; scenarioId?: string }> };
  expect(report.failed).toBe(0);
  expect(report.passed).toBe(report.total);
  expect(report.total).toBe(19);
  for (const control of report.controls) {
    expect(control.ok, control.code).toBe(true);
    expect(control.scenarioId, control.code).toBeTruthy();
  }
});
