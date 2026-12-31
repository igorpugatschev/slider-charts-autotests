import { createHash } from "node:crypto";
import path from "node:path";

import { readSafeMetadataFile } from "../payload/safe-metadata-reader.js";
import { metadataMatchingText as matching, metadataMember as member, metadataObject as object, metadataText as text } from "../config/strict-metadata.js";
import {
  parseDeclaredPayloadMetadata,
  parseInstalledPayloadIdentity,
  parseTrustedProvenanceRegistry,
  verifyPayloadSourceBinding,
  type TrustedProvenanceRegistry
} from "../payload/payload-source-binding.js";

export type QualificationPlatform = "windows" | "macos" | "linux";
export type QualificationHost = "r7-presentations" | "r7-spreadsheets" | "powerpoint" | "excel";
export type QualificationPayloadKind =
  | "r7-windows-installer" | "ms-office-windows"
  | "r7-macos-pkg" | "ms-office-macos"
  | "r7-linux-deb" | "r7-linux-rpm-alt" | "r7-linux-rpm-redos";
export type QualificationClaim = "ADAPTER_RUNTIME" | "NORMAL_QUIT" | "FORCED_CLEANUP" | "SAVE_BARRIER" | "REOPEN_NEW_PID";

export interface QualificationObservation {
  claim: QualificationClaim;
  status: "OBSERVED" | "NOT_RUN" | "FAIL";
  evidenceIds: string[];
  priorPid?: number;
  newPid?: number;
}

export interface QualificationReceiptV1 {
  schemaVersion: 1;
  receiptId: string;
  recordedAt: string;
  producer: { platform: QualificationPlatform };
  manifest: { revision: string; sha256: string };
  target: { platform: QualificationPlatform; profileId: string; host: QualificationHost; payloadKind: QualificationPayloadKind };
  capability: { id: string; adapter: { file: string; symbol: string; sha256: string } };
  framework: { sha: string; dirty: boolean; files: Array<{ file: string; sha256: string }> };
  payloadBinding:
    | { status: "CONFIRMED"; sourceRef: string; buildId: string; reference: string }
    | { status: "UNBOUND"; reason: string; detail: string };
  execution: {
    status: "PASS" | "FAIL" | "NOT_RUN" | "SKIP" | "XFAIL";
    expected: number; passed: number; failed: number; skipped: number;
    cleanup: { status: "PASS" | "FAIL" | "NOT_RUN" };
  };
  scope: {
    observations: QualificationObservation[];
    limitations: Array<{ claim: QualificationClaim; detail: string }>;
  };
  evidence: Array<{
    id: string; path: string; sha256: string;
    evidenceClass: "NATIVE_RUNTIME" | "PAYLOAD_BINDING" | "SYNTHETIC";
    observedAt: string;
  }>;
}

export type QualificationReceiptV1Input = Omit<QualificationReceiptV1, "schemaVersion">;

export interface QualificationVerificationContext {
  manifestFile: string;
  frameworkRoot: string;
  target: QualificationReceiptV1["target"];
  capability: { id: string; adapter: { file: string; symbol: string } };
  frameworkSha?: string;
  requiredFrameworkFiles: readonly string[];
  productSourceRef?: string;
  trustedPayloadRegistry: TrustedProvenanceRegistry;
  requiredClaims: readonly QualificationClaim[];
  now: Date;
  maxAgeMs: number;
  production: boolean;
}

export interface QualificationVerificationResult { status: "QUALIFIED" | "NOT_QUALIFIED"; blockers: string[] }

const SHA256 = /^[a-f0-9]{64}$/;
const GIT_SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
const PLATFORMS = ["windows", "macos", "linux"] as const;
const HOSTS = ["r7-presentations", "r7-spreadsheets", "powerpoint", "excel"] as const;
const PAYLOAD_KINDS = [
  "r7-windows-installer", "ms-office-windows", "r7-macos-pkg", "ms-office-macos",
  "r7-linux-deb", "r7-linux-rpm-alt", "r7-linux-rpm-redos"
] as const;
const CLAIMS = ["ADAPTER_RUNTIME", "NORMAL_QUIT", "FORCED_CLEANUP", "SAVE_BARRIER", "REOPEN_NEW_PID"] as const;
const EXECUTION_STATUSES = ["PASS", "FAIL", "NOT_RUN", "SKIP", "XFAIL"] as const;
const OBSERVATION_STATUSES = ["OBSERVED", "NOT_RUN", "FAIL"] as const;

