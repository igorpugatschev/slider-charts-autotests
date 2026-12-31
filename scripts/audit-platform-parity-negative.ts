import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { digestGroup } from '../src/config/parity-digest.js';
import {
  changedContentGroups, evaluateScenarios, parseParityManifest, parseParityReceipt,
  reconcileBaselineIds, type ParityManifest, type ParityReceipt, type ScenarioIssue
} from '../src/config/platform-parity.js';
import {
  analyzeScenarioSource, applyPlatformBinding, assessPortability, parseCapabilityRegistry, verifyCapabilityDeclarations
} from '../src/config/platform-portability.js';

/**
 * Контроли отрицательных сценариев этапа contracts (platform-parity-plan.md §6).
 *
 * Каждый контроль мутирует **копию реального манифеста** или подсовывает
 * фиктивный receipt и обязан получить INCOMPLETE/FAIL с указанием сценария.
 * Проверяется результат, а не наличие текста: при ослаблении контроля, подмене
 * вердикта на EXPLAINED или «0 gaps» при потерянном сценарии контроль падает.
 *
 * Запуск: node node_modules/tsx/dist/cli.mjs scripts/audit-platform-parity-negative.ts
 */
const root = process.cwd();
const manifestPath = path.join(root, 'configs/platform-parity-manifest.json');
const baselinePath = path.join(root, 'configs/platform-parity-baseline.json');

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const manifest = parseParityManifest(JSON.parse(await readFile(manifestPath, 'utf8')));
const baseline = JSON.parse(await readFile(baselinePath, 'utf8')) as { productCases: Array<{ legacyId: string }> };
const baselineIds = baseline.productCases.map(item => item.legacyId);
const baselineRelative = 'configs/platform-parity-baseline.json';
const referenceRelative = 'configs/platform-parity-variant-reference-2026-10-30.json';
const capabilityRegistryRelative = 'configs/platform-parity-capabilities.json';

const scenario = manifest.scenarios[0]!;
const profileId = manifest.profiles[0]!.id;
const foreignProfile = manifest.profiles.find(profile => profile.payloadKind !== manifest.profiles[0]!.payloadKind)!;
const criterion = scenario.criteria[0]!;
const originalVariants = scenario.variants.map(item => item.id);

interface Control {
  code: string; name: string; expected: string; ok: boolean;
  scenarioId?: string; variantId?: string; profileId?: string; detail: string;
}
const controls: Control[] = [];

/** Копия манифеста с одним применимым профилем: база для приёмки receipt-части. */
function withApplicableProfile(source: ParityManifest): ParityManifest {
  const copy = clone(source);
  copy.scenarios[0]!.applicability[profileId] = { status: 'APPLICABLE', reason: 'контроль отрицательного сценария' };
  return copy;
}

/** Фиктивный receipt: закрывает все объявленные варианты сценария (patch — мутация). */
function fakeReceipt(source: ParityManifest, patch: Record<string, unknown> = {}): ParityReceipt {
  const scenario = source.scenarios[0]!;
  return {
    version: 2, frameworkSha: source.frameworkSha, manifestRevision: source.revision,
    cells: originalVariants.map(item => ({
      scenarioId: scenario.scenarioId, variantId: item, profileId, criterion,
      payload: { packageId: 'slider-r7-linux-deb', packageSha256: 'd'.repeat(64), payloadKind: manifest.profiles[0]!.payloadKind, hostVersion: '2026.3.1', sourceRef: 'src/product-tests' },
      status: 'PASS', cleanup: { status: 'PASS' }, evidenceSha256: 'e'.repeat(64),
      attempts: [{ status: 'PASS', at: '2026-10-30T10:00:00.000Z' }], ...patch
    }))
  };
}

function issueOf(issues: ScenarioIssue[], code: string): ScenarioIssue | undefined {
  return issues.find(issue => issue.code === code);
}

function add(control: Control): void {
  controls.push(control);
}

// 1. Потерянный baseline ID: сценарий удалён из копии манифеста.
{
  const copy = clone(manifest);
  const removed = copy.scenarios[0]!;
  copy.scenarios = copy.scenarios.slice(1);
  const reconciliation = reconcileBaselineIds(copy, baselineIds);
  const found = reconciliation.missing.includes(removed.legacyId);
  add({
    code: 'BASELINE_ID_LOST', name: 'потерянный baseline ID', expected: 'BASELINE_ID_LOST', ok: found,
    scenarioId: removed.scenarioId,
    detail: found
      ? `идентификатор ${removed.legacyId} отсутствует в манифесте и назван сверкой`
      : `идентификатор ${removed.legacyId} не обнаружен сверкой`
  });
}

