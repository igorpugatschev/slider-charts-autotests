import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { transformWindowsCandidate } from '../r7/macos/windows-candidate-source.js';
import { normalizePath } from './parity-digest.js';
import { fail, member, only, record, text } from './platform-parity.js';
import type {
  EvidenceClass, EvidenceFinding, ParityHost, ParityPlatform, PayloadKind, PortabilityAssessment
} from './platform-parity.js';

/**
 * Переносимость сценария на целевую платформу.
 *
 * Решение о применимости опирается на три независимых класса доказательств:
 *
 * 1. `assertion-portability` — утверждения сценария и его модули не привязаны
 *    к чужой платформе: применяется объявленная привязка исходников и проверяется,
 *    что в эффективном источнике не осталось Windows-only API.
 * 2. `adapter-capability` — каждая требуемая capability объявлена для целевой
 *    платформы, а объявление проверяемо: файл существует и экспортирует символ.
 * 3. `payload-source-binding` — payload, обслуживающий host сценария, объявлен
 *    для целевой платформы.
 *
 * Отсутствие любого класса — named dependency, а не молчаливое исключение.
 */
export interface RuntimeEvidence {
  status: 'QUALIFIED' | 'NOT_QUALIFIED'; reference?: string; note: string;
}
export interface CapabilityImplementation { file: string; symbol: string; runtimeEvidence: RuntimeEvidence; }
export interface CapabilityDeclaration {
  id: string; title: string; scenarioModules: string[];
  implementations: Partial<Record<ParityPlatform, CapabilityImplementation>>;
  gaps: Partial<Record<ParityPlatform, string>>;
}
export interface PayloadDeclaration {
  kind: PayloadKind; platform: ParityPlatform; hosts: ParityHost[]; application: string;
  identity: { status: 'MECHANISM_DECLARED' | 'MECHANISM_ABSENT'; module?: string; symbol?: string; note: string };
  sourceBinding: { status: 'CONFIRMED' | 'UNBOUND'; sourceRef?: string; reference?: string; note: string };
}
export interface PlatformBinding {
  kind: 'NATIVE' | 'TRANSFORM' | 'NONE'; reason: string;
  module?: string; symbol?: string; adapter?: string; fixturesSource?: string;
}
export interface CapabilityRegistry {
  schemaVersion: number; capabilities: CapabilityDeclaration[]; payloads: PayloadDeclaration[];
  platformBindings: Record<ParityPlatform, PlatformBinding>; windowsApiMarkers: string[];
}

const PLATFORMS: readonly ParityPlatform[] = ['windows', 'macos', 'linux'];
const HOSTS: readonly ParityHost[] = ['r7-presentations', 'r7-spreadsheets', 'powerpoint', 'excel'];
const PAYLOAD_KINDS: readonly PayloadKind[] = [
  'r7-windows-installer', 'ms-office-windows', 'r7-macos-pkg', 'ms-office-macos',
  'r7-linux-deb', 'r7-linux-rpm-alt', 'r7-linux-rpm-redos'
];
const PLATFORM_SEGMENTS = new Set<string>(PLATFORMS);

function texts(value: unknown, code: string): string[] {
  if (!Array.isArray(value) || !value.length) fail(code);
  return value.map(item => text(item, code));
}

/**
 * Платформа, к которой привязан модуль.
 *
 * Привязка определяется структурой каталога: модуль под `windows/`, `macos/`
 * или `linux/` принадлежит этой платформе, всё остальное — общий код.
 * Типовые импорты (`import type`) не создают зависимости исполнения: они
 * стираются компилятором и не влияют на переносимость исполняемого кода.
 */
export function platformOfModule(module: string): ParityPlatform | 'neutral' {
  for (const segment of module.split('/')) if (PLATFORM_SEGMENTS.has(segment)) return segment as ParityPlatform;
  return 'neutral';
}

interface ModuleReference { specifier: string; typeOnly: boolean; }

/**
 * Ссылки на модули исходника с признаком «только тип».
 *
 * Типовая ссылка (`import type`, либо все именованные импорты помечены
 * `type`) не является зависимостью исполнения и не влияет на переносимость.
 */