function fail(code: string): never { throw new Error(code); }
function only(value: Record<string, unknown>, fields: readonly string[], code: string): void {
  for (const field of Object.keys(value)) if (!fields.includes(field)) fail(code);
}
function count(value: unknown, code: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(code);
  return value as number;
}
function date(value: unknown, code: string): string {
  const result = text(value, code);
  if (!Number.isFinite(Date.parse(result))) fail(code);
  return result;
}
function relativeFile(value: unknown, code: string): string {
  const result = text(value, code).replaceAll("\\", "/");
  if (path.posix.isAbsolute(result) || path.posix.normalize(result) !== result || result.split("/").includes("..")) fail(code);
  return result;
}
function unique(values: readonly string[], code: string): void {
  if (new Set(values).size !== values.length) fail(code);
}
function strings(value: unknown, code: string): string[] {
  if (!Array.isArray(value)) fail(code);
  return value.map(item => text(item, code));
}

function parseTarget(value: unknown): QualificationReceiptV1["target"] {
  const item = object(value, "QUALIFICATION_TARGET");
  only(item, ["platform", "profileId", "host", "payloadKind"], "QUALIFICATION_TARGET_FIELD");
  return {
    platform: member(item.platform, PLATFORMS, "QUALIFICATION_TARGET_PLATFORM"),
    profileId: matching(item.profileId, IDENTIFIER, "QUALIFICATION_TARGET_PROFILE"),
    host: member(item.host, HOSTS, "QUALIFICATION_TARGET_HOST"),
    payloadKind: member(item.payloadKind, PAYLOAD_KINDS, "QUALIFICATION_TARGET_PAYLOAD")
  };
}

function parseObservation(value: unknown): QualificationObservation {
  const item = object(value, "QUALIFICATION_OBSERVATION");
  only(item, ["claim", "status", "evidenceIds", "priorPid", "newPid"], "QUALIFICATION_OBSERVATION_FIELD");
  const claim = member(item.claim, CLAIMS, "QUALIFICATION_OBSERVATION_CLAIM");
  const status = member(item.status, OBSERVATION_STATUSES, "QUALIFICATION_OBSERVATION_STATUS");
  const evidenceIds = strings(item.evidenceIds, "QUALIFICATION_OBSERVATION_EVIDENCE");
  unique(evidenceIds, "QUALIFICATION_OBSERVATION_EVIDENCE_DUPLICATE");
  if (status === "OBSERVED" && !evidenceIds.length) fail("QUALIFICATION_OBSERVATION_EVIDENCE_REQUIRED");
  if (status !== "OBSERVED" && evidenceIds.length) fail("QUALIFICATION_OBSERVATION_EVIDENCE_UNOBSERVED");
  const result: QualificationObservation = { claim, status, evidenceIds };
  if (claim === "REOPEN_NEW_PID" && status === "OBSERVED") {
    const priorPid = count(item.priorPid, "QUALIFICATION_REOPEN_PRIOR_PID");
    const newPid = count(item.newPid, "QUALIFICATION_REOPEN_NEW_PID");
    if (!priorPid || !newPid || priorPid === newPid) fail("QUALIFICATION_REOPEN_PID_NOT_CHANGED");
    result.priorPid = priorPid; result.newPid = newPid;
  } else if (item.priorPid !== undefined || item.newPid !== undefined) fail("QUALIFICATION_OBSERVATION_PID_FIELD");
  return result;
}

