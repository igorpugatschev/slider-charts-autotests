import { createHash } from "node:crypto";
import { appendFile, mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";

import {
  captureInstalledPayloadIdentity,
  parseDeclaredPayloadMetadata,
  parsePayloadBuildProvenance,
  parseTrustedProvenanceRegistry,
  verifyPayloadSourceBinding
} from "../../../../../src/payload/payload-source-binding.js";

const sha256 = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");
const sourceCommit = "a".repeat(40);

async function fixture(action: (value: {
  root: string;
  declared: Record<string, unknown>;
  provenance: Record<string, unknown>;
}) => Promise<void>): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-binding-")));
  try {
    const productRoot = path.join(root, "product");
    await mkdir(productRoot);
    const files = {
      plugin: path.join(productRoot, "plugin.js"),
      core: path.join(productRoot, "core.js"),
      service: path.join(productRoot, "service.bin")
    };
    await Promise.all([
      writeFile(files.plugin, "plugin-content"),
      writeFile(files.core, "core-content"),
      writeFile(files.service, "service-content"),
      writeFile(path.join(productRoot, ".env"), "MUST_NOT_BE_SCANNED")
    ]);
    const declared = {
      schemaVersion: 1,
      payloadId: "slider-diagram-fixture",
      payloadKind: "r7-windows-installer",
      platform: "windows",
      host: "r7-presentations",
      productRoot,
      vendorHost: { application: "Р-7 Презентации", version: "declared-only" },
      components: [
        { id: "slider-plugin", kind: "plugin", path: files.plugin },
        { id: "slider-core", kind: "core", path: files.core },
        { id: "slider-service", kind: "service", path: files.service }
      ]
    };
    const provenance = {
      schemaVersion: 1,
      buildId: "fixture-build-1",
      payloadId: declared.payloadId,
      payloadKind: declared.payloadKind,
      platform: declared.platform,
      hosts: [declared.host],
      source: { repository: "pugachevigor/slider-charts-core", commit: sourceCommit },
      components: [
        { id: "slider-plugin", kind: "plugin", sha256: sha256("plugin-content") },
        { id: "slider-core", kind: "core", sha256: sha256("core-content") },
        { id: "slider-service", kind: "service", sha256: sha256("service-content") }
      ]
    };
    await action({ root, declared, provenance });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("подтверждает точный product component set только через отдельно закреплённый provenance digest", async () => {
  await fixture(async ({ declared, provenance }) => {
    const metadata = parseDeclaredPayloadMetadata(declared);
    const observed = await captureInstalledPayloadIdentity(metadata);
    const provenanceBytes = Buffer.from(JSON.stringify(provenance));
    const trust = parseTrustedProvenanceRegistry({
      schemaVersion: 1,
      anchors: [{
        id: "fixture-origin-build-evidence",
        reference: "fixture:reviewed-origin-build-receipt",
        provenanceSha256: sha256(provenanceBytes)
      }]
    });

    expect(observed.evidenceClass).toBe("OBSERVED_BYTES");
    expect(observed.vendorHost).toEqual({
      evidenceClass: "DECLARED_METADATA",
      application: "Р-7 Презентации",
      version: "declared-only"
    });
    expect(observed.components.map(item => ({ id: item.id, kind: item.kind, sha256: item.sha256 })))
      .toEqual((provenance.components as Array<Record<string, string>>).map(item => ({
        id: item.id, kind: item.kind, sha256: item.sha256
      })));
    expect(observed.components).toHaveLength(3);

    const binding = verifyPayloadSourceBinding({
      declared: metadata,
      observed,
      provenanceBytes,
      trustedRegistry: trust
    });
    expect(binding).toEqual({
      status: "CONFIRMED",
      evidenceClass: "VERIFIED_BINDING",
      sourceRef: `pugachevigor/slider-charts-core@${sourceCommit}`,
      buildId: "fixture-build-1",
      trustAnchor: {
        id: "fixture-origin-build-evidence",
        reference: "fixture:reviewed-origin-build-receipt",
        provenanceSha256: sha256(provenanceBytes)
      }
    });
  });
});

test("absent или untrusted provenance остаётся UNBOUND", async () => {
  await fixture(async ({ declared, provenance }) => {
    const metadata = parseDeclaredPayloadMetadata(declared);
    const observed = await captureInstalledPayloadIdentity(metadata);
    const emptyTrust = parseTrustedProvenanceRegistry({ schemaVersion: 1, anchors: [] });
    expect(verifyPayloadSourceBinding({ declared: metadata, observed, trustedRegistry: emptyTrust }))
      .toMatchObject({ status: "UNBOUND", reason: "PROVENANCE_ABSENT" });
    expect(verifyPayloadSourceBinding({
      declared: metadata,
      observed,
      provenanceBytes: Buffer.from(JSON.stringify(provenance)),
      trustedRegistry: emptyTrust
    })).toMatchObject({ status: "UNBOUND", reason: "TRUST_ANCHOR_MISSING" });
  });
});

test("подмена provenance digest, sourceRef и platform/host не даёт CONFIRMED", async () => {
  await fixture(async ({ declared, provenance }) => {
    const metadata = parseDeclaredPayloadMetadata(declared);
    const observed = await captureInstalledPayloadIdentity(metadata);
    const originalBytes = Buffer.from(JSON.stringify(provenance));
    const trust = parseTrustedProvenanceRegistry({
      schemaVersion: 1,
      anchors: [{ id: "origin", reference: "fixture:origin", provenanceSha256: sha256(originalBytes) }]
    });

    const tampered = structuredClone(provenance);
    (tampered.source as Record<string, unknown>).commit = "b".repeat(40);
    expect(verifyPayloadSourceBinding({
      declared: metadata, observed, provenanceBytes: Buffer.from(JSON.stringify(tampered)), trustedRegistry: trust
    })).toMatchObject({ status: "UNBOUND", reason: "PROVENANCE_DIGEST_UNTRUSTED" });

    for (const change of [
      { platform: "macos" },
      { hosts: ["r7-spreadsheets"] }
    ]) {
      const changed = { ...provenance, ...change };
      const bytes = Buffer.from(JSON.stringify(changed));
      const changedTrust = parseTrustedProvenanceRegistry({
        schemaVersion: 1,
        anchors: [{ id: "changed", reference: "fixture:changed", provenanceSha256: sha256(bytes) }]
      });
      expect(verifyPayloadSourceBinding({
        declared: metadata, observed, provenanceBytes: bytes, trustedRegistry: changedTrust
      })).toMatchObject({ status: "UNBOUND", reason: "TARGET_MISMATCH" });
    }
  });
});

test("partial, unknown или mismatched product components не дают CONFIRMED", async () => {
  await fixture(async ({ declared, provenance }) => {
    const metadata = parseDeclaredPayloadMetadata(declared);
    const observed = await captureInstalledPayloadIdentity(metadata);
    const cases = [
      { ...provenance, components: (provenance.components as unknown[]).slice(0, 2), reason: "COMPONENT_SET_MISMATCH" },
      { ...provenance, components: [...provenance.components as unknown[], { id: "vendor-host", kind: "service", sha256: sha256("host") }], reason: "COMPONENT_SET_MISMATCH" },
      { ...provenance, components: (provenance.components as Array<Record<string, unknown>>).map((item, index) => index ? item : { ...item, sha256: sha256("tampered") }), reason: "COMPONENT_DIGEST_MISMATCH" }
    ];
    for (const item of cases) {
      const { reason, ...raw } = item;
      const bytes = Buffer.from(JSON.stringify(raw));
      const trust = parseTrustedProvenanceRegistry({
        schemaVersion: 1,
        anchors: [{ id: reason, reference: `fixture:${reason}`, provenanceSha256: sha256(bytes) }]
      });
      expect(verifyPayloadSourceBinding({ declared: metadata, observed, provenanceBytes: bytes, trustedRegistry: trust }))
        .toMatchObject({ status: "UNBOUND", reason });
    }
  });
});

test("capture отклоняет traversal, secret, symlink/junction и отсутствующий компонент", async () => {
  await fixture(async ({ root, declared }) => {
    const base = structuredClone(declared);
    const outside = path.join(root, "outside.bin");
    await writeFile(outside, "outside");
    const secret = structuredClone(base);
    secret.components = (secret.components as Array<Record<string, unknown>>).map(item =>
      item.kind === "service" ? { ...item, path: path.join(String(base.productRoot), ".env") } : item);
    expect(() => parseDeclaredPayloadMetadata(secret)).toThrow("PAYLOAD_SECRET_PATH");
    for (const unsafe of [
      path.join(String(base.productRoot), "..", "outside.bin"),
      path.join(String(base.productRoot), "missing.bin")
    ]) {
      const candidate = structuredClone(base);
      candidate.components = (candidate.components as Array<Record<string, unknown>>).map(item =>
        item.kind === "service" ? { ...item, path: unsafe } : item);
      await expect(captureInstalledPayloadIdentity(parseDeclaredPayloadMetadata(candidate)))
        .rejects.toThrow(/PAYLOAD_(PATH_OUTSIDE_ROOT|SECRET_PATH|FILE_MISSING)/);
    }

    let linked: string;
    if (process.platform === "win32") {
      const outsideDirectory = path.join(root, "outside-directory");
      await mkdir(outsideDirectory);
      await writeFile(path.join(outsideDirectory, "linked.bin"), "linked");
      const junction = path.join(String(base.productRoot), "junction");
      await symlink(outsideDirectory, junction, "junction");
      linked = path.join(junction, "linked.bin");
    } else {
      linked = path.join(String(base.productRoot), "linked.bin");
      await symlink(outside, linked);
    }
    const candidate = structuredClone(base);
    candidate.components = (candidate.components as Array<Record<string, unknown>>).map(item =>
      item.kind === "service" ? { ...item, path: linked } : item);
    await expect(captureInstalledPayloadIdentity(parseDeclaredPayloadMetadata(candidate)))
      .rejects.toThrow(/PAYLOAD_(SYMLINK|REALPATH_MISMATCH)/);
  });
});

test("изменение component file во время чтения отклоняет весь capture", async () => {
  await fixture(async ({ declared }) => {
    const candidate = structuredClone(declared);
    const file = String((candidate.components as Array<Record<string, unknown>>)[0]!.path);
    await writeFile(file, Buffer.alloc(32 * 1024 * 1024, 1));
    let stopped = false;
    const mutator = (async () => {
      while (!stopped) {
        await appendFile(file, Buffer.alloc(4096, 2));
        await new Promise(resolve => setImmediate(resolve));
      }
    })();
    try {
      await expect(captureInstalledPayloadIdentity(parseDeclaredPayloadMetadata(candidate)))
        .rejects.toThrow("PAYLOAD_FILE_CHANGED");
    } finally {
      stopped = true;
      await mutator;
    }
  });
});

test("invalid schemas, unknown fields, fake commit/reference и vendor component отклоняются", async () => {
  await fixture(async ({ declared, provenance }) => {
    expect(() => parseDeclaredPayloadMetadata({ ...declared, surprise: true })).toThrow("PAYLOAD_DECLARATION_UNKNOWN_FIELD");
    const vendorComponent = structuredClone(declared);
    vendorComponent.components = [{ id: "r7-host", kind: "vendor-host", path: String((declared.components as Array<Record<string, unknown>>)[0]!.path) }];
    expect(() => parseDeclaredPayloadMetadata(vendorComponent)).toThrow("PAYLOAD_COMPONENT_KIND");
    expect(() => parseDeclaredPayloadMetadata({
      ...declared,
      components: (declared.components as Array<Record<string, unknown>>).filter(item => item.kind === "plugin")
    })).toThrow("PAYLOAD_COMPONENT_KINDS_INCOMPLETE");
    expect(() => parsePayloadBuildProvenance({ ...provenance, sourceRef: "invented" })).toThrow("PAYLOAD_PROVENANCE_UNKNOWN_FIELD");
    expect(() => parsePayloadBuildProvenance({
      ...provenance,
      source: { repository: "pugachevigor/slider-charts-core", commit: "not-a-commit" }
    })).toThrow("PAYLOAD_SOURCE_COMMIT");
    expect(() => parseTrustedProvenanceRegistry({
      schemaVersion: 1,
      anchors: [{ id: "fake", reference: "", provenanceSha256: "0".repeat(64) }]
    })).toThrow("PAYLOAD_TRUST_REFERENCE");
  });
});
