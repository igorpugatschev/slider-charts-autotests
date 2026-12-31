import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";

import { readMacEvidenceFile } from "../macos/evidence-verifier.js";
import { metadataMatchingText as matchingText, metadataMember as member, metadataObject as object, metadataText as text } from "../config/strict-metadata.js";

export type PayloadPlatform = "windows" | "macos" | "linux";
export type PayloadHost = "r7-presentations" | "r7-spreadsheets" | "powerpoint" | "excel";
export type ProductComponentKind = "plugin" | "core" | "service";
export type PayloadKind =
  | "r7-windows-installer" | "ms-office-windows"
  | "r7-macos-pkg" | "ms-office-macos"
  | "r7-linux-deb" | "r7-linux-rpm-alt" | "r7-linux-rpm-redos";

export interface DeclaredPayloadMetadata {
  schemaVersion: 1;
  payloadId: string;
  payloadKind: PayloadKind;
  platform: PayloadPlatform;
  host: PayloadHost;
  productRoot: string;
  vendorHost: { application: string; version: string };
  components: Array<{ id: string; kind: ProductComponentKind; path: string }>;
}

export interface InstalledPayloadIdentity {
  schemaVersion: 1;
  evidenceClass: "OBSERVED_BYTES";
  payloadId: string;
  payloadKind: PayloadKind;
  platform: PayloadPlatform;
  host: PayloadHost;
  productRoot: string;
  capturedAt: string;
  vendorHost: { evidenceClass: "DECLARED_METADATA"; application: string; version: string };
  components: Array<{ id: string; kind: ProductComponentKind; path: string; sha256: string; bytes: number }>;
}

export interface PayloadBuildProvenance {
  schemaVersion: 1;
  buildId: string;
  payloadId: string;
  payloadKind: PayloadKind;
  platform: PayloadPlatform;
  hosts: PayloadHost[];
  source: { repository: string; commit: string };
  components: Array<{ id: string; kind: ProductComponentKind; sha256: string }>;
}

export interface TrustedProvenanceAnchor { id: string; reference: string; provenanceSha256: string }
export interface TrustedProvenanceRegistry { schemaVersion: 1; anchors: TrustedProvenanceAnchor[] }
export type PayloadSourceBinding =
  | { status: "CONFIRMED"; evidenceClass: "VERIFIED_BINDING"; sourceRef: string; buildId: string; trustAnchor: TrustedProvenanceAnchor }
  | { status: "UNBOUND"; evidenceClass: "VERIFIED_BINDING"; reason: string; detail: string };

const SHA256 = /^[a-f0-9]{64}$/;
const COMMIT = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const REPOSITORY = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$/;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
const SECRET = /(^|[\\/])(?:\.env(?:\..*)?|auth\.json|[^\\/]*(?:secret|token)[^\\/]*|[^\\/]*\.(?:key|pem))$/i;
const PLATFORMS = ["windows", "macos", "linux"] as const;
const HOSTS = ["r7-presentations", "r7-spreadsheets", "powerpoint", "excel"] as const;
const COMPONENT_KINDS = ["plugin", "core", "service"] as const;
const PAYLOAD_KINDS = [
  "r7-windows-installer", "ms-office-windows", "r7-macos-pkg", "ms-office-macos",
  "r7-linux-deb", "r7-linux-rpm-alt", "r7-linux-rpm-redos"
] as const;

function fail(code: string): never { throw new Error(code); }
function only(value: Record<string, unknown>, fields: readonly string[], code: string): void {
  for (const field of Object.keys(value)) if (!fields.includes(field)) fail(code);
}
const digest = (value: unknown, code: string): string => matchingText(value, SHA256, code);
const identifier = (value: unknown, code: string): string => matchingText(value, IDENTIFIER, code);
function unique(values: string[], code: string): void {
  if (new Set(values).size !== values.length) fail(code);
}
function completeProductKinds(components: Array<{ kind: ProductComponentKind }>): void {
  if (COMPONENT_KINDS.some(kind => !components.some(component => component.kind === kind))) {
    fail("PAYLOAD_COMPONENT_KINDS_INCOMPLETE");
  }
}