export function parseQualificationReceiptV1(value: unknown): QualificationReceiptV1 {
  const item = object(value, "QUALIFICATION_RECEIPT");
  only(item, ["schemaVersion", "receiptId", "recordedAt", "producer", "manifest", "target", "capability", "framework", "payloadBinding", "execution", "scope", "evidence"], "QUALIFICATION_RECEIPT_FIELD");
  if (item.schemaVersion !== 1) fail("QUALIFICATION_RECEIPT_VERSION");
  const producer = object(item.producer, "QUALIFICATION_PRODUCER");
  only(producer, ["platform"], "QUALIFICATION_PRODUCER_FIELD");
  const manifest = object(item.manifest, "QUALIFICATION_MANIFEST");
  only(manifest, ["revision", "sha256"], "QUALIFICATION_MANIFEST_FIELD");
  const capability = object(item.capability, "QUALIFICATION_CAPABILITY");
  only(capability, ["id", "adapter"], "QUALIFICATION_CAPABILITY_FIELD");
  const adapter = object(capability.adapter, "QUALIFICATION_ADAPTER");
  only(adapter, ["file", "symbol", "sha256"], "QUALIFICATION_ADAPTER_FIELD");
  const framework = object(item.framework, "QUALIFICATION_FRAMEWORK");
  only(framework, ["sha", "dirty", "files"], "QUALIFICATION_FRAMEWORK_FIELD");
  if (typeof framework.dirty !== "boolean" || !Array.isArray(framework.files) || !framework.files.length) fail("QUALIFICATION_FRAMEWORK_FILES");
  const files = framework.files.map(raw => {
    const file = object(raw, "QUALIFICATION_FRAMEWORK_FILE");
    only(file, ["file", "sha256"], "QUALIFICATION_FRAMEWORK_FILE_FIELD");
    return { file: relativeFile(file.file, "QUALIFICATION_FRAMEWORK_FILE_PATH"), sha256: matching(file.sha256, SHA256, "QUALIFICATION_FRAMEWORK_FILE_SHA256") };
  });
  unique(files.map(file => file.file), "QUALIFICATION_FRAMEWORK_FILE_DUPLICATE");
  const binding = object(item.payloadBinding, "QUALIFICATION_PAYLOAD_BINDING");
  const bindingStatus = member(binding.status, ["CONFIRMED", "UNBOUND"] as const, "QUALIFICATION_PAYLOAD_BINDING_STATUS");
  let payloadBinding: QualificationReceiptV1["payloadBinding"];
  if (bindingStatus === "CONFIRMED") {
    only(binding, ["status", "sourceRef", "buildId", "reference"], "QUALIFICATION_PAYLOAD_BINDING_FIELD");
    payloadBinding = { status: bindingStatus, sourceRef: text(binding.sourceRef, "QUALIFICATION_PRODUCT_SOURCE_REF"), buildId: matching(binding.buildId, IDENTIFIER, "QUALIFICATION_BUILD_ID"), reference: matching(binding.reference, IDENTIFIER, "QUALIFICATION_BINDING_REFERENCE") };
  } else {
    only(binding, ["status", "reason", "detail"], "QUALIFICATION_PAYLOAD_BINDING_FIELD");
    payloadBinding = { status: bindingStatus, reason: matching(binding.reason, IDENTIFIER, "QUALIFICATION_UNBOUND_REASON"), detail: text(binding.detail, "QUALIFICATION_UNBOUND_DETAIL") };
  }
  const execution = object(item.execution, "QUALIFICATION_EXECUTION");
  only(execution, ["status", "expected", "passed", "failed", "skipped", "cleanup"], "QUALIFICATION_EXECUTION_FIELD");
  const cleanup = object(execution.cleanup, "QUALIFICATION_CLEANUP");
  only(cleanup, ["status"], "QUALIFICATION_CLEANUP_FIELD");
  const scope = object(item.scope, "QUALIFICATION_SCOPE");
  only(scope, ["observations", "limitations"], "QUALIFICATION_SCOPE_FIELD");
  if (!Array.isArray(scope.observations) || !scope.observations.length || !Array.isArray(scope.limitations)) fail("QUALIFICATION_SCOPE");
  const observations = scope.observations.map(parseObservation);
  unique(observations.map(observation => observation.claim), "QUALIFICATION_OBSERVATION_DUPLICATE");
  const limitations = scope.limitations.map(raw => {
    const limitation = object(raw, "QUALIFICATION_LIMITATION");
    only(limitation, ["claim", "detail"], "QUALIFICATION_LIMITATION_FIELD");
    return { claim: member(limitation.claim, CLAIMS, "QUALIFICATION_LIMITATION_CLAIM"), detail: text(limitation.detail, "QUALIFICATION_LIMITATION_DETAIL") };
  });
  unique(limitations.map(limitation => limitation.claim), "QUALIFICATION_LIMITATION_DUPLICATE");
  if (!Array.isArray(item.evidence) || !item.evidence.length) fail("QUALIFICATION_EVIDENCE");
  const evidence = item.evidence.map(raw => {
    const entry = object(raw, "QUALIFICATION_EVIDENCE_ENTRY");
    only(entry, ["id", "path", "sha256", "evidenceClass", "observedAt"], "QUALIFICATION_EVIDENCE_FIELD");
    const file = text(entry.path, "QUALIFICATION_EVIDENCE_PATH");
    if (!path.isAbsolute(file) || path.resolve(file) !== file) fail("QUALIFICATION_EVIDENCE_PATH");
    return {
      id: matching(entry.id, IDENTIFIER, "QUALIFICATION_EVIDENCE_ID"), path: file,
      sha256: matching(entry.sha256, SHA256, "QUALIFICATION_EVIDENCE_SHA256"),
      evidenceClass: member(entry.evidenceClass, ["NATIVE_RUNTIME", "PAYLOAD_BINDING", "SYNTHETIC"] as const, "QUALIFICATION_EVIDENCE_CLASS"),
      observedAt: date(entry.observedAt, "QUALIFICATION_EVIDENCE_DATE")
    };
  });
  unique(evidence.map(entry => entry.id), "QUALIFICATION_EVIDENCE_DUPLICATE");
  const ids = new Set(evidence.map(entry => entry.id));
  if (observations.some(observation => observation.evidenceIds.some(id => !ids.has(id)))) fail("QUALIFICATION_OBSERVATION_EVIDENCE_UNKNOWN");
  return {
    schemaVersion: 1,
    receiptId: matching(item.receiptId, IDENTIFIER, "QUALIFICATION_RECEIPT_ID"),
    recordedAt: date(item.recordedAt, "QUALIFICATION_RECEIPT_DATE"),
    producer: { platform: member(producer.platform, PLATFORMS, "QUALIFICATION_PRODUCER_PLATFORM") },
    manifest: { revision: text(manifest.revision, "QUALIFICATION_MANIFEST_REVISION"), sha256: matching(manifest.sha256, SHA256, "QUALIFICATION_MANIFEST_SHA256") },
    target: parseTarget(item.target),
    capability: { id: matching(capability.id, IDENTIFIER, "QUALIFICATION_CAPABILITY_ID"), adapter: { file: relativeFile(adapter.file, "QUALIFICATION_ADAPTER_FILE"), symbol: matching(adapter.symbol, IDENTIFIER, "QUALIFICATION_ADAPTER_SYMBOL"), sha256: matching(adapter.sha256, SHA256, "QUALIFICATION_ADAPTER_SHA256") } },
    framework: { sha: matching(framework.sha, GIT_SHA, "QUALIFICATION_FRAMEWORK_SHA"), dirty: framework.dirty, files },
    payloadBinding,
    execution: {
      status: member(execution.status, EXECUTION_STATUSES, "QUALIFICATION_EXECUTION_STATUS"),
      expected: count(execution.expected, "QUALIFICATION_EXECUTION_EXPECTED"),
      passed: count(execution.passed, "QUALIFICATION_EXECUTION_PASSED"),
      failed: count(execution.failed, "QUALIFICATION_EXECUTION_FAILED"),
      skipped: count(execution.skipped, "QUALIFICATION_EXECUTION_SKIPPED"),
      cleanup: { status: member(cleanup.status, ["PASS", "FAIL", "NOT_RUN"] as const, "QUALIFICATION_CLEANUP_STATUS") }
    },
    scope: { observations, limitations }, evidence
  };
}