// 2. Потерянный или неучтённый вариант: манифест объявляет два варианта, receipt закрывает один.
{
  const copy = withApplicableProfile(manifest);
  copy.scenarios[0]!.variants = [...copy.scenarios[0]!.variants, { id: 'CONTROL_UNACCOUNTED', dimensions: { CONTROL: 'unaccounted' }, attestation: 'SOURCE_DERIVED' }];
  const evaluation = evaluateScenarios(copy, [fakeReceipt(copy)]);
  const issue = issueOf(evaluation.issues, 'VARIANT_LOST');
  const ok = Boolean(issue) && issue!.scenarioId === copy.scenarios[0]!.scenarioId && issue!.variantId === 'CONTROL_UNACCOUNTED';
  add({
    code: 'VARIANT_LOST', name: 'потерянный или неучтённый вариант', expected: 'VARIANT_LOST', ok,
    scenarioId: issue?.scenarioId, variantId: issue?.variantId, profileId: issue?.profileId,
    detail: ok ? 'объявленный вариант без попытки выполнения назван по сценарию и варианту' : 'ожидалась причина VARIANT_LOST по конкретному варианту'
  });
}

// 3. NOT_APPLICABLE без source/contract evidence.
{
  const copy = clone(manifest);
  copy.scenarios[0]!.applicability[profileId] = { status: 'NOT_APPLICABLE', reason: 'хоста нет' };
  let message = '';
  try { parseParityManifest(copy); } catch (error) { message = String(error); }
  const ok = message.includes('PARITY_NA_UNEVIDENCED') && message.includes(scenario.scenarioId);
  add({
    code: 'NA_WITHOUT_EVIDENCE', name: 'NOT_APPLICABLE без evidence', expected: 'PARITY_NA_UNEVIDENCED', ok,
    scenarioId: scenario.scenarioId,
    detail: ok ? `манифест отклонён с указанием сценария: ${message}` : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 4. skip/xfail в прогоне.
{
  const copy = withApplicableProfile(manifest);
  const receipt = fakeReceipt(copy, { status: 'SKIP', attempts: [{ status: 'SKIP', at: '2026-10-30T10:00:00.000Z' }] });
  const evaluation = evaluateScenarios(copy, [receipt]);
  const issue = issueOf(evaluation.issues, 'SKIP');
  const ok = Boolean(issue) && issue!.scenarioId === copy.scenarios[0]!.scenarioId && evaluation.status === 'INCOMPLETE';
  add({
    code: 'SKIP', name: 'skip/xfail в прогоне', expected: 'SKIP', ok,
    scenarioId: issue?.scenarioId, variantId: issue?.variantId, profileId: issue?.profileId,
    detail: ok ? 'прогон помечен skip/xfail и назван по сценарию' : 'ожидалась причина SKIP с указанием сценария'
  });
}

// 5. Неверный payload identity: подмена payloadKind на payload другого профиля.
{
  const copy = withApplicableProfile(manifest);
  const receipt = fakeReceipt(copy, { payload: { packageId: 'x', packageSha256: 'd'.repeat(64), payloadKind: foreignProfile.payloadKind, hostVersion: '2026.3.1', sourceRef: 'src/product-tests' } });
  let message = '';
  try { parseParityReceipt(receipt, copy); } catch (error) { message = String(error); }
  const ok = message.includes('PARITY_PAYLOAD_TARGET_MISMATCH') && message.includes(scenario.scenarioId);
  add({
    code: 'PAYLOAD_MISMATCH', name: 'неверный payload identity', expected: 'PARITY_PAYLOAD_TARGET_MISMATCH', ok,
    scenarioId: scenario.scenarioId,
    detail: ok ? `receipt отклонён с указанием сценария: ${message}` : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 5b. Неподтверждённый payload: PAYLOAD_UNBOUND.
{
  const copy = withApplicableProfile(manifest);
  const receipt = fakeReceipt(copy, { payload: { packageId: 'x', packageSha256: 'd'.repeat(64), payloadKind: manifest.profiles[0]!.payloadKind, hostVersion: '2026.3.1', sourceRef: 'PAYLOAD_UNBOUND' } });
  const evaluation = evaluateScenarios(copy, [receipt]);
  const issue = issueOf(evaluation.issues, 'PAYLOAD_UNBOUND');
  const ok = Boolean(issue) && issue!.scenarioId === copy.scenarios[0]!.scenarioId;
  add({
    code: 'PAYLOAD_UNBOUND', name: 'неподтверждённый payload', expected: 'PAYLOAD_UNBOUND', ok,
    scenarioId: issue?.scenarioId, variantId: issue?.variantId, profileId: issue?.profileId,
    detail: ok ? 'payload без привязки к сборке назван по сценарию' : 'ожидалась причина PAYLOAD_UNBOUND с указанием сценария'
  });
}

// 6. Stale receipt: посторонний или устаревший отчёт не принимается как evidence.
{
  const copy = withApplicableProfile(manifest);
  const foreign = { ...fakeReceipt(copy), manifestRevision: 'platform-parity-v2-foreign' };
  let message = '';
  try { parseParityReceipt(foreign, copy); } catch (error) { message = String(error); }
  const rejected = message.includes('PARITY_RECEIPT_STALE');
  const evaluation = evaluateScenarios(copy, [foreign]);
  const issue = issueOf(evaluation.issues, 'STALE_RECEIPT');
  const ok = rejected && Boolean(issue) && issue!.scenarioId === scenario.scenarioId;
  add({
    code: 'STALE_RECEIPT', name: 'stale receipt', expected: 'PARITY_RECEIPT_STALE', ok,
    scenarioId: issue?.scenarioId,
    detail: ok ? `посторонний отчёт отклонён (${message}) и назван по сценарию` : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 7. Cleanup FAIL: проваленная очистка блокирует полноту и не заменяется исходной ошибкой.
{
  const copy = withApplicableProfile(manifest);
  const receipt = fakeReceipt(copy, { status: 'FAIL', cleanup: { status: 'FAIL' }, attempts: [{ status: 'FAIL', at: '2026-10-30T10:00:00.000Z' }] });
  const evaluation = evaluateScenarios(copy, [receipt]);
  const issue = issueOf(evaluation.issues, 'CLEANUP_FAILED');
  const failed = issueOf(evaluation.issues, 'CELL_FAILED');
  const ok = Boolean(issue) && Boolean(failed) && issue!.scenarioId === scenario.scenarioId;
  add({
    code: 'CLEANUP_FAILED', name: 'cleanup FAIL', expected: 'CLEANUP_FAILED', ok,
    scenarioId: issue?.scenarioId, variantId: issue?.variantId, profileId: issue?.profileId,
    detail: ok ? 'cleanup FAIL назван по сценарию и не подменён исходной ошибкой' : 'ожидалась отдельная причина cleanup FAIL с указанием сценария'
  });
}

// 8. Свежесть: не зависит от frameworkSha, зависит от содержимого.
{
  const moved = clone(manifest);
  moved.frameworkSha = 'f'.repeat(40);
  const untouched = changedContentGroups(manifest, moved).length === 0;
  const touched = clone(manifest);
  touched.contentInputs = touched.contentInputs.map(group => group.path === 'spec' ? { ...group, sha256: 'a'.repeat(64) } : group);
  const named = changedContentGroups(manifest, touched).includes('spec');
  const ok = untouched && named;
  add({
    code: 'FRESHNESS_CONTENT_BOUND', name: 'свежесть: SHA сборки не влияет, содержимое влияет', expected: 'changedContentGroups', ok,
    scenarioId: scenario.scenarioId,
    detail: ok ? 'смена frameworkSha не даёт DRIFT, изменение группы spec называется в changedGroups' : 'связь свежести с содержимым нарушена'
  });
}

// 9. D6: дайджест группы читает фактическое содержимое и не зависит от корня checkout.
{
  const directory = await mkdtemp(path.join(os.tmpdir(), 'parity-digest-'));
  try {
    const otherRoot = path.join(directory, 'other-checkout');
    await mkdir(path.join(otherRoot, 'configs'), { recursive: true });
    await cp(path.join(root, baselineRelative), path.join(otherRoot, baselineRelative));
    await cp(path.join(root, referenceRelative), path.join(otherRoot, referenceRelative));
    const originalBaseline = await digestGroup(root, 'baseline', [baselineRelative]);
    const copiedBaseline = await digestGroup(otherRoot, 'baseline', [baselineRelative]);
    const originalReference = await digestGroup(root, 'reference', [referenceRelative]);
    const copiedReference = await digestGroup(otherRoot, 'reference', [referenceRelative]);
    const sha = (value: Buffer | string): string => createHash('sha256').update(value).digest('hex');
    const content = await readFile(path.join(root, baselineRelative));
    const actual = sha(`${baselineRelative}:${sha(content)}`);
    const ok = copiedBaseline.sha256 === originalBaseline.sha256
      && copiedReference.sha256 === originalReference.sha256
      && actual === originalBaseline.sha256
      && !originalBaseline.sha256.includes('MISSING');
    add({
      code: 'DIGEST_PORTABLE', name: 'дайджест читает содержимое и не зависит от корня checkout', expected: 'digestGroup', ok,
      scenarioId: scenario.scenarioId,
      detail: ok
        ? `дайджест baseline одинаков в двух checkout (${originalBaseline.sha256.slice(0, 12)}…) и равен дайджесту фактического содержимого`
        : 'дайджест зависит от корня checkout или не читает фактическое содержимое'
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

// 10. D7: валидный receipt оценивается (SKIP 1, STALE 0); receipt со старой ревизией → STALE 1.
{
  const copy = withApplicableProfile(manifest);
  const single = {
    ...fakeReceipt(copy, { status: 'SKIP', attempts: [{ status: 'SKIP', at: '2026-10-30T10:00:00.000Z' }] }),
    cells: [fakeReceipt(copy, { status: 'SKIP', attempts: [{ status: 'SKIP', at: '2026-10-30T10:00:00.000Z' }] }).cells[0]!]
  };
  const valid = single;
  const moved = { ...valid, frameworkSha: 'f'.repeat(40) };
  const stale = { ...valid, manifestRevision: 'platform-parity-v2-foreign' };
  const validEvaluation = evaluateScenarios(copy, [moved]);
  const staleEvaluation = evaluateScenarios(copy, [stale]);
  const skipCount = validEvaluation.issues.filter(issue => issue.code === 'SKIP').length;
  const staleCount = validEvaluation.issues.filter(issue => issue.code === 'STALE_RECEIPT').length;
  const staleStale = staleEvaluation.issues.filter(issue => issue.code === 'STALE_RECEIPT').length;
  const staleSkip = staleEvaluation.issues.filter(issue => issue.code === 'SKIP').length;
  const ok = skipCount === 1 && staleCount === 0 && staleStale === 1 && staleSkip === 0;
  add({
    code: 'STALE_BY_REVISION_ONLY', name: 'устаревание receipt только по ревизии', expected: 'SKIP 1 / STALE 0', ok,
    scenarioId: scenario.scenarioId,
    detail: ok
      ? 'валидный receipt при сдвинутом frameworkSha: SKIP 1, STALE 0; receipt со старой ревизией: STALE 1, SKIP 0'
      : `ожидалось SKIP 1 / STALE 0 и STALE 1 для старой ревизии, получено SKIP ${skipCount}, STALE ${staleCount}, STALE(old) ${staleStale}`
  });
}

// 11. D9: APPLICABLE без доказательства переносимости — класс с FAIL в evidence.
{
  const copy = clone(manifest);
  const target = copy.scenarios[0]!;
  const row = target.applicability['windows-r7-presentations']!;
  row.status = 'APPLICABLE';
  row.classes = ['assertion-portability', 'adapter-capability', 'payload-source-binding'];
  row.evidence = 'source:product-tests/e2e/windows/r7-desktop/x.spec.ts; assertion-portability=PASS; adapter-capability=FAIL; payload-source-binding=PASS';
  let message = '';
  try { parseParityManifest(copy); } catch (error) { message = String(error); }
  const ok = message.includes('PARITY_APPLICABLE_EVIDENCE') && message.includes(target.scenarioId);
  add({
    code: 'PORTABILITY_UNPROVEN', name: 'APPLICABLE без доказательства переносимости', expected: 'PARITY_APPLICABLE_EVIDENCE', ok,
    scenarioId: target.scenarioId, profileId: 'windows-r7-presentations',
    detail: ok
      ? `манифест отклонён: класс переносимости не подтверждён, а статус APPLICABLE: ${message}`
      : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 12. D9: подтверждение переносимости без полного набора классов доказательств.
{
  const copy = clone(manifest);
  const target = copy.scenarios[0]!;
  const row = target.applicability['windows-r7-presentations']!;
  row.status = 'APPLICABLE';
  row.evidence = 'source:product-tests/e2e/windows/r7-desktop/x.spec.ts; assertion-portability=PASS; adapter-capability=PASS; payload-source-binding=PASS';
  row.classes = ['assertion-portability', 'adapter-capability'];
  let message = '';
  try { parseParityManifest(copy); } catch (error) { message = String(error); }
  const ok = message.includes('PARITY_APPLICABLE_CLASSES') && message.includes(target.scenarioId);
  add({
    code: 'PORTABILITY_CLASSES_INCOMPLETE', name: 'APPLICABLE без полного набора классов', expected: 'PARITY_APPLICABLE_CLASSES', ok,
    scenarioId: target.scenarioId, profileId: 'windows-r7-presentations',
    detail: ok ? `манифест отклонён: класс payload-source-binding не оценен: ${message}` : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 13. D10: любой финальный Mac-вердикт, выданный Windows-писателем, не принимается.
{
  const copy = clone(manifest);
  const target = copy.scenarios[0]!;
  const row = target.applicability['macos-r7-presentations']!;
  row.status = 'NOT_APPLICABLE';
  row.reason = 'подделка финального N/A от Windows-писателя';
  row.evidence = 'source:product-tests/e2e/windows/r7-desktop/x.spec.ts';
  row.author = 'windows-proposed';
  row.proposed = { status: 'NOT_APPLICABLE', reason: 'предложение Windows-писателя', author: 'windows-proposed' };
  let message = '';
  try { parseParityManifest(copy); } catch (error) { message = String(error); }
  const ok = message.includes('PARITY_MAC_VERDICT_CLAIMED') && message.includes(target.scenarioId);
  add({
    code: 'MAC_VERDICT_CLAIMED', name: 'финальный Mac-вердикт без подтверждения Mac-писателя', expected: 'PARITY_MAC_VERDICT_CLAIMED', ok,
    scenarioId: target.scenarioId, profileId: 'macos-r7-presentations',
    detail: ok ? `манифест отклонён: ${message}` : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 14. D10: автор mac-confirmed без ссылки на подтверждение не принимается.
{
  const copy = clone(manifest);
  const target = copy.scenarios[0]!;
  const row = target.applicability['macos-r7-presentations']!;
  row.author = 'mac-confirmed';
  row.confirmation = undefined;
  let message = '';
  try { parseParityManifest(copy); } catch (error) { message = String(error); }
  const ok = message.includes('PARITY_APPLICABILITY_UNCONFIRMED') && message.includes(target.scenarioId);
  add({
    code: 'MAC_CONFIRMATION_MISSING', name: 'автор mac-confirmed без ссылки на подтверждение', expected: 'PARITY_APPLICABILITY_UNCONFIRMED', ok,
    scenarioId: target.scenarioId, profileId: 'macos-r7-presentations',
    detail: ok ? `манифест отклонён: ${message}` : `ожидался отказ с указанием сценария, получено: ${message || 'принят'}`
  });
}

// 15. D9: объявление capability, которого нет в исходниках, обнаруживается проверкой.
{
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(path.join(root, capabilityRegistryRelative), 'utf8')));
  const broken = clone(registry);
  const capability = broken.capabilities.find(item => item.id === 'r7-native-application')!;
  capability.implementations.windows = { ...capability.implementations.windows!, symbol: 'NoSuchSymbolInRepo' };
  const problems = await verifyCapabilityDeclarations(root, broken);
  const ok = problems.some(problem => problem.includes('r7-native-application/windows') && problem.includes('NoSuchSymbolInRepo'));
  add({
    code: 'CAPABILITY_DECLARATION_INVALID', name: 'объявление capability не подтверждается исходниками', expected: 'verifyCapabilityDeclarations', ok,
    scenarioId: scenario.scenarioId,
    detail: ok
      ? `проверка объявлений назвала проблему: ${problems.find(problem => problem.includes('NoSuchSymbolInRepo'))}`
      : `ожидалась названная проблема объявления, получено: ${problems.join('; ') || 'нет'}`
  });
}

// 16. D9: payload, не обслуживающий host, даёт FAIL с названной зависимостью.
{
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(path.join(root, capabilityRegistryRelative), 'utf8')));
  const broken = clone(registry);
  const payload = broken.payloads.find(item => item.kind === 'r7-windows-installer')!;
  payload.hosts = ['r7-spreadsheets'];
  const physical = scenario.aliases.physicalFile;
  const analysis = await analyzeScenarioSource(root, physical, broken);
  const binding = await applyPlatformBinding(root, physical, 'windows', broken);
  const assessment = await assessPortability(
    root, physical,
    { id: 'windows-r7-presentations', platform: 'windows', host: 'r7-presentations', payloadKind: 'r7-windows-installer' },
    broken, analysis, binding
  );
  const finding = assessment.classes.find(item => item.class === 'payload-source-binding')!;
  const ok = finding.verdict === 'FAIL'
    && finding.blockers.some(blocker => blocker.includes('не обслуживает host r7-presentations'))
    && assessment.applicable === false;
  add({
    code: 'PAYLOAD_HOST_UNBOUND', name: 'payload не обслуживает host сценария', expected: 'payload-source-binding=FAIL', ok,
    scenarioId: scenario.scenarioId, profileId: 'windows-r7-presentations',
    detail: ok
      ? `класс payload-source-binding дал FAIL с названной зависимостью: ${finding.blockers.join('; ')}`
      : `ожидался FAIL с названной зависимостью, получено: ${finding.verdict} / ${finding.blockers.join('; ') || 'без зависимости'}`
  });
}

// 17. D9: source contract capability без runtime qualification не даёт PASS.
{
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(path.join(root, capabilityRegistryRelative), 'utf8')));
  const physical = scenario.aliases.physicalFile;
  const analysis = await analyzeScenarioSource(root, physical, registry);
  const binding = await applyPlatformBinding(root, physical, 'windows', registry);
  const assessment = await assessPortability(
    root, physical,
    { id: 'windows-r7-presentations', platform: 'windows', host: 'r7-presentations', payloadKind: 'r7-windows-installer' },
    registry, analysis, binding
  );
  const finding = assessment.classes.find(item => item.class === 'adapter-capability')!;
  const ok = finding.verdict === 'FAIL' && finding.blockers.some(blocker => blocker.includes('runtime qualification'));
  add({
    code: 'CAPABILITY_RUNTIME_UNCONFIRMED', name: 'capability без runtime qualification', expected: 'adapter-capability=FAIL', ok,
    scenarioId: scenario.scenarioId, profileId: 'windows-r7-presentations',
    detail: ok
      ? `source contract не повышен до runtime PASS: ${finding.blockers.join('; ')}`
      : `ожидался runtime blocker, получено: ${finding.verdict} / ${finding.blockers.join('; ') || 'без зависимости'}`
  });
}

// 18. D9: декларативное payload→host без payload→source evidence не даёт PASS.
{
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(path.join(root, capabilityRegistryRelative), 'utf8')));
  const physical = scenario.aliases.physicalFile;
  const analysis = await analyzeScenarioSource(root, physical, registry);
  const binding = await applyPlatformBinding(root, physical, 'windows', registry);
  const assessment = await assessPortability(
    root, physical,
    { id: 'windows-r7-presentations', platform: 'windows', host: 'r7-presentations', payloadKind: 'r7-windows-installer' },
    registry, analysis, binding
  );
  const finding = assessment.classes.find(item => item.class === 'payload-source-binding')!;
  const ok = finding.verdict === 'FAIL' && finding.blockers.some(blocker => blocker.includes('PAYLOAD_UNBOUND'));
  add({
    code: 'PAYLOAD_SOURCE_UNBOUND', name: 'payload без подтверждённой source binding', expected: 'payload-source-binding=FAIL', ok,
    scenarioId: scenario.scenarioId, profileId: 'windows-r7-presentations',
    detail: ok
      ? `декларация host не повышена до source-binding PASS: ${finding.blockers.join('; ')}`
      : `ожидался PAYLOAD_UNBOUND, получено: ${finding.verdict} / ${finding.blockers.join('; ') || 'без зависимости'}`
  });
}

const failed = controls.filter(control => !control.ok);
const report = {
  revision: manifest.revision,
  generatedAt: new Date().toISOString(),
  total: controls.length,
  passed: controls.length - failed.length,
  failed: failed.length,
  controls
};
const reportPath = path.join(root, '.reports/platform-parity-negative-controls.json');
await writeFile(reportPath, JSON.stringify(report, null, 1) + '\n', 'utf8');
for (const control of controls) {
  process.stdout.write(`${control.ok ? 'PASS' : 'FAIL'} ${control.code}: ${control.detail}\n`);
}
process.stdout.write(`negative controls: ${report.passed}/${report.total} passed; отчёт ${path.relative(root, reportPath)}\n`);
process.exitCode = failed.length ? 1 : 0;
