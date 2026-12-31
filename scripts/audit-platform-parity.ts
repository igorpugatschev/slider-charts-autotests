import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';
import {
  PARITY_PROFILES, caseCombinations, correlateVariants, decideApplicability, manifestContentKey, matchOracleSequence,
  migrationWaveOf, parseCaseGenerations,
  MIGRATION_WAVES,
  changedContentGroups, evaluateScenarios, parseCliInvocation, parseInvocationModule, parseParityManifest, parseParityReceipt,
  reconcileBaselineIds, reconcileVariantReference, REFERENCE_VALUE_POLICIES,
  provenanceOf, renderCaseTitle, resolveTemplateConstants,
  type DeclaredVariant, type ParityReceipt, type ScenarioEvaluation, type ScenarioIssue,
  parseEnvReads, parseVariantAxes, variantDimensions, variantKeyOf, variantKnobAxes,
  type CliEntryAudit, type CliEnvProfile, type CliInventory, type ParityGap, type ParityManifest, type ParityScenario,
  type PortabilityAssessment, type TargetProfile,
  type VariantAxis, type VariantReference, type reconcileReferenceScenarioVariants
} from '../src/config/platform-parity.js';
import { contentDigest, digestGroup, manifestRevision, normalizePath, transitiveImports, walkFiles, type ContentInput } from '../src/config/parity-digest.js';
import {
  analyzeScenarioSource, applyPlatformBinding, assessPortability, parseCapabilityRegistry, prepareMacFixtures,
  verifyCapabilityDeclarations,
  type CapabilityRegistry, type ProfileTarget, type SourceAnalysis
} from '../src/config/platform-portability.js';
import type { BindingResult } from '../src/config/platform-portability.js';
import { NUMBER_FORMAT_CASE_OBLIGATIONS } from '../src/scenarios/bar/number-format-traceability.js';
import { SCALE_BREAK_VARIANT_CONTRACTS } from '../src/scenarios/bar/scale-break-contract.js';

/**
 * Строит и проверяет manifest паритета: 340 исходных product cases, 3 framework
 * prerequisites и все 81 CLI entry вместе с реестром invocation profiles.
 *
 * Режимы разделены:
 * - `--check`        свежесть: пересборка совпадает с проверенным файлом (FRESH/DRIFT, код 0/1);
 * - `--completeness` полнота инвентаря и аттестации (COMPLETE/INCOMPLETE, код 0/2);
 * - `--verify`       оба режима; код 1 при drift, иначе 2 при незавершённости.
 *
 * FRESH не означает COMPLETE и не является приёмкой этапа.
 */
const root = process.cwd();
const manifestPath = path.join(root, 'configs/platform-parity-manifest.json');
const variantReferenceRelativePath = 'configs/platform-parity-variant-reference-2026-10-30.json';
const variantReferencePath = path.join(root, variantReferenceRelativePath);
const baselineRelativePath = 'configs/platform-parity-baseline.json';
const baselinePath = path.join(root, baselineRelativePath);
const capabilityRegistryRelativePath = 'configs/platform-parity-capabilities.json';
const capabilityRegistryPath = path.join(root, capabilityRegistryRelativePath);
const numberFormatScenarioId = 'r7-desktop:30ba71497ec22ed6fe82-eb3d40e8a1e44c0ecefb';
const scaleBreakScenarioId = 'r7-desktop:0b9b65c5f06305cb7345-85fd02b82010637df280';
const MODES = ['--check', '--completeness', '--verify'] as const;

/**
 * Контекст переносимости: реестр capability, кэш анализа исходников и кэш
 * привязок платформ. Один исходник анализируется один раз на файл.
 */
interface PortabilityContext {
  registry: CapabilityRegistry; analysis: Map<string, SourceAnalysis>; binding: Map<string, BindingResult>;
  fixtures?: string; problems: string[];
}

interface BaselineCase {
  legacyId: string; legacyFile: string; physicalFile: string; title: string; titlePath: string[];
  hostBasis: string[]; component: string; primaryLayer: ParityScenario['primaryLayer'];
  evidence: ParityScenario['evidence']; lifecycle: string;
}
interface BaselineCli { file: string; sha256: string; selectors: string[]; environmentNames: string[] }
interface Baseline {
  frameworkSha: string; productCases: BaselineCase[]; frameworkPrerequisites: Array<{ id: string; file: string; title: string }>;
  files: Array<{ file: string; sha256: string; caseIds: string[] }>; cliEntries: BaselineCli[];
}

const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
const execFileAsync = promisify(execFile);
const exists = async (file: string): Promise<boolean> => access(file).then(() => true, () => false);
const normalize = normalizePath;

async function frameworkSha(): Promise<string> {
  if (process.env.CHARTS_FRAMEWORK_SHA) return process.env.CHARTS_FRAMEWORK_SHA;
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
    return stdout.trim();
  } catch { return 'FRAMEWORK_SHA_UNKNOWN'; }
}

/**
 * Семантические входы manifest. Каждая группа — точный набор файлов, чьё
 * содержимое меняет варианты, ожидания или идентичность сборки паритета:
 * baseline, физические и legacy спеки, CLI-точки входа, их транзитивные
 * helper-модули, независимый oracle и общие правила/фикстуры.
 *
 * Группы не пересекаются: файл учитывается ровно один раз.
 */
const SHARED_DIRECTORIES = ['src', 'scripts/lib', 'tests/helpers', 'tests/fixtures', 'shared-tests', 'fixtures', 'data', 'framework-tests', 'product-tests'];
const ORACLE_FILES = ['tests/unit/async-portable-cli.spec.ts'];

async function contentInputs(baseline: Baseline): Promise<ContentInput[]> {
  const specFiles = baseline.productCases.flatMap(item => [item.physicalFile, item.legacyFile]);
  const cliFiles = baseline.cliEntries.map(item => item.file);
  const assigned = new Set<string>();
  const take = (files: string[]): string[] => {
    const own: string[] = [];
    for (const file of files) {
      const key = normalizePath(file);
      if (assigned.has(key)) continue;
      assigned.add(key);
      own.push(key);
    }
    return own;
  };
  const spec = take(specFiles);
  const cli = take(cliFiles);
  const oracle = take(ORACLE_FILES);
  const cliDeps = take(await transitiveImports(root, cliFiles));
  const oracleDeps = take(await transitiveImports(root, ORACLE_FILES));
  const shared: string[] = [];
  for (const directory of SHARED_DIRECTORIES) {
    for (const file of await walkFiles(root, directory)) {
      const key = normalizePath(file);
      if (assigned.has(key)) continue;
      assigned.add(key);
      shared.push(key);
    }
  }
  const groups = [
    await digestGroup(root, 'baseline', [baselineRelativePath]),
    await digestGroup(root, 'reference', [variantReferenceRelativePath]),
    await digestGroup(root, 'spec', spec),
    await digestGroup(root, 'cli', cli),
    await digestGroup(root, 'cli-deps', cliDeps),
    await digestGroup(root, 'oracle', oracle),
    await digestGroup(root, 'oracle-deps', oracleDeps),
    await digestGroup(root, 'shared', shared),
    await digestGroup(root, 'portability', [
      capabilityRegistryRelativePath,
      'src/config/platform-portability.ts',
      'src/r7/macos/windows-candidate-source.ts'
    ]),
    await digestGroup(root, 'builder', ['scripts/audit-platform-parity.ts', 'scripts/audit-platform-parity-negative.ts'])
  ];
  return groups.filter(group => group.files > 0);
}

function mergeAxes(left: VariantAxis[], right: VariantAxis[]): VariantAxis[] {
  const merged = new Map<string, VariantAxis>();
  for (const axis of [...left, ...right]) {
    const existing = merged.get(axis.name);
    if (!existing) { merged.set(axis.name, { ...axis, values: [...axis.values] }); continue; }
    merged.set(axis.name, {
      name: axis.name,
      kind: existing.kind === 'entry-mode' ? axis.kind : existing.kind,
      evidence: existing.evidence === 'cli-literal' || axis.evidence === 'cli-literal' ? 'cli-literal' : 'spec-default',
      values: [...new Set([...existing.values, ...axis.values])].sort(),
      baseline: [...new Set([...existing.baseline, ...axis.baseline])],
      branch: existing.branch || axis.branch
    });
  }
  return [...merged.values()].sort((first, second) => first.name.localeCompare(second.name));
}

function moduleTarget(fromFile: string, specifier: string): string {
  const base = path.posix.dirname(normalize(fromFile));
  const resolved = path.posix.normalize(path.posix.join(base, specifier)).replace(/\.js$/, '.ts');
  return resolved;
}

interface PortableObservation { event?: string; args?: string[]; env?: Record<string, string>; }
interface PortableContract { name: string; argv: string[]; extra: Record<string, string>; stdout: PortableObservation[]; }
interface DeclarativeContract {
  kind: 'selector' | 'inventory'; name: string;
  directory?: string; pattern?: string; files?: string[];
  module?: string; exportName?: string; field?: string;
  entries?: Array<{ id: string; values: Record<string, string> }>;
}

interface OracleAudit {
  contracts: number; confirmedVariants: number; uncoveredVariants: number; absentFiles: number; mismatches: number;
  confirmed: Map<string, Set<string>>;
  confirmedDimensions: Map<string, Array<Record<string, string>>>;
  confirmedByFile: Record<string, string[]>;
}

/**
 * Точная сверка с независимым oracle. Для каждого файла множество
 * подтверждённых вариантов сравнивается с множеством объявленных профилей:
 * контракт без объявленного варианта добавляет oracle-профиль с basis 'oracle',
 * объявленный вариант без контракта остаётся явным CLI_ORACLE_UNCOVERED,
 * расхождение значений — CLI_ORACLE_MISMATCH. Свёртывание в default запрещено:
 * идентификатор варианта строится из полного набора значимых ключей.
 */