/** Создаёт строгую запись; qualification verdict вычисляет только verifier. */
export function buildQualificationReceiptV1(input: QualificationReceiptV1Input): QualificationReceiptV1 {
  return parseQualificationReceiptV1({ schemaVersion: 1, ...input });
}

function mapSafeReadError(error: unknown, unsafeCode: string): never {
  const message = String((error as Error).message ?? error);
  if (message === "PAYLOAD_CLI_INPUT_UNSAFE" || message === "PAYLOAD_CLI_INPUT_TOO_LARGE") fail(unsafeCode);
  throw error;
}

/** Безопасно читает bounded receipt bytes; JSON-ошибка не включает содержимое файла. */
export async function readQualificationReceiptV1(file: string): Promise<QualificationReceiptV1> {
  let bytes: Buffer;
  try { bytes = await readSafeMetadataFile(file, 4 * 1024 * 1024); }
  catch (error) { mapSafeReadError(error, "QUALIFICATION_RECEIPT_INPUT_UNSAFE"); }
  let value: unknown;
  try { value = JSON.parse(bytes!.toString("utf8")) as unknown; }
  catch { fail("QUALIFICATION_RECEIPT_JSON_INVALID"); }
  return parseQualificationReceiptV1(value);
}

const digest = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
const sameTarget = (left: QualificationReceiptV1["target"], right: QualificationReceiptV1["target"]): boolean =>
  left.platform === right.platform && left.profileId === right.profileId && left.host === right.host && left.payloadKind === right.payloadKind;