function parseDeclaredComponent(value: unknown): DeclaredPayloadMetadata["components"][number] {
  const item = object(value, "PAYLOAD_COMPONENT");
  only(item, ["id", "kind", "path"], "PAYLOAD_COMPONENT_UNKNOWN_FIELD");
  const file = text(item.path, "PAYLOAD_COMPONENT_PATH");
  if (!path.isAbsolute(file) || path.resolve(file) !== file) fail("PAYLOAD_COMPONENT_PATH");
  if (SECRET.test(file)) fail("PAYLOAD_SECRET_PATH");
  return { id: identifier(item.id, "PAYLOAD_COMPONENT_ID"), kind: member(item.kind, COMPONENT_KINDS, "PAYLOAD_COMPONENT_KIND"), path: file };
}

export function parseDeclaredPayloadMetadata(value: unknown): DeclaredPayloadMetadata {
  const item = object(value, "PAYLOAD_DECLARATION");
  only(item, ["schemaVersion", "payloadId", "payloadKind", "platform", "host", "productRoot", "vendorHost", "components"], "PAYLOAD_DECLARATION_UNKNOWN_FIELD");
  if (item.schemaVersion !== 1) fail("PAYLOAD_DECLARATION_VERSION");
  const productRoot = text(item.productRoot, "PAYLOAD_PRODUCT_ROOT");
  if (!path.isAbsolute(productRoot) || path.resolve(productRoot) !== productRoot) fail("PAYLOAD_PRODUCT_ROOT");
  const vendorHost = object(item.vendorHost, "PAYLOAD_VENDOR_HOST");
  only(vendorHost, ["application", "version"], "PAYLOAD_VENDOR_HOST_UNKNOWN_FIELD");
  if (!Array.isArray(item.components) || !item.components.length || item.components.length > 256) fail("PAYLOAD_COMPONENTS");
  const components = item.components.map(parseDeclaredComponent);
  unique(components.map(component => component.id), "PAYLOAD_COMPONENT_DUPLICATE_ID");
  unique(components.map(component => process.platform === "win32" ? component.path.toLowerCase() : component.path), "PAYLOAD_COMPONENT_DUPLICATE_PATH");
  completeProductKinds(components);
  return {
    schemaVersion: 1,
    payloadId: identifier(item.payloadId, "PAYLOAD_ID"),
    payloadKind: member(item.payloadKind, PAYLOAD_KINDS, "PAYLOAD_KIND"),
    platform: member(item.platform, PLATFORMS, "PAYLOAD_PLATFORM"),
    host: member(item.host, HOSTS, "PAYLOAD_HOST"),
    productRoot,
    vendorHost: { application: text(vendorHost.application, "PAYLOAD_VENDOR_APPLICATION"), version: text(vendorHost.version, "PAYLOAD_VENDOR_VERSION") },
    components
  };
}

function parseObservedComponent(raw: unknown): InstalledPayloadIdentity["components"][number] {
  const component = object(raw, "PAYLOAD_OBSERVED_COMPONENT");
  only(component, ["id", "kind", "path", "sha256", "bytes"], "PAYLOAD_OBSERVED_COMPONENT_UNKNOWN_FIELD");
  const file = text(component.path, "PAYLOAD_COMPONENT_PATH");
  if (!path.isAbsolute(file) || path.resolve(file) !== file || SECRET.test(file)) fail("PAYLOAD_COMPONENT_PATH");
  if (!Number.isSafeInteger(component.bytes) || (component.bytes as number) < 0) fail("PAYLOAD_COMPONENT_BYTES");
  return { id: identifier(component.id, "PAYLOAD_COMPONENT_ID"), kind: member(component.kind, COMPONENT_KINDS, "PAYLOAD_COMPONENT_KIND"), path: file, sha256: digest(component.sha256, "PAYLOAD_COMPONENT_SHA256"), bytes: component.bytes as number };
}