/** Сопоставление контрактов oracle с одной точкой входа CLI. */
function auditOracleEntry(
  audit: CliEntryAudit,
  fileContracts: PortableContract[],
  inventoryConfirmed: ReadonlySet<string>,
  gaps: ParityGap[]
): { matched: ContractMatch; uncovered: number; absent: number; mismatches: number } | undefined {
  const declaredEntries = audit.profiles.map(profile => ({ profile, dimensions: variantDimensions(profile.env, audit.envNames) }));
  const declaredIds = new Set(declaredEntries.map(entry => variantKeyOf(entry.dimensions)));
  if (!fileContracts.length) {
    if (audit.profiles.length && !inventoryConfirmed.has(audit.file)) {
      gaps.push({ code: 'CLI_ORACLE_ABSENT', detail: `${audit.file}: ${declaredIds.size} вариант(ов) без независимого контракта` });
      return { matched: { covered: new Set(), confirmed: new Set(), dimensions: [], added: [], mismatches: 0, details: [], openInstances: new Set() }, uncovered: 0, absent: 1, mismatches: 0 };
    }
    return undefined;
  }
  const openKeys = new Set(audit.openAxes.map(axis => axis.name));
  const declaredVariants = declaredEntries.map(entry => ({
    id: variantKeyOf(entry.dimensions), env: entry.profile.env, dimensions: entry.dimensions
  }));
  const matched: ContractMatch = { covered: new Set(), confirmed: new Set(), dimensions: [], added: [], mismatches: 0, details: [], openInstances: new Set() };
  for (const contract of fileContracts) {
    const observation = matchContract(contract, audit, declaredVariants, openKeys);
    for (const id of observation.covered) matched.covered.add(id);
    for (const id of observation.confirmed) matched.confirmed.add(id);
    for (const id of observation.openInstances) matched.openInstances.add(id);
    matched.dimensions.push(...observation.dimensions);
    matched.added.push(...observation.added);
    matched.mismatches += observation.mismatches;
  }
  for (const detail of matched.details) gaps.push({ code: 'CLI_ORACLE_MISMATCH', detail });
  let uncovered = 0;
  for (const id of declaredIds) {
    if (matched.covered.has(id)) continue;
    gaps.push({ code: 'CLI_ORACLE_UNCOVERED', detail: `${audit.file}: variant ${id}` });
    uncovered += 1;
  }
  for (const id of matched.confirmed) {
    if (declaredIds.has(id)) continue;
    if (matched.openInstances.has(id)) continue;
    gaps.push({ code: 'CLI_ORACLE_UNDECLARED', detail: `${audit.file}: наблюдённый вариант ${id} не объявлен разбором` });
    uncovered += 1;
  }
  return { matched, uncovered, absent: 0, mismatches: matched.mismatches };
}

interface ContractMatch {
  covered: Set<string>; confirmed: Set<string>; dimensions: Array<Record<string, string>>;
  added: CliEnvProfile[]; mismatches: number; details: string[]; openInstances: Set<string>;
}

/** Сопоставление одного контракта oracle с объявленными вариантами точки входа. */
function matchContract(
  contract: PortableContract,
  audit: CliEntryAudit,
  declaredVariants: DeclaredVariant[],
  openKeys: Set<string>
): ContractMatch {
  const match: ContractMatch = { covered: new Set(), confirmed: new Set(), dimensions: [], added: [], mismatches: 0, details: [], openInstances: new Set() };
  const observations = contract.stdout
    .filter(item => item.event === 'start' && item.args && item.env)
    .map(item => ({ args: item.args ?? [], env: item.env ?? {} }));
  if (!observations.length) {
    match.mismatches += 1;
    match.details.push(`${audit.file}: контракт без наблюдений запуска runner`);
    return match;
  }
  const sequence = matchOracleSequence(declaredVariants, observations, {
    envNames: audit.envNames, openAxes: [...openKeys], selectors: audit.selectors
  });
  if (sequence.order === 'VIOLATION') {
    match.mismatches += 1;
    match.details.push(`${audit.file}: ${sequence.reason}`);
    return match;
  }
  for (const result of sequence.results) {
    if (result.verdict === 'REJECTED') {
      match.mismatches += 1;
      match.details.push(`${audit.file}: variant ${result.id} → ${result.reason}`);
      continue;
    }
    if (result.verdict === 'EXPLAINED') continue;
    if (result.coveringId) match.covered.add(result.coveringId);
    match.confirmed.add(result.id);
    match.dimensions.push(result.dimensions);
    if (!result.openInstance) continue;
    match.openInstances.add(result.id);
    const target: CliEnvProfile = { id: result.id === 'default' ? 'oracle:default' : `oracle:${result.id}`, env: result.dimensions, argv: contract.argv, basis: 'oracle' };
    if (!match.added.some(profile => profile.id === target.id)) match.added.push(target);
  }
  return match;
}

/**
 * Сверка объявленных вариантов с независимым наблюдением.
 *
 * Наблюдение — это конкретный запуск runner. Один CLI может запускать несколько
 * spec с разным окружением, поэтому наблюдение сопоставляется с объявленным
 * вариантом по проекции измерений: наблюдение объясняется вариантом, когда все
 * его измерения совпадают, и подтверждает вариант, когда содержит все измерения
 * варианта. Значения открытых осей (внешнее переопределение) принимаются как
 * подтверждённые экземпляры и добавляются в объявленный набор.
 */
function verifyContracts(contracts: PortableContract[], audits: CliEntryAudit[], gaps: ParityGap[], inventoryConfirmed: ReadonlySet<string> = new Set()): OracleAudit {
  const contractsByFile = new Map<string, PortableContract[]>();
  for (const contract of contracts) {
    const file = `scripts/run-r7-${contract.name}.ts`;
    const list = contractsByFile.get(file) ?? [];
    list.push(contract);
    contractsByFile.set(file, list);
  }
  const confirmed = new Map<string, Set<string>>();
  const confirmedDimensions = new Map<string, Array<Record<string, string>>>();
  let mismatches = 0; let confirmedVariants = 0; let uncoveredVariants = 0; let absentFiles = 0;
  for (const audit of audits) {
    const result = auditOracleEntry(audit, contractsByFile.get(audit.file) ?? [], inventoryConfirmed, gaps);
    if (!result) continue;
    mismatches += result.mismatches;
    confirmedVariants += result.matched.dimensions.length;
    uncoveredVariants += result.uncovered;
    absentFiles += result.absent;
    if (result.matched.added.length) {
      audit.profiles.push(...result.matched.added);
      audit.variants = variantKnobAxes(audit.profiles).map(axis => ({ name: axis.name, values: axis.values }));
    }
    confirmed.set(audit.file, result.matched.confirmed);
    confirmedDimensions.set(audit.file, result.matched.dimensions);
  }
  for (const [file, fileContracts] of contractsByFile) {
    if (audits.some(audit => audit.file === file)) continue;
    gaps.push({ code: 'CLI_ORACLE_MISSING', detail: `${file}: ${fileContracts.length} контракт(ов) без CLI-записи` });
    mismatches += 1;
  }
  const confirmedByFile: Record<string, string[]> = {};
  for (const [file, ids] of confirmed) confirmedByFile[file] = [...ids].sort();
  return { contracts: contracts.length, confirmedVariants, uncoveredVariants, absentFiles, mismatches, confirmed, confirmedDimensions, confirmedByFile };
}

/** Независимый oracle исполнения: literal argv/env/lock, зафиксированный до этого реестра. */
async function portableContracts(): Promise<{ contracts: PortableContract[]; declarative: DeclarativeContract[] }> {
  const file = path.join(root, 'tests/unit/async-portable-cli.spec.ts');
  if (!await exists(file)) return { contracts: [], declarative: [] };
  const source = await readFile(file, 'utf8');
  const contracts: PortableContract[] = [];
  const declarative: DeclarativeContract[] = [];
  for (const line of source.split('\n')) {
    const trimmed = line.trim().replace(/,$/, '');
    if (trimmed.startsWith('{"name":')) {
      try { contracts.push(JSON.parse(trimmed) as PortableContract); } catch { /* строка не контракт */ }
      continue;
    }
    if (trimmed.startsWith('{"kind":')) {
      try { declarative.push(JSON.parse(trimmed) as DeclarativeContract); } catch { /* строка не контракт */ }
    }
  }
  return { contracts, declarative };
}

/** Каталог типов диаграмм: идентификаторы элементов инвентаря. */
function parseCatalogueEntries(source: string, exportName: string): Array<{ id: string; values: Record<string, string> }> | undefined {
  const start = source.indexOf(`export const ${exportName}`);
  if (start < 0) return undefined;
  const types = [...source.slice(start).matchAll(/\bchartType:\s*"([^"]+)"/g)].map(match => match[1] as string);
  if (!types.length) return undefined;
  return types.map(id => ({ id, values: {} }));
}

/**
 * Поштучная сверка инвентаря вариантов: что удалено, что добавлено и по
 * какой причине. Причина выводится из осей сценария, а не назначается вручную.
 */
interface ReconciliationEntry { scenarioId: string; removed: Array<{ id: string; reason: string }>; added: Array<{ id: string; reason: string }>; kept: number; }

/** Отношение матрицы случаев baseline и матрицы вариантов сценария. */
function fileReconciliation(file: string, cases: number, scenarios: ParityScenario[]): FileReconciliation {
  const expansion = new Map<string, number>();
  for (const scenario of scenarios) {
    for (const axis of scenario.axes) {
      if (axis.baseline.length <= 1) continue;
      expansion.set(axis.name, Math.max(expansion.get(axis.name) ?? 0, axis.baseline.length));
    }
  }
  const product = [...expansion.values()].reduce((total, size) => total * size, 1);
  const variants = scenarios.reduce((total, scenario) => total + scenario.variants.length, 0);
  const relation: FileReconciliation['relation'] = product <= 1 ? 'single' : product === cases ? 'pinned' : 'cross-cutting';
  return { file, cases, scenarios: scenarios.length, variants, expansionProduct: product, relation };
}

/**
 * Поштучный инвентарь вариантов: для каждого варианта — источник каждого
 * измерения и каноническое соответствие случаям baseline.
 */