type AddBlocker = (code: string) => void;

async function actualDigest(file: string): Promise<string | undefined> {
  try { return digest(await readSafeMetadataFile(file, 64 * 1024 * 1024)); }
  catch { return undefined; }
}

function verifyReceiptIdentity(receipt: QualificationReceiptV1, expected: QualificationVerificationContext, add: AddBlocker): void {
  const recordedAt = Date.parse(receipt.recordedAt);
  if (recordedAt > expected.now.getTime() || expected.now.getTime() - recordedAt > expected.maxAgeMs) add("QUALIFICATION_STALE");
  if (!sameTarget(receipt.target, expected.target)) add("QUALIFICATION_TARGET_MISMATCH");
  if (receipt.producer.platform !== receipt.target.platform) add("QUALIFICATION_PRODUCER_PLATFORM_MISMATCH");
  const adapter = expected.capability.adapter;
  if (receipt.capability.id !== expected.capability.id || receipt.capability.adapter.file !== adapter.file || receipt.capability.adapter.symbol !== adapter.symbol) add("QUALIFICATION_ADAPTER_MISMATCH");
  if (receipt.framework.dirty) add("QUALIFICATION_FRAMEWORK_DIRTY");
  if (receipt.payloadBinding.status !== "CONFIRMED") add("QUALIFICATION_PAYLOAD_UNBOUND");
  else if (!expected.productSourceRef || receipt.payloadBinding.sourceRef !== expected.productSourceRef) add("QUALIFICATION_PRODUCT_SOURCE_MISMATCH");
}

async function verifyManifestEvidence(receipt: QualificationReceiptV1, expected: QualificationVerificationContext, add: AddBlocker): Promise<void> {
  const bytes = await readSafeMetadataFile(expected.manifestFile, 64 * 1024 * 1024).catch(() => undefined);
  if (!bytes) { add("QUALIFICATION_MANIFEST_MISSING"); return; }
  if (digest(bytes) !== receipt.manifest.sha256) add("QUALIFICATION_MANIFEST_HASH_MISMATCH");
  try {
    const manifest = object(JSON.parse(bytes.toString("utf8")) as unknown, "QUALIFICATION_MANIFEST_JSON");
    if (manifest.revision !== receipt.manifest.revision) add("QUALIFICATION_MANIFEST_REVISION_MISMATCH");
  } catch { add("QUALIFICATION_MANIFEST_INVALID"); }
}

async function verifyFrameworkEvidence(receipt: QualificationReceiptV1, expected: QualificationVerificationContext, add: AddBlocker): Promise<void> {
  const actualSet = [...receipt.framework.files.map(item => item.file)].sort();
  const requiredSet = [...(expected.requiredFrameworkFiles ?? [])].sort();
  if (!requiredSet.length) add("QUALIFICATION_SOURCE_SET_MISSING");
  if (new Set(requiredSet).size !== requiredSet.length || actualSet.length !== requiredSet.length || actualSet.some((file, index) => file !== requiredSet[index])) add("QUALIFICATION_SOURCE_SET_MISMATCH");
  const adapterDigest = await actualDigest(path.join(expected.frameworkRoot, receipt.capability.adapter.file));
  if (!adapterDigest) add("QUALIFICATION_ADAPTER_MISSING");
  else if (adapterDigest !== receipt.capability.adapter.sha256) add("QUALIFICATION_ADAPTER_HASH_MISMATCH");
  for (const source of receipt.framework.files) {
    const actual = await actualDigest(path.join(expected.frameworkRoot, source.file));
    if (!actual) add(`QUALIFICATION_SOURCE_MISSING:${source.file}`);
    else if (actual !== source.sha256) add(`QUALIFICATION_SOURCE_HASH_MISMATCH:${source.file}`);
  }
}

function verifyExecution(receipt: QualificationReceiptV1, add: AddBlocker): void {
  if (receipt.execution.status !== "PASS") add("QUALIFICATION_EXECUTION_STATUS");
  if (receipt.execution.cleanup.status !== "PASS") add("QUALIFICATION_CLEANUP_FAILED");
  if (!receipt.execution.expected || receipt.execution.passed !== receipt.execution.expected || receipt.execution.failed || receipt.execution.skipped) add("QUALIFICATION_EXECUTION_INCOMPLETE");
}