function moduleReferences(source: string): ModuleReference[] {
  const references: ModuleReference[] = [];
  const pattern = /(import|export)\s+([\s\S]*?)\s*from\s*["']([^"']+)["']|import\s*["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    const clause = match[2];
    const specifier = match[3] ?? match[4];
    if (specifier === undefined) continue;
    if (clause === undefined) { references.push({ specifier, typeOnly: false }); continue; }
    const trimmed = clause.trim();
    if (trimmed.startsWith('type ')) { references.push({ specifier, typeOnly: true }); continue; }
    const named = trimmed.match(/\{([\s\S]*)\}/);
    if (named) {
      const bindings = (named[1] ?? '').split(',').map(item => item.trim()).filter(Boolean);
      const typeOnly = bindings.length > 0 && bindings.every(item => item.startsWith('type '));
      references.push({ specifier, typeOnly });
      continue;
    }
    references.push({ specifier, typeOnly: false });
  }
  return references;
}

/** Разбор JSON-экранированного спецификатора, оставленного трансформом. */
function unescapeSpecifier(value: string): string {
  if (!value.includes('\\')) return value;
  try { return JSON.parse(`"${value}"`) as string; } catch { return value; }
}

/** Путь модуля относительно корня checkout; вне checkout — undefined. */
export function resolveModule(root: string, fromFile: string, specifier: string): string | undefined {
  const normalized = normalizePath(unescapeSpecifier(specifier));
  const rootPrefix = `${normalizePath(root).replace(/\/$/, '')}/`;
  if (normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) {
    const candidate = normalized.toLowerCase().startsWith(rootPrefix.toLowerCase()) ? normalized.slice(rootPrefix.length) : undefined;
    return candidate?.replace(/\.js$/, '.ts');
  }
  if (!normalized.startsWith('.')) return undefined;
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), normalized)).replace(/\.js$/, '.ts');
}