interface VariantInventoryEntry {
  scenarioId: string; variantId: string; dimensions: Record<string, string>;
  sources: Record<string, string>; attestation: string; baselineCases: string[];
}

function variantInventory(manifest: ParityManifest, baseline: Baseline): { entries: VariantInventoryEntry[]; scenarios: number } {
  const casesByFile = new Map<string, string[]>();
  for (const item of baseline.productCases) {
    const key = normalize(item.physicalFile);
    casesByFile.set(key, [...(casesByFile.get(key) ?? []), item.legacyId]);
  }
  const entries: VariantInventoryEntry[] = [];
  for (const scenario of manifest.scenarios) {
    const baselineCases = casesByFile.get(normalize(scenario.aliases.physicalFile)) ?? [];
    for (const variant of scenario.variants) {
      const sources: Record<string, string> = {};
      for (const [name, value] of Object.entries(variant.dimensions)) {
        const axis = scenario.axes.find(item => item.name === name);
        if (!axis) { sources[name] = 'ось не объявлена'; continue; }
        if (axis.baseline.includes(value)) { sources[name] = 'умолчание spec'; continue; }
        sources[name] = axis.branch ? 'класс ветвления spec' : 'перекрытие CLI';
      }
      entries.push({
        scenarioId: scenario.scenarioId, variantId: variant.id, dimensions: variant.dimensions,
        sources, attestation: variant.attestation, baselineCases
      });
    }
  }
  return { entries, scenarios: manifest.scenarios.length };
}

/** Сверка инвентаря вариантов с матрицей случаев baseline. */
interface FileReconciliation {
  file: string; cases: number; scenarios: number; variants: number;
  expansionProduct: number; relation: 'single' | 'pinned' | 'cross-cutting';
}

function reconcileBaseline(manifest: ParityManifest, baseline: Baseline): { files: FileReconciliation[]; missing: string[]; duplicated: string[] } {
  const casesByFile = new Map<string, string[]>();
  for (const item of baseline.productCases) {
    const key = normalize(item.physicalFile);
    casesByFile.set(key, [...(casesByFile.get(key) ?? []), item.legacyId]);
  }
  const scenariosByFile = new Map<string, ParityScenario[]>();
  for (const scenario of manifest.scenarios) {
    const key = normalize(scenario.aliases.physicalFile);
    scenariosByFile.set(key, [...(scenariosByFile.get(key) ?? []), scenario]);
  }
  const files: FileReconciliation[] = [];
  const missing: string[] = [];
  const duplicated: string[] = [];
  for (const [file, caseIds] of [...casesByFile.entries()].sort()) {
    const scenarios = scenariosByFile.get(file) ?? [];
    const scenarioIds = scenarios.map(scenario => scenario.legacyId);
    for (const id of caseIds) if (!scenarioIds.includes(id)) missing.push(id);
    for (const id of scenarioIds) if (!caseIds.includes(id)) duplicated.push(id);
    files.push(fileReconciliation(file, caseIds.length, scenarios));
  }
  return { files, missing, duplicated };
}

interface VariantMapping {
  removed: Array<{ id: string; reason: string }>;
  added: Array<{ id: string; reason: string }>;
  kept: number;
  normalizedExpected: number;
  normalizedMissing: number;
  normalizedExtra: number;
}

interface VariantReconciliation {
  scenarios: ReconciliationEntry[];
  totals: {
    previous: number; next: number; removed: number; added: number; kept: number;
    normalizedExpected: number; normalizedMissing: number; normalizedExtra: number;
  };
}

/** Причина удаления варианта при сверке с эталоном. */
function removedReason(
  dimensions: Record<string, string>,
  scenario: ParityScenario,
  row: ReturnType<typeof reconcileReferenceScenarioVariants>['rows'][number] | undefined
): string {
  if (!row) return 'вариант отсутствует в нормализованной сверке';
  if (row.status === 'IDENTITY_CONFLICT') {
    return `противоречит идентичности кейса: ${row.conflictingIdentityAxes.map(name =>
      `${name}=${dimensions[name]} (кейс=${scenario.caseIdentity[name]})`
    ).join(', ')}`;
  }
  if (row.status === 'SOURCE_REJECTED') {
    return `значение отклоняется конечным source-контрактом selector: ${row.rejectedPolicyAxes.map(name => `${name}=${dimensions[name]}`).join(', ')}`;
  }
  if (row.status === 'IDENTITY_REDUNDANT') {
    return `совпадающее измерение уже закреплено за идентичностью кейса; проекция=${row.projectedId}`;
  }
  if (row.status === 'MISSING') return `потерян после нормализации: ${row.projectedId}`;
  return `сохранён нормализованной проекцией: ${row.projectedId}`;
}

function reconcileVariants(reference: VariantReference, next: ParityManifest): VariantReconciliation {
  return reconcileAgainstReference(reference, next);
}

/** Обязательный эталон принятого состояния инвентаря вариантов. */
async function readVariantReference(): Promise<VariantReference> {
  if (!await exists(variantReferencePath)) throw new Error('VARIANT_REFERENCE_MISSING');
  try {
    const reference = JSON.parse(await readFile(variantReferencePath, 'utf8')) as Partial<VariantReference>;
    if (typeof reference.revision !== 'string' || !Number.isInteger(reference.variants) || !reference.scenarios || Array.isArray(reference.scenarios)) {
      throw new Error('SCHEMA');
    }
    return reference as VariantReference;
  } catch (error) {
    throw new Error(`VARIANT_REFERENCE_INVALID:${error instanceof SyntaxError ? 'JSON' : 'SCHEMA'}`, { cause: error });
  }
}

/**
 * Поштучная сверка с эталоном: для каждого варианта — что изменилось и по
 * какой причине (закрепление за идентичностью кейса, слияние, умолчание spec,
 * перекрытие CLI, класс ветвления).
 */
function reconcileAgainstReference(reference: VariantReference, next: ParityManifest): VariantReconciliation {
  const boundary = reconcileVariantReference(reference, next, REFERENCE_VALUE_POLICIES);
  const boundaryByScenario = new Map(boundary.scenarios.map(item => [item.scenarioId, item]));
  const nextById = new Map(next.scenarios.map(scenario => [scenario.scenarioId, scenario]));
  const scenarioIds = [...new Set([...Object.keys(reference.scenarios), ...nextById.keys()])];
  const scenarios: ReconciliationEntry[] = [];
  let removedTotal = 0; let addedTotal = 0; let keptTotal = 0; let previousTotal = 0;
  let normalizedExpected = 0; let normalizedMissing = 0; let normalizedExtra = 0;
  for (const scenarioId of scenarioIds) {
    const scenario = nextById.get(scenarioId);
    const before = reference.scenarios[scenarioId] ?? {};
    previousTotal += Object.keys(before).length;
    const normalized = boundaryByScenario.get(scenarioId);
    if (!normalized) throw new Error(`REFERENCE_RECONCILIATION_MISSING:${scenarioId}`);
    const beforeIds = new Set(Object.keys(before));
    const after = scenario?.variants ?? [];
    const afterIds = new Set(after.map(variant => variant.id));
    const rows = new Map(normalized.rows.map(row => [row.sourceId, row]));
    const mapping: VariantMapping = {
      removed: Object.keys(before).filter(id => !afterIds.has(id)).map(id => ({
        id,
        reason: scenario ? removedReason(before[id] ?? {}, scenario, rows.get(id)) : `сценарий отсутствует в manifest; потерян после нормализации: ${id}`
      })),
      added: after.filter(variant => !beforeIds.has(variant.id)).map(variant => ({ id: variant.id, reason: variantReason(variant, scenario?.axes ?? []) })),
      kept: after.filter(variant => beforeIds.has(variant.id)).length,
      normalizedExpected: normalized.expectedIds.length,
      normalizedMissing: normalized.missingIds.length,
      normalizedExtra: normalized.extraIds.length
    };
    removedTotal += mapping.removed.length; addedTotal += mapping.added.length; keptTotal += mapping.kept;
    normalizedExpected += mapping.normalizedExpected;
    normalizedMissing += mapping.normalizedMissing;
    normalizedExtra += mapping.normalizedExtra;
    if (mapping.removed.length || mapping.added.length) {
      scenarios.push({ scenarioId, removed: mapping.removed, added: mapping.added, kept: mapping.kept });
    }
  }
  return { scenarios, totals: {
    previous: previousTotal,
    next: next.scenarios.reduce((total, scenario) => total + scenario.variants.length, 0),
    removed: removedTotal, added: addedTotal, kept: keptTotal,
    normalizedExpected, normalizedMissing, normalizedExtra
  } };
}

/**
 * Пояснение варианта: какие оси приходят из умолчания spec, а какие — из
 * перекрытия CLI. Используется для поштучной сверки инвентаря вариантов.
 */
function variantReason(variant: ParityScenario['variants'][number], axes: ParityScenario['axes']): string {
  const parts: string[] = [];
  for (const [name, value] of Object.entries(variant.dimensions)) {
    const axis = axes.find(item => item.name === name);
    if (!axis) { parts.push(`${name}=${value}: ось не объявлена`); continue; }
    parts.push(`${name}=${value}: ${axis.baseline.includes(value) ? 'умолчание spec' : 'перекрытие CLI'}`);
  }
  return parts.length ? parts.join('; ') : 'без измерений';
}

/** Точное совпадение окружения по ключам: лишние ключи профиля допустимы. */
function projectsEnv(profileEnv: Record<string, string>, observedEnv: Record<string, string>): boolean {
  return Object.entries(observedEnv).every(([key, value]) => profileEnv[key] === value);
}

interface AuditContext {
  baseline: Baseline;
  gaps: ParityGap[];
  sourceOf: (file: string) => Promise<string | undefined>;
  fileCases: Map<string, string[]>;
  entrypointsByScenario: Map<string, string[]>;
  cliLegacyIds: Map<string, string[]>;
  scenarioIdOf: Map<string, string>;
  selectorContract: Map<string, DeclarativeContract>;
  inventoryContract: Map<string, DeclarativeContract>;
  inventoryConfirmed: Set<string>;
  caseIdentities: Map<string, CaseIdentities>;
  provenanceByName: Map<string, { kinds: Set<string>; bases: string[] }>;
}