interface VerifiedEvidence { hashValid: boolean; bytes?: Buffer; evidenceClass: QualificationReceiptV1["evidence"][number]["evidenceClass"] }
async function verifyEvidenceFiles(receipt: QualificationReceiptV1, expected: QualificationVerificationContext, add: AddBlocker): Promise<Map<string, VerifiedEvidence>> {
  const result = new Map<string, VerifiedEvidence>();
  for (const evidence of receipt.evidence) {
    const bytes = await readSafeMetadataFile(evidence.path, 64 * 1024 * 1024).catch(() => undefined);
    const hashValid = Boolean(bytes && digest(bytes) === evidence.sha256);
    result.set(evidence.id, { hashValid, bytes, evidenceClass: evidence.evidenceClass });
    if (!bytes) add("QUALIFICATION_EVIDENCE_MISSING");
    else if (!hashValid) add("QUALIFICATION_EVIDENCE_HASH_MISMATCH");
    if (expected.production && evidence.evidenceClass === "SYNTHETIC") add("QUALIFICATION_SYNTHETIC_EVIDENCE");
    const observedAt = Date.parse(evidence.observedAt);
    if (observedAt > expected.now.getTime() || expected.now.getTime() - observedAt > expected.maxAgeMs) add("QUALIFICATION_EVIDENCE_STALE");
  }
  return result;
}

function verifyRequiredScope(receipt: QualificationReceiptV1, required: readonly QualificationClaim[], evidence: Map<string, VerifiedEvidence>, nativeEvidence: ReadonlyMap<string, ReadonlySet<QualificationClaim>>, add: AddBlocker): void {
  for (const claim of required) {
    const observation = receipt.scope.observations.find(item => item.claim === claim);
    if (!observation || observation.status !== "OBSERVED" || observation.evidenceIds.some(id => evidence.get(id)?.hashValid !== true)) add(`QUALIFICATION_SCOPE_NOT_OBSERVED:${claim}`);
    else if (!observation.evidenceIds.length || observation.evidenceIds.some(id => !nativeEvidence.has(id))) add(`QUALIFICATION_SCOPE_NATIVE_EVIDENCE_REQUIRED:${claim}`);
    else if (observation.evidenceIds.some(id => !nativeEvidence.get(id)!.has(claim))) add(`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:${claim}`);
    if (receipt.scope.limitations.some(limitation => limitation.claim === claim)) add(`QUALIFICATION_SCOPE_LIMITED:${claim}`);
  }
}

function parseBindingEvidence(bytes: Buffer): { declared: ReturnType<typeof parseDeclaredPayloadMetadata>; observed: ReturnType<typeof parseInstalledPayloadIdentity>; provenanceBytes: Buffer } {
  const item = object(JSON.parse(bytes.toString("utf8")) as unknown, "QUALIFICATION_PAYLOAD_BINDING_EVIDENCE");
  only(item, ["schemaVersion", "evidenceClass", "declared", "observed", "provenanceBase64"], "QUALIFICATION_PAYLOAD_BINDING_EVIDENCE_FIELD");
  if (item.schemaVersion !== 1 || item.evidenceClass !== "PAYLOAD_SOURCE_BINDING_V1" || typeof item.provenanceBase64 !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.provenanceBase64)) fail("QUALIFICATION_PAYLOAD_BINDING_EVIDENCE_FORMAT");
  const provenanceBytes = Buffer.from(item.provenanceBase64, "base64");
  if (!provenanceBytes.length || provenanceBytes.toString("base64") !== item.provenanceBase64) fail("QUALIFICATION_PAYLOAD_BINDING_EVIDENCE_FORMAT");
  return { declared: parseDeclaredPayloadMetadata(item.declared), observed: parseInstalledPayloadIdentity(item.observed), provenanceBytes };
}

