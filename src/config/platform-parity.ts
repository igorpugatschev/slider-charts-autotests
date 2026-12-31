import type { ArchitectureEvidence, ArchitectureLayer } from './test-architecture.js';
import { NUMBER_FORMAT_CASE_OBLIGATIONS } from '../scenarios/bar/number-format-traceability.js';

/**
 * Контракт паритета платформ: целевые профили, реестр вариантов исполнения,
 * строгий разбор manifest/receipt и независимая оценка покрытия.
 *
 * Единица покрытия — ключ `scenarioId × variantId × profileId × criterion`.
 * Применимость решается по профилю; N/A не входит в знаменатель, но остаётся
 * видимой. Готовность портируемости требует закрытых oracle/migration/gaps,
 * привязанного payload и отсутствия пропусков, сбоев и конфликтов.
 */

export type ParityPlatform = 'windows' | 'macos' | 'linux';
export type ParityDistro = 'windows' | 'macos' | 'debian12' | 'alt11-p11' | 'redos8';
export type ParityHost = 'r7-presentations' | 'r7-spreadsheets' | 'powerpoint' | 'excel';

export function chartPlacement(profile: TargetProfile): 'slide' | 'sheet' {
  return profile.host === 'excel' || profile.host === 'r7-spreadsheets' ? 'sheet' : 'slide';
}
export type ParityOwner = 'windows-linux' | 'macos';
export type ProfileScope = 'PLANNED' | 'DISCOVERY_REQUIRED' | 'QUALIFIED';
export type PayloadKind =
  | 'r7-windows-installer' | 'ms-office-windows'
  | 'r7-macos-pkg' | 'ms-office-macos'
  | 'r7-linux-deb' | 'r7-linux-rpm-alt' | 'r7-linux-rpm-redos';

export interface TargetProfile {
  id: string; platform: ParityPlatform; distro: ParityDistro; host: ParityHost;
  owner: ParityOwner; scopeStatus: ProfileScope; payloadKind: PayloadKind; reason: string;
  hostMapping: HostMapping;
}

/**
 * Соответствие профиля приложению и payload.
 *
 * Профиль объявляет, какое приложение обслуживает его host и каким payload
 * оно доставляется. Объявление не означает подтверждения: подтверждённость
 * payload проверяется отдельно (см. реестр capability), расхождение — названная
 * зависимость, а не молчаливое исключение.
 */
export interface HostMapping { host: ParityHost; payloadKind: PayloadKind; application: string; owner: ParityOwner; }

function payloadKindOf(platform: ParityPlatform, distro: ParityDistro, host: ParityHost): PayloadKind {
  if (platform === 'windows') return host === 'powerpoint' || host === 'excel' ? 'ms-office-windows' : 'r7-windows-installer';
  if (platform === 'macos') return host === 'powerpoint' || host === 'excel' ? 'ms-office-macos' : 'r7-macos-pkg';
  if (distro === 'debian12') return 'r7-linux-deb';
  return distro === 'alt11-p11' ? 'r7-linux-rpm-alt' : 'r7-linux-rpm-redos';
}

const hostReason = (host: ParityHost): string => host === 'r7-spreadsheets'
  ? 'Табличный host подтверждается discovery до объявления применимости'
  : 'Целевой host входит в матрицу переноса';

const hostApplications: Record<ParityHost, string> = {
  'r7-presentations': 'Р-7 Презентации',
  'r7-spreadsheets': 'Р-7 Таблицы',
  'powerpoint': 'Microsoft PowerPoint',
  'excel': 'Microsoft Excel'
};

function profile(id: string, platform: ParityPlatform, distro: ParityDistro, host: ParityHost, scopeStatus: ProfileScope = 'PLANNED'): TargetProfile {
  const payloadKind = payloadKindOf(platform, distro, host);
  return {
    id, platform, distro, host, owner: platform === 'macos' ? 'macos' : 'windows-linux',
    scopeStatus, payloadKind, reason: hostReason(host),
    hostMapping: { host, payloadKind, application: hostApplications[host], owner: platform === 'macos' ? 'macos' : 'windows-linux' }
  };
}

/** 14 целевых профилей: 4 Windows, 4 macOS, 6 Linux (по два приложения на дистрибутив). */
export const PARITY_PROFILES: readonly TargetProfile[] = Object.freeze([
  profile('windows-r7-presentations', 'windows', 'windows', 'r7-presentations'),
  profile('windows-r7-spreadsheets', 'windows', 'windows', 'r7-spreadsheets'),
  profile('windows-powerpoint', 'windows', 'windows', 'powerpoint'),
  profile('windows-excel', 'windows', 'windows', 'excel'),
  profile('macos-r7-presentations', 'macos', 'macos', 'r7-presentations'),
  profile('macos-r7-spreadsheets', 'macos', 'macos', 'r7-spreadsheets', 'DISCOVERY_REQUIRED'),
  profile('macos-powerpoint', 'macos', 'macos', 'powerpoint'),
  profile('macos-excel', 'macos', 'macos', 'excel'),
  profile('linux-debian12-r7-presentations', 'linux', 'debian12', 'r7-presentations'),
  profile('linux-debian12-r7-spreadsheets', 'linux', 'debian12', 'r7-spreadsheets', 'DISCOVERY_REQUIRED'),
  profile('linux-alt11-p11-r7-presentations', 'linux', 'alt11-p11', 'r7-presentations'),
  profile('linux-alt11-p11-r7-spreadsheets', 'linux', 'alt11-p11', 'r7-spreadsheets', 'DISCOVERY_REQUIRED'),
  profile('linux-redos8-r7-presentations', 'linux', 'redos8', 'r7-presentations'),
  profile('linux-redos8-r7-spreadsheets', 'linux', 'redos8', 'r7-spreadsheets', 'DISCOVERY_REQUIRED')
]);

/**
 * Классы доказательств переносимости. Каждый класс проверяется независимо,
 * отсутствие любого из них означает названную зависимость, а не исключение.
 */
export type EvidenceClass = 'assertion-portability' | 'adapter-capability' | 'payload-source-binding';
export interface EvidenceFinding {
  class: EvidenceClass; verdict: 'PASS' | 'FAIL'; detail: string; blockers: string[]; evidence: string[];
}
export interface PortabilityAssessment {
  target: ParityPlatform; classes: EvidenceFinding[]; applicable: boolean;
}
/** Автор решения: предложение Windows-писателя или подтверждение Mac-писателя. */
export type DecisionAuthor = 'windows-proposed' | 'mac-confirmed';
export interface ProposedDecision { status: ApplicabilityStatus; reason: string; author: DecisionAuthor; }
/** Ссылка на подтверждение решения (обязательна для автора mac-confirmed). */
export interface ApplicabilityConfirmation { by: string; reference: string; }

/**
 * Решение о применимости сценария к целевому профилю.
 *
 * N/A допустим только с доказательством: сценарий не относится к host профиля
 * либо host профиля на целевой платформе не существует. Неопределённость
 * применимости остаётся DISCOVERY_REQUIRED и никогда не превращается в N/A.
 *
 * Решение по macOS-профилю не может быть окончательным: автор решения —
 * `windows-proposed`, а окончательный статус подтверждает Mac-писатель
 * (`mac-confirmed` с ссылкой на подтверждение).
 */
export interface ApplicabilityInput {
  legacyId: string; hosts: ParityHost[]; physicalFile: string; assessment?: PortabilityAssessment;
}
export function decideApplicability(input: ApplicabilityInput, profile: TargetProfile): ApplicabilityDecision {
  const hosts = input.hosts.length ? input.hosts : ['r7-presentations'];
  const source = `source:${input.physicalFile}`;
  if (!hosts.includes(profile.host)) {
    const office = profile.host === 'powerpoint' || profile.host === 'excel';
    const reason = office
      ? `сценарий ${input.legacyId} не относится к MS Office host ${profile.host}; сценариев MS Office в baseline нет`
      : `сценарий ${input.legacyId} требует host ${hosts.join('+')}; профиль ${profile.id} — host ${profile.host}`;
    const proposed: ProposedDecision = { status: 'NOT_APPLICABLE', reason, author: 'windows-proposed' };
    if (profile.platform === 'macos') return {
      status: 'DISCOVERY_REQUIRED',
      reason: 'окончательный статус по macOS подтверждает Mac-писатель; предложение Windows-писателя: NOT_APPLICABLE',
      evidence: `${source}; профиль ${profile.id} (host ${profile.host}) не входит в требуемые хосты сценария`,
      author: 'windows-proposed', proposed
    };
    return {
      status: 'NOT_APPLICABLE',
      reason,
      evidence: `${source}; профиль ${profile.id} (host ${profile.host}) не входит в требуемые хосты сценария`,
      author: 'windows-proposed'
    };
  }
  const findings = input.assessment?.classes ?? [];
  if (!input.assessment) {
    return {
      status: 'DISCOVERY_REQUIRED',
      reason: 'переносимость не оценена: требуется оценка классов assertion-portability, adapter-capability, payload-source-binding',
      evidence: source, author: 'windows-proposed'
    };
  }
  const classes = findings.map(finding => finding.class);
  const blockers = findings
    .filter(finding => finding.verdict === 'FAIL')
    .flatMap(finding => finding.blockers.map(blocker => `${finding.class}: ${blocker}`));
  if (profile.scopeStatus === 'DISCOVERY_REQUIRED') {
    blockers.push(`профиль-статус: ${profile.id} помечен DISCOVERY_REQUIRED (${profile.reason})`);
  }
  const evidence = [source, ...findings.map(finding => `${finding.class}=${finding.verdict}`)].join('; ');
  const author: DecisionAuthor = 'windows-proposed';
  if (profile.platform === 'macos') {
    const proposedStatus: ApplicabilityStatus = blockers.length ? 'DISCOVERY_REQUIRED' : 'APPLICABLE';
    const proposedReason = blockers.length
      ? `зависимости: ${blockers.join('; ')}`
      : 'переносимость подтверждена классами assertion-portability, adapter-capability, payload-source-binding';
    return {
      status: 'DISCOVERY_REQUIRED',
      reason: `окончательный статус по macOS подтверждает Mac-писатель; предложение Windows-писателя: ${proposedStatus}`,
      evidence, author, classes,
      proposed: { status: proposedStatus, reason: proposedReason, author }
    };
  }
  if (blockers.length) {
    return {
      status: 'DISCOVERY_REQUIRED',
      reason: `переносимость не доказана: ${blockers.join('; ')}`,
      evidence, author, classes
    };
  }
  return {
    status: 'APPLICABLE',
    reason: `переносимость подтверждена классами ${classes.join(', ')}`,
    evidence, author, classes
  };
}

/** Волны миграции по §7 плана (platform-parity-plan.md). */
export const MIGRATION_WAVES: ReadonlyArray<{ wave: number; title: string; components: string[] }> = [
  { wave: 1, title: 'Lifecycle и документ', components: ['document-lifecycle', 'chart-creation'] },
  { wave: 2, title: 'Данные и история', components: ['chart-data-and-rendering', 'formulas', 'date-time'] },
  { wave: 3, title: 'Импорт и привязки', components: ['data-links'] },
  { wave: 4, title: 'CF/форматы/шрифты', components: ['conditional-formatting', 'chart-styles', 'embedded-fonts'] },
  { wave: 5, title: 'Отображение и геометрия', components: ['axes-and-scales', 'labels-and-legends', 'rounding'] },
  { wave: 6, title: 'Специальные функции и семейства', components: ['annotations', 'copy-style', 'gantt', 'conversion', 'tables'] },
  { wave: 7, title: 'Лицензии и сбои', components: ['licensing'] }
];

/** Волна миграции сценария по его компоненту. */
export function migrationWaveOf(component: string): number {
  for (const wave of MIGRATION_WAVES) if (wave.components.includes(component)) return wave.wave;
  return MIGRATION_WAVES.length;
}

export type VariantKind = 'role' | 'chart-type' | 'entry-mode';
/**
 * Ось варианта исполнения. `values` — классы входного значения, `baseline` —
 * классы, действующие при незаданной переменной окружения.
 */
export interface VariantAxis { name: string; kind: VariantKind; values: string[]; baseline: string[]; branch: boolean; evidence: 'spec-default' | 'cli-literal'; }
export type VariantAttestation = 'INDEPENDENT_CONFIRMED' | 'SOURCE_DERIVED';
export interface ScenarioVariant { id: string; dimensions: Record<string, string>; attestation: VariantAttestation; }
export interface CriterionTraceability {
  criterionId: string; caseId: string; expectedFormat: string; evidenceScenarioId: string;
  requiredPhases: string[]; diagnosticFields: string[];
}
export interface CohortObligation {
  id: string; criterionIds: string[]; selectedCases: string[];
  cardinality: 'EXACTLY_ONCE'; documentScope: 'SINGLE_DOCUMENT_SINGLE_RUN';
  requiredBinding: string[]; status: 'NOT_RUN';
}
export interface VariantContract {
  variantId: string; contract: string; status: 'SOURCE_SUPPORTED' | 'ORACLE_REQUIRED'; basis: string;
}

export type ApplicabilityStatus = 'APPLICABLE' | 'NOT_APPLICABLE' | 'DISCOVERY_REQUIRED' | 'UNKNOWN';
export interface ApplicabilityDecision {
  status: ApplicabilityStatus; reason: string; evidence?: string;
  author?: DecisionAuthor; classes?: EvidenceClass[]; proposed?: ProposedDecision; confirmation?: ApplicabilityConfirmation;
}
export type OracleStatus = 'ORACLE_REVIEW_REQUIRED' | 'INDEPENDENT_CONFIRMED';
export type MigrationStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'PORTED';

export interface ParityScenario {
  scenarioId: string; legacyId: string;
  aliases: { titles: string[]; legacyFile: string; physicalFile: string };
  component: string; primaryLayer: ArchitectureLayer; evidence: ArchitectureEvidence;
  hosts: ParityHost[]; entrypoints: string[];
  variants: ScenarioVariant[]; axes: VariantAxis[]; criteria: string[];
  criterionTraceability: CriterionTraceability[]; cohortObligations: CohortObligation[];
  variantContracts: VariantContract[];
  caseIdentity: Record<string, string>; migrationWave: number;
  applicability: Record<string, ApplicabilityDecision>;
  oracle: { status: OracleStatus; basis: string };
  migration: MigrationStatus;
}

export type ProfileBasis = 'literal' | 'loop' | 'argv' | 'imported' | 'default' | 'oracle';
export interface CliEnvProfile { id: string; env: Record<string, string>; argv: string[]; basis: ProfileBasis; }
/** Явное правило динамического выбора спецификаций: каталог и шаблон. */
export interface DynamicSelector { kind: 'directory-glob'; directory: string; pattern: string; }
/** Ось с открытым пространством значений: значение приходит извне и не ограничено статически. */
export type OpenAxisKind = 'external-override' | 'argv-derived' | 'dynamic';
export interface OpenAxis { name: string; kind: OpenAxisKind; defaultValue?: string; reason: string; }
/** Инвентарь конфигураций или каталогов, которыми управляет точка входа. */
export interface CliInventoryEntry { id: string; values: Record<string, string>; }
export interface CliInventory { module: string; exportName: string; field: string; entries: CliInventoryEntry[]; }
export interface CliEntryAudit {
  file: string; sha256: string; projects: string[]; selectors: string[]; envNames: string[];
  argvModes: string[]; variants: Array<{ name: string; values: string[] }>; profiles: CliEnvProfile[];
  scenarioIds: string[]; dynamicSelectors: DynamicSelector[]; openAxes: OpenAxis[];
  inventory?: CliInventory; licenseLock?: string; provenance?: ContractProvenance; unresolved: string[];
}
export interface ParityPrerequisite { id: string; file: string; title: string; }
export interface ParityGap { code: string; detail: string; }
/**
 * Манифест паритета.
 *
 * `frameworkSha` — базовый коммит исходников на момент сборки манифеста: он
 * меняется при каждом коммите и потому не участвует ни в проверке свежести, ни
 * в определении устаревания receipt. Идентичность обеспечивают `revision` и
 * `contentDigest`, производные от групп семантических входов.
 */
export interface ParityManifest {
  version: 2; revision: string; frameworkSha: string; baselineSha256: string; contentDigest: string;
  contentInputs: Array<{ path: string; files: number; sha256: string }>;
  profiles: TargetProfile[]; scenarios: ParityScenario[]; prerequisites: ParityPrerequisite[];
  cliEntries: CliEntryAudit[]; gaps: ParityGap[];
}