/** Чтение исходников с кэшем; отсутствующий файл фиксируется как gap. */
async function sourceReader(gaps: ParityGap[]): Promise<(file: string) => Promise<string | undefined>> {
  const cache = new Map<string, string>();
  return async (file: string): Promise<string | undefined> => {
    const key = normalize(file);
    const cached = cache.get(key);
    if (cached !== undefined) return cached || undefined;
    const absolute = path.join(root, key);
    if (!await exists(absolute)) {
      cache.set(key, '');
      gaps.push({ code: 'SOURCE_MISSING', detail: key });
      return undefined;
    }
    const source = await readFile(absolute, 'utf8');
    cache.set(key, source);
    return source;
  };
}

/** Соответствие файлов спецификаций и идентификаторов случаев baseline. */
function buildFileCases(baseline: Baseline): Map<string, string[]> {
  const fileCases = new Map<string, string[]>();
  for (const file of baseline.files) fileCases.set(normalize(file.file), [...file.caseIds]);
  for (const item of baseline.productCases) {
    for (const alias of [normalize(item.legacyFile), normalize(item.physicalFile)]) {
      const list = fileCases.get(alias) ?? [];
      if (!list.includes(item.legacyId)) list.push(item.legacyId);
      fileCases.set(alias, list);
    }
  }
  return fileCases;
}

/** Инвентарь конфигураций или каталогов, которыми управляет точка входа. */
async function collectCliInventory(
  source: string,
  file: string,
  declaredInventory: DeclarativeContract | undefined,
  context: AuditContext
): Promise<{ profiles: CliEnvProfile[]; inventory: CliInventory | undefined; unresolved: string[] }> {
  const profiles: CliEnvProfile[] = [];
  const unresolved: string[] = [];
  const scanned = await scanImportedModules(source, file, declaredInventory, context);
  profiles.push(...scanned.profiles);
  unresolved.push(...scanned.unresolved);
  let inventory = scanned.inventory;
  if (declaredInventory && !inventory) {
    const moduleSource = await context.sourceOf(declaredInventory.module ?? '');
    const catalogue = moduleSource ? parseCatalogueEntries(moduleSource, declaredInventory.exportName ?? '') : undefined;
    if (catalogue) {
      inventory = {
        module: declaredInventory.module as string,
        exportName: declaredInventory.exportName as string,
        field: declaredInventory.field as string,
        entries: catalogue
      };
    }
  }
  if (declaredInventory && inventory) {
    if (!inventoryMatchesObservation(inventory, declaredInventory.entries ?? [])) {
      context.gaps.push({ code: 'CLI_INVENTORY_MISMATCH', detail: `${file}: инвентарь ${inventory.exportName} не совпадает с наблюдением` });
    } else {
      context.inventoryConfirmed.add(file);
    }
    for (const reason of [...unresolved]) {
      if (!reason.startsWith('TRANSITIVE_PROFILES:')) continue;
      if (reason.split(':')[1] === inventory.module) unresolved.splice(unresolved.indexOf(reason), 1);
    }
  }
  return { profiles, inventory, unresolved };
}

/** Обход импортов точки входа: конфигурации и каталоги. */
async function scanImportedModules(
  source: string,
  file: string,
  declaredInventory: DeclarativeContract | undefined,
  context: AuditContext
): Promise<{ profiles: CliEnvProfile[]; inventory: CliInventory | undefined; unresolved: string[] }> {
  const profiles: CliEnvProfile[] = [];
  const unresolved: string[] = [];
  let inventory: CliInventory | undefined;
  for (const match of source.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
    const target = moduleTarget(file, match[1] as string);
    const moduleSource = await context.sourceOf(target);
    if (!moduleSource) continue;
    const imported = parseInvocationModule(moduleSource);
    if (imported.length) {
      profiles.push(...imported);
      unresolved.push(`TRANSITIVE_PROFILES:${target}:${imported.length}`);
      if (declaredInventory?.module === target) inventory = inventoryFromProfiles(target, declaredInventory, imported);
      continue;
    }
    const catalogue = parseCatalogueEntries(moduleSource, 'USER_CHART_TYPE_CATALOG');
    if (catalogue) inventory = { module: target, exportName: 'USER_CHART_TYPE_CATALOG', field: 'chartType', entries: catalogue };
  }
  return { profiles, inventory, unresolved };
}

function inventoryFromProfiles(module: string, declared: DeclarativeContract, imported: CliEnvProfile[]): CliInventory {
  return {
    module,
    exportName: declared.exportName ?? 'MAC_CANDIDATE_CONFIGURATIONS',
    field: declared.field ?? 'id',
    entries: imported.map(profile => ({ id: profile.id, values: Object.fromEntries(Object.entries(profile.env).sort()) }))
  };
}

/** Сравнение объявленного инвентаря с независимым наблюдением. */
function inventoryMatchesObservation(inventory: CliInventory, observed: Array<{ id: string; values: Record<string, string> }>): boolean {
  const normalizeValues = (values: Record<string, string>): string => JSON.stringify(Object.entries(values).sort());
  if (observed.length !== inventory.entries.length) return false;
  return observed.every(item => {
    const match = inventory.entries.find(candidate => candidate.id === item.id);
    return match !== undefined && normalizeValues(match.values) === normalizeValues(item.values);
  });
}

/** Селекторы точки входа: объявленные, динамическое правило и голые имена. */
async function resolveCliSelectors(
  source: string,
  parsed: ReturnType<typeof parseCliInvocation>,
  selectorRule: DeclarativeContract | undefined,
  context: AuditContext
): Promise<{ selectorCandidates: string[]; scenarioIds: string[]; unresolved: string[] }> {
  const selectorCandidates = [...parsed.selectors];
  const unresolved: string[] = [];
  applySelectorRule(parsed, selectorRule, selectorCandidates, context);
  for (const bare of parsed.bareSelectors) {
    const candidate = await resolveBareSelector(bare);
    if (candidate && !selectorCandidates.includes(candidate)) selectorCandidates.push(candidate);
    else if (!candidate) unresolved.push(`UNRESOLVED_BARE_SPEC:${bare}`);
  }
  const scenarioIds: string[] = [];
  for (const selector of selectorCandidates) {
    const matched = matchCases(selector, context);
    if (!matched) {
      if (!selectorRule) unresolved.push(`NO_MATCHING_CASE:${selector}`);
      continue;
    }
    for (const id of matched) if (!scenarioIds.includes(id)) scenarioIds.push(id);
  }
  return { selectorCandidates, scenarioIds, unresolved };
}

/** Объявленное правило динамического выбора сверяется с разбором. */
function applySelectorRule(
  parsed: ReturnType<typeof parseCliInvocation>,
  selectorRule: DeclarativeContract | undefined,
  selectorCandidates: string[],
  context: AuditContext
): void {
  if (!selectorRule || !parsed.dynamicSelectors.length) return;
  const declared = parsed.dynamicSelectors.some(rule => rule.directory === selectorRule.directory && rule.pattern === selectorRule.pattern);
  if (!declared) {
    context.gaps.push({ code: 'CLI_SELECTOR_RULE_MISMATCH', detail: `правило выбора ${JSON.stringify(selectorRule.directory)} не объявлено разбором` });
  }
  for (const selected of selectorRule.files ?? []) {
    const candidate = `${selectorRule.directory}/${selected}`;
    if (!selectorCandidates.includes(candidate)) selectorCandidates.push(candidate);
  }
}

async function resolveBareSelector(bare: string): Promise<string | undefined> {
  for (const directory of ['tests/r7-desktop', 'tests/r7-macos', 'tests/desktop-office', 'tests/inventory', 'tests/webview', 'tests/contract', 'tests/unit']) {
    const relative = `${directory}/${bare}`;
    if (await exists(path.join(root, relative))) return relative;
  }
  return undefined;
}

function matchCases(selector: string, context: AuditContext): string[] | undefined {
  const direct = context.fileCases.get(selector);
  if (direct) return direct;
  const byPhysical = context.baseline.productCases.filter(item => normalize(item.physicalFile) === selector).map(item => item.legacyId);
  return byPhysical.length ? byPhysical : undefined;
}

/** Полный разбор одной точки входа CLI. */
async function auditCliEntry(entry: BaselineCli, context: AuditContext): Promise<CliEntryAudit> {
  const file = normalize(entry.file);
  const name = file.replace('scripts/run-r7-', '').replace(/\.ts$/, '');
  const source = await context.sourceOf(file);
  if (source === undefined) {
    return { file, sha256: entry.sha256, projects: [], selectors: [], envNames: [], argvModes: [], variants: [], profiles: [], scenarioIds: [], dynamicSelectors: [], openAxes: [], unresolved: ['SOURCE_MISSING'] };
  }
  if (sha256(source) !== entry.sha256) context.gaps.push({ code: 'CLI_HASH_DRIFT', detail: `${file}: baseline ${entry.sha256}` });
  const parsed = parseCliInvocation(source);
  const selectorRule = context.selectorContract.get(name);
  const inventoryResult = await collectCliInventory(source, file, context.inventoryContract.get(name), context);
  const selectors = await resolveCliSelectors(source, parsed, selectorRule, context);
  const provenance = aggregateProvenance(context.provenanceByName.get(name));
  const profiles = [...parsed.profiles, ...inventoryResult.profiles];
  const unresolved = [...parsed.unresolved, ...inventoryResult.unresolved, ...selectors.unresolved];
  if (!selectors.selectorCandidates.length && !selectorRule && !inventoryResult.inventory) {
    unresolved.push(source.includes('@playwright') ? 'DYNAMIC_SPEC_SELECTION' : 'NON_PLAYWRIGHT_RUNNER');
  }
  if (parsed.argvModes.includes('argv-positional') && !profiles.length && !inventoryResult.inventory) {
    unresolved.push(parsed.envNames.some(name => /CASES|LIMIT|FILTER/.test(name)) ? 'ARGV_SELECTION_FILTER' : 'ARGV_VARIANTS_NOT_STATIC');
  }
  context.cliLegacyIds.set(file, [...selectors.scenarioIds]);
  for (const id of selectors.scenarioIds) {
    const entrypoints = context.entrypointsByScenario.get(id) ?? [];
    if (!entrypoints.includes(file)) entrypoints.push(file);
    context.entrypointsByScenario.set(id, entrypoints);
  }
  return buildCliAudit(file, source, parsed, profiles, selectors, inventoryResult.inventory, unresolved, provenance, context);
}