export function parseInstalledPayloadIdentity(value: unknown): InstalledPayloadIdentity {
  const item = object(value, "PAYLOAD_OBSERVATION");
  only(item, ["schemaVersion", "evidenceClass", "payloadId", "payloadKind", "platform", "host", "productRoot", "capturedAt", "vendorHost", "components"], "PAYLOAD_OBSERVATION_UNKNOWN_FIELD");
  if (item.schemaVersion !== 1 || item.evidenceClass !== "OBSERVED_BYTES") fail("PAYLOAD_OBSERVATION_VERSION");
  const productRoot = text(item.productRoot, "PAYLOAD_PRODUCT_ROOT");
  if (!path.isAbsolute(productRoot) || path.resolve(productRoot) !== productRoot) fail("PAYLOAD_PRODUCT_ROOT");
  if (typeof item.capturedAt !== "string" || !Number.isFinite(Date.parse(item.capturedAt))) fail("PAYLOAD_OBSERVATION_DATE");
  const vendorHost = object(item.vendorHost, "PAYLOAD_VENDOR_HOST");
  only(vendorHost, ["evidenceClass", "application", "version"], "PAYLOAD_VENDOR_HOST_UNKNOWN_FIELD");
  if (vendorHost.evidenceClass !== "DECLARED_METADATA") fail("PAYLOAD_VENDOR_EVIDENCE_CLASS");
  if (!Array.isArray(item.components) || !item.components.length || item.components.length > 256) fail("PAYLOAD_COMPONENTS");
  const components = item.components.map(parseObservedComponent);
  unique(components.map(component => component.id), "PAYLOAD_COMPONENT_DUPLICATE_ID");
  unique(components.map(component => normalize(component.path)), "PAYLOAD_COMPONENT_DUPLICATE_PATH");
  completeProductKinds(components);
  return {
    schemaVersion: 1, evidenceClass: "OBSERVED_BYTES", payloadId: identifier(item.payloadId, "PAYLOAD_ID"),
    payloadKind: member(item.payloadKind, PAYLOAD_KINDS, "PAYLOAD_KIND"), platform: member(item.platform, PLATFORMS, "PAYLOAD_PLATFORM"),
    host: member(item.host, HOSTS, "PAYLOAD_HOST"), productRoot, capturedAt: item.capturedAt,
    vendorHost: { evidenceClass: "DECLARED_METADATA", application: text(vendorHost.application, "PAYLOAD_VENDOR_APPLICATION"), version: text(vendorHost.version, "PAYLOAD_VENDOR_VERSION") }, components
  };
}

function parseProvenanceComponent(value: unknown): PayloadBuildProvenance["components"][number] {
  const item = object(value, "PAYLOAD_PROVENANCE_COMPONENT");
  only(item, ["id", "kind", "sha256"], "PAYLOAD_PROVENANCE_COMPONENT_UNKNOWN_FIELD");
  return { id: identifier(item.id, "PAYLOAD_PROVENANCE_COMPONENT_ID"), kind: member(item.kind, COMPONENT_KINDS, "PAYLOAD_PROVENANCE_COMPONENT_KIND"), sha256: digest(item.sha256, "PAYLOAD_PROVENANCE_COMPONENT_SHA256") };
}

export function parsePayloadBuildProvenance(value: unknown): PayloadBuildProvenance {
  const item = object(value, "PAYLOAD_PROVENANCE");
  only(item, ["schemaVersion", "buildId", "payloadId", "payloadKind", "platform", "hosts", "source", "components"], "PAYLOAD_PROVENANCE_UNKNOWN_FIELD");
  if (item.schemaVersion !== 1) fail("PAYLOAD_PROVENANCE_VERSION");
  const source = object(item.source, "PAYLOAD_SOURCE");
  only(source, ["repository", "commit"], "PAYLOAD_SOURCE_UNKNOWN_FIELD");
  const repository = text(source.repository, "PAYLOAD_SOURCE_REPOSITORY");
  if (!REPOSITORY.test(repository)) fail("PAYLOAD_SOURCE_REPOSITORY");
  const commit = text(source.commit, "PAYLOAD_SOURCE_COMMIT");
  if (!COMMIT.test(commit)) fail("PAYLOAD_SOURCE_COMMIT");
  if (!Array.isArray(item.hosts) || !item.hosts.length) fail("PAYLOAD_PROVENANCE_HOSTS");
  const hosts = item.hosts.map(host => member(host, HOSTS, "PAYLOAD_PROVENANCE_HOST"));
  unique(hosts, "PAYLOAD_PROVENANCE_HOST_DUPLICATE");
  if (!Array.isArray(item.components) || !item.components.length || item.components.length > 256) fail("PAYLOAD_PROVENANCE_COMPONENTS");
  const components = item.components.map(parseProvenanceComponent);
  unique(components.map(component => component.id), "PAYLOAD_PROVENANCE_COMPONENT_DUPLICATE");
  return {
    schemaVersion: 1,
    buildId: identifier(item.buildId, "PAYLOAD_BUILD_ID"),
    payloadId: identifier(item.payloadId, "PAYLOAD_ID"),
    payloadKind: member(item.payloadKind, PAYLOAD_KINDS, "PAYLOAD_KIND"),
    platform: member(item.platform, PLATFORMS, "PAYLOAD_PLATFORM"),
    hosts,
    source: { repository, commit },
    components
  };
}