/** Текст исходника без спецификаторов модулей: поиск API не должен ловить пути импорта. */
function stripModuleSpecifiers(source: string): string {
  return source.replace(/(?:from|import)\s*\(?\s*["'][^"']*["']/g, '""');
}

export interface SourceAnalysis {
  file: string; closure: string[]; boundModules: Array<{ module: string; platform: ParityPlatform }>;
  windowsApiMarkers: string[]; capabilities: string[];
}

/** Транзитивное замыкание модулей сценария: реальные helper-модули и адаптеры. */
async function closureOf(root: string, start: string, overrides: Map<string, string>): Promise<string[]> {
  const seen = new Set<string>();
  const queue: string[] = [start];
  while (queue.length) {
    const current = queue.shift() as string;
    if (seen.has(current)) continue;
    seen.add(current);
    const override = overrides.get(current);
    const source = override ?? await readFile(path.join(root, current), 'utf8').catch(() => undefined);
    if (source === undefined) continue;
    for (const reference of moduleReferences(source)) {
      if (reference.typeOnly) continue;
      const resolved = resolveModule(root, current, reference.specifier);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return [...seen].sort();
}

/** Анализ исходника сценария: замыкание модулей, привязки платформ, Windows-only API, capability. */
export async function analyzeScenarioSource(root: string, file: string, registry: CapabilityRegistry): Promise<SourceAnalysis> {
  const relative = normalizePath(file);
  const source = await readFile(path.join(root, relative), 'utf8');
  const closure = await closureOf(root, relative, new Map());
  const boundModules = closure
    .map(module => ({ module, platform: platformOfModule(module) }))
    .filter((entry): entry is { module: string; platform: ParityPlatform } => entry.platform !== 'neutral');
  const body = stripModuleSpecifiers(source);
  const windowsApiMarkers = registry.windowsApiMarkers.filter(marker => body.includes(marker));
  const capabilities = registry.capabilities
    .filter(capability => capability.scenarioModules.some(module => closure.includes(module)))
    .map(capability => capability.id);
  return { file: relative, closure, boundModules, windowsApiMarkers, capabilities };
}

export interface BindingResult {
  kind: PlatformBinding['kind']; applied: boolean; error?: string;
  text?: string; closure?: string[]; markers?: string[]; evidence: string[];
}

/**
 * Применение объявленной привязки исходников к целевой платформе.
 *
 * Трансформ применяется по-настоящему: эффективный источник — результат
 * объявленного модуля, а не утверждение о нём. Ошибка трансформа остаётся
 * названной зависимостью, а не молчаливым пропуском.
 */
export async function applyPlatformBinding(
  root: string, file: string, platform: ParityPlatform, registry: CapabilityRegistry, fixturesPath?: string
): Promise<BindingResult> {
  const binding = registry.platformBindings[platform];
  if (binding.kind === 'NATIVE') {
    const closure = await closureOf(root, normalizePath(file), new Map());
    return { kind: binding.kind, applied: true, closure, markers: [], evidence: [`binding:${platform}=NATIVE (${binding.reason})`] };
  }
  if (binding.kind === 'NONE') {
    return { kind: binding.kind, applied: false, error: binding.reason, evidence: [`binding:${platform}=NONE (${binding.reason})`] };
  }
  const module = binding.module as string;
  const adapter = path.join(root, binding.adapter as string);
  const fixtures = fixturesPath ?? path.join(root, '.reports/tmp/parity-macos/r7-fixtures.ts');
  const original = path.join(root, normalizePath(file));
  const source = await readFile(original, 'utf8');
  try {
    const text = transformWindowsCandidate(source, original, adapter, fixtures);
    const closure = await closureOf(root, normalizePath(file), new Map([[normalizePath(file), text]]));
    const body = stripModuleSpecifiers(text);
    return {
      kind: binding.kind, applied: true, text,
      // Исходник выносится за пределы Windows-каталога трансформом, поэтому
      // собственный путь файла не считается привязкой к Windows.
      closure: closure.filter(module => module !== normalizePath(file)),
      markers: registry.windowsApiMarkers.filter(marker => body.includes(marker)),
      evidence: [`binding:${platform}=TRANSFORM ${module}#${binding.symbol}`]
    };
  } catch (error) {
    return {
      kind: binding.kind, applied: false,
      error: `трансформ ${module} неприменим к исходнику: ${String((error as Error).message ?? error)}`,
      evidence: [`binding:${platform}=TRANSFORM ${module}#${binding.symbol}`]
    };
  }
}

/** Проверка объявлений capability: файл существует и экспортирует заявленный символ. */
export async function verifyCapabilityDeclarations(root: string, registry: CapabilityRegistry): Promise<string[]> {
  const problems: string[] = [];
  for (const capability of registry.capabilities) {
    for (const [platform, implementation] of Object.entries(capability.implementations)) {
      const problem = await verifyImplementation(root, implementation);
      if (problem) problems.push(`${capability.id}/${platform}: ${problem}`);
    }
    for (const module of capability.scenarioModules) {
      const exists = await readFile(path.join(root, module), 'utf8').then(() => true, () => false);
      if (!exists) problems.push(`${capability.id}: заявленный модуль ${module} отсутствует`);
    }
  }
  for (const payload of registry.payloads) {
    if (payload.identity.status !== 'MECHANISM_DECLARED') continue;
    const module = payload.identity.module as string;
    const source = await readFile(path.join(root, module), 'utf8').catch(() => undefined);
    if (source === undefined) { problems.push(`payload ${payload.kind}: механизм идентичности ${module} отсутствует`); continue; }
    const symbol = payload.identity.symbol as string;
    if (!new RegExp(`export\\s+(?:async\\s+)?(?:function|class|const)\\s+${symbol}\\b`).test(source)) {
      problems.push(`payload ${payload.kind}: ${module} не экспортирует ${symbol}`);
    }
  }
  return problems;
}

/** Файл фикстур macOS: трансформ r7-fixtures, тот же механизм, что у runner кандидатов. */
export async function prepareMacFixtures(root: string, registry: CapabilityRegistry): Promise<string> {
  const binding = registry.platformBindings.macos;
  if (binding.kind !== 'TRANSFORM' || !binding.fixturesSource || !binding.adapter) fail('PARITY_MAC_FIXTURES_UNAVAILABLE');
  const fixtures = path.join(root, '.reports/tmp/parity-macos/r7-fixtures.ts');
  const source = await readFile(path.join(root, binding.fixturesSource), 'utf8');
  const adapter = path.join(root, binding.adapter);
  await mkdir(path.dirname(fixtures), { recursive: true });
  await writeFile(fixtures, transformWindowsCandidate(source, path.join(root, binding.fixturesSource), adapter, fixtures), 'utf8');
  return fixtures;
}

export interface ProfileTarget { id: string; platform: ParityPlatform; host: ParityHost; payloadKind: PayloadKind; }

/**
 * Оценка переносимости сценария к профилю: три класса доказательств и
 * названные зависимости вместо исключения.
 */
export async function assessPortability(
  root: string,
  file: string,
  target: ProfileTarget,
  registry: CapabilityRegistry,
  analysis: SourceAnalysis,
  binding: BindingResult
): Promise<PortabilityAssessment> {
  const findings: EvidenceFinding[] = [
    assessAssertionPortability(file, target.platform, analysis, binding),
    await assessAdapterCapability(root, registry, analysis, target.platform),
    assessPayloadBinding(target, registry)
  ];
  return { target: target.platform, classes: findings, applicable: findings.every(finding => finding.verdict === 'PASS') };
}

/**
 * E1: утверждения и модули сценария не привязаны к чужой платформе.
 *
 * Применяется объявленная привязка исходников (для macOS — трансформ, который
 * действительно выполняется), затем проверяется, что в эффективном источнике
 * не осталось Windows-only API и модулей чужих платформ.
 */
function assessAssertionPortability(
  file: string, platform: ParityPlatform, analysis: SourceAnalysis, binding: BindingResult
): EvidenceFinding {
  const effective = binding.applied && binding.closure ? binding.closure : analysis.closure;
  const foreignByPlatform = foreignModulesByPlatform(effective, platform);
  const markers = platform === 'windows' ? [] : (binding.markers ?? analysis.windowsApiMarkers);
  const blockers = assertionBlockers(platform, foreignByPlatform, markers, binding);
  return {
    class: 'assertion-portability',
    verdict: blockers.length ? 'FAIL' : 'PASS',
    detail: blockers.length
      ? `переносимость не доказана: ${blockers.length} названных зависимостей`
      : `эффективный исходник свободен от Windows-only API и от модулей чужих платформ (${binding.kind})`,
    blockers,
    evidence: [`source:${normalizePath(file)}`, ...binding.evidence]
  };
}

/** Модули замыкания, привязанные к платформам, отличным от целевой. */
function foreignModulesByPlatform(modules: string[], platform: ParityPlatform): Map<ParityPlatform, string[]> {
  const result = new Map<ParityPlatform, string[]>();
  for (const module of modules) {
    const bound = platformOfModule(module);
    if (bound === 'neutral' || bound === platform) continue;
    result.set(bound, [...(result.get(bound) ?? []), module]);
  }
  return result;
}

/**
 * Названные зависимости класса переносимости.
 *
 * Перечень чужих модулей значим только после применения объявленной привязки:
 * без привязки отсутствие переноса уже названо её отсутствием.
 */
function assertionBlockers(
  platform: ParityPlatform,
  foreignByPlatform: Map<ParityPlatform, string[]>,
  markers: string[],
  binding: BindingResult
): string[] {
  const blockers: string[] = [];
  if (!binding.applied) blockers.push(`привязка исходников на ${platform} не объявлена: ${binding.error ?? 'причина не названа'}`);
  if (binding.applied) {
    for (const [bound, modules] of foreignByPlatform) blockers.push(`модули платформы ${bound} в замыкании: ${modules.join(', ')}`);
  }
  for (const marker of markers) blockers.push(`Windows-only API в исходнике: ${marker}`);
  return blockers;
}

/** E2: требуемые capability имеют source contract и runtime qualification. */
async function assessAdapterCapability(
  root: string, registry: CapabilityRegistry, analysis: SourceAnalysis, platform: ParityPlatform
): Promise<EvidenceFinding> {
  const blockers: string[] = [];
  const evidence: string[] = [];
  for (const id of analysis.capabilities) {
    const capability = registry.capabilities.find(candidate => candidate.id === id);
    if (!capability) { blockers.push(`${id}: capability не объявлена`); continue; }
    const implementation = capability.implementations[platform];
    if (!implementation) {
      blockers.push(`${id}: ${capability.gaps[platform] ?? `реализация для ${platform} не объявлена`}`);
      continue;
    }
    const problem = await verifyImplementation(root, implementation);
    if (problem) { blockers.push(`${id}: ${problem}`); continue; }
    evidence.push(`contract:capability:${id}→${implementation.file}#${implementation.symbol}`);
    if (implementation.runtimeEvidence.status !== 'QUALIFIED') {
      blockers.push(`${id}: runtime qualification не подтверждена (${implementation.runtimeEvidence.note})`);
      continue;
    }
    evidence.push(`runtime:capability:${id}→${implementation.runtimeEvidence.reference}`);
  }
  return {
    class: 'adapter-capability',
    verdict: blockers.length ? 'FAIL' : 'PASS',
    detail: blockers.length
      ? `не все capability подтверждены для ${platform}: ${blockers.length} из ${analysis.capabilities.length}`
      : `все требуемые capability (${analysis.capabilities.length}) подтверждены для ${platform}`,
    blockers,
    evidence
  };
}

/**
 * Проверка объявленной реализации: файл существует и экспортирует символ.
 *
 * Объявление без проверяемого в исходниках артефакта не считается доказательством.
 */
async function verifyImplementation(root: string, implementation: CapabilityImplementation): Promise<string | undefined> {
  const source = await readFile(path.join(root, implementation.file), 'utf8').catch(() => undefined);
  if (source === undefined) return `файл ${implementation.file} отсутствует`;
  if (implementation.symbol && !new RegExp(`export\\s+(?:async\\s+)?(?:function|class|const|interface|type)\\s+${implementation.symbol}\\b`).test(source)) {
    return `${implementation.file} не экспортирует ${implementation.symbol}`;
  }
  return undefined;
}

/** E3: payload обслуживает host и имеет подтверждённую привязку к source. */
function assessPayloadBinding(target: ProfileTarget, registry: CapabilityRegistry): EvidenceFinding {
  const blockers: string[] = [];
  const evidence: string[] = [];
  const payload = registry.payloads.find(candidate => candidate.kind === target.payloadKind);
  if (!payload) blockers.push(`payload ${target.payloadKind} не объявлен`);
  else if (payload.platform !== target.platform) blockers.push(`payload ${payload.kind} объявлен для ${payload.platform}, а профиль ${target.id} — ${target.platform}`);
  else if (!payload.hosts.includes(target.host)) blockers.push(`payload ${payload.kind} не обслуживает host ${target.host} (объявлены: ${payload.hosts.join(', ')})`);
  else {
    evidence.push(`contract:payload:${payload.kind}→${payload.application}`);
    if (payload.sourceBinding.status !== 'CONFIRMED') {
      blockers.push(`PAYLOAD_UNBOUND: ${payload.sourceBinding.note}`);
    } else {
      evidence.push(`source-binding:${payload.kind}→${payload.sourceBinding.sourceRef} (${payload.sourceBinding.reference})`);
    }
  }
  return {
    class: 'payload-source-binding',
    verdict: blockers.length ? 'FAIL' : 'PASS',
    detail: blockers.length ? `привязка payload к source не доказана: ${blockers.join('; ')}` : `payload ${target.payloadKind} обслуживает host ${target.host} и привязан к source`,
    blockers,
    evidence
  };
}

/** Реестр capability: разбор объявлений, payload и привязок платформ. */
export function parseCapabilityRegistry(value: unknown): CapabilityRegistry {
  const item = record(value, 'PARITY_REGISTRY');
  only(item, ['schemaVersion', 'date', 'status', 'note', 'capabilities', 'platformBindings', 'windowsApiMarkers', 'payloads'], 'PARITY_REGISTRY_FIELD');
  if (item.schemaVersion !== 1) fail('PARITY_REGISTRY_VERSION');
  return {
    schemaVersion: 1,
    capabilities: parseCapabilities(item.capabilities),
    payloads: parsePayloads(item.payloads),
    platformBindings: parsePlatformBindings(item.platformBindings),
    windowsApiMarkers: texts(item.windowsApiMarkers, 'PARITY_REGISTRY_MARKERS')
  };
}

/** Список объявлений capability. */
function parseCapabilities(value: unknown): CapabilityDeclaration[] {
  const raw = Array.isArray(value) ? value : fail('PARITY_REGISTRY_CAPABILITIES');
  const capabilities = raw.map(entry => parseCapability(entry));
  if (new Set(capabilities.map(capability => capability.id)).size !== capabilities.length) fail('PARITY_CAPABILITY_DUPLICATE');
  return capabilities;
}

/** Одно объявление capability: модули сценария, реализации по платформам, пробелы. */
function parseCapability(value: unknown): CapabilityDeclaration {
  const capability = record(value, 'PARITY_CAPABILITY');
  only(capability, ['id', 'title', 'scenarioModules', 'implementations', 'gaps'], 'PARITY_CAPABILITY_FIELD');
  const implementations: Partial<Record<ParityPlatform, CapabilityImplementation>> = {};
  const implementationRecord = record(capability.implementations, 'PARITY_CAPABILITY_IMPLEMENTATIONS');
  for (const [platform, raw] of Object.entries(implementationRecord)) {
    const target = member(platform, PLATFORMS, 'PARITY_CAPABILITY_PLATFORM');
    const entry = record(raw, 'PARITY_CAPABILITY_IMPLEMENTATION');
    only(entry, ['file', 'symbol', 'runtimeEvidence'], 'PARITY_CAPABILITY_IMPLEMENTATION_FIELD');
    implementations[target] = {
      file: normalizePath(text(entry.file, 'PARITY_CAPABILITY_FILE')),
      symbol: String(entry.symbol ?? ''),
      runtimeEvidence: parseRuntimeEvidence(entry.runtimeEvidence)
    };
  }
  const gaps: Partial<Record<ParityPlatform, string>> = {};
  const gapRecord = record(capability.gaps ?? {}, 'PARITY_CAPABILITY_GAPS');
  for (const [platform, raw] of Object.entries(gapRecord)) {
    const target = member(platform, PLATFORMS, 'PARITY_CAPABILITY_GAP_PLATFORM');
    gaps[target] = text(raw, 'PARITY_CAPABILITY_GAP');
  }
  return {
    id: text(capability.id, 'PARITY_CAPABILITY_ID'), title: text(capability.title, 'PARITY_CAPABILITY_TITLE'),
    scenarioModules: texts(capability.scenarioModules, 'PARITY_CAPABILITY_MODULES').map(normalizePath),
    implementations, gaps
  };
}

/** Runtime evidence capability отделено от декларации файла и экспорта. */
function parseRuntimeEvidence(value: unknown): RuntimeEvidence {
  const evidence = record(value, 'PARITY_CAPABILITY_RUNTIME_EVIDENCE');
  only(evidence, ['status', 'reference', 'note'], 'PARITY_CAPABILITY_RUNTIME_EVIDENCE_FIELD');
  const status = member(evidence.status, ['QUALIFIED', 'NOT_QUALIFIED'] as const, 'PARITY_CAPABILITY_RUNTIME_STATUS');
  const reference = evidence.reference === undefined ? undefined : text(evidence.reference, 'PARITY_CAPABILITY_RUNTIME_REFERENCE');
  if (status === 'QUALIFIED' && !reference) fail('PARITY_CAPABILITY_RUNTIME_REFERENCE_REQUIRED');
  return { status, ...(reference === undefined ? {} : { reference }), note: text(evidence.note, 'PARITY_CAPABILITY_RUNTIME_NOTE') };
}

/** Объявления payload: платформа, обслуживаемые host и механизм идентичности. */
function parsePayloads(value: unknown): PayloadDeclaration[] {
  const raw = Array.isArray(value) ? value : fail('PARITY_REGISTRY_PAYLOADS');
  const payloads = raw.map(entry => parsePayload(entry));
  if (new Set(payloads.map(payload => payload.kind)).size !== payloads.length) fail('PARITY_PAYLOAD_DUPLICATE');
  return payloads;
}

/** Одно объявление payload. */
function parsePayload(value: unknown): PayloadDeclaration {
  const payload = record(value, 'PARITY_PAYLOAD_DECLARATION');
  only(payload, ['kind', 'platform', 'hosts', 'application', 'identity', 'sourceBinding'], 'PARITY_PAYLOAD_FIELD');
  const identity = record(payload.identity, 'PARITY_PAYLOAD_IDENTITY');
  only(identity, ['status', 'module', 'symbol', 'note'], 'PARITY_PAYLOAD_IDENTITY_FIELD');
  const sourceBinding = record(payload.sourceBinding, 'PARITY_PAYLOAD_SOURCE_BINDING');
  only(sourceBinding, ['status', 'sourceRef', 'reference', 'note'], 'PARITY_PAYLOAD_SOURCE_BINDING_FIELD');
  const bindingStatus = member(sourceBinding.status, ['CONFIRMED', 'UNBOUND'] as const, 'PARITY_PAYLOAD_SOURCE_BINDING_STATUS');
  const sourceRef = sourceBinding.sourceRef === undefined ? undefined : text(sourceBinding.sourceRef, 'PARITY_PAYLOAD_SOURCE_REF');
  const reference = sourceBinding.reference === undefined ? undefined : text(sourceBinding.reference, 'PARITY_PAYLOAD_SOURCE_REFERENCE');
  if (bindingStatus === 'CONFIRMED' && (!sourceRef || !reference)) fail('PARITY_PAYLOAD_SOURCE_BINDING_EVIDENCE_REQUIRED');
  return {
    kind: member(payload.kind, PAYLOAD_KINDS, 'PARITY_PAYLOAD_KIND'),
    platform: member(payload.platform, PLATFORMS, 'PARITY_PAYLOAD_PLATFORM'),
    hosts: texts(payload.hosts, 'PARITY_PAYLOAD_HOSTS').map(host => member(host, HOSTS, 'PARITY_PAYLOAD_HOST')),
    application: text(payload.application, 'PARITY_PAYLOAD_APPLICATION'),
    identity: {
      status: member(identity.status, ['MECHANISM_DECLARED', 'MECHANISM_ABSENT'] as const, 'PARITY_PAYLOAD_IDENTITY_STATUS'),
      ...(identity.module === undefined ? {} : { module: normalizePath(text(identity.module, 'PARITY_PAYLOAD_IDENTITY_MODULE')) }),
      ...(identity.symbol === undefined ? {} : { symbol: text(identity.symbol, 'PARITY_PAYLOAD_IDENTITY_SYMBOL') }),
      note: text(identity.note, 'PARITY_PAYLOAD_IDENTITY_NOTE')
    },
    sourceBinding: {
      status: bindingStatus,
      ...(sourceRef === undefined ? {} : { sourceRef }),
      ...(reference === undefined ? {} : { reference }),
      note: text(sourceBinding.note, 'PARITY_PAYLOAD_SOURCE_BINDING_NOTE')
    }
  };
}

/** Объявленные привязки исходников по платформам. */
function parsePlatformBindings(value: unknown): Record<ParityPlatform, PlatformBinding> {
  const bindingsRecord = record(value, 'PARITY_BINDINGS');
  only(bindingsRecord, PLATFORMS, 'PARITY_BINDINGS_FIELD');
  const platformBindings = {} as Record<ParityPlatform, PlatformBinding>;
  for (const platform of PLATFORMS) platformBindings[platform] = parsePlatformBinding(bindingsRecord[platform]);
  return platformBindings;
}

/** Одна привязка исходников: NATIVE, TRANSFORM или NONE. */
function parsePlatformBinding(value: unknown): PlatformBinding {
  const binding = record(value, 'PARITY_BINDING');
  only(binding, ['kind', 'reason', 'module', 'symbol', 'adapter', 'fixturesSource'], 'PARITY_BINDING_FIELD');
  const kind = member(binding.kind, ['NATIVE', 'TRANSFORM', 'NONE'] as const, 'PARITY_BINDING_KIND');
  const parsed: PlatformBinding = { kind, reason: text(binding.reason, 'PARITY_BINDING_REASON') };
  if (binding.module !== undefined) parsed.module = normalizePath(text(binding.module, 'PARITY_BINDING_MODULE'));
  if (binding.symbol !== undefined) parsed.symbol = text(binding.symbol, 'PARITY_BINDING_SYMBOL');
  if (binding.adapter !== undefined) parsed.adapter = normalizePath(text(binding.adapter, 'PARITY_BINDING_ADAPTER'));
  if (binding.fixturesSource !== undefined) parsed.fixturesSource = normalizePath(text(binding.fixturesSource, 'PARITY_BINDING_FIXTURES'));
  if (kind === 'TRANSFORM' && (!parsed.module || !parsed.adapter)) fail('PARITY_BINDING_TRANSFORM_INCOMPLETE');
  return parsed;
}

export const EVIDENCE_CLASSES: readonly EvidenceClass[] = ['assertion-portability', 'adapter-capability', 'payload-source-binding'];