/** Сборка записи точки входа CLI для manifest. */
function buildCliAudit(
  file: string,
  source: string,
  parsed: ReturnType<typeof parseCliInvocation>,
  profiles: CliEnvProfile[],
  selectors: { selectorCandidates: string[]; scenarioIds: string[] },
  inventory: CliInventory | undefined,
  unresolved: string[],
  provenance: { kind: 'requirement' | 'implementation-coupled'; basis: string } | undefined,
  context: AuditContext
): CliEntryAudit {
  return {
    file, sha256: sha256(source), projects: parsed.projects, selectors: selectors.selectorCandidates,
    envNames: parsed.envNames, argvModes: parsed.argvModes,
    variants: variantKnobAxes(profiles).map(axis => ({ name: axis.name, values: axis.values })),
    profiles, scenarioIds: selectors.scenarioIds.map(id => context.scenarioIdOf.get(id) ?? id),
    dynamicSelectors: parsed.dynamicSelectors, openAxes: parsed.openAxes, unresolved,
    ...(inventory ? { inventory } : {}),
    ...(parsed.licenseLock ? { licenseLock: parsed.licenseLock } : {}),
    ...(provenance ? { provenance } : {})
  };
}

/**
 * Идентичность кейса: значения осей, которыми спецификация порождает сам кейс.
 * Кейс объявляет собственное значение оси, а не весь набор значений.
 */
interface CaseIdentityEntry { identity: Record<string, string>; axes: Set<string>; }
interface CaseIdentities {
  byTitle: Map<string, CaseIdentityEntry>;
  fileAxes: Set<string>;
}

async function caseIdentities(file: string, source: string, axisValues: Map<string, string[]>): Promise<CaseIdentities> {
  const byTitle = new Map<string, CaseIdentityEntry>();
  const fileAxes = new Set<string>();
  const generations = parseCaseGenerations(source);
  for (const generation of generations) {
    for (const loop of generation.loops) if (loop.axis) fileAxes.add(loop.axis);
  }
  for (const generation of generations) {
    const constants = resolveTemplateConstants(source, generation.template);
    for (const combination of caseCombinations(generation.loops)) {
      const title = renderCaseTitle(generation.template, { ...constants, ...combination });
      const identity: Record<string, string> = {};
      const axes = new Set<string>();
      for (const loop of generation.loops) {
        if (!loop.axis) {
          identity[loop.variable] = combination[loop.variable] as string;
          continue;
        }
        identity[loop.axis] = combination[loop.variable] as string;
        axes.add(loop.axis);
      }
      for (const axis of fileAxes) {
        if (axes.has(axis) || axis in identity) continue;
        const literal = literalAxisValue(title, axisValues.get(axis) ?? []);
        if (literal === undefined) continue;
        identity[axis] = literal;
        axes.add(axis);
      }
      if (!byTitle.has(title)) byTitle.set(title, { identity, axes });
    }
  }
  return { byTitle, fileAxes };
}

/** Значение оси, закреплённое литералом в названии кейса (целое совпадение по границам). */
function literalAxisValue(title: string, values: string[]): string | undefined {
  const found: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const pattern = new RegExp(`(^|[^A-Za-z0-9])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9]|$)`);
    if (pattern.test(title)) found.push(value);
  }
  return found.length === 1 ? found[0] : undefined;
}

/** Сценарии baseline: оси, варианты и точки входа. */
async function buildScenarios(
  baseline: Baseline,
  context: AuditContext,
  profilesByScenario: Map<string, CliEnvProfile[]>,
  oracle: OracleAudit,
  portability: PortabilityContext
): Promise<ParityScenario[]> {
  const envClosureCache = new Map<string, string[]>();
  const envClosure = async (file: string): Promise<string[]> => {
    const cached = envClosureCache.get(file);
    if (cached) return cached;
    const files = await transitiveImports(root, [file]);
    envClosureCache.set(file, files);
    return files;
  };
  const scenarios: ParityScenario[] = [];
  for (const item of baseline.productCases) {
    scenarios.push(await buildScenario(item, context, profilesByScenario, oracle, envClosure, portability));
  }
  scenarios.sort((left, right) => left.legacyId.localeCompare(right.legacyId));
  return scenarios;
}

/**
 * Решения о применимости по всем профилям: оценка переносимости и решение.
 *
 * Решение по macOS-профилям остаётся предложением Windows-писателя: окончательный
 * статус подтверждает Mac-писатель.
 */
async function buildApplicability(
  physical: string, hosts: ParityScenario['hosts'], legacyId: string, portability: PortabilityContext
): Promise<ParityScenario['applicability']> {
  const applicability: ParityScenario['applicability'] = {};
  for (const profile of PARITY_PROFILES) {
    const assessment = await scenarioAssessment(physical, profile, portability);
    applicability[profile.id] = decideApplicability({ legacyId, hosts, physicalFile: physical, assessment }, profile);
  }
  return applicability;
}

/**
 * Оценка переносимости сценария к профилю: три класса доказательств.
 * Исходник и привязка платформы считаются один раз на файл и платформу.
 */
async function scenarioAssessment(
  physical: string,
  profile: TargetProfile,
  portability: PortabilityContext
): Promise<PortabilityAssessment> {
  let analysis = portability.analysis.get(physical);
  if (!analysis) {
    analysis = await analyzeScenarioSource(root, physical, portability.registry);
    portability.analysis.set(physical, analysis);
  }
  const key = `${physical}|${profile.platform}`;
  let binding = portability.binding.get(key);
  if (!binding) {
    binding = await applyPlatformBinding(root, physical, profile.platform, portability.registry, portability.fixtures);
    portability.binding.set(key, binding);
  }
  const target: ProfileTarget = { id: profile.id, platform: profile.platform, host: profile.host, payloadKind: profile.payloadKind };
  return assessPortability(root, physical, target, portability.registry, analysis, binding);
}

/**
 * Решения о применимости по профилям: числа статусов и авторов решений.
 * Счётчик не заменяет сверку идентификаторов, но даёт таблицу для отчёта.
 */
export function applicabilityByProfile(manifest: ParityManifest): Record<string, Record<string, number>> {
  const table: Record<string, Record<string, number>> = {};
  for (const profile of manifest.profiles) {
    const counts: Record<string, number> = { APPLICABLE: 0, NOT_APPLICABLE: 0, DISCOVERY_REQUIRED: 0, UNKNOWN: 0 };
    const proposed: Record<string, number> = { APPLICABLE: 0, NOT_APPLICABLE: 0, DISCOVERY_REQUIRED: 0 };
    for (const scenario of manifest.scenarios) {
      const decision = scenario.applicability[profile.id];
      if (!decision) continue;
      counts[decision.status] = (counts[decision.status] ?? 0) + 1;
      if (decision.proposed) proposed[decision.proposed.status] = (proposed[decision.proposed.status] ?? 0) + 1;
    }
    table[profile.id] = { ...counts, proposed: Object.values(proposed).reduce((total, value) => total + value, 0) };
    if (Object.values(proposed).some(value => value > 0)) {
      table[profile.id] = { ...counts, proposedApplicable: proposed.APPLICABLE ?? 0, proposedDiscoveryRequired: proposed.DISCOVERY_REQUIRED ?? 0 };
    }
  }
  return table;
}

/** Сводные числа инвентаря паритета. */
function buildSummary(manifest: ParityManifest, baseline: Baseline, oracle: OracleAudit): Record<string, unknown> {
  const baselineIds = new Set(baseline.productCases.map(item => item.legacyId));
  const manifestIds = new Set(manifest.scenarios.map(item => item.legacyId));
  const variants = manifest.scenarios.reduce((total, item) => total + item.variants.length, 0);
  const cells = manifest.scenarios.reduce((total, item) => total + item.variants.length * manifest.profiles.length, 0);
  return {
    revision: manifest.revision, frameworkSha: manifest.frameworkSha, contentDigest: manifest.contentDigest,
    scenarios: manifest.scenarios.length, prerequisites: manifest.prerequisites.length,
    cliEntries: manifest.cliEntries.length, variants, axes: manifest.scenarios.reduce((total, item) => total + item.axes.length, 0),
    potentialCells: cells, profiles: manifest.cliEntries.reduce((total, item) => total + item.profiles.length, 0),
    baselineIds: [...baselineIds].filter(id => manifestIds.has(id)).length,
    gaps: manifest.gaps.length,
    oracle: {
      contracts: oracle.contracts, confirmedVariants: oracle.confirmedVariants,
      uncoveredVariants: oracle.uncoveredVariants, absentFiles: oracle.absentFiles,
      mismatches: oracle.mismatches, confirmedByFile: oracle.confirmedByFile
    },
    openAxes: manifest.cliEntries.reduce((total, item) => total + item.openAxes.length, 0),
    applicabilityByProfile: applicabilityByProfile(manifest),
    gapsByCode: Object.fromEntries([...new Set(manifest.gaps.map(item => item.code))].map(code => [code, manifest.gaps.filter(item => item.code === code).length]))
  };
}

/** Причина неполноты с перечнем затронутых сценариев. */
interface CompletenessReason { code: string; count: number; scenarios: string[]; detail: string; }