export function parseTrustedProvenanceRegistry(value: unknown): TrustedProvenanceRegistry {
  const item = object(value, "PAYLOAD_TRUST_REGISTRY");
  only(item, ["schemaVersion", "anchors"], "PAYLOAD_TRUST_REGISTRY_UNKNOWN_FIELD");
  if (item.schemaVersion !== 1 || !Array.isArray(item.anchors) || item.anchors.length > 256) fail("PAYLOAD_TRUST_REGISTRY");
  const anchors = item.anchors.map(raw => {
    const anchor = object(raw, "PAYLOAD_TRUST_ANCHOR");
    only(anchor, ["id", "reference", "provenanceSha256"], "PAYLOAD_TRUST_ANCHOR_UNKNOWN_FIELD");
    return { id: identifier(anchor.id, "PAYLOAD_TRUST_ID"), reference: text(anchor.reference, "PAYLOAD_TRUST_REFERENCE"), provenanceSha256: digest(anchor.provenanceSha256, "PAYLOAD_TRUST_SHA256") };
  });
  unique(anchors.map(anchor => anchor.id), "PAYLOAD_TRUST_DUPLICATE_ID");
  unique(anchors.map(anchor => anchor.provenanceSha256), "PAYLOAD_TRUST_DUPLICATE_SHA256");
  return { schemaVersion: 1, anchors };
}

function normalize(file: string): string { return process.platform === "win32" ? file.toLowerCase() : file; }
function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return Boolean(relative) && !relative.split(path.sep).includes("..") && !path.isAbsolute(relative);
}
function payloadError(error: unknown): never {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "ENOENT") fail("PAYLOAD_FILE_MISSING");
  const message = String(error);
  if (message.includes("MAC_EVIDENCE_SYMLINK")) fail("PAYLOAD_SYMLINK");
  if (message.includes("MAC_EVIDENCE_FILE_CHANGED")) fail("PAYLOAD_FILE_CHANGED");
  if (message.includes("MAC_EVIDENCE_NOT_PRIVATE_FILE")) fail("PAYLOAD_FILE_TYPE");
  throw error;
}

export async function captureInstalledPayloadIdentity(declared: DeclaredPayloadMetadata): Promise<InstalledPayloadIdentity> {
  const rootStat = await lstat(declared.productRoot).catch(payloadError);
  if (!rootStat.isDirectory()) fail("PAYLOAD_PRODUCT_ROOT_TYPE");
  if (rootStat.isSymbolicLink()) fail("PAYLOAD_PRODUCT_ROOT_SYMLINK");
  const actualRoot = await realpath(declared.productRoot).catch(payloadError);
  if (normalize(actualRoot) !== normalize(declared.productRoot)) fail("PAYLOAD_PRODUCT_ROOT_REALPATH_MISMATCH");
  const components: InstalledPayloadIdentity["components"] = [];
  for (const component of declared.components) {
    if (SECRET.test(component.path)) fail("PAYLOAD_SECRET_PATH");
    if (!inside(declared.productRoot, component.path)) fail("PAYLOAD_PATH_OUTSIDE_ROOT");
    try {
      const actual = await readMacEvidenceFile(declared.productRoot, component.path);
      components.push({ id: component.id, kind: component.kind, path: component.path, sha256: actual.sha256, bytes: actual.size });
    } catch (error) { payloadError(error); }
  }
  return {
    schemaVersion: 1,
    evidenceClass: "OBSERVED_BYTES",
    payloadId: declared.payloadId,
    payloadKind: declared.payloadKind,
    platform: declared.platform,
    host: declared.host,
    productRoot: declared.productRoot,
    capturedAt: new Date().toISOString(),
    vendorHost: { evidenceClass: "DECLARED_METADATA", ...declared.vendorHost },
    components
  };
}