const layers: readonly ArchitectureLayer[] = ['static-contract', 'unit', 'component-integration', 'ui', 'e2e'];
const evidences: readonly ArchitectureEvidence[] = ['synthetic', 'source-static', 'source-execution', 'editor-bundle', 'installed-payload', 'native'];
const applicabilityStatuses: readonly ApplicabilityStatus[] = ['APPLICABLE', 'NOT_APPLICABLE', 'DISCOVERY_REQUIRED', 'UNKNOWN'];
const decisionAuthors: readonly DecisionAuthor[] = ['windows-proposed', 'mac-confirmed'];
const evidenceClasses: readonly EvidenceClass[] = ['assertion-portability', 'adapter-capability', 'payload-source-binding'];
const oracleStatuses: readonly OracleStatus[] = ['ORACLE_REVIEW_REQUIRED', 'INDEPENDENT_CONFIRMED'];
const migrations: readonly MigrationStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'PORTED'];
const variantKinds: readonly VariantKind[] = ['role', 'chart-type', 'entry-mode'];
const profileBases: readonly ProfileBasis[] = ['literal', 'loop', 'argv', 'imported', 'default', 'oracle'];
const payloadKinds: readonly PayloadKind[] = ['r7-windows-installer', 'ms-office-windows', 'r7-macos-pkg', 'ms-office-macos', 'r7-linux-deb', 'r7-linux-rpm-alt', 'r7-linux-rpm-redos'];
const profileIds = PARITY_PROFILES.map(item => item.id);
const profileHosts: readonly ParityHost[] = ['r7-presentations', 'r7-spreadsheets', 'powerpoint', 'excel'];
const safePath = /^(tests|product-tests|framework-tests|shared-tests|scripts|src)\/[A-Za-z0-9._@-]+(?:\/[A-Za-z0-9._@-]+)*$/;
const sha256Hex = /^[0-9a-f]{64}$/;

export function fail(code: string): never { throw new Error(code); }
export function record(value: unknown, code: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(code);
  return value as Record<string, unknown>;
}
export function only(value: Record<string, unknown>, keys: readonly string[], code: string): void {
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(code);
}
export function text(value: unknown, code: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(code);
  return value;
}
function texts(value: unknown, code: string, allowEmpty = false): string[] {
  if (!Array.isArray(value) || (!allowEmpty && !value.length)) fail(code);
  return value.map(item => text(item, code));
}
export function member<T extends string>(value: unknown, allowed: readonly T[], code: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) fail(code);
  return value as T;
}
function unique(values: string[], code: string): void {
  if (new Set(values).size !== values.length) fail(code);
}

/* ------------------------------------------------------------------ */
/* Оси вариантов из исходников spec                                    */
/* ------------------------------------------------------------------ */

/**
 * Классы входного значения переменной окружения.
 *
 * `process.env.X ?? "D"` — умолчание D и внешние переопределения; классов
 * входа по умолчанию один. `process.env.X === "V"` — два класса входа:
 * значение V и «условие не выполнено»; строки результата тернарника являются
 * выходными подписями и классами входа не являются.
 */