/** Причины незавершённости: явный перечень со сценариями, а не флаг. */
function buildCompleteness(
  manifest: ParityManifest,
  baseline: Baseline,
  summary: Record<string, unknown>,
  reconciliation: { missing: string[]; duplicated: string[]; files: FileReconciliation[] }
): { status: 'COMPLETE' | 'INCOMPLETE'; reasons: CompletenessReason[] } {
  const reasons: CompletenessReason[] = [];
  const add = (code: string, scenarios: string[], detail: string): void => {
    if (!scenarios.length) return;
    reasons.push({ code, count: scenarios.length, scenarios: scenarios.slice(0, 12), detail });
  };
  const baselineIds = new Set(baseline.productCases.map(item => item.legacyId));
  const manifestIds = new Set(manifest.scenarios.map(item => item.legacyId));
  if (manifest.scenarios.length !== baseline.productCases.length) {
    reasons.push({ code: 'SCENARIO_COUNT_MISMATCH', count: Math.abs(manifest.scenarios.length - baseline.productCases.length), scenarios: [], detail: `в манифесте ${manifest.scenarios.length}, в baseline ${baseline.productCases.length}` });
  }
  add('BASELINE_ID_LOST', [...baselineIds].filter(id => !manifestIds.has(id)), 'идентификатор baseline отсутствует в манифесте');
  if (manifest.cliEntries.length !== baseline.cliEntries.length) {
    reasons.push({ code: 'CLI_COUNT_MISMATCH', count: Math.abs(manifest.cliEntries.length - baseline.cliEntries.length), scenarios: [], detail: `в манифесте ${manifest.cliEntries.length}, в baseline ${baseline.cliEntries.length}` });
  }
  add('NO_ENTRYPOINT', manifest.scenarios.filter(item => !item.entrypoints.length).map(item => item.scenarioId), 'у сценария нет точки входа');
  add('UNRESOLVED_VARIANTS', manifest.cliEntries.filter(item => item.unresolved.length).map(item => item.file), 'точка входа имеет неразрешённые причины');
  add('MANIFEST_GAPS', manifest.gaps.map(item => `${item.code}:${item.detail}`), 'в манифесте есть gaps');
  add('APPLICABILITY_PENDING', manifest.scenarios.filter(item => Object.values(item.applicability).some(decision => decision.status === 'UNKNOWN' || decision.status === 'DISCOVERY_REQUIRED')).map(item => item.scenarioId), 'применимость не оценена');
  add('ORACLE_PENDING', manifest.scenarios.filter(item => item.oracle.status !== 'INDEPENDENT_CONFIRMED').map(item => item.scenarioId), 'product oracle не подтверждён');
  add('VARIANT_ORACLE_PENDING', manifest.scenarios.filter(item => item.variants.some(variant => variant.attestation !== 'INDEPENDENT_CONFIRMED')).map(item => item.scenarioId), 'варианты не подтверждены независимым наблюдением');
  add('OPEN_AXES_DECLARED', manifest.cliEntries.filter(item => item.openAxes.length).map(item => item.file), 'оси с открытым пространством значений');
  add('MIGRATION_PENDING', manifest.scenarios.filter(item => item.migration !== 'PORTED').map(item => item.scenarioId), 'миграция не начата');
  for (const scenario of manifest.scenarios) {
    const literals = scenario.axes.filter(axis => axis.evidence === 'cli-literal');
    const missing = literals.filter(axis => !scenario.variants.some(variant => Object.hasOwn(variant.dimensions, axis.name)));
    if (missing.length) add(`VARIANT_EXPANSION_UNPROVEN:${scenario.legacyId}`, [scenario.scenarioId], `оси не отражены в вариантах: ${missing.map(axis => axis.name).join(', ')}`);
  }
  add('BASELINE_CASE_MISSING', reconciliation.missing, 'случай baseline не представлен в манифесте');
  add('BASELINE_ID_LOST', reconcileBaselineIds(manifest, baseline.productCases.map(item => item.legacyId)).missing, 'идентификатор baseline отсутствует в манифесте');
  add('BASELINE_CASE_DUPLICATED', reconciliation.duplicated, 'идентификатор случая встречается несколько раз');
  return { status: reasons.length ? 'INCOMPLETE' : 'COMPLETE', reasons };
}

/** Причины незавершённости структуры инвентаря. */

/** Причины незавершённости по сценариям: применимость, oracle, миграция. */

/** Причины незавершённости сверки с матрицей случаев baseline. */

/** Свежесть manifest относительно проверенного файла и поштучная сверка вариантов. */
async function reportFreshness(validated: ParityManifest, baseline: Baseline, shouldBuild: boolean): Promise<{ status: string; report: Record<string, unknown> }> {
  let freshness: Record<string, unknown> = { status: 'NOT_BUILT' };
  const extra: Record<string, unknown> = {};
  if (!await exists(manifestPath)) return { status: 'NOT_BUILT', report: extra };
  const checkedInRaw = await readFile(manifestPath, 'utf8');
  let checkedIn: ParityManifest | undefined;
  try { checkedIn = parseParityManifest(JSON.parse(checkedInRaw)); }
  catch (error) { freshness = { status: 'INVALID', reason: String(error) }; }
  if (checkedIn) {
    const reference = await readVariantReference();
    const reconciliation = reconcileVariants(reference, validated);
    extra.reconciliation = reconciliation.totals;
    extra.reconciliationReference = reference.revision;
    const reconciliationPath = path.join(root, '.reports/platform-parity-reconciliation.json');
    await mkdir(path.dirname(reconciliationPath), { recursive: true });
    await writeFile(reconciliationPath, JSON.stringify({ revision: validated.revision, previousRevision: checkedIn.revision, ...reconciliation }, null, 1) + '\n', 'utf8');
    const inventory = variantInventory(validated, baseline);
    const inventoryPath = path.join(root, '.reports/platform-parity-variant-inventory.json');
    await writeFile(inventoryPath, JSON.stringify({ revision: validated.revision, ...inventory }, null, 1) + '\n', 'utf8');
    const drift = reconciliation.totals.normalizedMissing > 0 ? 'REFERENCE_MISMATCH' :
      manifestContentKey(checkedIn) === manifestContentKey(validated) ? 'FRESH' : 'DRIFT';
    freshness = {
      status: drift, checkedInRevision: checkedIn.revision, checkedInDigest: checkedIn.contentDigest,
      rebuiltRevision: validated.revision, rebuiltDigest: validated.contentDigest,
      frameworkShaBase: validated.frameworkSha,
      frameworkShaNote: 'базовый коммит исходников на момент сборки манифеста; не коммит, содержащий манифест, и не признак устаревания receipt',
      changedGroups: changedContentGroups(checkedIn, validated)
    };
  }
  if (shouldBuild && freshness.status !== 'FRESH') {
    await writeFile(manifestPath, JSON.stringify(validated, null, 2) + '\n');
    extra.written = path.relative(root, manifestPath).replaceAll('\\', '/');
  }
  return { status: String(freshness.status), report: { freshness, ...extra } };
}

/** Режим запуска проверки. */
function readOptions(): { modes: string[]; shouldBuild: boolean; wantsFreshness: boolean; receiptsPath?: string } {
  const modes = MODES.filter(mode => process.argv.includes(mode));
  const receiptsIndex = process.argv.indexOf('--receipts');
  const receiptsPath = receiptsIndex >= 0 ? process.argv[receiptsIndex + 1] : undefined;
  const known = [...(MODES as readonly string[]), '--receipts'];
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index] as string;
    if (flag === '--receipts') { index += 1; continue; }
    if (!known.includes(flag)) throw new Error(`Неизвестный аргумент: ${flag}`);
  }
  if (receiptsIndex >= 0 && !receiptsPath) throw new Error('Для --receipts нужен путь к файлу receipts');
  return {
    modes: [...modes],
    shouldBuild: !modes.length || modes.includes('--verify'),
    wantsFreshness: !modes.length || modes.includes('--check') || modes.includes('--verify'),
    ...(receiptsPath ? { receiptsPath } : {})
  };
}

/** Receipts фактических прогонов: источник оценки полноты по сценариям. */
async function readReceipts(file: string | undefined, manifest: ParityManifest): Promise<{ receipts: ParityReceipt[]; issues: ScenarioIssue[] }> {
  if (!file) return { receipts: [], issues: [] };
  if (!await exists(file)) throw new Error(`Нет receipts: ${file}`);
  const raw = JSON.parse(await readFile(file, 'utf8')) as unknown;
  const list = (Array.isArray(raw) ? raw : [raw]) as Array<{ cells?: Array<{ scenarioId?: string }> }>;
  const receipts: ParityReceipt[] = [];
  const issues: ScenarioIssue[] = [];
  for (const item of list) {
    try {
      receipts.push(parseParityReceipt(item, manifest));
    } catch (error) {
      const message = String(error);
      const scenarios = [...new Set((item.cells ?? []).map(cell => cell.scenarioId).filter((id): id is string => typeof id === 'string'))];
      issues.push({
        code: message.includes('STALE') ? 'STALE_RECEIPT' : 'PAYLOAD_MISMATCH',
        scenarioId: scenarios[0] ?? 'unknown',
        detail: `receipt отклонён: ${message}`
      });
    }
  }
  return { receipts, issues };
}

/** Сборка manifest из инвентаря. */
async function assembleManifest(
  baseline: Baseline,
  baselineRaw: Buffer,
  scenarios: ParityScenario[],
  cliAudits: CliEntryAudit[],
  gaps: ParityGap[]
): Promise<ParityManifest> {
  const inputs = await contentInputs(baseline);
  const digest = contentDigest(inputs);
  return {
    version: 2, revision: manifestRevision(digest), frameworkSha: await frameworkSha(),
    baselineSha256: sha256(baselineRaw), contentDigest: digest, contentInputs: inputs,
    profiles: PARITY_PROFILES.map(item => ({ ...item })),
    scenarios, prerequisites: baseline.frameworkPrerequisites.map(item => ({ id: item.id, file: normalize(item.file), title: item.title })),
    cliEntries: cliAudits,
    gaps: gaps.sort((left, right) => `${left.code}:${left.detail}`.localeCompare(`${right.code}:${right.detail}`))
  };
}