const unbound = (reason: string, detail: string): PayloadSourceBinding => ({ status: "UNBOUND", evidenceClass: "VERIFIED_BINDING", reason, detail });
const componentKey = (component: { id: string; kind: ProductComponentKind }): string => `${component.id}\0${component.kind}`;

function observationMatches(declared: DeclaredPayloadMetadata, observed: InstalledPayloadIdentity): boolean {
  return observed.payloadId === declared.payloadId && observed.payloadKind === declared.payloadKind &&
    observed.platform === declared.platform && observed.host === declared.host;
}

function provenanceMatches(declared: DeclaredPayloadMetadata, provenance: PayloadBuildProvenance): boolean {
  return provenance.payloadId === declared.payloadId && provenance.payloadKind === declared.payloadKind &&
    provenance.platform === declared.platform && provenance.hosts.includes(declared.host);
}

function sameComponentSet(left: Array<{ id: string; kind: ProductComponentKind }>, right: Array<{ id: string; kind: ProductComponentKind }>): boolean {
  const leftSet = new Set(left.map(componentKey));
  const rightSet = new Set(right.map(componentKey));
  return leftSet.size === rightSet.size && [...leftSet].every(item => rightSet.has(item));
}

function componentDigestsMatch(observed: InstalledPayloadIdentity["components"], provenance: PayloadBuildProvenance["components"]): boolean {
  const expected = new Map(provenance.map(item => [componentKey(item), item.sha256]));
  return observed.every(item => expected.get(componentKey(item)) === item.sha256);
}

export function verifyPayloadSourceBinding(input: {
  declared: DeclaredPayloadMetadata;
  observed: InstalledPayloadIdentity;
  provenanceBytes?: Buffer;
  trustedRegistry: TrustedProvenanceRegistry;
}): PayloadSourceBinding {
  if (!input.provenanceBytes) return unbound("PROVENANCE_ABSENT", "Origin build evidence не предоставлен");
  const provenanceSha256 = createHash("sha256").update(input.provenanceBytes).digest("hex");
  const anchor = input.trustedRegistry.anchors.find(item => item.provenanceSha256 === provenanceSha256);
  if (!anchor) return unbound(input.trustedRegistry.anchors.length ? "PROVENANCE_DIGEST_UNTRUSTED" : "TRUST_ANCHOR_MISSING", "SHA256 provenance не закреплён отдельным доверенным anchor");
  let provenance: PayloadBuildProvenance;
  try { provenance = parsePayloadBuildProvenance(JSON.parse(input.provenanceBytes.toString("utf8")) as unknown); }
  catch (error) { return unbound("PROVENANCE_INVALID", String(error)); }
  const { declared, observed } = input;
  if (!observationMatches(declared, observed)) {
    return unbound("OBSERVATION_TARGET_MISMATCH", "Observed identity не соответствует declaration");
  }
  if (!provenanceMatches(declared, provenance)) {
    return unbound("TARGET_MISMATCH", "Build evidence относится к другому payload/platform/host");
  }
  if (!sameComponentSet(declared.components, observed.components)) return unbound("OBSERVATION_COMPONENT_SET_MISMATCH", "Observed product components не совпадают с declaration");
  if (!sameComponentSet(observed.components, provenance.components)) return unbound("COMPONENT_SET_MISMATCH", "Build evidence содержит другой набор product components");
  if (!componentDigestsMatch(observed.components, provenance.components)) return unbound("COMPONENT_DIGEST_MISMATCH", "Observed component bytes не совпадают с build evidence");
  return { status: "CONFIRMED", evidenceClass: "VERIFIED_BINDING", sourceRef: `${provenance.source.repository}@${provenance.source.commit}`, buildId: provenance.buildId, trustAnchor: anchor };
}