function verifyPayloadBindingEvidence(receipt: QualificationReceiptV1, expected: QualificationVerificationContext, evidence: Map<string, VerifiedEvidence>, add: AddBlocker): void {
  if (receipt.payloadBinding.status !== "CONFIRMED") return;
  const reference = receipt.payloadBinding.reference;
  const binding = receipt.evidence.find(item => item.id === reference);
  const verified = binding ? evidence.get(binding.id) : undefined;
  if (!binding || binding.evidenceClass !== "PAYLOAD_BINDING" || !verified?.hashValid || !verified.bytes) { add("QUALIFICATION_PAYLOAD_BINDING_EVIDENCE"); return; }
  try {
    const payload = parseBindingEvidence(verified.bytes);
    const registry = parseTrustedProvenanceRegistry(expected.trustedPayloadRegistry);
    const result = verifyPayloadSourceBinding({ ...payload, trustedRegistry: registry });
    if (result.status !== "CONFIRMED" || result.sourceRef !== receipt.payloadBinding.sourceRef || result.buildId !== receipt.payloadBinding.buildId ||
      payload.declared.platform !== receipt.target.platform || payload.declared.host !== receipt.target.host || payload.declared.payloadKind !== receipt.target.payloadKind) add("QUALIFICATION_PAYLOAD_BINDING_UNVERIFIED");
  } catch { add("QUALIFICATION_PAYLOAD_BINDING_UNVERIFIED"); }
}

const record = (value: unknown): Record<string, unknown> | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const cleanCases = (value: unknown, expected: number, absentField: "processesAbsent" | "processAbsent"): boolean => Array.isArray(value) && value.length === expected && value.every(raw => {
  const item = record(raw); return item?.status === "PASS" && item[absentField] === true && item.portFree === true;
});
function summaryMatches(actual: Record<string, unknown>, receipt: QualificationReceiptV1): boolean {
  const cleanup = record(actual.cleanup);
  return actual.status === receipt.execution.status && actual.expected === receipt.execution.expected && actual.passed === receipt.execution.passed &&
    actual.failed === receipt.execution.failed && actual.skipped === receipt.execution.skipped && cleanup?.status === receipt.execution.cleanup.status;
}
function validWindowsDefaultRuntime(actual: Record<string, unknown>, receipt: QualificationReceiptV1): boolean {
  const readiness = Array.isArray(actual.readiness) ? actual.readiness : [];
  return receipt.target.platform === "windows" && receipt.target.host === "r7-presentations" && actual.platform === "win32" && summaryMatches(actual, receipt) &&
    cleanCases(actual.cases, receipt.execution.expected, "processesAbsent") && readiness.length === receipt.execution.expected &&
    readiness.every(raw => { const item = record(raw); return item?.cdpReady === true && item.osMainWindowReady === true; });
}
function validLinuxRuntime(actual: Record<string, unknown>, receipt: QualificationReceiptV1): boolean {
  return receipt.target.platform === "linux" && receipt.target.host === "r7-presentations" && actual.platform === "linux" && summaryMatches(actual, receipt) &&
    cleanCases(actual.cases, receipt.execution.expected, "processAbsent") && Array.isArray(actual.signals) && actual.signals.length > 0;
}
function validOwnedWindowsRuntime(actual: Record<string, unknown>, receipt: QualificationReceiptV1): boolean {
  const host = ({ powerpoint: "powerpoint", excel: "excel", "r7-presentations": "r7-presentation", "r7-spreadsheets": "r7-sheet" } as const)[receipt.target.host];
  const receipts = Array.isArray(actual.receipts) ? actual.receipts.map(record).filter((item): item is Record<string, unknown> => Boolean(item)).filter(item => item.host === host) : [];
  const clean = receipts.length === receipt.execution.expected && receipts.every(item => {
    const post = record(item.postcondition);
    return item.status === "PASS" && Boolean(post) && post!.samePid == null && Array.isArray(post!.family) && post!.family.length === 0;
  });
  return receipt.target.platform === "windows" && actual.status === "PASS" && receipt.execution.status === "PASS" &&
    receipt.execution.passed === receipt.execution.expected && receipt.execution.failed === 0 && receipt.execution.skipped === 0 && receipt.execution.cleanup.status === "PASS" && clean;
}
function validMacR7Identity(item: Record<string, unknown>, host: QualificationHost): boolean {
  const extension = host === "r7-presentations" ? ".pptx" : ".xlsx";
  return Boolean(Number.isSafeInteger(item.pid) && Number(item.pid) > 0 &&
    item.executable === "/Applications/R7-Office.app/Contents/MacOS/R7-Office" &&
    typeof item.processIdentity === "string" && item.processIdentity.trim() &&
    typeof item.documentPath === "string" && item.documentPath.startsWith("/") && item.documentPath.endsWith(extension));
}