export function parseVariantAxes(source: string): VariantAxis[] {
  const found = new Map<string, { values: Set<string>; baseline: Set<string>; branch: boolean }>();
  const bucket = (name: string): { values: Set<string>; baseline: Set<string>; branch: boolean } => {
    const existing = found.get(name) ?? { values: new Set<string>(), baseline: new Set<string>(), branch: false };
    found.set(name, existing);
    return existing;
  };
  const reset = /process\.env\.([A-Z][A-Z0-9_]{2,})\s*(?:\?\.trim\(\))?\s*(?:\?\?|\|\|)\s*["'`]([^"'`]*)["'`]/g;
  for (const match of source.matchAll(reset)) {
    const name = match[1] as string;
    const fallback = match[2] as string;
    const split = source.slice(match.index ?? 0, (match.index ?? 0) + 160).includes('.split(');
    const values = (split ? fallback.split(',') : [fallback]).map(item => item.trim()).filter(Boolean);
    if (!values.length) continue;
    const target = bucket(name);
    for (const value of values) { target.values.add(value); target.baseline.add(value); }
  }
  const comparison = /process\.env\.([A-Z][A-Z0-9_]{2,})\s*===\s*["'`]([^"'`]+)["'`]/g;
  for (const match of source.matchAll(comparison)) {
    const name = match[1] as string;
    const value = match[2] as string;
    const target = bucket(name);
    target.values.add(value);
    target.values.add('false');
    target.branch = true;
    if (!target.baseline.size) target.baseline.add('false');
  }
  return [...found].map(([name, entry]) => ({
    name, kind: axisKind(name), values: [...entry.values], baseline: [...entry.baseline], branch: entry.branch, evidence: 'spec-default' as const
  }));
}

/** Имена переменных окружения, которые читает исходник (spec, helper, fixture). */
export function parseEnvReads(source: string): string[] {
  return [...new Set([...source.matchAll(/process\.env\.([A-Z][A-Z0-9_]{2,})/g)].map(match => match[1] as string))].sort();
}

function axisKind(name: string): VariantKind {
  if (/ROLE/.test(name)) return 'role';
  if (/TYPE|KIND|CHART/.test(name)) return 'chart-type';
  return 'entry-mode';
}

/** Декартово произведение осей: каждая комбинация — отдельная учитываемая ячейка покрытия. */
export function expandVariants(axes: VariantAxis[]): ScenarioVariant[] {
  let variants: ScenarioVariant[] = [{ id: 'default', dimensions: {}, attestation: 'SOURCE_DERIVED' }];
  for (const axis of axes) {
    const next: ScenarioVariant[] = [];
    for (const variant of variants) for (const value of axis.values) {
      const dimensions = { ...variant.dimensions, [axis.name]: value };
      next.push({ id: variantKeyOf(dimensions), dimensions, attestation: 'SOURCE_DERIVED' });
    }
    variants = next;
  }
  return variants;
}

/* ------------------------------------------------------------------ */
/* Разбор CLI: связанные invocation profiles, а не декартов продукт     */
/* ------------------------------------------------------------------ */

export interface CliInvocation {
  projects: string[]; selectors: string[]; bareSelectors: string[]; envNames: string[];
  argvModes: string[]; profiles: CliEnvProfile[]; variants: Array<{ name: string; values: string[] }>;
  dynamicSelectors: DynamicSelector[]; openAxes: OpenAxis[]; licenseLock?: string;
  unresolved: string[];
}

interface EnvEntry { name: string; values: string[]; basis: ProfileBasis; origin: string; dynamic: boolean; overridable: boolean; }

const specPath = /["'`]((?:tests|product-tests|framework-tests)\/[^"'`\s]+\.spec\.[cm]?[jt]s)["'`]/g;
const bareSpec = /["'`]([A-Za-z0-9._-]+\.spec\.[cm]?[jt]s)["'`]/g;
/** Имена, которые описывают вариант исполнения, а не инфраструктурный gate. */
const variantKnob = /(?:TYPE|ROLE|KIND|PHASE|MODE|VARIANT|AXIS|MATRIX|CASES|SCOPE|LANGUAGE)$/;

/** Имя переменной окружения описывает вариант исполнения, а не инфраструктурный gate. */
export function isVariantKnob(name: string): boolean {
  return variantKnob.test(name);
}

/** Служебная переменная окружения: корень артефактов, а не измерение варианта. */
export const ARTIFACT_ROOT_KEY = 'SLIDER_R7_ARTIFACT_ROOT';

/**
 * Значимые для варианта ключи: объявленные точкой входа и описывающие
 * вариант исполнения, а не инфраструктурный gate.
 */
export function variantDimensions(env: Record<string, string>, declared: string[]): Record<string, string> {
  const picked = Object.entries(env)
    .filter(([key]) => key !== ARTIFACT_ROOT_KEY && isVariantKnob(key) && declared.includes(key))
    .sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(picked);
}

/**
 * Инъективный идентификатор варианта: отсортированные `NAME=value`, соединённые `|`.
 * Стабилен для receipts и не зависит от порядка ключей в исходнике.
 */
export function variantKeyOf(dimensions: Record<string, string>): string {
  const keys = Object.keys(dimensions).sort();
  return keys.length ? keys.map(key => `${key}=${dimensions[key]}`).join('|') : 'default';
}

/** Маска исходника: содержимое строк и комментариев заменяется пробелами, кавычки сохраняются. */
export function maskSource(source: string): string {
  const out = source.split('');
  let index = 0;
  while (index < source.length) index = maskToken(source, out, index);
  return out.join('');
}

function maskToken(source: string, out: string[], index: number): number {
  const char = source[index]!;
  const next = source[index + 1];
  if (char === '/' && next === '/') return maskLineComment(source, out, index);
  if (char === '/' && next === '*') return maskBlockComment(source, out, index);
  if (char === '"' || char === "'" || char === '`') return maskStringLiteral(source, out, index);
  return index + 1;
}

function maskLineComment(source: string, out: string[], index: number): number {
  while (index < source.length && source[index] !== '\n') { out[index] = ' '; index += 1; }
  return index;
}

function maskBlockComment(source: string, out: string[], index: number): number {
  out[index] = ' '; out[index + 1] = ' '; index += 2;
  while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
    if (source[index] !== '\n') out[index] = ' ';
    index += 1;
  }
  if (index < source.length) { out[index] = ' '; out[index + 1] = ' '; index += 2; }
  return index;
}

function maskStringLiteral(source: string, out: string[], index: number): number {
  const quote = source[index]!;
  index += 1;
  while (index < source.length && source[index] !== quote) {
    if (source[index] === '\\') { out[index] = ' '; index += 1; }
    if (index < source.length && source[index] !== '\n') out[index] = ' ';
    index += 1;
  }
  return index + 1;
}

/** Границы парной конструкции: содержимое между открывающей и закрывающей. */
function pairedBounds(masked: string, openIndex: number, open: string, close: string): [number, number] | undefined {
  if (masked[openIndex] !== open) return undefined;
  let depth = 0;
  for (let index = openIndex; index < masked.length; index += 1) {
    if (masked[index] === open) depth += 1;
    else if (masked[index] === close) { depth -= 1; if (depth === 0) return [openIndex + 1, index]; }
  }
  return undefined;
}

function blockBounds(masked: string, openIndex: number): [number, number] | undefined {
  return pairedBounds(masked, openIndex, '{', '}');
}

function splitTopLevel(masked: string, from: number, to: number): Array<[number, number]> {
  const parts: Array<[number, number]> = [];
  let depth = 0; let start = from;
  for (let index = from; index < to; index += 1) {
    const char = masked[index]!;
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (char === ',' && depth === 0) { parts.push([start, index]); start = index + 1; }
  }
  parts.push([start, to]);
  return parts
    .map(([begin, end]) => {
      let left = begin; let right = end;
      while (left < right && /\s/.test(masked[left]!)) left += 1;
      while (right > left && /\s/.test(masked[right - 1]!)) right -= 1;
      return [left, right] as [number, number];
    })
    .filter(([left, right]) => right > left);
}

function declarationRange(masked: string, name: string): [number, number] | undefined {
  const pattern = new RegExp(`(?:const|let|var)\\s+${name}\\s*(?::[^=;]+)?=`, 'g');
  const match = pattern.exec(masked);
  if (!match) return undefined;
  const start = match.index + match[0].length;
  let depth = 0;
  for (let index = start; index < masked.length; index += 1) {
    const char = masked[index]!;
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (char === ';' && depth === 0) return [start, index];
  }
  return undefined;
}

function guardLiterals(source: string, name: string): string[] {
  const left = new RegExp(`\\b${name}\\b\\s*(?:===|!==)\\s*["'\`]([^"'\`]+)["'\`]`, 'g');
  const right = new RegExp(`["'\`]([^"'\`]+)["'\`]\\s*(?:===|!==)\\s*\\b${name}\\b`, 'g');
  const found = new Set<string>();
  for (const match of source.matchAll(left)) found.add(match[1] as string);
  for (const match of source.matchAll(right)) found.add(match[1] as string);
  return [...found];
}

function functionBody(source: string, masked: string, name: string): string | undefined {
  const match = new RegExp(`function\\s+${name}\\s*\\(`).exec(masked);
  if (!match) return undefined;
  const open = masked.indexOf('{', match.index);
  if (open < 0) return undefined;
  const bounds = blockBounds(masked, open);
  return bounds ? source.slice(bounds[0], bounds[1]) : undefined;
}

function lineRangeFor(source: string, masked: string, from: number): [number, number] {
  let depth = 0;
  for (let index = from; index < masked.length; index += 1) {
    const char = masked[index]!;
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if ((char === ';' || char === '\n') && depth === 0) return [from, index];
  }
  return [from, source.length];
}

function bracketBounds(masked: string, openIndex: number): [number, number] | undefined {
  return pairedBounds(masked, openIndex, '[', ']');
}

/** Массив строковых литералов в выражении: `["FREE","ENTERPRISE"]`. */
function arrayLiteralValues(source: string, masked: string, from: number, to: number): string[] | undefined {
  const text = masked.slice(from, to);
  const open = text.indexOf('[');
  if (open < 0) return undefined;
  const bounds = bracketBounds(masked, from + open);
  if (!bounds) return undefined;
  const inner = source.slice(bounds[0], bounds[1]);
  const maskedInner = masked.slice(bounds[0], bounds[1]);
  const values = [...inner.matchAll(/["'`]([^"'`]+)["'`]/g)].map(match => match[1] as string);
  if (!values.length) return undefined;
  const remainder = maskedInner.replace(/["'`][^"'`]*["'`]/g, '').replace(/[\s,]/g, '');
  return remainder ? undefined : values;
}

interface Resolved { values: string[]; basis: ProfileBasis; argv: string[]; }

function resolveRange(source: string, masked: string, from: number, to: number, depth = 0): Resolved | undefined {
  if (depth > 4) return undefined;
  const expression = source.slice(from, to);
  const literal = /^\s*(["'`])([\s\S]*)\1\s*$/.exec(expression);
  if (literal) return { values: [literal[2] as string], basis: 'literal', argv: [] };
  const array = arrayLiteralValues(source, masked, from, to);
  if (array) return { values: [...new Set(array)], basis: 'loop', argv: [] };
  const ternary = /\?\s*["']([^"']+)["']\s*:\s*["']([^"']+)["']/.exec(expression);
  if (ternary) return { values: [...new Set([ternary[1] as string, ternary[2] as string])], basis: 'argv', argv: [] };
  const call = /^\s*([A-Za-z_$][\w$]*)\s*\(/.exec(masked.slice(from, to));
  if (call) {
    const body = functionBody(source, masked, call[1] as string);
    if (body) {
      const literals = [...new Set([...body.matchAll(/(?:===|!==)\s*["']([^"']+)["']/g)].map(match => match[1] as string))];
      if (literals.length) return { values: literals, basis: 'argv', argv: [] };
    }
    return undefined;
  }
  const identifier = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(masked.slice(from, to));
  if (identifier) return resolveBinding(source, masked, identifier[1] as string, depth + 1);
  return undefined;
}

function resolveBinding(source: string, masked: string, name: string, depth = 0): Resolved | undefined {
  if (depth > 4) return undefined;
  const declaration = declarationRange(masked, name);
  if (declaration) {
    const expression = masked.slice(declaration[0], declaration[1]);
    const argvBound = /process\.argv/.test(expression);
    const resolved = resolveRange(source, masked, declaration[0], declaration[1], depth + 1);
    if (resolved) return resolved;
    if (argvBound) {
      const guards = guardLiterals(source, name);
      if (guards.length) return { values: [...new Set(guards)], basis: 'argv', argv: [] };
      const ternary = /\?\s*["']([^"']+)["']\s*:\s*["']([^"']+)["']/.exec(source.slice(declaration[0], declaration[1]));
      if (ternary) return { values: [...new Set([ternary[1] as string, ternary[2] as string])], basis: 'argv', argv: [] };
      return undefined;
    }
  }
  const loop = new RegExp(`for\\s*\\(\\s*(?:const|let)\\s+${name}\\s+of\\s+([^)]+)\\)`).exec(masked);
  if (loop) {
    const collection = loop[1] as string;
    const start = (loop.index ?? 0) + loop[0].lastIndexOf(collection);
    return resolveRange(source, masked, start, start + collection.length, depth + 1);
  }
  const union = new RegExp(`\\b${name}\\s*:\\s*("[^"]+"(?:\\s*\\|\\s*"[^"]+")*)`).exec(source);
  if (union) {
    const values = [...(union[1] as string).matchAll(/"([^"]+)"/g)].map(match => match[1] as string);
    if (values.length) return { values: [...new Set(values)], basis: 'argv', argv: [] };
  }
  return undefined;
}

function resolveEntryValue(source: string, masked: string, raw: string): { values: string[]; basis: ProfileBasis; origin: string; dynamic: boolean; overridable: boolean } {
  const value = raw.trim();
  const literal = /^(["'`])([\s\S]*)\1$/.exec(value);
  if (literal) return { values: [literal[2] as string], basis: 'literal', origin: 'literal', dynamic: false, overridable: false };
  const fallback = /^process\.env\.([A-Z][A-Z0-9_]*)\s*(?:\?\?|\|\|)\s*["']([^"']*)["']$/.exec(value);
  if (fallback) return { values: [fallback[2] as string], basis: 'default', origin: 'literal', dynamic: false, overridable: true };
  const identifier = /^([A-Za-z_$][\w$]*)$/.exec(value);
  if (identifier) {
    const resolved = resolveBinding(source, masked, identifier[1] as string);
    if (resolved) return { values: resolved.values, basis: resolved.basis, origin: identifier[1] as string, dynamic: false, overridable: false };
    return { values: [], basis: 'default', origin: identifier[1] as string, dynamic: true, overridable: false };
  }
  return { values: [], basis: 'default', origin: 'expression', dynamic: true, overridable: false };
}

function parseEnvEntries(source: string, masked: string, from: number, to: number): EnvEntry[] {
  const entries: EnvEntry[] = [];
  for (const [start, end] of splitTopLevel(masked, from, to)) {
    const fragment = masked.slice(start, end);
    if (fragment.startsWith('...')) {
      const inner = fragment.indexOf('{');
      if (inner >= 0) {
        const bounds = blockBounds(fragment, inner);
        if (!bounds) continue;
        for (const nested of parseEnvEntries(source, fragment, bounds[0], bounds[1])) entries.push({ ...nested, dynamic: true });
        continue;
      }
      const spread = /^\.\.\.\s*([A-Za-z_$][\w$]*)\s*$/.exec(fragment);
      const target = spread ? objectBinding(source, masked, spread[1] as string) : undefined;
      if (target) for (const nested of parseEnvEntries(source, masked, target[0], target[1])) entries.push(nested);
      continue;
    }
    const named = /^([A-Z][A-Z0-9_]*)\s*:/.exec(fragment);
    if (!named) continue;
    const colon = start + named[0].length;
    const resolved = resolveEntryValue(source, masked, source.slice(colon, end));
    entries.push({ name: named[1] as string, ...resolved });
  }
  return entries;
}

/** Границы объектного литерала, связанного с локальной переменной (`const env = {...}`). */
function objectBinding(source: string, masked: string, name: string): [number, number] | undefined {
  const declaration = declarationRange(masked, name);
  if (!declaration) return undefined;
  const open = masked.indexOf('{', declaration[0]);
  if (open < 0 || open >= declaration[1]) return undefined;
  return blockBounds(masked, open);
}

function envBlocks(masked: string): Array<[number, number]> {
  const blocks: Array<[number, number]> = [];
  for (const match of masked.matchAll(/\benv\s*:\s*\{/g)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const bounds = blockBounds(masked, open);
    if (bounds) blocks.push(bounds);
  }
  return blocks;
}

/**
 * Окружение, переданное дочернему процессу через переменную:
 * `const environment = { ... }; runSubprocess(..., { env: environment })`.
 * Без такого разбора объявленные CLI значения вариантов терялись.
 */
function envIdentifierEntries(source: string, masked: string): EnvEntry[] {
  const entries: EnvEntry[] = [];
  for (const match of masked.matchAll(/\benv\s*:\s*([A-Za-z_$][\w$]*)\s*[,}\n]/g)) {
    const name = match[1] as string;
    const bounds = objectBinding(source, masked, name);
    if (!bounds) continue;
    entries.push(...parseEnvEntries(source, masked, bounds[0], bounds[1]));
  }
  return entries;
}

/** Слияние повторных объявлений одной переменной: значения объединяются, основание сохраняется. */
function mergeEntries(entries: EnvEntry[]): EnvEntry[] {
  const merged = new Map<string, EnvEntry>();
  for (const entry of entries) {
    const existing = merged.get(entry.name);
    if (!existing) { merged.set(entry.name, { ...entry }); continue; }
    existing.values = [...new Set([...existing.values, ...entry.values])];
    existing.dynamic = existing.dynamic && entry.dynamic;
    if (existing.basis === 'literal' && entry.basis !== 'literal') { existing.basis = entry.basis; existing.origin = entry.origin; }
  }
  return [...merged.values()];
}

function profileId(env: Record<string, string>): string {
  return variantKeyOf(env);
}

/**
 * Обязательное значение переменной окружения, связанное с режимом запуска.
 * `if (phase === "arm" && process.env.GUARD !== "true") throw ...` — при выбранном
 * режиме `arm` переменная `GUARD` обязана равняться `true`, иначе вызов падает.
 * Такие значения — предусловие вызова, а не отдельное измерение варианта.
 */
interface GuardConstraint { knob: string; knobValue: string; envName: string; literal: string; }

function guardConstraints(source: string, masked: string): GuardConstraint[] {
  const constraints: GuardConstraint[] = [];
  for (const match of masked.matchAll(/\bif\s*\(/g)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    let depth = 0; let close = -1;
    for (let index = open; index < masked.length; index += 1) {
      const char = masked[index]!;
      if (char === '(') depth += 1;
      else if (char === ')') { depth -= 1; if (depth === 0) { close = index; break; } }
    }
    if (close < 0) continue;
    const condition = source.slice(open + 1, close);
    const brace = masked.indexOf('{', close);
    if (brace < 0) continue;
    const bounds = blockBounds(masked, brace);
    if (!bounds) continue;
    if (!/\bthrow\b/.test(source.slice(bounds[0], bounds[1]))) continue;
    const knob = /([A-Za-z_$][\w$]*)\s*===\s*"([^"]+)"/.exec(condition);
    const guard = /process\.env\.([A-Z][A-Z0-9_]*)\s*!==\s*"([^"]+)"/.exec(condition);
    if (!knob || !guard) continue;
    constraints.push({ knob: knob[1] as string, knobValue: knob[2] as string, envName: guard[1] as string, literal: guard[2] as string });
  }
  return constraints;
}

/** Привязка предусловия к тому argv-параметру, значение которого он охраняет. */
function bindConstraints(constraints: GuardConstraint[], knobs: EnvEntry[]): Map<EnvEntry, GuardConstraint[]> {
  const bound = new Map<EnvEntry, GuardConstraint[]>();
  for (const constraint of constraints) {
    const target = knobs.find(knob => knob.origin === constraint.knob)
      ?? knobs.find(knob => knob.values.includes(constraint.knobValue));
    if (!target) continue;
    const list = bound.get(target) ?? [];
    list.push(constraint);
    bound.set(target, list);
  }
  return bound;
}

/** Декартово произведение позиционных argv: комбинация достижима самим вызовом CLI. */
function argvProduct(
  fixedEnv: Record<string, string>,
  knobs: EnvEntry[],
  unresolved: string[],
  constraints: Map<EnvEntry, GuardConstraint[]>
): CliEnvProfile[] {
  let rows: Array<{ env: Record<string, string>; argv: string[] }> = [{ env: { ...fixedEnv }, argv: [] }];
  for (const knob of knobs) {
    const next: Array<{ env: Record<string, string>; argv: string[] }> = [];
    for (const row of rows) for (const value of knob.values) {
      const env = { ...row.env, [knob.name]: value };
      for (const constraint of constraints.get(knob) ?? []) {
        if (constraint.knobValue === value) env[constraint.envName] = constraint.literal;
      }
      next.push({ env, argv: [...row.argv, value] });
    }
    rows = next;
  }
  if (!rows.length) unresolved.push(`EMPTY_ARGV_PRODUCT:${knobs.map(entry => entry.name).join(',')}`);
  return rows.map(row => ({ id: profileId(row.env), env: row.env, argv: row.argv, basis: 'argv' as const }));
}

function buildProfiles(entries: EnvEntry[], unresolved: string[], constraints: GuardConstraint[]): CliEnvProfile[] {
  const usable = entries.filter(entry => !entry.dynamic);
  const fixed = usable.filter(entry => entry.values.length === 1);
  const multi = usable.filter(entry => entry.values.length > 1);
  const fixedEnv = Object.fromEntries(fixed.map(entry => [entry.name, entry.values[0] as string]));
  if (!multi.length) {
    const basis = fixed.length && fixed.every(entry => entry.basis === fixed[0]!.basis) ? fixed[0]!.basis : 'default';
    return [{ id: profileId(fixedEnv), env: fixedEnv, argv: [], basis }];
  }
  const argvKnobs = multi.filter(entry => entry.basis === 'argv');
  const envKnobs = multi.filter(entry => entry.basis !== 'argv');
  const bound = bindConstraints(constraints, multi);
  if (!envKnobs.length) return argvProduct(fixedEnv, argvKnobs, unresolved, bound);
  if (argvKnobs.length) {
    const origins = [...new Set(envKnobs.map(entry => entry.origin))];
    if (origins.length > 1) {
      unresolved.push(`INDEPENDENT_ENV_KNOBS:${envKnobs.map(entry => entry.name).join(',')}`);
      const first = envKnobs[0] as EnvEntry;
      return first.values.map(value => ({ id: profileId({ ...fixedEnv, [first.name]: value }), env: { ...fixedEnv, [first.name]: value }, argv: [], basis: first.basis }));
    }
    const products = argvProduct(fixedEnv, argvKnobs, unresolved, bound);
    const other = envKnobs[0] as EnvEntry;
    unresolved.push(`ENV_ARGV_CORRELATION:${other.name}:${argvKnobs.length}`);
    return products.flatMap(product => other.values.map(value => ({
      id: profileId({ ...product.env, [other.name]: value }),
      env: { ...product.env, [other.name]: value }, argv: product.argv, basis: 'argv' as const
    })));
  }
  const origins = [...new Set(envKnobs.map(entry => entry.origin))];
  if (origins.length > 1) {
    unresolved.push(`INDEPENDENT_ENV_KNOBS:${envKnobs.map(entry => entry.name).join(',')}`);
    const first = envKnobs[0] as EnvEntry;
    return first.values.map(value => ({ id: profileId({ ...fixedEnv, [first.name]: value }), env: { ...fixedEnv, [first.name]: value }, argv: [], basis: first.basis }));
  }
  const knobs = envKnobs;
  const count = knobs[0]!.values.length;
  if (knobs.some(entry => entry.values.length !== count)) {
    unresolved.push(`UNEVEN_ENV_KNOBS:${knobs.map(entry => entry.name).join(',')}`);
  }
  return Array.from({ length: count }, (_, index) => {
    const env = { ...fixedEnv };
    for (const knob of knobs) {
      const value = knob.values[index];
      if (value === undefined) continue;
      env[knob.name] = value;
    }
    return { id: profileId(env), env, argv: [], basis: knobs[0]!.basis };
  });
}

/**
 * Явные правила динамического выбора спецификаций: CLI читает каталог и
 * отбирает файлы по шаблону. Такое правило объявляется декларативно, чтобы
 * выбор не считался потерянным и проверялся независимым наблюдением.
 */
export function detectDynamicSelectors(source: string): DynamicSelector[] {
  if (!source.includes('.spec.ts')) return [];
  const selectors: DynamicSelector[] = [];
  const patterns = [
    /readdir\(\s*path\.join\(\s*root\s*,\s*["']([^"']+)["']/g,
    /readdir\(\s*["']([^"']+)["']/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const directory = (match[1] as string).replaceAll('\\', '/').replace(/\/$/, '');
      if (!/^(tests|product-tests|framework-tests|shared-tests)\//.test(directory)) continue;
      if (selectors.some(item => item.directory === directory)) continue;
      selectors.push({ kind: 'directory-glob', directory, pattern: '*.spec.ts' });
    }
  }
  return selectors;
}

/** Прямые присваивания `process.env.NAME = "literal"` в теле скрипта. */
function directAssignments(source: string, masked: string): EnvEntry[] {
  const entries: EnvEntry[] = [];
  const pattern = /process\.env\.([A-Z][A-Z0-9_]*)\s*=(?!=)/g;
  for (const match of masked.matchAll(pattern)) {
    const name = match[1] as string;
    const start = (match.index ?? 0) + match[0].length;
    const [from, to] = lineRangeFor(source, masked, start);
    const resolved = resolveEntryValue(source, masked, source.slice(from, to));
    entries.push({ name, ...resolved, origin: 'assignment' });
  }
  return entries;
}

/** Имена переменных окружения, которые читает исходник, и объявленные точки входа. */
function readEnvNames(source: string, declared: EnvEntry[]): string[] {
  const names = new Set<string>();
  for (const match of source.matchAll(/process\.env\.([A-Z][A-Z0-9_]{2,})/g)) names.add(match[1] as string);
  for (const entry of declared) names.add(entry.name);
  return [...names].sort();
}

/** Режимы вызова CLI: позиционные аргументы и явные флаги. */
function readArgvModes(source: string): string[] {
  const modes: string[] = [];
  if (/process\.argv\.slice\(2\)|process\.argv\[\d+\]/.test(source)) modes.push('argv-positional');
  for (const match of source.matchAll(/["'`](--[a-z][a-z0-9-]+)["'`]/g)) modes.push(match[1] as string);
  return [...new Set(modes)];
}

/** Все объявления переменных окружения: блоки `env`, переменные окружения и присваивания. */
function collectEnvEntries(source: string, masked: string, unresolved: string[]): EnvEntry[] {
  const entries: EnvEntry[] = [];
  for (const [from, to] of envBlocks(masked)) entries.push(...parseEnvEntries(source, masked, from, to));
  for (const entry of envIdentifierEntries(source, masked)) entries.push(entry);
  for (const entry of envObjectLiterals(source, masked)) entries.push(entry);
  for (const assignment of directAssignments(source, masked)) {
    const existing = entries.find(entry => entry.name === assignment.name);
    if (!existing) { entries.push(assignment); continue; }
    if (!assignment.dynamic && existing.values.length === 1 && existing.values[0] !== assignment.values[0]) {
      unresolved.push(`ASSIGNMENT_CONFLICT:${assignment.name}`);
    }
  }
  return entries;
}

/** Оси с открытым пространством значений объявляются явно, а не теряются в разборе. */
function buildOpenAxes(declared: EnvEntry[]): OpenAxis[] {
  return declared
    .filter(entry => entry.overridable || entry.dynamic)
    .map(entry => ({
      name: entry.name,
      kind: entry.overridable ? 'external-override' as const : 'argv-derived' as const,
      ...(entry.values[0] === undefined ? {} : { defaultValue: entry.values[0] }),
      reason: entry.overridable
        ? 'значение берётся из process.env и может быть переопределено внешним окружением'
        : 'значение вычисляется во время запуска и не ограничено статическим перечнем'
    }));
}

export function parseCliInvocation(source: string): CliInvocation {
  const masked = maskSource(source);
  const projects = [...new Set([...source.matchAll(/--project=([\w-]+)/g)].map(match => match[1] as string))];
  const selectors = [...new Set([...source.matchAll(specPath)].map(match => (match[1] as string).replaceAll('\\', '/')))];
  const bareSelectors = [...new Set([...source.matchAll(bareSpec)].map(match => match[1] as string))]
    .filter(value => !selectors.some(selector => selector.endsWith(`/${value}`)));
  const unresolved: string[] = [];
  const declared = mergeEntries(collectEnvEntries(source, masked, unresolved));
  const envNames = readEnvNames(source, declared);
  const openAxes = buildOpenAxes(declared);
  const profiles = declared.length ? buildProfiles(declared, unresolved, guardConstraints(source, masked)) : [];
  const lock = /holdLicenseRunLock\([^,]+,\s*["']([^"']+)["']\s*\)/.exec(source);
  return {
    projects, selectors, bareSelectors, envNames: [...envNames].sort(),
    argvModes: readArgvModes(source), profiles, variants: variantKnobAxes(profiles).map(axis => ({ name: axis.name, values: axis.values })),
    dynamicSelectors: detectDynamicSelectors(source), openAxes,
    ...(lock ? { licenseLock: lock[1] as string } : {}), unresolved
  };
}

/** Профили из модуля-конфигурации (transitive flow): `id` + `env` в одном объекте. */
export function parseInvocationModule(source: string): CliEnvProfile[] {
  const masked = maskSource(source);
  const profiles: CliEnvProfile[] = [];
  for (const [from, to] of envBlocks(masked)) {
    const head = source.slice(Math.max(0, from - 400), from);
    const ids = [...head.matchAll(/id\s*:\s*["']([^"']+)["']/g)];
    const idMatch = ids.at(-1);
    const entries = parseEnvEntries(source, masked, from, to).filter(entry => !entry.dynamic && entry.values.length === 1);
    if (!entries.length) continue;
    const env = Object.fromEntries(entries.map(entry => [entry.name, entry.values[0] as string]));
    profiles.push({ id: idMatch?.[1] ? `${idMatch[1]}` : profileId(env), env, argv: [], basis: 'imported' });
  }
  return profiles;
}

/**
 * Объектные литералы с переменными окружения: окружение может собираться
 * не только в блоке `env: {...}`, но и через отдельный объект, передаваемый
 * в вызов. Без такого разбора объявленное значение терялось.
 */
function envObjectLiterals(source: string, masked: string): EnvEntry[] {
  const entries: EnvEntry[] = [];
  for (const match of masked.matchAll(/[{,]\s*([A-Z][A-Z0-9_]{2,})\s*:/g)) {
    const open = masked.lastIndexOf('{', match.index ?? 0);
    if (open < 0) continue;
    const bounds = blockBounds(masked, open);
    if (!bounds) continue;
    entries.push(...parseEnvEntries(source, masked, bounds[0], bounds[1]));
  }
  return entries;
}

/** Оси, которые профили реально переключают; инфраструктурные gate-переменные исключены. */
export function variantKnobAxes(profiles: CliEnvProfile[]): VariantAxis[] {
  const found = new Map<string, Set<string>>();
  for (const profile of profiles) for (const [name, value] of Object.entries(profile.env)) {
    if (!variantKnob.test(name)) continue;
    const bucket = found.get(name) ?? new Set<string>();
    bucket.add(value);
    found.set(name, bucket);
  }
  return [...found]
    .map(([name, values]) => ({ name, kind: axisKind(name), values: [...values].sort(), baseline: [] as string[], branch: false, evidence: 'cli-literal' as const }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * Варианты сценария из связанных invocation profiles.
 * Комбинация берётся из самих профилей; оси, которые профили не задают и которые
 * spec перечисляет сам, разворачиваются из spec-значений. Декартов продукт
 * независимых env-переключателей не строится.
 */
/**
 * Варианты сценария: базовая инвокация исходного spec и перекрытия CLI.
 *
 * Базовая инвокация — умолчания самого spec (классы при незаданной переменной
 * окружения). Перекрытия — связанные invocation profiles CLI: значение оси,
 * которое задаёт профиль, иначе умолчание spec. Оси, которые сценарий не
 * читает, в варианты не входят.
 */
export function correlateVariants(profiles: CliEnvProfile[], axes: VariantAxis[], relevant?: ReadonlySet<string>, excluded?: ReadonlySet<string>): ScenarioVariant[] {
  const variantAxes = scenarioVariantAxes(profiles, axes, relevant).filter(axis => !excluded?.has(axis.name));
  const variants: ScenarioVariant[] = [];
  const seen = new Set<string>();
  const push = (dimensions: Record<string, string>): void => {
    const key = variantKeyOf(dimensions);
    if (seen.has(key)) return;
    seen.add(key);
    variants.push({ id: key, dimensions, attestation: 'SOURCE_DERIVED' });
  };
  const baselineAxes = variantAxes.filter(axis => axis.baseline.length).map(axis => ({ ...axis, values: axis.baseline }));
  for (const variant of expandVariants(baselineAxes)) push(variant.dimensions);
  const branchAxes = variantAxes.filter(axis => axis.branch && !profiles.some(profile => profile.env[axis.name] !== undefined));
  for (const variant of expandVariants(branchAxes)) push(variant.dimensions);
  for (const profile of profiles) {
    const base: Record<string, string> = {};
    const open: VariantAxis[] = [];
    for (const axis of variantAxes) {
      const override = profile.env[axis.name];
      if (override !== undefined) { base[axis.name] = override; continue; }
      if (axis.baseline.length === 1) base[axis.name] = axis.baseline[0] as string;
      else if (axis.baseline.length > 1) open.push(axis);
    }
    push(base);
    for (const axis of open) for (const value of axis.baseline) push({ ...base, [axis.name]: value });
  }
  if (!variants.length) variants.push({ id: 'default', dimensions: {}, attestation: 'SOURCE_DERIVED' });
  return variants;
}

export type ReferenceVariantStatus =
  'PRESERVED' | 'IDENTITY_REDUNDANT' | 'IDENTITY_CONFLICT' |
  'SOURCE_REJECTED' | 'MISSING';

export interface ReferenceVariantRow {
  sourceId: string;
  status: ReferenceVariantStatus;
  projectedId?: string;
  conflictingIdentityAxes: string[];
  rejectedPolicyAxes: string[];
}

export interface VariantReference {
  revision: string;
  variants: number;
  scenarios: Record<string, Record<string, Record<string, string>>>;
}

/** Явная конечная область selector с проверяемым source-контрактом. */
export interface ReferenceValuePolicy {
  scenarioId: string;
  axis: string;
  grammar: 'comma-separated-selection';
  allowedValues: string[];
  evidenceFile: string;
}

export const REFERENCE_VALUE_POLICIES: ReferenceValuePolicy[] = [{
  scenarioId: 'r7-desktop:30ba71497ec22ed6fe82-eb3d40e8a1e44c0ecefb',
  axis: 'SLIDER_R7_FORMAT_MATRIX_CASES',
  grammar: 'comma-separated-selection',
  allowedValues: NUMBER_FORMAT_CASE_OBLIGATIONS.map(item => item.caseId),
  evidenceFile: 'src/scenarios/bar/number-format-traceability.ts'
}];

/** Повторяет только source grammar selector: split → trim → drop empty → reject unknown. */
function acceptsReferencePolicyValue(policy: ReferenceValuePolicy, value: string): boolean {
  if (!value) return true;
  const requested = value.split(',').map(item => item.trim()).filter(Boolean);
  return requested.every(item => policy.allowedValues.includes(item));
}

/**
 * Нормализует старый reference относительно идентичности конкретного кейса.
 *
 * Значения, противоречащие `caseIdentity`, описывают невозможный декартов
 * продукт и не входят в denominator. Совпадающие identity-измерения удаляются:
 * их уже задаёт сам scenario. Конечная selector-policy отклоняет только значения
 * вне подтверждённой source-области; open axis сам по себе ничего не удаляет.
 */
export function reconcileReferenceScenarioVariants(
  reference: Record<string, Record<string, string>>,
  scenario: ParityScenario,
  policies: readonly ReferenceValuePolicy[] = []
): {
  rows: ReferenceVariantRow[];
  expectedIds: string[];
  missingIds: string[];
  extraIds: string[];
} {
  const currentIds = new Set(scenario.variants.map(variant => variant.id));
  const policiesByAxis = new Map(policies.map(policy => [policy.axis, policy]));
  // В старом снимке новых переключателей ещё нет. Прежнему запуску
  // соответствует только выключенная ветка, а не любой из новых режимов.
  const previousAxes = new Set(Object.values(reference).flatMap(row => Object.keys(row)));
  const defaults = scenario.axes.filter(axis =>
    axis.branch && axis.evidence === 'spec-default' && axis.baseline.length === 1 &&
    axis.baseline[0] === 'false' && !previousAxes.has(axis.name) && !(axis.name in scenario.caseIdentity)
  );
  const expected = new Set<string>();
  const rows: ReferenceVariantRow[] = [];

  for (const [sourceId, dimensions] of Object.entries(reference)) {
    const identityEntries = Object.entries(dimensions).filter(([name]) => name in scenario.caseIdentity);
    const conflictingIdentityAxes = identityEntries
      .filter(([name, value]) => scenario.caseIdentity[name] !== value)
      .map(([name]) => name);
    const rejectedPolicyAxes = Object.entries(dimensions)
      .filter(([name, value]) => policiesByAxis.has(name) && !acceptsReferencePolicyValue(policiesByAxis.get(name)!, value))
      .map(([name]) => name);
    const projectedDimensions = Object.fromEntries(Object.entries(dimensions).filter(([name]) =>
      !(name in scenario.caseIdentity)
    ));

    if (conflictingIdentityAxes.length) {
      rows.push({ sourceId, status: 'IDENTITY_CONFLICT', conflictingIdentityAxes, rejectedPolicyAxes });
      continue;
    }
    if (rejectedPolicyAxes.length) {
      rows.push({ sourceId, status: 'SOURCE_REJECTED', conflictingIdentityAxes: [], rejectedPolicyAxes });
      continue;
    }

    for (const axis of defaults) projectedDimensions[axis.name] = 'false';
    const projectedId = variantKeyOf(projectedDimensions);
    expected.add(projectedId);
    let status: ReferenceVariantStatus = 'PRESERVED';
    if (!currentIds.has(projectedId)) status = 'MISSING';
    else if (identityEntries.length || projectedId !== sourceId) status = 'IDENTITY_REDUNDANT';
    rows.push({ sourceId, status, projectedId, conflictingIdentityAxes: [], rejectedPolicyAxes: [] });
  }

  const expectedIds = [...expected];
  return {
    rows,
    expectedIds,
    missingIds: expectedIds.filter(id => !currentIds.has(id)),
    extraIds: [...currentIds].filter(id => !expected.has(id))
  };
}

/** Результат owner-boundary сверки reference со всем следующим manifest. */
export interface VariantReferenceReconciliation {
  scenarios: Array<ReturnType<typeof reconcileReferenceScenarioVariants> & { scenarioId: string }>;
  normalizedExpected: number;
  normalizedMissing: number;
  normalizedExtra: number;
}

/**
 * Owner-boundary, используемая audit: связывает reference, manifest и CLI.
 * Value policies пока передаются явно; классификация применяется ниже.
 */
export function reconcileVariantReference(
  reference: VariantReference,
  next: ParityManifest,
  policies: readonly ReferenceValuePolicy[]
): VariantReferenceReconciliation {
  const nextById = new Map(next.scenarios.map(scenario => [scenario.scenarioId, scenario]));
  const scenarioIds = [...new Set([...Object.keys(reference.scenarios), ...nextById.keys()])];
  const scenarios = scenarioIds.map(scenarioId => {
    const scenario = nextById.get(scenarioId);
    const referenced = reference.scenarios[scenarioId] ?? {};
    if (scenario) {
      return {
        scenarioId,
        ...reconcileReferenceScenarioVariants(
          referenced,
          scenario,
          policies.filter(policy => policy.scenarioId === scenarioId)
        )
      };
    }
    const expectedIds = Object.keys(referenced);
    return {
      scenarioId,
      rows: expectedIds.map(sourceId => ({
        sourceId,
        status: 'MISSING' as const,
        projectedId: sourceId,
        conflictingIdentityAxes: [],
        rejectedPolicyAxes: []
      })),
      expectedIds,
      missingIds: expectedIds,
      extraIds: []
    };
  });
  return {
    scenarios,
    normalizedExpected: scenarios.reduce((total, item) => total + item.expectedIds.length, 0),
    normalizedMissing: scenarios.reduce((total, item) => total + item.missingIds.length, 0),
    normalizedExtra: scenarios.reduce((total, item) => total + item.extraIds.length, 0)
  };
}

/** Оси, образующие варианты сценария: ветвление spec плюс переключатели CLI. */
function scenarioVariantAxes(profiles: CliEnvProfile[], axes: VariantAxis[], relevant?: ReadonlySet<string>): VariantAxis[] {
  const scoped = axes.filter(axis => !relevant || relevant.has(axis.name));
  const names = new Set(scoped.filter(axis => axis.values.length > 1).map(axis => axis.name));
  for (const axis of variantKnobAxes(profiles)) {
    if (relevant && !relevant.has(axis.name)) continue;
    names.add(axis.name);
  }
  return scoped.filter(axis => names.has(axis.name));
}

/* ------------------------------------------------------------------ */
/* Генерация кейсов спецификацией: идентичность кейса, а не его варианты     */
/* ------------------------------------------------------------------ */

export interface CaseLoop { variable: string; axis: string | null; values: string[]; }
export interface CaseGeneration { loops: CaseLoop[]; template: string; }

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ------------------------------------------------------------------ */
/* Сопоставление наблюдения независимого oracle с объявленными вариантами */

/** Значения коллекции цикла: литеральный массив или список из переменной окружения. */
function resolveLoop(variable: string, collection: string, source: string): CaseLoop {
  const literal = /^\[([^\]]*)\]$/.exec(collection);
  if (literal) {
    const values = literal[1]!.split(',').map(item => item.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    return { variable, axis: null, values };
  }
  const declaration = new RegExp(`\\b${escapeRegExp(collection)}\\s*=\\s*([^;\\n]+)`).exec(source);
  if (!declaration) return { variable, axis: null, values: [] };
  const expression = declaration[1]!;
  const env = /process\.env\.([A-Z][A-Z0-9_]{2,})\s*(?:\?\?|\|\|)\s*["'`]([^"'`]*)["'`]/.exec(expression);
  if (env) {
    return { variable, axis: env[1] as string, values: (env[2] as string).split(',').map(item => item.trim()).filter(Boolean) };
  }
  const derived = /([A-Za-z_$][\w$]*)/.exec(expression);
  if (derived && derived[1] !== collection) {
    const parent = resolveLoop(variable, derived[1] as string, source);
    if (parent.axis || parent.values.length) return parent;
  }
  const literals = [...expression.matchAll(/\[([^\]]*)\]/g)]
    .filter(match => !match[1]!.includes('process.env') && !/[A-Za-z_$][\w$]*\s*\./.test(match[1]!))
    .flatMap(match => match[1]!.split(',').map(item => item.trim().replace(/^["']|["']$/g, '')).filter(Boolean));
  if (literals.length) return { variable, axis: null, values: [...new Set(literals)] };
  return { variable, axis: null, values: [] };
}

/**
 * Циклы спецификации, порождающие отдельные кейсы, и шаблон их названия.
 * Значения циклов — идентичность кейса: кейс объявляет собственное значение,
 * а не весь набор значений оси.
 */
export function parseCaseGenerations(source: string): CaseGeneration[] {
  const generations: CaseGeneration[] = [];
  const header = /for\s*\(\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s+of\s+([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = header.exec(source)) !== null) {
    const loops: CaseLoop[] = [];
    let variable = match[1] as string;
    let collection = (match[2] as string).trim();
    let cursor = match.index + match[0].length;
    for (;;) {
      loops.push(resolveLoop(variable, collection, source));
      const rest = source.slice(cursor);
      const next = /^\s*for\s*\(\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s+of\s+([^)]+)\)/.exec(rest);
      if (next) {
        variable = next[1] as string;
        collection = (next[2] as string).trim();
        cursor += next[0].length;
        continue;
      }
      const test = /^\s*test\s*\(\s*`([\s\S]*?)`/.exec(rest);
      if (test) generations.push({ loops, template: test[1] as string });
      header.lastIndex = cursor;
      break;
    }
  }
  return generations;
}

/**
 * Значения переменных шаблона, не являющихся переменными цикла:
 * литералы и умолчания переменных окружения из объявления.
 */
export function resolveTemplateConstants(source: string, template: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const match of template.matchAll(/\$\{([A-Za-z_$][\w$]*)\}/g)) {
    const name = match[1] as string;
    if (name in values) continue;
    const declaration = new RegExp(`\\b(?:const|let|var)\\s+${escapeRegExp(name)}\\s*=\\s*([^;\\n]+)`).exec(source);
    if (!declaration) continue;
    const expression = declaration[1]!.trim();
    const literal = /^(["'`])([\s\S]*)\1$/.exec(expression);
    if (literal) { values[name] = literal[2] as string; continue; }
    const env = /^process\.env\.([A-Z][A-Z0-9_]{2,})\s*(?:\?\?|\|\|)\s*["'`]([^"'`]*)["'`]/.exec(expression);
    if (env) values[name] = env[2] as string;
  }
  return values;
}

/** Подстановка значений цикла в шаблон названия кейса. */
export function renderCaseTitle(template: string, values: Record<string, string>): string {
  return template.replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (match, name: string) => values[name] ?? match);
}

/** Комбинации циклов в порядке вложенности. */
export function caseCombinations(loops: CaseLoop[]): Array<Record<string, string>> {
  let rows: Array<Record<string, string>> = [{}];
  for (const loop of loops) {
    const next: Array<Record<string, string>> = [];
    for (const row of rows) for (const value of loop.values) next.push({ ...row, [loop.variable]: value });
    rows = next;
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* Сопоставление наблюдения независимого oracle с объявленными вариантами */
/* ------------------------------------------------------------------ */

export interface OracleObservation { args: string[]; env: Record<string, string>; lock?: { label: string } | null; }
export interface DeclaredVariant { id: string; env: Record<string, string>; dimensions: Record<string, string>; }
export interface MatchOptions { envNames: string[]; openAxes: string[]; selectors: string[]; }
export type MatchVerdict = 'CONFIRMED' | 'EXPLAINED' | 'REJECTED';
export interface MatchResult { verdict: MatchVerdict; reason: string; id: string; dimensions: Record<string, string>; coveringId?: string; ordinal?: number; openInstance: boolean; }

export type MatchSequenceResult = {
  results: MatchResult[]; order: 'OK' | 'VIOLATION'; reason: string; openInstances: string[];
};

/**
 * Измерения наблюдения определяются набором осей объявленных вариантов,
 * а не эвристикой по имени переменной: иначе наблюдение с измерениями
 * выглядит как «default» и не участвует в проверке покрытия и порядка.
 */
function observedDimensions(env: Record<string, string>, declared: DeclaredVariant[], envNames: string[]): Record<string, string> {
  const keys = new Set<string>();
  for (const variant of declared) for (const key of Object.keys(variant.dimensions)) keys.add(key);
  return Object.fromEntries(Object.entries(env)
    .filter(([key]) => keys.has(key) && envNames.includes(key))
    .sort(([left], [right]) => left.localeCompare(right)));
}

/** Наблюдение объясняется вариантом, когда все его измерения совпадают. */
function explainsVariant(variant: DeclaredVariant, observed: Record<string, string>): boolean {
  return Object.entries(observed).every(([key, value]) => variant.dimensions[key] === value);
}

/**
 * Наблюдение покрывает вариант только при полном совпадении измерений.
 * Вариант без измерений (`default`) не покрывает наблюдение с измерениями.
 */
function coversVariant(variant: DeclaredVariant, observed: Record<string, string>): boolean {
  const keys = Object.keys(variant.dimensions);
  if (keys.length !== Object.keys(observed).length) return false;
  return keys.every(key => observed[key] === variant.dimensions[key]);
}

/**
 * Сопоставление одного наблюдения oracle с объявленными вариантами CLI.
 *
 * REJECTED — наблюдение противоречит объявленному набору (изменённое
 * значение окружения, неизвестный селектор или отсутствие объяснения);
 * CONFIRMED — наблюдение подтверждает объявленный вариант полностью;
 * EXPLAINED — наблюдение является проекцией варианта ( narrower ):
 * дочерний запуск без части измерений.
 */
export function matchOracleObservation(declared: DeclaredVariant[], observation: OracleObservation, options: MatchOptions): MatchResult {
  const env = Object.fromEntries(Object.entries(observation.env).filter(([key]) => key !== 'SLIDER_R7_ARTIFACT_ROOT'));
  const observed = observedDimensions(env, declared, options.envNames);
  const id = variantKeyOf(observed);
  const openKeys = new Set(options.openAxes);
  const strict = declared.find(variant => explainsVariant(variant, observed));
  const relaxed = strict ?? declared.find(variant => explainsVariant(variant, Object.fromEntries(Object.entries(observed).filter(([key]) => !openKeys.has(key)))));
  if (!relaxed) {
    const unexplained = Object.entries(observed)
      .filter(([key, value]) => !declared.some(variant => variant.dimensions[key] === value))
      .map(([key, value]) => `${key}=${value} не объявлен`);
    return { verdict: 'REJECTED', reason: ['наблюдение не объясняется объявленными вариантами', ...unexplained].join('; '), id, dimensions: observed, openInstance: false };
  }
  const differences = Object.entries(env)
    .filter(([key, value]) => options.envNames.includes(key) && !openKeys.has(key) && relaxed.env[key] !== value)
    .map(([key, value]) => `${key} contract=${value} parsed=${relaxed.env[key] ?? 'MISSING'}`);
  const selectors = observation.args
    .filter(arg => arg.endsWith('.spec.ts') && !options.selectors.includes(arg.replaceAll('\\', '/')))
    .map(arg => `selector ${arg.replaceAll('\\', '/')}`);
  if (differences.length || selectors.length) {
    return { verdict: 'REJECTED', reason: [...differences, ...selectors].join('; '), id, dimensions: observed, openInstance: false };
  }
  const openInstance = !strict && Object.keys(observed).length > 0;
  if (openInstance) {
    return { verdict: 'CONFIRMED', reason: 'наблюдение подтверждает экземпляр открытой оси', id, dimensions: observed, coveringId: relaxed.id, openInstance: true };
  }
  const coveringIndex = declared.findIndex(variant => coversVariant(variant, observed));
  if (coveringIndex >= 0) {
    return { verdict: 'CONFIRMED', reason: 'наблюдение подтверждает объявленный вариант', id, dimensions: observed, coveringId: declared[coveringIndex]!.id, ordinal: coveringIndex, openInstance: false };
  }
  return { verdict: 'EXPLAINED', reason: 'наблюдение является проекцией объявленного варианта', id, dimensions: observed, coveringId: relaxed.id, openInstance: false };
}

/**
 * Сопоставление последовательности наблюдений: порядок дочерних запусков
 * обязан совпадать с порядком объявленных вариантов.
 */
export function matchOracleSequence(declared: DeclaredVariant[], observations: OracleObservation[], options: MatchOptions): MatchSequenceResult {
  const results = observations.map(observation => matchOracleObservation(declared, observation, options));
  const openInstances = results.filter(result => result.openInstance).map(result => result.id);
  const rejected = results.find(result => result.verdict === 'REJECTED');
  if (rejected) return { results, order: 'VIOLATION', reason: `наблюдение отклонено: ${rejected.reason}`, openInstances };
  let previous = -1;
  for (const result of results) {
    if (result.ordinal === undefined) continue;
    if (result.ordinal < previous) return { results, order: 'VIOLATION', reason: `порядок запусков нарушен: вариант ${result.coveringId} после ${previous}`, openInstances };
    previous = result.ordinal;
  }
  return { results, order: 'OK', reason: 'последовательность наблюдений соответствует объявленным вариантам', openInstances };
}

/* ------------------------------------------------------------------ */
/* Provenance контракта oracle                                          */
/* ------------------------------------------------------------------ */

export type ContractProvenanceKind = 'requirement' | 'implementation-coupled';
export interface ContractProvenance { kind: ContractProvenanceKind; basis: string; }

/** Наблюдение запуска runner-а в контракте oracle. */
export interface ContractObservationLine { event?: string; args?: string[]; env?: Record<string, string>; }

export interface OracleContractView { name: string; stdout: ContractObservationLine[]; }

/**
 * Provenance контракта: требование или implementation-coupled.
 *
 * Контракт, запускающий один spec-файл без меток runner-а, фиксирует
 * исполняемую форму продуктового требования. Контракт с несколькими
 * запусками или с метками runner-а фиксирует оркестрацию реализации —
 * продуктовое требование выражено утверждениями перечисленных spec-файлов.
 */
export function provenanceOf(contract: OracleContractView): ContractProvenance {
  const lines = contract.stdout ?? [];
  const labels = lines.filter(line => typeof line === 'string') as unknown as string[];
  const specs = lines
    .filter(line => typeof line === 'object' && line !== null && (line as ContractObservationLine).event === 'start')
    .flatMap(line => ((line as ContractObservationLine).args ?? []).filter(arg => arg.endsWith('.spec.ts')));
  if (!labels.length && specs.length <= 1) {
    return { kind: 'requirement', basis: `исполняемая форма продуктового требования: ${specs[0] ?? 'spec не указан'}` };
  }
  return {
    kind: 'implementation-coupled',
    basis: `оркестрация CLI: ${specs.join(', ') || 'последовательность запусков без spec'}; метки runner-а: ${labels.join(' | ').slice(0, 200)}; продуктовое требование выражено утверждениями перечисленных spec-файлов`
  };
}

/* ------------------------------------------------------------------ */
/* Строгий разбор manifest                                             */
/* ------------------------------------------------------------------ */

/**
 * Имена групп семантических входов, изменившихся между двумя сборками
 * манифеста: это и есть содержательная часть проверки свежести.
 */
export function changedContentGroups(previous: ParityManifest, next: ParityManifest): string[] {
  const before = new Map(previous.contentInputs.map(group => [group.path, group.sha256]));
  return next.contentInputs
    .filter(group => before.get(group.path) !== group.sha256)
    .map(group => group.path);
}

/**
 * Ключ содержимого манифеста для проверки свежести.
 *
 * `frameworkSha` идентифицирует коммит, из которого собран манифест, и меняется
 * при каждом коммите; идентичность обеспечивает дайджест содержимого, поэтому
 * SHA сборки не участвует в сравнении.
 */
export function manifestContentKey(manifest: ParityManifest): string {
  return JSON.stringify({ ...manifest, frameworkSha: '' });
}

export function parseParityManifest(value: unknown): ParityManifest {
  const data = record(value, 'PARITY_MANIFEST_INVALID');
  only(data, ['version', 'revision', 'frameworkSha', 'baselineSha256', 'contentDigest', 'contentInputs', 'profiles', 'scenarios', 'prerequisites', 'cliEntries', 'gaps'], 'PARITY_MANIFEST_UNKNOWN_FIELD');
  if (data.version !== 2) fail('PARITY_MANIFEST_VERSION');
  const revision = text(data.revision, 'PARITY_MANIFEST_REVISION');
  const frameworkSha = text(data.frameworkSha, 'PARITY_MANIFEST_FRAMEWORK');
  const baselineSha256 = text(data.baselineSha256, 'PARITY_MANIFEST_BASELINE');
  const contentDigest = text(data.contentDigest, 'PARITY_MANIFEST_DIGEST');
  if (!sha256Hex.test(contentDigest)) fail('PARITY_MANIFEST_DIGEST');
  const contentInputs = parseContentInputs(data.contentInputs);
  const profiles = (Array.isArray(data.profiles) ? data.profiles : fail('PARITY_PROFILES')).map(item => parseProfile(item));
  if (profiles.length !== PARITY_PROFILES.length || profiles.some((item, index) => item.id !== PARITY_PROFILES[index]!.id)) fail('PARITY_PROFILE_CATALOG_DRIFT');
  if (!Array.isArray(data.scenarios) || !data.scenarios.length) fail('PARITY_SCENARIOS_EMPTY');
  const scenarios = data.scenarios.map(item => parseScenario(item));
  unique(scenarios.map(item => item.scenarioId), 'PARITY_DUPLICATE_SCENARIO');
  unique(scenarios.map(item => item.legacyId), 'PARITY_DUPLICATE_LEGACY');
  const prerequisites = parsePrerequisites(data.prerequisites);
  const cliEntries = (Array.isArray(data.cliEntries) ? data.cliEntries : fail('PARITY_CLI')).map(raw => parseCliEntry(raw));
  unique(cliEntries.map(item => item.file), 'PARITY_DUPLICATE_CLI');
  const known = new Set(scenarios.map(item => item.scenarioId));
  for (const entry of cliEntries) for (const id of entry.scenarioIds) if (!known.has(id)) fail('PARITY_CLI_UNKNOWN_SCENARIO');
  const gaps = parseGaps(data.gaps);
  return { version: 2, revision, frameworkSha, baselineSha256, contentDigest, contentInputs, profiles, scenarios, prerequisites, cliEntries, gaps };
}

/** Группы семантических входов manifest: путь, число файлов и дайджест. */
function parseContentInputs(value: unknown): Array<{ path: string; files: number; sha256: string }> {
  const inputs = (Array.isArray(value) ? value : fail('PARITY_MANIFEST_INPUTS')).map(raw => {
    const item = record(raw, 'PARITY_MANIFEST_INPUT');
    only(item, ['path', 'files', 'sha256'], 'PARITY_MANIFEST_INPUT_FIELD');
    if (typeof item.files !== 'number' || item.files < 1) fail('PARITY_MANIFEST_INPUT_FILES');
    const sha256 = text(item.sha256, 'PARITY_MANIFEST_INPUT_SHA');
    if (!sha256Hex.test(sha256)) fail('PARITY_MANIFEST_INPUT_SHA');
    return { path: text(item.path, 'PARITY_MANIFEST_INPUT_PATH'), files: item.files, sha256 };
  });
  if (!inputs.length) fail('PARITY_MANIFEST_INPUTS');
  return inputs;
}

function parsePrerequisites(value: unknown): ParityPrerequisite[] {
  const prerequisites = (Array.isArray(value) ? value : fail('PARITY_PREREQUISITES')).map(raw => {
    const item = record(raw, 'PARITY_PREREQUISITE');
    only(item, ['id', 'file', 'title'], 'PARITY_PREREQUISITE_FIELD');
    return { id: text(item.id, 'PARITY_PREREQUISITE_ID'), file: file(item.file), title: text(item.title, 'PARITY_PREREQUISITE_TITLE') };
  });
  unique(prerequisites.map(item => item.id), 'PARITY_DUPLICATE_PREREQUISITE');
  return prerequisites;
}

function parseGaps(value: unknown): ParityGap[] {
  return (Array.isArray(value) ? value : fail('PARITY_GAPS')).map(raw => {
    const item = record(raw, 'PARITY_GAP');
    only(item, ['code', 'detail'], 'PARITY_GAP_FIELD');
    return { code: text(item.code, 'PARITY_GAP_CODE'), detail: text(item.detail, 'PARITY_GAP_DETAIL') };
  });
}

function parseProfile(value: unknown): TargetProfile {
  const item = record(value, 'PARITY_PROFILE');
  only(item, ['id', 'platform', 'distro', 'host', 'owner', 'scopeStatus', 'payloadKind', 'reason', 'hostMapping'], 'PARITY_PROFILE_FIELD');
  const id = text(item.id, 'PARITY_PROFILE_ID');
  const known = PARITY_PROFILES.find(candidate => candidate.id === id) ?? fail('PARITY_PROFILE_UNKNOWN');
  const payloadKind = member(item.payloadKind, payloadKinds, 'PARITY_PROFILE_PAYLOAD');
  if (payloadKind !== known.payloadKind) fail('PARITY_PROFILE_PAYLOAD_DRIFT');
  const mapping = record(item.hostMapping, 'PARITY_PROFILE_HOST_MAPPING');
  only(mapping, ['host', 'payloadKind', 'application', 'owner'], 'PARITY_PROFILE_HOST_MAPPING_FIELD');
  const mappingHost = member(mapping.host, profileHosts, 'PARITY_PROFILE_MAPPING_HOST');
  if (mappingHost !== known.host) fail('PARITY_PROFILE_MAPPING_HOST_DRIFT');
  if (member(mapping.payloadKind, payloadKinds, 'PARITY_PROFILE_MAPPING_PAYLOAD') !== payloadKind) fail('PARITY_PROFILE_MAPPING_PAYLOAD_DRIFT');
  const application = text(mapping.application, 'PARITY_PROFILE_MAPPING_APPLICATION');
  if (application !== hostApplications[mappingHost]) fail('PARITY_PROFILE_MAPPING_APPLICATION_DRIFT');
  const owner = member(mapping.owner, ['windows-linux', 'macos'] as const, 'PARITY_PROFILE_MAPPING_OWNER');
  if (owner !== known.owner) fail('PARITY_PROFILE_MAPPING_OWNER_DRIFT');
  return {
    id, platform: member(item.platform, ['windows', 'macos', 'linux'] as const, 'PARITY_PROFILE_PLATFORM'),
    distro: member(item.distro, ['windows', 'macos', 'debian12', 'alt11-p11', 'redos8'] as const, 'PARITY_PROFILE_DISTRO'),
    host: member(item.host, profileHosts, 'PARITY_PROFILE_HOST'),
    owner: member(item.owner, ['windows-linux', 'macos'] as const, 'PARITY_PROFILE_OWNER'),
    scopeStatus: member(item.scopeStatus, ['PLANNED', 'DISCOVERY_REQUIRED', 'QUALIFIED'] as const, 'PARITY_PROFILE_SCOPE'),
    payloadKind, reason: text(item.reason, 'PARITY_PROFILE_REASON'),
    hostMapping: { host: mappingHost, payloadKind, application, owner }
  };
}

function parseScenario(value: unknown): ParityScenario {
  const item = record(value, 'PARITY_SCENARIO');
  only(item, ['scenarioId', 'legacyId', 'aliases', 'component', 'primaryLayer', 'evidence', 'hosts', 'entrypoints', 'variants', 'axes', 'criteria', 'criterionTraceability', 'cohortObligations', 'variantContracts', 'caseIdentity', 'migrationWave', 'applicability', 'oracle', 'migration'], 'PARITY_SCENARIO_FIELD');
  const aliases = record(item.aliases, 'PARITY_ALIASES');
  only(aliases, ['titles', 'legacyFile', 'physicalFile'], 'PARITY_ALIASES_FIELD');
  const hosts = texts(item.hosts, 'PARITY_SCENARIO_HOSTS').map(host => member(host, profileHosts, 'PARITY_SCENARIO_HOST'));
  if (!Array.isArray(item.variants) || !item.variants.length) fail('PARITY_VARIANTS_MISSING');
  const variants = item.variants.map(raw => {
    const variant = record(raw, 'PARITY_VARIANT');
    only(variant, ['id', 'dimensions', 'attestation'], 'PARITY_VARIANT_FIELD');
    const dimensions = record(variant.dimensions, 'PARITY_VARIANT_DIMENSIONS');
    for (const [key, entry] of Object.entries(dimensions)) { text(key, 'PARITY_VARIANT_DIMENSION'); text(entry, 'PARITY_VARIANT_VALUE'); }
    const attestation = member(variant.attestation, ['INDEPENDENT_CONFIRMED', 'SOURCE_DERIVED'] as const, 'PARITY_VARIANT_ATTESTATION');
    return { id: text(variant.id, 'PARITY_VARIANT_ID'), dimensions: dimensions as Record<string, string>, attestation };
  });
  unique(variants.map(item => item.id), 'PARITY_DUPLICATE_VARIANT');
  const axes = (Array.isArray(item.axes) ? item.axes : fail('PARITY_AXES')).map(raw => {
    const axis = record(raw, 'PARITY_AXIS');
    only(axis, ['name', 'kind', 'values', 'baseline', 'branch', 'evidence'], 'PARITY_AXIS_FIELD');
    const values = texts(axis.values, 'PARITY_AXIS_VALUES');
    const baseline = texts(axis.baseline, 'PARITY_AXIS_BASELINE', true);
    for (const value of baseline) if (!values.includes(value)) fail('PARITY_AXIS_BASELINE');
    if (typeof axis.branch !== 'boolean') fail('PARITY_AXIS_BRANCH');
    return { name: text(axis.name, 'PARITY_AXIS_NAME'), kind: member(axis.kind, variantKinds, 'PARITY_AXIS_KIND'), values, baseline, branch: axis.branch, evidence: member(axis.evidence, ['spec-default', 'cli-literal'] as const, 'PARITY_AXIS_EVIDENCE') };
  });
  const criteria = texts(item.criteria, 'PARITY_CRITERIA');
  unique(criteria, 'PARITY_DUPLICATE_CRITERION');
  const criterionTraceability = parseCriterionTraceability(item.criterionTraceability ?? [], criteria);
  const cohortObligations = parseCohortObligations(item.cohortObligations ?? [], criterionTraceability);
  const variantContracts = parseVariantContracts(item.variantContracts ?? [], variants);
  const caseIdentity = record(item.caseIdentity, 'PARITY_CASE_IDENTITY');
  const component = text(item.component, 'PARITY_SCENARIO_COMPONENT');
  for (const [name, value] of Object.entries(caseIdentity)) { text(name, 'PARITY_CASE_IDENTITY_NAME'); text(value, 'PARITY_CASE_IDENTITY_VALUE'); }
  return {
    scenarioId: text(item.scenarioId, 'PARITY_SCENARIO_ID'), legacyId: text(item.legacyId, 'PARITY_LEGACY_ID'),
    aliases: { titles: texts(aliases.titles, 'PARITY_ALIAS_TITLE'), legacyFile: file(aliases.legacyFile), physicalFile: file(aliases.physicalFile) },
    component, primaryLayer: member(item.primaryLayer, layers, 'PARITY_LAYER'),
    evidence: member(item.evidence, evidences, 'PARITY_EVIDENCE'), hosts, entrypoints: texts(item.entrypoints, 'PARITY_ENTRYPOINTS'),
    variants, axes, criteria, criterionTraceability, cohortObligations, variantContracts,
    caseIdentity: caseIdentity as Record<string, string>, migrationWave: migrationWaveOf(component),
    applicability: parseApplicability(item.applicability, text(item.scenarioId, 'PARITY_SCENARIO_ID')), oracle: parseOracle(item.oracle),
    migration: member(item.migration, migrations, 'PARITY_MIGRATION')
  };
}

const numberFormatPhases = ['editorAfterImport', 'editorAfterOleReopen', 'reopenedAfterProcessRestart'];
const numberFormatDiagnostics = ['importedModelFormat', 'ooxmlModelFormat'];
const cohortBinding = ['scenarioId', 'variantId', 'profileId', 'manifestRevision', 'payloadSha256', 'documentId'];

function parseCriterionTraceability(value: unknown, criteria: string[]): CriterionTraceability[] {
  if (!Array.isArray(value)) fail('PARITY_CRITERION_TRACEABILITY');
  const result = value.map(raw => {
    const item = record(raw, 'PARITY_CRITERION_TRACEABILITY');
    only(item, ['criterionId', 'caseId', 'expectedFormat', 'evidenceScenarioId', 'requiredPhases', 'diagnosticFields'], 'PARITY_CRITERION_TRACEABILITY_FIELD');
    const criterionId = text(item.criterionId, 'PARITY_CRITERION_TRACEABILITY_ID');
    if (!criteria.includes(criterionId)) fail('PARITY_CRITERION_TRACEABILITY_REFERENCE');
    const requiredPhases = texts(item.requiredPhases, 'PARITY_CRITERION_TRACEABILITY_PHASES');
    const diagnosticFields = texts(item.diagnosticFields, 'PARITY_CRITERION_TRACEABILITY_DIAGNOSTICS');
    if (!exactSet(requiredPhases, numberFormatPhases)) fail('PARITY_CRITERION_TRACEABILITY_PHASES');
    if (!exactSet(diagnosticFields, numberFormatDiagnostics)) fail('PARITY_CRITERION_TRACEABILITY_DIAGNOSTICS');
    return {
      criterionId,
      caseId: text(item.caseId, 'PARITY_CRITERION_TRACEABILITY_CASE'),
      expectedFormat: text(item.expectedFormat, 'PARITY_CRITERION_TRACEABILITY_EXPECTED'),
      evidenceScenarioId: text(item.evidenceScenarioId, 'PARITY_CRITERION_TRACEABILITY_EVIDENCE'),
      requiredPhases,
      diagnosticFields
    };
  });
  unique(result.map(item => item.criterionId), 'PARITY_DUPLICATE_CRITERION_TRACEABILITY');
  unique(result.map(item => item.caseId), 'PARITY_DUPLICATE_CASE_TRACEABILITY');
  return result;
}

function parseCohortObligations(value: unknown, traceability: CriterionTraceability[]): CohortObligation[] {
  if (!Array.isArray(value)) fail('PARITY_COHORT_OBLIGATIONS');
  const traceable = new Set(traceability.map(item => item.criterionId));
  const traceableCases = new Set(traceability.map(item => item.caseId));
  const result = value.map(raw => {
    const item = record(raw, 'PARITY_COHORT_OBLIGATION');
    only(item, ['id', 'criterionIds', 'selectedCases', 'cardinality', 'documentScope', 'requiredBinding', 'status'], 'PARITY_COHORT_FIELD');
    const criterionIds = texts(item.criterionIds, 'PARITY_COHORT_CRITERIA');
    if (new Set(criterionIds).size !== criterionIds.length || !exactSet(criterionIds, [...traceable])) fail('PARITY_COHORT_CRITERIA');
    const selectedCases = texts(item.selectedCases, 'PARITY_COHORT_CASES');
    if (new Set(selectedCases).size !== selectedCases.length || !exactSet(selectedCases, [...traceableCases])) fail('PARITY_COHORT_CASES');
    const requiredBinding = texts(item.requiredBinding, 'PARITY_COHORT_BINDING');
    if (!exactSet(requiredBinding, cohortBinding)) fail('PARITY_COHORT_BINDING');
    return {
      id: text(item.id, 'PARITY_COHORT_ID'), criterionIds, selectedCases,
      cardinality: member(item.cardinality, ['EXACTLY_ONCE'] as const, 'PARITY_COHORT_CARDINALITY'),
      documentScope: member(item.documentScope, ['SINGLE_DOCUMENT_SINGLE_RUN'] as const, 'PARITY_COHORT_DOCUMENT_SCOPE'),
      requiredBinding,
      status: member(item.status, ['NOT_RUN'] as const, 'PARITY_COHORT_STATUS')
    };
  });
  unique(result.map(item => item.id), 'PARITY_DUPLICATE_COHORT');
  return result;
}

function parseVariantContracts(value: unknown, variants: ScenarioVariant[]): VariantContract[] {
  if (!Array.isArray(value)) fail('PARITY_VARIANT_CONTRACTS');
  const variantIds = new Set(variants.map(item => item.id));
  const result = value.map(raw => {
    const item = record(raw, 'PARITY_VARIANT_CONTRACT');
    only(item, ['variantId', 'contract', 'status', 'basis'], 'PARITY_VARIANT_CONTRACT_FIELD');
    const variantId = text(item.variantId, 'PARITY_VARIANT_CONTRACT_ID');
    if (!variantIds.has(variantId)) fail('PARITY_VARIANT_CONTRACT_REFERENCE');
    return {
      variantId,
      contract: text(item.contract, 'PARITY_VARIANT_CONTRACT_NAME'),
      status: member(item.status, ['SOURCE_SUPPORTED', 'ORACLE_REQUIRED'] as const, 'PARITY_VARIANT_CONTRACT_STATUS'),
      basis: text(item.basis, 'PARITY_VARIANT_CONTRACT_BASIS')
    };
  });
  unique(result.map(item => item.variantId), 'PARITY_DUPLICATE_VARIANT_CONTRACT');
  return result;
}

function exactSet(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && new Set(actual).size === actual.length && expected.every(item => actual.includes(item));
}

function parseApplicability(value: unknown, scenarioIdOfApplicability: string): Record<string, ApplicabilityDecision> {
  const data = record(value, 'PARITY_APPLICABILITY');
  for (const key of Object.keys(data)) if (!profileIds.includes(key)) fail('PARITY_APPLICABILITY_UNKNOWN_PROFILE');
  const result: Record<string, ApplicabilityDecision> = {};
  for (const id of profileIds) {
    const raw = data[id] ?? fail('PARITY_APPLICABILITY_INCOMPLETE');
    result[id] = parseApplicabilityRow(raw, id, scenarioIdOfApplicability);
  }
  return result;
}

/** Разбор одной строки применимости: поля решения и его автор. */
function parseApplicabilityRow(raw: unknown, id: string, scenarioId: string): ApplicabilityDecision {
  const item = record(raw, 'PARITY_APPLICABILITY_ROW');
  only(item, ['status', 'reason', 'evidence', 'author', 'classes', 'proposed', 'confirmation'], 'PARITY_APPLICABILITY_FIELD');
  const status = member(item.status, applicabilityStatuses, 'PARITY_APPLICABILITY_STATUS');
  if (typeof item.reason !== 'string') fail('PARITY_APPLICABILITY_REASON');
  const reason = item.reason;
  const evidence = item.evidence === undefined ? undefined : text(item.evidence, 'PARITY_APPLICABILITY_EVIDENCE');
  if (status === 'NOT_APPLICABLE' && (!reason.trim() || !evidence)) fail(`PARITY_NA_UNEVIDENCED:${scenarioId}`);
  if (!reason.trim()) fail('PARITY_APPLICABILITY_REASON');
  const decision: ApplicabilityDecision = {
    status, reason,
    ...optionalApplicabilityFields({
      evidence,
      author: item.author === undefined ? undefined : member(item.author, decisionAuthors, 'PARITY_APPLICABILITY_AUTHOR'),
      classes: item.classes === undefined ? undefined : parseEvidenceClasses(item.classes),
      proposed: item.proposed === undefined ? undefined : parseProposed(item.proposed),
      confirmation: item.confirmation === undefined ? undefined : parseConfirmation(item.confirmation)
    })
  };
  validateApplicabilityRow(decision, id, scenarioId);
  return decision;
}

/** Незаданные дополнительные поля решения в решение не попадают. */
function optionalApplicabilityFields(fields: {
  evidence?: string; author?: DecisionAuthor; classes?: EvidenceClass[];
  proposed?: ProposedDecision; confirmation?: ApplicabilityConfirmation;
}): Partial<ApplicabilityDecision> {
  const result: Partial<ApplicabilityDecision> = {};
  if (fields.evidence !== undefined) result.evidence = fields.evidence;
  if (fields.author !== undefined) result.author = fields.author;
  if (fields.classes !== undefined) result.classes = fields.classes;
  if (fields.proposed !== undefined) result.proposed = fields.proposed;
  if (fields.confirmation !== undefined) result.confirmation = fields.confirmation;
  return result;
}

/** Классы доказательств переносимости в решении. */
function parseEvidenceClasses(value: unknown): EvidenceClass[] {
  if (!Array.isArray(value)) fail('PARITY_APPLICABILITY_CLASSES');
  return value.map(entry => member(entry, evidenceClasses, 'PARITY_APPLICABILITY_CLASS'));
}

/**
 * Связные правила решения применимости.
 *
 * APPLICABLE допустим только при трёх подтверждённых классах доказательств;
 * решение по macOS не может быть окончательным без подтверждения Mac-писателя.
 */
function validateApplicabilityRow(decision: ApplicabilityDecision, id: string, scenarioId: string): void {
  validateDecisionAuthor(decision, id, scenarioId);
  validateDecisionEvidence(decision, id, scenarioId);
  validateMacDecision(decision, id, scenarioId);
}

/** Автор решения: подтверждение Mac-писателя требует ссылки на источник. */
function validateDecisionAuthor(decision: ApplicabilityDecision, id: string, scenarioId: string): void {
  if (decision.author === 'mac-confirmed' && !decision.confirmation) fail(`PARITY_APPLICABILITY_UNCONFIRMED:${scenarioId}:${id}`);
  if (decision.confirmation && decision.author !== 'mac-confirmed') fail(`PARITY_APPLICABILITY_CONFIRMATION:${scenarioId}:${id}`);
}

/** APPLICABLE требует трёх подтверждённых классов доказательств переносимости. */
function validateDecisionEvidence(decision: ApplicabilityDecision, id: string, scenarioId: string): void {
  if (decision.status !== 'APPLICABLE') return;
  const classes = decision.classes ?? [];
  if (evidenceClasses.some(item => !classes.includes(item))) fail(`PARITY_APPLICABLE_CLASSES:${scenarioId}:${id}`);
  const evidence = decision.evidence ?? '';
  if (!evidenceClasses.every(item => evidence.includes(`${item}=PASS`))) fail(`PARITY_APPLICABLE_EVIDENCE:${scenarioId}:${id}`);
}

/** Решение по macOS публикуется как предложение; окончательный статус — за Mac-писателем. */
function validateMacDecision(decision: ApplicabilityDecision, id: string, scenarioId: string): void {
  const profile = PARITY_PROFILES.find(candidate => candidate.id === id);
  if (!profile || profile.platform !== 'macos') return;
  if (decision.status !== 'UNKNOWN' && !decision.proposed) fail(`PARITY_MAC_PROPOSAL_MISSING:${scenarioId}:${id}`);
  if (decision.status !== 'UNKNOWN' && decision.status !== 'DISCOVERY_REQUIRED' && decision.author !== 'mac-confirmed') {
    fail(`PARITY_MAC_VERDICT_CLAIMED:${scenarioId}:${id}`);
  }
}

/** Предложение Windows-писателя по профилю macOS: отдельная секция решения. */
function parseProposed(value: unknown): ProposedDecision {
  const item = record(value, 'PARITY_PROPOSED');
  only(item, ['status', 'reason', 'author'], 'PARITY_PROPOSED_FIELD');
  return {
    status: member(item.status, applicabilityStatuses, 'PARITY_PROPOSED_STATUS'),
    reason: text(item.reason, 'PARITY_PROPOSED_REASON'),
    author: member(item.author, decisionAuthors, 'PARITY_PROPOSED_AUTHOR')
  };
}

/** Подтверждение решения Mac-писателем: обязательная ссылка на источник подтверждения. */
function parseConfirmation(value: unknown): ApplicabilityConfirmation {
  const item = record(value, 'PARITY_CONFIRMATION');
  only(item, ['by', 'reference'], 'PARITY_CONFIRMATION_FIELD');
  return { by: text(item.by, 'PARITY_CONFIRMATION_BY'), reference: text(item.reference, 'PARITY_CONFIRMATION_REFERENCE') };
}

function parseOracle(value: unknown): { status: OracleStatus; basis: string } {
  const item = record(value, 'PARITY_ORACLE');
  only(item, ['status', 'basis'], 'PARITY_ORACLE_FIELD');
  return { status: member(item.status, oracleStatuses, 'PARITY_ORACLE_STATUS'), basis: text(item.basis, 'PARITY_ORACLE_BASIS') };
}

function parseCliProfile(value: unknown): CliEnvProfile {
  const item = record(value, 'PARITY_CLI_PROFILE');
  only(item, ['id', 'env', 'argv', 'basis'], 'PARITY_CLI_PROFILE_FIELD');
  const env = record(item.env, 'PARITY_CLI_PROFILE_ENV');
  for (const [name, entry] of Object.entries(env)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) fail('PARITY_CLI_PROFILE_ENV_NAME');
    text(entry, 'PARITY_CLI_PROFILE_ENV_VALUE');
  }
  return { id: text(item.id, 'PARITY_CLI_PROFILE_ID'), env: env as Record<string, string>, argv: texts(item.argv, 'PARITY_CLI_PROFILE_ARGV', true), basis: member(item.basis, profileBases, 'PARITY_CLI_PROFILE_BASIS') };
}

function parseCliEntry(value: unknown): CliEntryAudit {
  const item = record(value, 'PARITY_CLI_ENTRY');
  only(item, ['file', 'sha256', 'projects', 'selectors', 'envNames', 'argvModes', 'variants', 'profiles', 'scenarioIds', 'dynamicSelectors', 'openAxes', 'inventory', 'licenseLock', 'provenance', 'unresolved'], 'PARITY_CLI_ENTRY_FIELD');
  const scenarioIds = texts(item.scenarioIds, 'PARITY_CLI_SCENARIOS', true);
  const unresolved = texts(item.unresolved, 'PARITY_CLI_UNRESOLVED', true);
  const hasInventory = item.inventory !== undefined;
  if (!scenarioIds.length && !unresolved.length && !hasInventory) fail('PARITY_CLI_UNEXPLAINED');
  const variants = parseCliVariants(item.variants);
  const profiles = (Array.isArray(item.profiles) ? item.profiles : fail('PARITY_CLI_PROFILES')).map(raw => parseCliProfile(raw));
  unique(profiles.map(profile => profile.id), 'PARITY_CLI_PROFILE_DUPLICATE');
  const dynamicSelectors = (Array.isArray(item.dynamicSelectors) ? item.dynamicSelectors : fail('PARITY_CLI_SELECTOR_RULES')).map(raw => {
    const rule = record(raw, 'PARITY_CLI_SELECTOR_RULE');
    only(rule, ['kind', 'directory', 'pattern'], 'PARITY_CLI_SELECTOR_RULE_FIELD');
    if (rule.kind !== 'directory-glob') fail('PARITY_CLI_SELECTOR_RULE_KIND');
    return { kind: 'directory-glob' as const, directory: text(rule.directory, 'PARITY_CLI_SELECTOR_DIRECTORY'), pattern: text(rule.pattern, 'PARITY_CLI_SELECTOR_PATTERN') };
  });
  const openAxes = (Array.isArray(item.openAxes) ? item.openAxes : fail('PARITY_CLI_OPEN_AXES')).map(raw => {
    const axis = record(raw, 'PARITY_CLI_OPEN_AXIS');
    only(axis, ['name', 'kind', 'defaultValue', 'reason'], 'PARITY_CLI_OPEN_AXIS_FIELD');
    const kind = member(axis.kind, ['external-override', 'argv-derived', 'dynamic'] as const, 'PARITY_CLI_OPEN_AXIS_KIND');
    return {
      name: text(axis.name, 'PARITY_CLI_OPEN_AXIS_NAME'), kind,
      ...(axis.defaultValue === undefined ? {} : { defaultValue: text(axis.defaultValue, 'PARITY_CLI_OPEN_AXIS_DEFAULT') }),
      reason: text(axis.reason, 'PARITY_CLI_OPEN_AXIS_REASON')
    };
  });
  const inventory = item.inventory === undefined ? undefined : parseInventory(item.inventory);
  const provenance = item.provenance === undefined ? undefined : parseProvenance(item.provenance);
  const sha256 = text(item.sha256, 'PARITY_CLI_SHA');
  if (!sha256Hex.test(sha256)) fail('PARITY_CLI_SHA');
  return {
    file: file(item.file), sha256, projects: texts(item.projects, 'PARITY_CLI_PROJECTS', true),
    selectors: texts(item.selectors, 'PARITY_CLI_SELECTORS', true).map(value => file(value)), envNames: texts(item.envNames, 'PARITY_CLI_ENV', true),
    argvModes: texts(item.argvModes, 'PARITY_CLI_ARGV', true), variants, profiles, scenarioIds, dynamicSelectors, openAxes,
    ...(inventory === undefined ? {} : { inventory }),
    ...(item.licenseLock === undefined ? {} : { licenseLock: text(item.licenseLock, 'PARITY_CLI_LOCK') }),
    ...(provenance === undefined ? {} : { provenance }), unresolved
  };
}

/** Оси вариантов точки входа: имя и классы значений. */
function parseCliVariants(value: unknown): Array<{ name: string; values: string[] }> {
  return (Array.isArray(value) ? value : fail('PARITY_CLI_VARIANTS')).map(raw => {
    const variant = record(raw, 'PARITY_CLI_VARIANT');
    only(variant, ['name', 'values'], 'PARITY_CLI_VARIANT_FIELD');
    return { name: text(variant.name, 'PARITY_CLI_VARIANT_NAME'), values: texts(variant.values, 'PARITY_CLI_VARIANT_VALUES') };
  });
}

function parseProvenance(value: unknown): ContractProvenance {
  const item = record(value, 'PARITY_CLI_PROVENANCE');
  only(item, ['kind', 'basis'], 'PARITY_CLI_PROVENANCE_FIELD');
  return {
    kind: member(item.kind, ['requirement', 'implementation-coupled'] as const, 'PARITY_CLI_PROVENANCE_KIND'),
    basis: text(item.basis, 'PARITY_CLI_PROVENANCE_BASIS')
  };
}

function parseInventory(value: unknown): CliInventory {
  const item = record(value, 'PARITY_CLI_INVENTORY');
  only(item, ['module', 'exportName', 'field', 'entries'], 'PARITY_CLI_INVENTORY_FIELD');
  const entries = (Array.isArray(item.entries) ? item.entries : fail('PARITY_CLI_INVENTORY_ENTRIES')).map(raw => {
    const entry = record(raw, 'PARITY_CLI_INVENTORY_ENTRY');
    only(entry, ['id', 'values'], 'PARITY_CLI_INVENTORY_ENTRY_FIELD');
    const values = record(entry.values, 'PARITY_CLI_INVENTORY_VALUES');
    for (const [key, entryValue] of Object.entries(values)) { text(key, 'PARITY_CLI_INVENTORY_VALUE_NAME'); text(entryValue, 'PARITY_CLI_INVENTORY_VALUE'); }
    return { id: text(entry.id, 'PARITY_CLI_INVENTORY_ID'), values: values as Record<string, string> };
  });
  if (!entries.length) fail('PARITY_CLI_INVENTORY_ENTRIES');
  unique(entries.map(entry => entry.id), 'PARITY_CLI_INVENTORY_DUPLICATE');
  return { module: text(item.module, 'PARITY_CLI_INVENTORY_MODULE'), exportName: text(item.exportName, 'PARITY_CLI_INVENTORY_EXPORT'), field: text(item.field, 'PARITY_CLI_INVENTORY_FIELD_NAME'), entries };
}

function file(value: unknown): string {
  const result = text(value, 'PARITY_PATH').replaceAll('\\', '/');
  if (!safePath.test(result)) fail('PARITY_PATH_UNSAFE');
  return result;
}

/* ------------------------------------------------------------------ */
/* Receipt и оценка покрытия                                           */
/* ------------------------------------------------------------------ */

export type CellStatus = 'PASS' | 'FAIL' | 'NOT_RUN' | 'TESTABILITY_GAP' | 'SKIP';
export interface PayloadIdentity { packageId: string; packageSha256: string; payloadKind: PayloadKind; hostVersion: string; sourceRef: string; }
export interface ParityCell {
  scenarioId: string; variantId: string; profileId: string; criterion: string;
  payload: PayloadIdentity; status: CellStatus; cleanup: { status: 'PASS' | 'FAIL' };
  evidenceSha256?: string; attempts: Array<{ status: CellStatus; at: string }>;
}
export interface ParityReceipt { version: 2; frameworkSha: string; manifestRevision: string; cells: ParityCell[]; }

const cellStatuses: readonly CellStatus[] = ['PASS', 'FAIL', 'NOT_RUN', 'TESTABILITY_GAP', 'SKIP'];
const payloadFields = ['packageId', 'packageSha256', 'payloadKind', 'hostVersion', 'sourceRef'] as const;

/**
 * Приём receipt фактического прогона.
 *
 * Устаревание определяется ревизией манифеста (производной от дайджеста
 * содержимого). `frameworkSha` — базовый коммит исходников на момент сборки
 * манифеста: он меняется при каждом коммите и потому не является признаком
 * устаревания receipt; он сохраняется как информационное поле.
 */
export function parseParityReceipt(value: unknown, manifest: ParityManifest): ParityReceipt {
  const data = record(value, 'PARITY_RECEIPT_INVALID');
  only(data, ['version', 'frameworkSha', 'manifestRevision', 'cells'], 'PARITY_RECEIPT_UNKNOWN_FIELD');
  if (data.version !== 2) fail('PARITY_RECEIPT_VERSION');
  if (data.manifestRevision !== manifest.revision) fail('PARITY_RECEIPT_STALE');
  if (!Array.isArray(data.cells) || !data.cells.length) fail('PARITY_RECEIPT_EMPTY');
  const seen = new Set<string>();
  const cells = data.cells.map(raw => {
    const parsed = parseCell(raw, manifest);
    if (seen.has(parsed.key)) fail('PARITY_DUPLICATE_CELL');
    seen.add(parsed.key);
    return parsed.cell;
  });
  return { version: 2, frameworkSha: data.frameworkSha as string, manifestRevision: data.manifestRevision as string, cells };
}

function parseCell(raw: unknown, manifest: ParityManifest): { key: string; cell: ParityCell } {
  const item = record(raw, 'PARITY_CELL');
  only(item, ['scenarioId', 'variantId', 'profileId', 'criterion', 'payload', 'status', 'cleanup', 'evidenceSha256', 'attempts'], 'PARITY_CELL_FIELD');
  const scenarioId = text(item.scenarioId, 'PARITY_CELL_SCENARIO');
  const variantId = text(item.variantId, 'PARITY_CELL_VARIANT');
  const profileId = text(item.profileId, 'PARITY_CELL_PROFILE');
  const criterion = text(item.criterion, 'PARITY_CELL_CRITERION');
  const scenario = manifest.scenarios.find(candidate => candidate.scenarioId === scenarioId) ?? fail('PARITY_UNKNOWN_CELL');
  if (!scenario.variants.some(candidate => candidate.id === variantId)) fail('PARITY_UNKNOWN_CELL');
  if (!scenario.criteria.includes(criterion)) fail('PARITY_UNKNOWN_CRITERION');
  const profile = PARITY_PROFILES.find(candidate => candidate.id === profileId) ?? fail('PARITY_UNKNOWN_CELL');
  const payload = parsePayload(item.payload, profile.payloadKind, scenario.scenarioId);
  const status = member(item.status, cellStatuses, 'PARITY_CELL_STATUS');
  const evidenceSha256 = item.evidenceSha256 === undefined ? undefined : text(item.evidenceSha256, 'PARITY_EVIDENCE_HASH');
  if (evidenceSha256 !== undefined && !sha256Hex.test(evidenceSha256)) fail('PARITY_EVIDENCE_HASH');
  if ((status === 'PASS' || status === 'FAIL') && evidenceSha256 === undefined) fail('PARITY_EVIDENCE_HASH');
  const cleanup = record(item.cleanup, 'PARITY_CLEANUP');
  only(cleanup, ['status'], 'PARITY_CLEANUP_FIELD');
  if (!Array.isArray(item.attempts) || !item.attempts.length) fail('PARITY_ATTEMPTS_MISSING');
  const attempts = item.attempts.map(rawAttempt => {
    const attempt = record(rawAttempt, 'PARITY_ATTEMPT');
    only(attempt, ['status', 'at'], 'PARITY_ATTEMPT_FIELD');
    const at = text(attempt.at, 'PARITY_ATTEMPT_AT');
    if (Number.isNaN(Date.parse(at))) fail('PARITY_ATTEMPT_AT');
    return { status: member(attempt.status, cellStatuses, 'PARITY_ATTEMPT_STATUS'), at };
  });
  const cleanupStatus = member(cleanup.status, ['PASS', 'FAIL'] as const, 'PARITY_CLEANUP_STATUS');
  const cell: ParityCell = {
    scenarioId, variantId, profileId, criterion, payload, status, cleanup: { status: cleanupStatus },
    ...(evidenceSha256 === undefined ? {} : { evidenceSha256 }), attempts
  };
  return { key: `${scenarioId}\0${variantId}\0${profileId}\0${criterion}`, cell };
}

function parsePayload(value: unknown, expected: PayloadKind, scenarioId: string): PayloadIdentity {
  const payload = record(value, 'PARITY_PAYLOAD');
  only(payload, payloadFields, 'PARITY_PAYLOAD_FIELD');
  for (const field of ['packageId', 'packageSha256', 'payloadKind', 'hostVersion', 'sourceRef'] as const) text(payload[field], 'PARITY_PAYLOAD_UNBOUND');
  const packageSha256 = text(payload.packageSha256, 'PARITY_PAYLOAD_UNBOUND');
  if (!sha256Hex.test(packageSha256)) fail('PARITY_PAYLOAD_UNBOUND');
  const payloadKind = member(payload.payloadKind, payloadKinds, 'PARITY_PAYLOAD_UNBOUND');
  if (payloadKind !== expected) fail(`PARITY_PAYLOAD_TARGET_MISMATCH:${scenarioId}`);
  return {
    packageId: payload.packageId as string, packageSha256, payloadKind,
    hostVersion: payload.hostVersion as string, sourceRef: payload.sourceRef as string
  };
}

/**
 * Причины неполноты по конкретному сценарию.
 *
 * Каждый код соответствует негативному контролю этапа contracts: потерянный
 * идентификатор или вариант, N/A без доказательства, skip/xfail, неверный или
 * неподтверждённый payload, устаревший receipt и проваленный cleanup.
 */
export type ScenarioIssueCode =
  | 'BASELINE_ID_LOST' | 'VARIANT_LOST' | 'NA_WITHOUT_EVIDENCE' | 'SKIP' | 'PAYLOAD_UNBOUND'
  | 'PAYLOAD_MISMATCH' | 'STALE_RECEIPT' | 'CLEANUP_FAILED' | 'CELL_FAILED'
  | 'ORACLE_NOT_CONFIRMED' | 'MIGRATION_INCOMPLETE' | 'APPLICABILITY_UNRESOLVED'
  | 'OPEN_AXIS' | 'VARIANT_NOT_CONFIRMED' | 'VARIANT_CONTRACT_UNRESOLVED' | 'COHORT_NOT_RUN';

export interface ScenarioIssue {
  code: ScenarioIssueCode; scenarioId: string; variantId?: string; profileId?: string; detail: string;
}

export interface ScenarioVerdict {
  scenarioId: string; status: 'COMPLETE' | 'INCOMPLETE';
  expected: number; attempted: number; passed: number; issues: ScenarioIssue[];
}

export interface ScenarioEvaluation {
  status: 'COMPLETE' | 'INCOMPLETE'; scenarios: ScenarioVerdict[]; issues: ScenarioIssue[];
  byCode: Record<string, number>; total: number;
}

export type Readiness = 'READY' | 'INCOMPLETE';
export type ProductVerdict = 'PASS' | 'FAIL' | 'UNDETERMINED';
export interface ParityCoverage {
  expected: number; notApplicable: number; unknownApplicability: number;
  applicableProfiles: number; variants: number;
  attempted: number; passed: number; failed: number; notRun: number; skipped: number; testabilityGap: number;
  duplicatesIgnored: number; superseded: number; conflicting: number;
  firstAttemptFailures: number; cleanupFailures: number; unboundPayloads: number; outOfScope: number;
  coverage: number; readiness: Readiness; productVerdict: ProductVerdict;
  ready: boolean; blockers: string[]; history: ParityCell[];
}

interface ExpectedCell { key: string; scenario: ParityScenario; profileId: string; }

function expectedCells(manifest: ParityManifest): { applicable: ExpectedCell[]; notApplicable: number; unknown: number; profiles: number } {
  const applicable: ExpectedCell[] = [];
  let notApplicable = 0; let unknown = 0; let profiles = 0;
  for (const scenario of manifest.scenarios) {
    for (const profile of manifest.profiles) {
      const decision = scenario.applicability[profile.id];
      if (!decision) { unknown += scenario.variants.length * scenario.criteria.length; continue; }
      const cells = scenario.variants.length * scenario.criteria.length;
      if (decision.status === 'APPLICABLE') {
        profiles += 1;
        for (const variant of scenario.variants) for (const criterion of scenario.criteria) {
          applicable.push({ key: `${scenario.scenarioId}\0${variant.id}\0${profile.id}\0${criterion}`, scenario, profileId: profile.id });
        }
      } else if (decision.status === 'NOT_APPLICABLE') notApplicable += cells;
      else unknown += cells;
    }
  }
  return { applicable, notApplicable, unknown, profiles };
}

/**
 * Идентификаторы baseline, потерянные в манифесте, и случаи,
 * встречающиеся в манифесте повторно.
 *
 * Потеря идентификатора — самостоятельная причина неполноты: счётчик «0 gaps»
 * без такой сверки не доказывает, что ни один случай не выпал.
 */
export function reconcileBaselineIds(manifest: ParityManifest, baselineIds: string[]): { missing: string[]; duplicated: string[] } {
  const counts = new Map<string, number>();
  for (const scenario of manifest.scenarios) counts.set(scenario.legacyId, (counts.get(scenario.legacyId) ?? 0) + 1);
  const present = new Set(counts.keys());
  const missing = baselineIds.filter(id => !present.has(id));
  const duplicated = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  return { missing, duplicated };
}

/** Ключ ячейки покрытия: сценарий × вариант × профиль × критерий. */
function cellKey(scenarioId: string, variantId: string, profileId: string, criterion: string): string {
  return `${scenarioId}\0${variantId}\0${profileId}\0${criterion}`;
}

/**
 * Оценка полноты по сценариям: для каждого сценария перечисляются ожидаемые
 * ячейки и конкретные причины неполноты с указанием варианта и профиля.
 *
 * Приёмка полноты требует, чтобы ни один сценарий не имел причин: общий счётчик
 * «0 gaps» без указания сценария не является доказательством.
 */
/** Проблемы наблюдённых ячеек: skip, cleanup, payload, дубликат. */
function observedCellIssues(scenario: ParityScenario, cells: ParityCell[]): ScenarioIssue[] {
  const issues: ScenarioIssue[] = [];
  const seen = new Set<string>();
  for (const cell of cells) {
    const key = cellKey(cell.scenarioId, cell.variantId, cell.profileId, cell.criterion);
    if (seen.has(key)) {
      issues.push({ code: 'VARIANT_LOST', scenarioId: scenario.scenarioId, variantId: cell.variantId, profileId: cell.profileId, detail: 'ячейка продублирована в receipts' });
      continue;
    }
    seen.add(key);
    if (cell.payload.sourceRef === 'PAYLOAD_UNBOUND') {
      issues.push({ code: 'PAYLOAD_UNBOUND', scenarioId: scenario.scenarioId, variantId: cell.variantId, profileId: cell.profileId, detail: 'payload не подтверждён (PAYLOAD_UNBOUND)' });
    }
    if (cell.cleanup.status === 'FAIL') {
      issues.push({ code: 'CLEANUP_FAILED', scenarioId: scenario.scenarioId, variantId: cell.variantId, profileId: cell.profileId, detail: 'cleanup не пройден' });
    }
    if (cell.status === 'SKIP') {
      issues.push({ code: 'SKIP', scenarioId: scenario.scenarioId, variantId: cell.variantId, profileId: cell.profileId, detail: 'прогон помечен skip/xfail' });
    } else if (cell.status === 'FAIL' || cell.cleanup.status === 'FAIL') {
      issues.push({ code: 'CELL_FAILED', scenarioId: scenario.scenarioId, variantId: cell.variantId, profileId: cell.profileId, detail: `статус ${cell.status}` });
    }
  }
  return issues;
}

/** Проблемы ожидаемых ячеек: вариант, который не был выполнен. */
function expectedCellIssues(scenario: ParityScenario, manifest: ParityManifest, cells: ParityCell[]): { issues: ScenarioIssue[]; expected: number; attempted: number; passed: number } {
  const issues: ScenarioIssue[] = [];
  let expected = 0; let attempted = 0; let passed = 0;
  for (const profile of manifest.profiles) {
    if (scenario.applicability[profile.id]?.status !== 'APPLICABLE') continue;
    for (const variant of scenario.variants) {
      for (const criterion of scenario.criteria) {
        expected += 1;
        const key = cellKey(scenario.scenarioId, variant.id, profile.id, criterion);
        const cell = cells.find(candidate => cellKey(candidate.scenarioId, candidate.variantId, candidate.profileId, candidate.criterion) === key);
        if (!cell) {
          issues.push({ code: 'VARIANT_LOST', scenarioId: scenario.scenarioId, variantId: variant.id, profileId: profile.id, detail: `ячейка ${variant.id} × ${profile.id} × ${criterion} не выполнена` });
          continue;
        }
        attempted += 1;
        if (cell.status === 'PASS' && cell.cleanup.status === 'PASS') passed += 1;
      }
    }
  }
  return { issues, expected, attempted, passed };
}

/** Проблемы сценария, не зависящие от прогонов: oracle, миграция, применимость. */
function scenarioStaticIssues(scenario: ParityScenario, manifest: ParityManifest): ScenarioIssue[] {
  const issues: ScenarioIssue[] = [];
  if (scenario.oracle.status !== 'INDEPENDENT_CONFIRMED') {
    issues.push({ code: 'ORACLE_NOT_CONFIRMED', scenarioId: scenario.scenarioId, detail: scenario.oracle.basis });
  }
  if (scenario.migration !== 'PORTED') {
    issues.push({ code: 'MIGRATION_INCOMPLETE', scenarioId: scenario.scenarioId, detail: `миграция ${scenario.migration}` });
  }
  for (const contract of scenario.variantContracts) {
    if (contract.status === 'ORACLE_REQUIRED') {
      issues.push({
        code: 'VARIANT_CONTRACT_UNRESOLVED', scenarioId: scenario.scenarioId,
        variantId: contract.variantId, detail: `${contract.contract}: ${contract.basis}`
      });
    }
  }
  for (const obligation of scenario.cohortObligations) {
    if (obligation.status === 'NOT_RUN') {
      issues.push({ code: 'COHORT_NOT_RUN', scenarioId: scenario.scenarioId, detail: obligation.id });
    }
  }
  const unresolvedProfile = manifest.profiles.find(profile => {
    const status = scenario.applicability[profile.id]?.status;
    return status === 'UNKNOWN' || status === 'DISCOVERY_REQUIRED';
  });
  if (unresolvedProfile) {
    issues.push({ code: 'APPLICABILITY_UNRESOLVED', scenarioId: scenario.scenarioId, profileId: unresolvedProfile.id, detail: `применимость не оценена для ${unresolvedProfile.id}` });
  }
  return issues;
}

export function evaluateScenarios(manifest: ParityManifest, receipts: ParityReceipt[]): ScenarioEvaluation {
  const issues: ScenarioIssue[] = [];
  const observed = new Map<string, ParityCell[]>();
  for (const receipt of receipts) {
    // Устаревание определяется только ревизией манифеста: `frameworkSha` — базовый
    // коммит исходников на момент сборки и меняется при каждом коммите.
    const stale = receipt.manifestRevision !== manifest.revision;
    for (const cell of receipt.cells) {
      if (stale) {
        issues.push({
          code: 'STALE_RECEIPT', scenarioId: cell.scenarioId, variantId: cell.variantId, profileId: cell.profileId,
          detail: `receipt ${receipt.manifestRevision} устарел относительно манифеста ${manifest.revision}`
        });
        continue;
      }
      const list = observed.get(cell.scenarioId) ?? [];
      list.push(cell);
      observed.set(cell.scenarioId, list);
    }
  }
  const scenarios: ScenarioVerdict[] = [];
  for (const scenario of manifest.scenarios) {
    const cells = observed.get(scenario.scenarioId) ?? [];
    const scenarioIssues = [...observedCellIssues(scenario, cells), ...expectedCellIssues(scenario, manifest, cells).issues, ...scenarioStaticIssues(scenario, manifest)];
    const expected = expectedCellIssues(scenario, manifest, cells);
    scenarios.push({
      scenarioId: scenario.scenarioId,
      status: scenarioIssues.length ? 'INCOMPLETE' : 'COMPLETE',
      expected: expected.expected, attempted: expected.attempted, passed: expected.passed, issues: scenarioIssues
    });
    issues.push(...scenarioIssues);
  }
  const byCode: Record<string, number> = {};
  for (const issue of issues) byCode[issue.code] = (byCode[issue.code] ?? 0) + 1;
  return { status: issues.length ? 'INCOMPLETE' : 'COMPLETE', scenarios, issues, byCode, total: issues.length };
}

function attemptAt(cell: ParityCell): string {
  return cell.attempts.at(-1)?.at ?? '';
}

function mergeCells(receipts: ParityReceipt[], coverage: { duplicates: number; superseded: number; conflicts: string[] }): Map<string, ParityCell> {
  const merged = new Map<string, ParityCell>();
  for (const receipt of receipts) for (const cell of receipt.cells) {
    const key = `${cell.scenarioId}\0${cell.variantId}\0${cell.profileId}\0${cell.criterion}`;
    const existing = merged.get(key);
    if (!existing) { merged.set(key, cell); continue; }
    coverage.duplicates += 1;
    const left = attemptAt(existing); const right = attemptAt(cell);
    if (left === right) { if (existing.status !== cell.status) coverage.conflicts.push(key); continue; }
    if (Date.parse(right) > Date.parse(left)) { merged.set(key, cell); coverage.superseded += 1; }
    else coverage.superseded += 1;
  }
  return merged;
}

/**
 * Оценка покрытия по точному множеству ключей всех receipts.
 * Сумма длин receipts не является покрытием: повторы дедуплицируются,
 * пропущенные ячейки не скрываются историей, N/A исключается из знаменателя.
 */
export function evaluateParity(manifest: ParityManifest, receipts: ParityReceipt[]): ParityCoverage {
  const expected = expectedCells(manifest);
  const merge = { duplicates: 0, superseded: 0, conflicts: [] as string[] };
  const merged = mergeCells(receipts, merge);
  const expectedKeys = new Set(expected.applicable.map(cell => cell.key));
  const tally = tallyCells(merged, expectedKeys);
  const blockers = collectBlockers(manifest, expected, expectedKeys, tally, merge.conflicts.length);
  const readiness: Readiness = expectedKeys.size > 0 && !blockers.length ? 'READY' : 'INCOMPLETE';
  const productVerdict: ProductVerdict = tally.failed > 0 ? 'FAIL' : readiness === 'READY' && tally.passed === expectedKeys.size ? 'PASS' : 'UNDETERMINED';
  return {
    expected: expectedKeys.size, notApplicable: expected.notApplicable, unknownApplicability: expected.unknown,
    applicableProfiles: expected.profiles, variants: manifest.scenarios.reduce((total, item) => total + item.variants.length, 0),
    attempted: tally.attempted, passed: tally.passed, failed: tally.failed, notRun: tally.notRun, skipped: tally.skipped, testabilityGap: tally.testabilityGap,
    duplicatesIgnored: merge.duplicates, superseded: merge.superseded, conflicting: merge.conflicts.length,
    firstAttemptFailures: [...merged.values()].filter(cell => cell.attempts[0]!.status === 'FAIL').length,
    cleanupFailures: tally.cleanupFailures, unboundPayloads: tally.unboundPayloads, outOfScope: tally.outOfScope,
    coverage: expectedKeys.size ? tally.passed / expectedKeys.size : 0,
    readiness, productVerdict, ready: readiness === 'READY' && productVerdict === 'PASS', blockers, history: tally.history
  };
}

interface CellTally {
  passed: number; failed: number; notRun: number; skipped: number; testabilityGap: number;
  cleanupFailures: number; unboundPayloads: number; attempted: number; outOfScope: number; history: ParityCell[];
}

/** Подсчёт ячеек по точному множеству ожидаемых ключей. */
function tallyCells(merged: Map<string, ParityCell>, expectedKeys: Set<string>): CellTally {
  const tally: CellTally = {
    passed: 0, failed: 0, notRun: 0, skipped: 0, testabilityGap: 0,
    cleanupFailures: 0, unboundPayloads: 0, attempted: 0, outOfScope: 0, history: []
  };
  for (const [key, cell] of merged) {
    tally.history.push(cell);
    if (!expectedKeys.has(key)) { tally.outOfScope += 1; continue; }
    tally.attempted += 1;
    if (cell.payload.sourceRef === 'PAYLOAD_UNBOUND') tally.unboundPayloads += 1;
    const cleanupFailed = cell.cleanup.status === 'FAIL';
    if (cleanupFailed) tally.cleanupFailures += 1;
    const effective = cleanupFailed ? 'FAIL' : cell.status;
    if (effective === 'PASS') tally.passed += 1;
    else if (effective === 'FAIL') tally.failed += 1;
    else if (effective === 'SKIP') tally.skipped += 1;
    else if (effective === 'TESTABILITY_GAP') tally.testabilityGap += 1;
    else tally.notRun += 1;
  }
  tally.notRun += Math.max(0, expectedKeys.size - tally.attempted);
  return tally;
}

/** Блокирующие условия готовности: явный перечень, а не флаг. */
function collectBlockers(
  manifest: ParityManifest,
  expected: { unknown: number },
  expectedKeys: Set<string>,
  tally: CellTally,
  conflicts: number
): string[] {
  return [
    ...executionBlockers(manifest, expected, expectedKeys, tally, conflicts),
    ...scenarioContractBlockers(manifest.scenarios)
  ];
}

function executionBlockers(
  manifest: ParityManifest,
  expected: { unknown: number },
  expectedKeys: Set<string>,
  tally: CellTally,
  conflicts: number
): string[] {
  const conditions: Array<[number | boolean, string]> = [
    [expected.unknown, 'UNKNOWN_APPLICABILITY'],
    [!expectedKeys.size, 'NO_APPLICABLE_CELLS'],
    [tally.notRun, 'MISSING_CELLS'],
    [tally.skipped, 'SKIPPED'],
    [tally.testabilityGap, 'TESTABILITY_GAP'],
    [tally.failed, 'FAILED'],
    [tally.cleanupFailures, 'CLEANUP_FAILED'],
    [conflicts, 'CONFLICTING_DUPLICATES'],
    [tally.outOfScope, 'OUT_OF_SCOPE_CELLS'],
    [tally.unboundPayloads, 'PAYLOAD_UNBOUND'],
    [manifest.gaps.length, 'MANIFEST_GAPS']
  ];
  return conditions.filter(([active]) => Boolean(active)).map(([, blocker]) => blocker);
}

function scenarioContractBlockers(scenarios: readonly ParityScenario[]): string[] {
  const conditions: Array<[boolean, string]> = [
    [scenarios.some(item => item.oracle.status !== 'INDEPENDENT_CONFIRMED'), 'ORACLE_NOT_CONFIRMED'],
    [scenarios.some(item => item.migration !== 'PORTED'), 'MIGRATION_INCOMPLETE'],
    [scenarios.some(item => item.variantContracts.some(contract => contract.status === 'ORACLE_REQUIRED')), 'VARIANT_CONTRACT_UNRESOLVED'],
    [scenarios.some(item => item.cohortObligations.some(obligation => obligation.status === 'NOT_RUN')), 'COHORT_NOT_RUN']
  ];
  return conditions.filter(([active]) => active).map(([, blocker]) => blocker);
}