async function main(): Promise<void> {
  const { modes, shouldBuild, wantsFreshness, receiptsPath } = readOptions();
  if (!await exists(baselinePath)) throw new Error(`Нет baseline: ${baselinePath}`);
  const baselineRaw = await readFile(baselinePath);
  const baseline = JSON.parse(baselineRaw.toString('utf8')) as Baseline;
  const gaps: ParityGap[] = [];
  const portable = await portableContracts();
  const context = await buildAuditContext(baseline, gaps, portable);
  for (const contract of portable.contracts) {
    const provenance = provenanceOf({ name: contract.name, stdout: (contract.stdout ?? []) as unknown as Array<{ event?: string; args?: string[] }> });
    const aggregate = context.provenanceByName.get(contract.name) ?? { kinds: new Set<string>(), bases: [] as string[] };
    aggregate.kinds.add(provenance.kind);
    aggregate.bases.push(provenance.basis);
    context.provenanceByName.set(contract.name, aggregate);
  }
  const cliAudits = await auditCliEntries(baseline, context);
  const oracle = verifyContracts(portable.contracts, cliAudits, gaps, context.inventoryConfirmed);
  const profilesByScenario = collectProfilesByScenario(cliAudits, context);
  const portability = await buildPortabilityContext(gaps);
  const scenarios = await buildScenarios(baseline, context, profilesByScenario, oracle, portability);
  const manifest = await assembleManifest(baseline, baselineRaw, scenarios, cliAudits, gaps);
  const validated = parseParityManifest(manifest);
  const summary = buildSummary(validated, baseline, oracle);
  const baselineReconciliation = reconcileBaseline(validated, baseline);
  const completeness = buildCompleteness(validated, baseline, summary, baselineReconciliation);
  const scenarioEvaluation = await collectScenarioEvaluation(validated, receiptsPath);
  await writePortabilityArtifact(portability, validated);
  const report = buildReport(summary, completeness, baselineReconciliation, scenarioEvaluation);
  Object.assign(report, portabilityReport(portability));
  if (wantsFreshness) {
    const freshness = await reportFreshness(validated, baseline, shouldBuild);
    Object.assign(report, freshness.report);
  }
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  const drift = (report.freshness as { status?: string } | undefined)?.status;
  if (modes.includes('--check') || modes.includes('--verify')) process.exitCode = drift === 'FRESH' ? 0 : 1;
  if (modes.includes('--completeness') || modes.includes('--verify')) {
    if (!process.exitCode) process.exitCode = completeness.status === 'COMPLETE' ? 0 : 2;
  }
}

/**
 * Контекст переносимости: реестр capability, проверка объявлений и фикстуры
 * привязки macOS. Несоответствие объявления — названная gap, а не молчание.
 */
async function buildPortabilityContext(gaps: ParityGap[]): Promise<PortabilityContext> {
  const registry = parseCapabilityRegistry(JSON.parse(await readFile(capabilityRegistryPath, 'utf8')));
  const problems = await verifyCapabilityDeclarations(root, registry);
  for (const problem of problems) gaps.push({ code: 'CAPABILITY_DECLARATION_INVALID', detail: problem });
  const fixtures = await prepareMacFixtures(root, registry).catch((error: unknown) => {
    gaps.push({ code: 'CAPABILITY_FIXTURES_UNAVAILABLE', detail: String((error as Error)?.message ?? error) });
    return undefined;
  });
  return { registry, analysis: new Map(), binding: new Map(), fixtures, problems };
}

/** Сводка переносимости для отчёта аудита. */
function portabilityReport(portability: PortabilityContext): Record<string, unknown> {
  return {
    portability: {
      capabilities: portability.registry.capabilities.map(capability => capability.id),
      payloads: portability.registry.payloads.map(payload => `${payload.kind}→${payload.platform}:${payload.hosts.join('+')}`),
      bindings: Object.fromEntries(Object.entries(portability.registry.platformBindings).map(([platform, binding]) => [platform, binding.kind])),
      declarationProblems: portability.problems,
      analysedFiles: portability.analysis.size
    }
  };
}

/** Артефакт переносимости: исходники, замыкание модулей, привязки и маркеры. */
async function writePortabilityArtifact(portability: PortabilityContext, manifest: ParityManifest): Promise<void> {
  const artifactPath = path.join(root, '.reports/platform-parity-portability.json');
  await mkdir(path.dirname(artifactPath), { recursive: true });
  const files = [...portability.analysis.values()].sort((left, right) => left.file.localeCompare(right.file));
  const payload = {
    revision: manifest.revision,
    generatedAt: new Date().toISOString(),
    capabilities: portability.registry.capabilities,
    payloads: portability.registry.payloads,
    platformBindings: portability.registry.platformBindings,
    windowsApiMarkers: portability.registry.windowsApiMarkers,
    declarationProblems: portability.problems,
    files: files.map(analysis => {
      const bindings: Record<string, unknown> = {};
      for (const platform of ['macos', 'linux'] as const) {
        const binding = portability.binding.get(`${analysis.file}|${platform}`);
        if (!binding) continue;
        bindings[platform] = {
          kind: binding.kind, applied: binding.applied, error: binding.error,
          evidence: binding.evidence, markers: binding.markers
        };
      }
      return {
        file: analysis.file, closure: analysis.closure, boundModules: analysis.boundModules,
        windowsApiMarkers: analysis.windowsApiMarkers, capabilities: analysis.capabilities, bindings
      };
    })
  };
  await writeFile(artifactPath, JSON.stringify(payload, null, 1) + '\n', 'utf8');
}

/** Миграционная карта сценариев по волнам §7 плана. */
function migrationMap(manifest: ParityManifest): { waves: Array<{ wave: number; title: string; scenarios: Array<{ scenarioId: string; legacyId: string; component: string; hosts: string[]; variants: number; entrypoints: string[] }> }> } {
  const waves = MIGRATION_WAVES.map(wave => ({ wave: wave.wave, title: wave.title, scenarios: [] as Array<{ scenarioId: string; legacyId: string; component: string; hosts: string[]; variants: number; entrypoints: string[] }> }));
  for (const scenario of manifest.scenarios) {
    const target = waves.find(wave => wave.wave === scenario.migrationWave) ?? waves[waves.length - 1]!;
    target.scenarios.push({
      scenarioId: scenario.scenarioId, legacyId: scenario.legacyId, component: scenario.component,
      hosts: scenario.hosts, variants: scenario.variants.length, entrypoints: scenario.entrypoints
    });
  }
  return { waves };
}

/** Оценка полноты по сценариям с записью артефакта. */
async function collectScenarioEvaluation(validated: ParityManifest, receiptsPath: string | undefined): Promise<ScenarioEvaluation> {
  const receiptInput = await readReceipts(receiptsPath, validated);
  const evaluation = evaluateScenarios(validated, receiptInput.receipts);
  evaluation.issues.push(...receiptInput.issues);
  evaluation.byCode = Object.fromEntries([...evaluation.issues.reduce((counts, issue) => counts.set(issue.code, (counts.get(issue.code) ?? 0) + 1), new Map<string, number>())]);
  evaluation.total = evaluation.issues.length;
  evaluation.status = evaluation.issues.length ? 'INCOMPLETE' : 'COMPLETE';
  const scenariosPath = path.join(root, '.reports/platform-parity-scenarios.json');
  await mkdir(path.dirname(scenariosPath), { recursive: true });
  await writeFile(scenariosPath, JSON.stringify({ revision: validated.revision, ...evaluation }, null, 1) + '\n', 'utf8');
  const migrationPath = path.join(root, '.reports/platform-parity-migration-map.json');
  await writeFile(migrationPath, JSON.stringify({ revision: validated.revision, ...migrationMap(validated) }, null, 1) + '\n', 'utf8');
  return evaluation;
}

/** Разбор всех точек входа CLI. */
async function auditCliEntries(baseline: Baseline, context: AuditContext): Promise<CliEntryAudit[]> {
  const audits: CliEntryAudit[] = [];
  for (const entry of baseline.cliEntries) audits.push(await auditCliEntry(entry, context));
  return audits;
}

/** Профили инвокации по сценариям: связанные наборы, а не декартов продукт. */
function collectProfilesByScenario(cliAudits: CliEntryAudit[], context: AuditContext): Map<string, CliEnvProfile[]> {
  const profilesByScenario = new Map<string, CliEnvProfile[]>();
  for (const audit of cliAudits) {
    for (const legacyId of context.cliLegacyIds.get(audit.file) ?? []) {
      const list = profilesByScenario.get(legacyId) ?? [];
      list.push(...audit.profiles);
      profilesByScenario.set(legacyId, list);
    }
  }
  return profilesByScenario;
}

/** Отчёт проверки: сводка, полнота и сверка с матрицей случаев baseline. */
function buildReport(
  summary: Record<string, unknown>,
  completeness: { status: 'COMPLETE' | 'INCOMPLETE'; reasons: CompletenessReason[] },
  reconciliation: { files: FileReconciliation[]; missing: string[]; duplicated: string[] },
  scenarioEvaluation: { status: 'COMPLETE' | 'INCOMPLETE'; byCode: Record<string, number>; total: number }
): Record<string, unknown> {
  return {
    summary, completeness,
    scenarioIssues: { status: scenarioEvaluation.status, byCode: scenarioEvaluation.byCode, total: scenarioEvaluation.total },
    baselineReconciliation: {
      files: reconciliation.files.length,
      missing: reconciliation.missing.length,
      duplicated: reconciliation.duplicated.length,
      pinnedFiles: reconciliation.files.filter(file => file.relation === 'pinned').map(file => `${file.file}: ${file.cases} случаев = ${file.expansionProduct} комбинаций`),
      crossCuttingFiles: reconciliation.files.filter(file => file.relation === 'cross-cutting').map(file => `${file.file}: ${file.cases} случаев, ${file.expansionProduct} комбинаций`)
    }
  };
}