function validMacR7Case(raw: unknown, host: QualificationHost): boolean {
  const item = record(raw), quit = record(item?.quit);
  if (!item || !quit || item.status !== "PASS" || !validMacR7Identity(item, host)) return false;
  const observations = [item.documentVerified, item.cdpReady, item.processAbsent, item.portFree, quit.identityVerified];
  return observations.every(value => value === true) &&
    quit.method === "NSRunningApplication.terminate" && quit.forced === false;
}

function isMacR7Target(receipt: QualificationReceiptV1): boolean {
  return receipt.target.platform === "macos" && receipt.target.payloadKind === "r7-macos-pkg" &&
    ["r7-presentations", "r7-spreadsheets"].includes(receipt.target.host);
}

function validMacR7Runtime(actual: Record<string, unknown>, receipt: QualificationReceiptV1): boolean {
  if (!isMacR7Target(receipt) || actual.schemaVersion !== 1 || actual.evidenceClass !== "R7_MACOS_LIFECYCLE_V1" ||
    actual.platform !== "darwin" || actual.host !== receipt.target.host || !summaryMatches(actual, receipt)) return false;
  return receipt.execution.expected === 2 && validMacR7Cases(actual.cases, receipt.target.host);
}

function validMacR7Cases(cases: unknown, host: QualificationHost): boolean {
  return Array.isArray(cases) && cases.length === 2 &&
    cases.every(item => validMacR7Case(item, host)) &&
    cases.filter(item => record(item)?.mode === "success").length === 1 &&
    cases.filter(item => record(item)?.mode === "body-error").length === 1 &&
    new Set(cases.map(item => record(item)?.pid)).size === 2;
}

function validNativeRuntime(bytes: Buffer, receipt: QualificationReceiptV1): ReadonlySet<QualificationClaim> | undefined {
  let actual: Record<string, unknown>;
  try { actual = object(JSON.parse(bytes.toString("utf8")) as unknown, "QUALIFICATION_NATIVE_EVIDENCE"); } catch { return undefined; }
  if (receipt.capability.id === "r7-native-application" && validWindowsDefaultRuntime(actual, receipt)) return new Set(["ADAPTER_RUNTIME", "FORCED_CLEANUP"]);
  if (receipt.capability.id === "r7-process-backend" && validLinuxRuntime(actual, receipt)) return new Set(["ADAPTER_RUNTIME", "FORCED_CLEANUP"]);
  if (receipt.capability.id === "owned-windows-host" && validOwnedWindowsRuntime(actual, receipt)) return new Set(["ADAPTER_RUNTIME", "NORMAL_QUIT"]);
  if (receipt.capability.id === "r7-macos-application" && validMacR7Runtime(actual, receipt)) return new Set(["ADAPTER_RUNTIME", "NORMAL_QUIT"]);
  return undefined;
}
function verifyNativeEvidence(receipt: QualificationReceiptV1, evidence: Map<string, VerifiedEvidence>, add: AddBlocker): Map<string, ReadonlySet<QualificationClaim>> {
  const valid = new Map<string, ReadonlySet<QualificationClaim>>();
  for (const descriptor of receipt.evidence.filter(item => item.evidenceClass === "NATIVE_RUNTIME")) {
    const actual = evidence.get(descriptor.id);
    const claims = actual?.hashValid && actual.bytes ? validNativeRuntime(actual.bytes, receipt) : undefined;
    if (claims) valid.set(descriptor.id, claims); else add("QUALIFICATION_NATIVE_EVIDENCE_INVALID");
  }
  return valid;
}

/** Проверяет фактические bytes и согласованность; только этот шаг может вернуть QUALIFIED. */
export async function verifyQualificationReceiptV1(receiptValue: unknown, expected: QualificationVerificationContext): Promise<QualificationVerificationResult> {
  const receipt = parseQualificationReceiptV1(receiptValue);
  const blockers: string[] = [];
  const add = (code: string): void => { if (!blockers.includes(code)) blockers.push(code); };
  verifyReceiptIdentity(receipt, expected, add);
  await verifyManifestEvidence(receipt, expected, add);
  await verifyFrameworkEvidence(receipt, expected, add);
  verifyExecution(receipt, add);
  const evidence = await verifyEvidenceFiles(receipt, expected, add);
  verifyPayloadBindingEvidence(receipt, expected, evidence, add);
  const nativeEvidence = verifyNativeEvidence(receipt, evidence, add);
  verifyRequiredScope(receipt, expected.requiredClaims, evidence, nativeEvidence, add);
  return { status: blockers.length ? "NOT_QUALIFIED" : "QUALIFIED", blockers };
}
