import { expect, test } from '@playwright/test';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { digestGroup } from '../../src/config/parity-digest.js';
import { withResourceLifecycle } from '../../src/desktop-office/resource-lifecycle.js';
import {
  changedContentGroups, evaluateScenarios, parseParityManifest, parseParityReceipt,
  type ParityManifest, type ParityReceipt
} from '../../src/config/platform-parity.js';

/**
 * Регрессии D6 (переносимость дайджеста) и D7 (устаревание receipt только по ревизии).
 *
 * D6: дайджест групп входов не должен зависеть от корня checkout, а правка
 * baseline или эталона обязана менять свежесть манифеста.
 * D7: receipt из закоммиченного манифеста оценивается при сдвинутом HEAD;
 * STALE возникает только при несовпадении ревизии.
 */
const root = process.cwd();
const baselineRelative = 'configs/platform-parity-baseline.json';
const referenceRelative = 'configs/platform-parity-variant-reference-2026-10-30.json';
const copiedInputs = [baselineRelative, referenceRelative] as const;

async function withCopy<T>(action: (copyRoot: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'parity-digest-'));
  try {
    const copyRoot = path.join(directory, 'checkout');
    await Promise.all(copiedInputs.map(async relative => {
      const target = path.join(copyRoot, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(path.join(root, relative), target);
    }));
    return await action(copyRoot);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function manifestFromDisk(): Promise<ParityManifest> {
  return parseParityManifest(JSON.parse(await readFile(path.join(root, 'configs/platform-parity-manifest.json'), 'utf8')));
}

test('D6: дайджест группы не зависит от корня checkout', async () => {
  test.setTimeout(180_000);
  const baseline = await digestGroup(root, 'baseline', [baselineRelative]);
  const reference = await digestGroup(root, 'reference', [referenceRelative]);
  expect(baseline.files).toBe(1);
  await withCopy(async copyRoot => {
    expect((await digestGroup(copyRoot, 'baseline', [baselineRelative])).sha256).toBe(baseline.sha256);
    expect((await digestGroup(copyRoot, 'reference', [referenceRelative])).sha256).toBe(reference.sha256);
  });
});

test('D6: группы baseline и reference читают фактическое содержимое', async () => {
  const manifest = await manifestFromDisk();
  const baseline = await digestGroup(root, 'baseline', [baselineRelative]);
  const reference = await digestGroup(root, 'reference', [referenceRelative]);
  expect(manifest.contentInputs.find(group => group.path === 'baseline')?.sha256).toBe(baseline.sha256);
  expect(manifest.contentInputs.find(group => group.path === 'reference')?.sha256).toBe(reference.sha256);
});

test('D6: правка baseline или эталона меняет свежесть манифеста', async () => {
  test.setTimeout(180_000);
  const manifest = await manifestFromDisk();
  await withCopy(async copyRoot => {
    const baselineFile = path.join(copyRoot, baselineRelative);
    const baselineOriginal = await readFile(baselineFile, 'utf8');
    await writeFile(baselineFile, `${baselineOriginal}\n`, 'utf8');
    const changed = await digestGroup(copyRoot, 'baseline', [baselineRelative]);
    const touched = {
      ...manifest,
      contentInputs: manifest.contentInputs.map(group => group.path === 'baseline' ? { ...group, sha256: changed.sha256 } : group)
    };
    expect(changedContentGroups(manifest, touched)).toEqual(['baseline']);
    await writeFile(baselineFile, baselineOriginal, 'utf8');
    const referenceFile = path.join(copyRoot, referenceRelative);
    const referenceOriginal = await readFile(referenceFile, 'utf8');
    await writeFile(referenceFile, `${referenceOriginal}\n`, 'utf8');
    const changedReference = await digestGroup(copyRoot, 'reference', [referenceRelative]);
    const touchedReference = {
      ...manifest,
      contentInputs: manifest.contentInputs.map(group => group.path === 'reference' ? { ...group, sha256: changedReference.sha256 } : group)
    };
    expect(changedContentGroups(manifest, touchedReference)).toEqual(['reference']);
  });
});

test('D25: посторонний generated junction не входит в digest fixture', async ({ browserName }, testInfo) => {
  test.setTimeout(180_000);
  void browserName;
  const fixtureRoot = testInfo.outputPath('foreign-generated-junction');
  const privateRoot = path.join(fixtureRoot, 'private-fixture');
  const junction = path.join(fixtureRoot, 'linked-input');
  const cleanup: Array<() => Promise<void>> = [];
  await withResourceLifecycle(async () => {
    await mkdir(privateRoot, { recursive: true });
    cleanup.unshift(async () => rm(privateRoot, { recursive: true }));
    await writeFile(path.join(privateRoot, 'sentinel.txt'), 'not-a-digest-input', 'utf8');
    await symlink(privateRoot, junction, process.platform === 'win32' ? 'junction' : 'dir');
    cleanup.unshift(async () => unlink(junction));
    const baseline = await digestGroup(root, 'baseline', [baselineRelative]);
    const reference = await digestGroup(root, 'reference', [referenceRelative]);
    await withCopy(async copyRoot => {
      expect((await digestGroup(copyRoot, 'baseline', [baselineRelative])).sha256).toBe(baseline.sha256);
      expect((await digestGroup(copyRoot, 'reference', [referenceRelative])).sha256).toBe(reference.sha256);
    });
  }, cleanup, 'D25 digest fixture и cleanup завершились ошибкой');
});

test('D7: устаревание receipt определяется только ревизии', async () => {
  const manifest = await manifestFromDisk();
  const scenario = manifest.scenarios[0]!;
  const profileId = manifest.profiles[0]!.id;
  const applicable = JSON.parse(JSON.stringify(manifest)) as ParityManifest;
  applicable.scenarios[0]!.applicability[profileId] = { status: 'APPLICABLE', reason: 'контроль D7' };
  const receipt = (revision: string, frameworkSha: string): ParityReceipt => ({
    version: 2, frameworkSha, manifestRevision: revision,
    cells: [{
      scenarioId: scenario.scenarioId, variantId: scenario.variants[0]!.id, profileId, criterion: scenario.criteria[0]!,
      payload: { packageId: 'x', packageSha256: 'd'.repeat(64), payloadKind: manifest.profiles[0]!.payloadKind, hostVersion: '2026.3.1', sourceRef: 'src/product-tests' },
      status: 'SKIP', cleanup: { status: 'PASS' }, evidenceSha256: 'e'.repeat(64),
      attempts: [{ status: 'SKIP', at: '2026-10-30T10:00:00.000Z' }]
    }]
  });
  const moved = receipt(applicable.revision, 'f'.repeat(40));
  const stale = receipt('platform-parity-v2-foreign', applicable.frameworkSha);
  const evaluation = evaluateScenarios(applicable, [moved]);
  expect(evaluation.issues.filter(issue => issue.code === 'STALE_RECEIPT')).toHaveLength(0);
  expect(evaluation.issues.filter(issue => issue.code === 'SKIP')).toHaveLength(1);
  expect(evaluation.issues.filter(issue => issue.code === 'SKIP')[0]!.scenarioId).toBe(scenario.scenarioId);
  const staleEvaluation = evaluateScenarios(applicable, [stale]);
  expect(staleEvaluation.issues.filter(issue => issue.code === 'STALE_RECEIPT')).toHaveLength(1);
  expect(staleEvaluation.issues.filter(issue => issue.code === 'SKIP')).toHaveLength(0);
  expect(() => parseParityReceipt(stale, applicable)).toThrow('PARITY_RECEIPT_STALE');
  expect(() => parseParityReceipt(moved, applicable)).not.toThrow();
});