/**
 * Provenance точки входа: если хотя бы один контракт фиксирует оркестрацию
 * CLI, весь набор контрактов помечается implementation-coupled.
 */
function aggregateProvenance(aggregate: { kinds: Set<string>; bases: string[] } | undefined): { kind: 'requirement' | 'implementation-coupled'; basis: string } | undefined {
  if (!aggregate) return undefined;
  const coupled = aggregate.bases.length > 0 && aggregate.kinds.has('implementation-coupled');
  return {
    kind: coupled ? 'implementation-coupled' : 'requirement',
    basis: coupled
      ? `оркестрация CLI наблюдается контрактом; основания: ${aggregate.bases.filter(basis => basis.startsWith('оркестрация')).join(' | ').slice(0, 400)}`
      : `исполняемая форма продуктового требования: ${aggregate.bases.join(' | ').slice(0, 300)}`
  };
}

/** Оси и релевантные чтения сценария: транзитивное замыкание импортов спецификации. */
async function scenarioSpecAxes(
  physical: string,
  legacy: string,
  context: AuditContext,
  envClosure: (file: string) => Promise<string[]>
): Promise<{ relevant: Set<string>; specAxes: VariantAxis[] }> {
  const closureFiles = [...new Set([...(await envClosure(physical)), ...(await envClosure(legacy))])];
  const relevant = new Set<string>();
  const specAxes: VariantAxis[] = [];
  for (const dependency of closureFiles) {
    const dependencySource = await context.sourceOf(dependency);
    if (!dependencySource) continue;
    for (const name of parseEnvReads(dependencySource)) relevant.add(name);
    specAxes.push(...parseVariantAxes(dependencySource));
  }
  return { relevant, specAxes };
}

/** Самопроверка идентичности: значение оси обязано присутствовать в названии кейса. */
function checkIdentityAgainstTitle(
  physical: string,
  title: string,
  identity: Record<string, string>,
  context: AuditContext
): void {
  for (const [axis, value] of Object.entries(identity)) {
    if (!/^[A-Z][A-Z0-9_]+$/.test(axis)) continue;
    if (title.includes(value)) continue;
    context.gaps.push({ code: 'CASE_IDENTITY_INCONSISTENT', detail: `${physical}: значение ${axis}=${value} отсутствует в названии кейса «${title.slice(0, 80)}»` });
  }
}

/** Сценарий baseline: идентичность кейса, оси, варианты и точки входа. */
async function buildScenario(
  item: Baseline['productCases'][number],
  context: AuditContext,
  profilesByScenario: Map<string, CliEnvProfile[]>,
  oracle: OracleAudit,
  envClosure: (file: string) => Promise<string[]>,
  portability: PortabilityContext
): Promise<ParityScenario> {
  const physical = normalize(item.physicalFile);
  const legacy = normalize(item.legacyFile);
  const { relevant, specAxes } = await scenarioSpecAxes(physical, legacy, context, envClosure);
  const mergedSpecAxes = mergeSpecAxes(specAxes);
  const profiles = profilesByScenario.get(item.legacyId) ?? [];
  const axisValues = new Map<string, string[]>();
  for (const axis of mergedSpecAxes) axisValues.set(axis.name, axis.values);
  const identities = await scenarioCaseIdentities(physical, context, axisValues);
  const title = item.titlePath[0] ?? item.title;
  const resolved = identities.byTitle.has(title);
  const identityEntry = identities.byTitle.get(title);
  const caseIdentity = identityEntry?.identity ?? {};
  if (identities.fileAxes.size && !resolved) {
    context.gaps.push({ code: 'CASE_IDENTITY_UNRESOLVED', detail: `${physical}: кейс «${title.slice(0, 80)}» не сопоставлен с генератором спецификации` });
  }
  checkIdentityAgainstTitle(physical, title, caseIdentity, context);
  const axes = mergeAxes(mergedSpecAxes, variantKnobAxes(profiles).filter(axis => relevant.has(axis.name)));
  const entrypoints = context.entrypointsByScenario.get(item.legacyId) ?? ['scripts/run-test-suite.ts'];
  const confirmedDims: Array<Record<string, string>> = [];
  for (const entry of entrypoints) confirmedDims.push(...(oracle.confirmedDimensions.get(entry) ?? []));
  const scenarioId = `${normalize(item.legacyFile).split('/')[1] ?? 'r7-desktop'}:${item.legacyId}`;
  const variants = correlateVariants(profiles, axes, relevant, identityEntry?.axes).map(variant => ({
    ...variant,
    attestation: variantAttestation(scenarioId, variant.id, variant.dimensions, confirmedDims)
  }));
  const project = normalize(item.legacyFile).split('/')[1] ?? 'r7-desktop';
  const applicability = await buildApplicability(physical, item.hostBasis as ParityScenario['hosts'], item.legacyId, portability);
  return {
    scenarioId: `${project}:${item.legacyId}`, legacyId: item.legacyId,
    aliases: { titles: item.titlePath.length ? item.titlePath : [item.title], legacyFile: legacy, physicalFile: physical },
    component: item.component, primaryLayer: item.primaryLayer, evidence: item.evidence,
    hosts: item.hostBasis as ParityScenario['hosts'], entrypoints,
    variants, axes, ...scenarioContractDecoration(scenarioId),
    caseIdentity,
    migrationWave: migrationWaveOf(item.component),
    applicability,
    oracle: { status: 'ORACLE_REVIEW_REQUIRED', basis: 'Независимый oracle для целевой платформы не подтверждён' },
    migration: 'NOT_STARTED'
  };
}

function variantAttestation(
  scenarioId: string,
  variantId: string,
  dimensions: Record<string, string>,
  confirmedDimensions: Array<Record<string, string>>
): ParityScenario['variants'][number]['attestation'] {
  if (scenarioId === scaleBreakScenarioId && variantId === 'SLIDER_SCALE_BREAK_CHART_TYPE=line') {
    return 'SOURCE_DERIVED';
  }
  return confirmedDimensions.some(confirmed => projectsEnv(confirmed, dimensions))
    ? 'INDEPENDENT_CONFIRMED'
    : 'SOURCE_DERIVED';
}

function scenarioContractDecoration(
  scenarioId: string
): Pick<ParityScenario, 'criteria' | 'criterionTraceability' | 'cohortObligations' | 'variantContracts'> {
  if (scenarioId !== numberFormatScenarioId) {
    return {
      criteria: ['scenario-assertions'],
      criterionTraceability: [],
      cohortObligations: [],
      variantContracts: scaleBreakContracts(scenarioId)
    };
  }
  return {
    criteria: ['scenario-assertions', ...NUMBER_FORMAT_CASE_OBLIGATIONS.map(entry => entry.criterionId)],
    criterionTraceability: NUMBER_FORMAT_CASE_OBLIGATIONS.map(entry => ({
      criterionId: entry.criterionId,
      caseId: entry.caseId,
      expectedFormat: entry.format,
      evidenceScenarioId: `{chartType}.xlsx.number-format.${entry.caseId}`,
      requiredPhases: ['editorAfterImport', 'editorAfterOleReopen', 'reopenedAfterProcessRestart'],
      diagnosticFields: ['importedModelFormat', 'ooxmlModelFormat']
    })),
    cohortObligations: [{
      id: 'number-format:full-12-one-document',
      criterionIds: NUMBER_FORMAT_CASE_OBLIGATIONS.map(entry => entry.criterionId),
      selectedCases: NUMBER_FORMAT_CASE_OBLIGATIONS.map(entry => entry.caseId),
      cardinality: 'EXACTLY_ONCE',
      documentScope: 'SINGLE_DOCUMENT_SINGLE_RUN',
      requiredBinding: ['scenarioId', 'variantId', 'profileId', 'manifestRevision', 'payloadSha256', 'documentId'],
      status: 'NOT_RUN'
    }],
    variantContracts: []
  };
}

function scaleBreakContracts(scenarioId: string): ParityScenario['variantContracts'] {
  return scenarioId === scaleBreakScenarioId
    ? SCALE_BREAK_VARIANT_CONTRACTS.map(entry => ({ ...entry }))
    : [];
}

/** Объединение осей спецификации: значения, умолчания и признак ветвления. */
function mergeSpecAxes(axes: VariantAxis[]): VariantAxis[] {
  return axes.reduce((accumulator, axis) => mergeAxes(accumulator, [axis]), [] as VariantAxis[]);
}

/** Идентичности кейсов файла: по названию кейса и набор осей идентичности. */
async function scenarioCaseIdentities(file: string, context: AuditContext, axisValues: Map<string, string[]>): Promise<CaseIdentities> {
  const cached = context.caseIdentities.get(file);
  if (cached) return cached;
  const source = await context.sourceOf(file);
  const identities = source
    ? await caseIdentities(file, source, axisValues)
    : { byTitle: new Map<string, CaseIdentityEntry>(), fileAxes: new Set<string>() };
  context.caseIdentities.set(file, identities);
  return identities;
}

async function buildAuditContext(baseline: Baseline, gaps: ParityGap[], portable: { contracts: PortableContract[]; declarative: DeclarativeContract[] }): Promise<AuditContext> {
  const context: AuditContext = {
    baseline, gaps,
    sourceOf: await sourceReader(gaps),
    fileCases: buildFileCases(baseline),
    entrypointsByScenario: new Map<string, string[]>(),
    cliLegacyIds: new Map<string, string[]>(),
    scenarioIdOf: new Map<string, string>(),
    selectorContract: new Map(portable.declarative.filter(item => item.kind === 'selector').map(item => [item.name, item])),
    inventoryContract: new Map(portable.declarative.filter(item => item.kind === 'inventory').map(item => [item.name, item])),
    inventoryConfirmed: new Set<string>(),
    caseIdentities: new Map(),
    provenanceByName: new Map()
  };
  for (const item of baseline.productCases) {
    context.scenarioIdOf.set(item.legacyId, `${normalize(item.legacyFile).split('/')[1] ?? 'r7-desktop'}:${item.legacyId}`);
  }
  return context;
}

await main();
