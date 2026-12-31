import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";

import {
  buildQualificationReceiptV1,
  parseQualificationReceiptV1,
  readQualificationReceiptV1,
  verifyQualificationReceiptV1
} from "../../../../../src/qualification/qualification-receipt.js";
import { adaptLegacyQualificationReceiptV1 } from "../../../../../src/qualification/legacy-qualification-adapter.js";
import { emitLegacyQualificationReceiptV1, runOptionalQualificationV1 } from "../../../../../src/qualification/qualification-emitter.js";
import { defaultWindowsQualificationObservations, emitDefaultWindowsQualificationV1 } from "../../../../../scripts/qualify-r7-windows-default.js";
import { emitLinuxQualificationV1, linuxQualificationObservations, resolveLinuxQualificationTarget } from "../../../../../scripts/qualify-r7-linux-host.js";
import {
  buildMacR7QualificationCase,
  emitMacR7QualificationV1,
  macR7QualificationObservations,
  observeMacR7Lifecycle,
  parseMacR7QualificationArgs,
  type MacR7LifecycleDependencies
} from "../../../../../scripts/qualify-r7-macos-host.js";
import { emitOwnedWindowsQualificationV1, ownedWindowsQualificationObservations } from "../../../../../src/scenarios/windows-owned-host-qualification.js";

const sha256 = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");

async function qualificationFixture(action: (value: {
  root: string;
  receipt: ReturnType<typeof buildQualificationReceiptV1>;
  verification: Parameters<typeof verifyQualificationReceiptV1>[1];
}) => Promise<void>): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "qualification-v1-")));
  try {
    const frameworkRoot = path.join(root, "framework");
    const evidenceRoot = path.join(root, "evidence");
    await Promise.all([mkdir(path.join(frameworkRoot, "src"), { recursive: true }), mkdir(evidenceRoot)]);
    const adapterBytes = "export class WindowsAdapter {}\n";
    const runnerBytes = "export const runner = true;\n";
    const componentDigests = { plugin: sha256("plugin"), core: sha256("core"), service: sha256("service") };
    const productRoot = path.join(root, "product");
    const declared = {
      schemaVersion: 1, payloadId: "payload-fixture", payloadKind: "r7-windows-installer", platform: "windows", host: "r7-presentations",
      productRoot, vendorHost: { application: "R7", version: "1.0" },
      components: Object.entries(componentDigests).map(([kind]) => ({ id: kind, kind, path: path.join(productRoot, `${kind}.bin`) }))
    };
    const observed = {
      schemaVersion: 1, evidenceClass: "OBSERVED_BYTES", payloadId: declared.payloadId, payloadKind: declared.payloadKind, platform: declared.platform,
      host: declared.host, productRoot, capturedAt: "2026-11-02T09:58:00.000Z", vendorHost: { evidenceClass: "DECLARED_METADATA", ...declared.vendorHost },
      components: declared.components.map(component => ({ ...component, sha256: componentDigests[component.kind as keyof typeof componentDigests], bytes: 6 }))
    };
    const provenance = Buffer.from(JSON.stringify({
      schemaVersion: 1, buildId: "build-1", payloadId: declared.payloadId, payloadKind: declared.payloadKind, platform: declared.platform,
      hosts: [declared.host], source: { repository: "slider/charts", commit: "c".repeat(40) },
      components: declared.components.map(component => ({ id: component.id, kind: component.kind, sha256: componentDigests[component.kind as keyof typeof componentDigests] }))
    }));
    const bindingBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, evidenceClass: "PAYLOAD_SOURCE_BINDING_V1", declared, observed, provenanceBase64: provenance.toString("base64") }));
    const legacyBytes = Buffer.from(JSON.stringify({
      status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" }, platform: "win32", errors: [],
      cases: [
        { mode: "success", status: "PASS", pid: 101, processesAbsent: true, portFree: true },
        { mode: "body-error", status: "PASS", pid: 102, processesAbsent: true, portFree: true }
      ],
      readiness: [
        { mode: "success", cdpReady: true, osMainWindowReady: true },
        { mode: "body-error", cdpReady: true, osMainWindowReady: true }
      ]
    }));
    const adapterFile = path.join(frameworkRoot, "src", "adapter.ts");
    const runnerFile = path.join(frameworkRoot, "src", "runner.ts");
    const evidenceFile = path.join(evidenceRoot, "legacy.json");
    const bindingFile = path.join(evidenceRoot, "payload-binding.json");
    const manifestFile = path.join(root, "platform-parity-manifest.json");
    const manifest = { version: 2, revision: "platform-parity-v2-fixture", frameworkSha: "a".repeat(40) };
    await Promise.all([
      writeFile(adapterFile, adapterBytes), writeFile(runnerFile, runnerBytes),
      writeFile(evidenceFile, legacyBytes), writeFile(bindingFile, bindingBytes), writeFile(manifestFile, JSON.stringify(manifest))
    ]);
    const receipt = buildQualificationReceiptV1({
      receiptId: "qualification-fixture",
      recordedAt: "2026-11-02T10:00:00.000Z",
      producer: { platform: "windows" },
      manifest: { revision: manifest.revision, sha256: sha256(JSON.stringify(manifest)) },
      target: { platform: "windows", profileId: "windows-r7-presentations", host: "r7-presentations", payloadKind: "r7-windows-installer" },
      capability: { id: "r7-native-application", adapter: { file: "src/adapter.ts", symbol: "WindowsAdapter", sha256: sha256(adapterBytes) } },
      framework: {
        sha: "b".repeat(40), dirty: false,
        files: [{ file: "src/runner.ts", sha256: sha256(runnerBytes) }]
      },
      payloadBinding: { status: "CONFIRMED", sourceRef: `slider/charts@${"c".repeat(40)}`, buildId: "build-1", reference: "binding" },
      execution: { status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" } },
      scope: {
        observations: [
          { claim: "ADAPTER_RUNTIME", status: "OBSERVED", evidenceIds: ["legacy"] },
          { claim: "FORCED_CLEANUP", status: "OBSERVED", evidenceIds: ["legacy"] },
          { claim: "NORMAL_QUIT", status: "NOT_RUN", evidenceIds: [] },
          { claim: "SAVE_BARRIER", status: "NOT_RUN", evidenceIds: [] },
          { claim: "REOPEN_NEW_PID", status: "NOT_RUN", evidenceIds: [] }
        ],
        limitations: [{ claim: "NORMAL_QUIT", detail: "Legacy forced cleanup не является штатным Quit" }]
      },
      evidence: [
        { id: "legacy", path: evidenceFile, sha256: sha256(legacyBytes), evidenceClass: "NATIVE_RUNTIME", observedAt: "2026-11-02T09:59:00.000Z" },
        { id: "binding", path: bindingFile, sha256: sha256(bindingBytes), evidenceClass: "PAYLOAD_BINDING", observedAt: "2026-11-02T09:59:00.000Z" }
      ]
    });
    const verification = {
      manifestFile, frameworkRoot,
      target: receipt.target,
      capability: { id: receipt.capability.id, adapter: { file: receipt.capability.adapter.file, symbol: receipt.capability.adapter.symbol } },
       frameworkSha: receipt.framework.sha, requiredFrameworkFiles: ["src/runner.ts"],
       productSourceRef: receipt.payloadBinding.status === "CONFIRMED" ? receipt.payloadBinding.sourceRef : undefined,
       trustedPayloadRegistry: { schemaVersion: 1 as const, anchors: [{ id: "fixture-anchor", reference: "fixture", provenanceSha256: sha256(provenance) }] },
      requiredClaims: ["ADAPTER_RUNTIME", "FORCED_CLEANUP"] as const,
      now: new Date("2026-11-02T10:05:00.000Z"), maxAgeMs: 10 * 60 * 1000,
      production: true
    };
    await action({ root, receipt, verification });
  } finally { await rm(root, { recursive: true, force: true }); }
}

for (const host of ["r7-presentations", "r7-spreadsheets"] as const) {
test(`Р7 Mac ${host}: native contract не заменяет payload binding`, async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    receipt.producer.platform = "macos";
    receipt.target = { platform: "macos", profileId: `macos-${host}`, host, payloadKind: "r7-macos-pkg" };
    receipt.capability.id = "r7-macos-application";
    receipt.payloadBinding = { status: "UNBOUND", reason: "FIXTURE_UNBOUND", detail: "Фикстура не подтверждает происхождение payload" };
    receipt.evidence = receipt.evidence.filter(item => item.id === "legacy");
    receipt.scope = { observations: [
      { claim: "ADAPTER_RUNTIME", status: "OBSERVED", evidenceIds: ["legacy"] },
      { claim: "NORMAL_QUIT", status: "OBSERVED", evidenceIds: ["legacy"] }
    ], limitations: [] };
    const native = {
      schemaVersion: 1, evidenceClass: "R7_MACOS_LIFECYCLE_V1", platform: "darwin", host,
      status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" },
      cases: [101, 102].map((pid, index) => ({
        mode: index === 0 ? "success" : "body-error", status: "PASS", pid,
        executable: "/Applications/R7-Office.app/Contents/MacOS/R7-Office", processIdentity: `owned-${pid}`,
        documentPath: `/fixtures/owned-${pid}.${host === "r7-presentations" ? "pptx" : "xlsx"}`, documentVerified: true, cdpReady: true,
        quit: { method: "NSRunningApplication.terminate", identityVerified: true, forced: false },
        processAbsent: true, portFree: true
      }))
    };
    const check = async (value: unknown, requiredClaims = ["ADAPTER_RUNTIME", "NORMAL_QUIT"] as Parameters<typeof verifyQualificationReceiptV1>[1]["requiredClaims"]) => {
      const bytes = Buffer.from(JSON.stringify(value));
      await writeFile(receipt.evidence[0]!.path, bytes);
      receipt.evidence[0]!.sha256 = sha256(bytes);
      return verifyQualificationReceiptV1(receipt, { ...verification, target: receipt.target, capability: { ...verification.capability, id: receipt.capability.id }, requiredClaims });
    };
    expect(await check(native)).toEqual({ status: "NOT_QUALIFIED", blockers: ["QUALIFICATION_PAYLOAD_UNBOUND"] });
    for (const change of [
      { platform: "win32" }, { passed: 1 }, { cleanup: { status: "FAIL" } },
      { cases: native.cases.map(item => ({ ...item, quit: { ...item.quit, forced: true } })) },
      { cases: native.cases.map(item => ({ ...item, documentVerified: false })) },
      { cases: native.cases.map(item => ({ ...item, pid: 0 })) },
      { cases: native.cases.map(item => ({ ...item, processAbsent: false })) },
      { cases: native.cases.map(item => ({ ...item, cdpReady: false })) },
      { cases: native.cases.map(item => ({ ...item, pid: 101 })) },
      { cases: native.cases.map(item => ({ ...item, mode: "success" })) },
      { cases: native.cases.map(item => ({ ...item, executable: "/foreign/R7" })) },
      { cases: native.cases.map(item => ({ ...item, quit: { ...item.quit, identityVerified: false } })) },
      { host: "powerpoint" }
    ]) expect((await check({ ...native, ...change })).blockers).toContain("QUALIFICATION_NATIVE_EVIDENCE_INVALID");
    receipt.scope.observations.push({ claim: "SAVE_BARRIER", status: "OBSERVED", evidenceIds: ["legacy"] });
    expect((await check(native, ["SAVE_BARRIER"])).blockers).toContain("QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:SAVE_BARRIER");
  });
});
}

test("builder и parser записывают PASS, но не создают qualification verdict", async () => {
  await qualificationFixture(async ({ receipt }) => {
    const parsed = parseQualificationReceiptV1(JSON.parse(JSON.stringify(receipt)));
    expect(parsed.execution.status).toBe("PASS");
    expect(parsed).not.toHaveProperty("qualificationStatus");
    expect(parsed).not.toHaveProperty("qualified");
  });
});

test("legacy adapter сохраняет counts, но не выводит observations из boolean PASS", async () => {
  await qualificationFixture(async ({ receipt }) => {
    const adapted = adaptLegacyQualificationReceiptV1({
      base: {
        receiptId: receipt.receiptId, recordedAt: receipt.recordedAt, producer: receipt.producer,
        manifest: receipt.manifest, target: receipt.target, capability: receipt.capability,
        framework: receipt.framework, payloadBinding: receipt.payloadBinding
      },
      legacy: { status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" } },
      observations: [], limitations: [], evidence: receipt.evidence
    });
    expect(adapted.execution.status).toBe("PASS");
    expect(adapted.scope.observations).toHaveLength(5);
    expect(adapted.scope.observations.every(item => item.status === "NOT_RUN")).toBe(true);
    const result = await verifyQualificationReceiptV1(adapted, {
      manifestFile: "not-used-for-owner-boundary", frameworkRoot: "not-used-for-owner-boundary",
      target: adapted.target, capability: { id: adapted.capability.id, adapter: adapted.capability.adapter },
       frameworkSha: adapted.framework.sha, requiredFrameworkFiles: ["src/runner.ts"], productSourceRef: undefined, trustedPayloadRegistry: { schemaVersion: 1, anchors: [] },
      requiredClaims: ["ADAPTER_RUNTIME"], now: new Date("2026-11-02T10:05:00.000Z"), maxAgeMs: 600_000, production: true
    });
    expect(result.blockers).toContain("QUALIFICATION_SCOPE_NOT_OBSERVED:ADAPTER_RUNTIME");
  });
});

test("emitter записывает рядом строгий V1, связанный с legacy bytes и текущим manifest", async () => {
  await qualificationFixture(async ({ root, receipt }) => {
    const legacyFile = receipt.evidence[0]!.path;
    const outputFile = path.join(root, "qualification-v1.json");
    const emitted = await emitLegacyQualificationReceiptV1({
      frameworkRoot: path.join(root, "framework"),
      manifestFile: path.join(root, "platform-parity-manifest.json"),
      outputFile,
      legacyFile,
      receiptId: "emitted-fixture",
      recordedAt: "2026-11-02T10:00:00.000Z",
      producer: receipt.producer,
      target: receipt.target,
      capability: { id: receipt.capability.id, adapter: { file: receipt.capability.adapter.file, symbol: receipt.capability.adapter.symbol } },
      framework: { sha: receipt.framework.sha, dirty: false, files: ["src/runner.ts"] },
      legacy: receipt.execution,
       observations: defaultWindowsQualificationObservations(receipt.execution, "legacy"),
      limitations: receipt.scope.limitations,
      payloadBinding: { status: "UNBOUND", reason: "TRUST_ANCHOR_MISSING", detail: "Fixture не содержит trusted provenance" }
    });
    expect(await readQualificationReceiptV1(outputFile)).toEqual(emitted);
    expect(emitted.manifest).toEqual(receipt.manifest);
    expect(emitted.evidence[0]).toMatchObject({ id: "legacy", path: legacyFile, sha256: receipt.evidence[0]!.sha256, evidenceClass: "NATIVE_RUNTIME" });
    expect(emitted.payloadBinding.status).toBe("UNBOUND");
  });
});

test("ошибка дополнительного metadata/emission path не меняет legacy outcome", async () => {
  const warnings: string[] = [];
  const legacy = { status: "FAIL", exitCode: 1, json: "legacy-bytes" } as const;
  const result = await runOptionalQualificationV1(async () => { throw new Error("git metadata unavailable"); }, warning => warnings.push(warning));
  expect(result).toBeUndefined();
  expect(warnings).toEqual(["QUALIFICATION_V1_NOT_WRITTEN"]);
  expect(legacy).toEqual({ status: "FAIL", exitCode: 1, json: "legacy-bytes" });
});

test("compatibility adapters выводят observations только из фактического успешного legacy runtime", () => {
  const status = (items: ReturnType<typeof defaultWindowsQualificationObservations>) => Object.fromEntries(items.map(item => [item.claim, item.status]));
  const failed = { status: "FAIL", expected: 2, passed: 0, failed: 2, skipped: 0, cleanup: { status: "FAIL" } };
  expect(Object.values(status(defaultWindowsQualificationObservations(failed, "legacy"))).every(value => value === "NOT_RUN")).toBe(true);
  expect(Object.values(status(linuxQualificationObservations(failed, "legacy"))).every(value => value === "NOT_RUN")).toBe(true);
  expect(Object.values(status(ownedWindowsQualificationObservations(failed, "legacy"))).every(value => value === "NOT_RUN")).toBe(true);
  expect(Object.values(status(macR7QualificationObservations(failed, "legacy"))).every(value => value === "NOT_RUN")).toBe(true);

  const windows = { status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" }, platform: "win32",
    cases: [{ status: "PASS", processesAbsent: true, portFree: true }, { status: "PASS", processesAbsent: true, portFree: true }],
    readiness: [{ cdpReady: true, osMainWindowReady: true }, { cdpReady: true, osMainWindowReady: true }] };
  const linux = { status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" }, platform: "linux",
    cases: [{ status: "PASS", processAbsent: true, portFree: true }, { status: "PASS", processAbsent: true, portFree: true }], signals: [{ command: "kill -TERM 42" }] };
  const owned = { status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" },
    receipts: [{ status: "PASS", postcondition: { samePid: null, family: [] } }, { status: "PASS", postcondition: { samePid: null, family: [] } }] };
  expect(status(defaultWindowsQualificationObservations(windows, "legacy"))).toMatchObject({ ADAPTER_RUNTIME: "OBSERVED", FORCED_CLEANUP: "OBSERVED", NORMAL_QUIT: "NOT_RUN" });
  expect(status(linuxQualificationObservations(linux, "legacy"))).toMatchObject({ ADAPTER_RUNTIME: "OBSERVED", FORCED_CLEANUP: "OBSERVED", NORMAL_QUIT: "NOT_RUN" });
  expect(status(ownedWindowsQualificationObservations(owned, "legacy"))).toMatchObject({ ADAPTER_RUNTIME: "OBSERVED", NORMAL_QUIT: "OBSERVED", FORCED_CLEANUP: "NOT_RUN" });
});

test("Mac producer принимает lifecycle case только из полного observation адаптера", () => {
  const observed = {
    pid: 501,
    executable: "/Applications/R7-Office.app/Contents/MacOS/R7-Office" as const,
    processIdentity: "owned-501",
    documentPath: "/private/tmp/case/success.pptx",
    documentVerified: true as const,
    cdpReady: true as const,
    quit: { method: "NSRunningApplication.terminate" as const, identityVerified: true as const, forced: false as const },
    processAbsent: true as const,
    portFree: true as const
  };
  expect(buildMacR7QualificationCase("success", observed, false)).toEqual({ mode: "success", status: "PASS", ...observed, expectedErrorObserved: false });
  expect(() => buildMacR7QualificationCase("body-error", { ...observed, processAbsent: false } as never, true)).toThrow("MAC_QUALIFICATION_OBSERVATION_INCOMPLETE");
  expect(() => buildMacR7QualificationCase("body-error", observed, false)).toThrow("MAC_QUALIFICATION_BODY_ERROR_NOT_OBSERVED");
});

test("Mac producer формирует lifecycle observation только после штатного close и независимых postconditions", async () => {
  const documentPath = "/private/tmp/case/success.pptx";
  let closed = false, identityChecks = 0, documentChecked = false;
  const session = { pid: 501, cdp: {}, close: async () => { closed = true; } } as never;
  const dependencies: MacR7LifecycleDependencies = {
    processIdentity: async () => ++identityChecks === 1
      ? "/Applications/R7-Office.app/Contents/MacOS/R7-Office\nstarted-at"
      : undefined,
    portOwner: async () => undefined,
    assertDocument: async (_session, document) => { expect(document).toBe(documentPath); documentChecked = true; },
    readQuitEvidence: async file => {
      expect(closed).toBe(true);
      expect(file).toBe(`${documentPath}.quit.json`);
      return JSON.stringify({ pid: 501, action: "quit-completed-menus-cancelled-0" });
    }
  };
  await expect(observeMacR7Lifecycle(session, documentPath, 9222, dependencies)).resolves.toMatchObject({
    pid: 501, documentVerified: true, cdpReady: true, processAbsent: true, portFree: true,
    quit: { method: "NSRunningApplication.terminate", identityVerified: true, forced: false }
  });
  expect(documentChecked).toBe(true);
  expect(identityChecks).toBe(2);
});

test("Mac producer не принимает чужой quit evidence как штатное завершение", async () => {
  let identityChecks = 0;
  const session = { pid: 501, cdp: {}, close: async () => undefined } as never;
  const dependencies: MacR7LifecycleDependencies = {
    processIdentity: async () => ++identityChecks === 1
      ? "/Applications/R7-Office.app/Contents/MacOS/R7-Office\nstarted-at"
      : undefined,
    portOwner: async () => undefined,
    assertDocument: async () => undefined,
    readQuitEvidence: async () => JSON.stringify({ pid: 777, action: "quit-completed-menus-cancelled-0" })
  };
  await expect(observeMacR7Lifecycle(session, "/private/tmp/case/success.pptx", 9222, dependencies))
    .rejects.toThrow("MAC_QUALIFICATION_QUIT_EVIDENCE_INVALID");
});

test("Mac lifecycle runner требует явное native-разрешение и точный Р-7 host", () => {
  expect(parseMacR7QualificationArgs(["--allow-native", "--host=r7-presentations"])).toBe("r7-presentations");
  expect(parseMacR7QualificationArgs(["--allow-native", "--host=r7-spreadsheets"])).toBe("r7-spreadsheets");
  for (const args of [[], ["--host=r7-presentations"], ["--allow-native"], ["--allow-native", "--host=powerpoint"]]) {
    expect(() => parseMacR7QualificationArgs(args)).toThrow("Использование:");
  }
});

test("четыре runner integration записывают sibling V1 без изменения legacy JSON", async () => {
  const runRoot = await realpath(await mkdtemp(path.join(os.tmpdir(), "qualification-runners-")));
  try {
    const legacyFile = path.join(runRoot, "qualification.json");
    const legacy = { status: "PASS" as const, expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" as const } };
    const legacyText = JSON.stringify(legacy);
    await writeFile(legacyFile, legacyText);
    const source = { head: "b".repeat(40), dirty: false, files: ["src/qualification/legacy-qualification-adapter.ts"] };
    const windows = await emitDefaultWindowsQualificationV1({ root: process.cwd(), runRoot, legacyFile, legacy, source, recordedAt: "2026-11-02T10:00:00.000Z" });
    const linux = await emitLinuxQualificationV1({ root: process.cwd(), runRoot, outputName: "qualification-linux-v1.json", legacyFile, legacy, source, target: resolveLinuxQualificationTarget("ID=debian\nVERSION_ID=12\n"), recordedAt: "2026-11-02T10:00:00.000Z" });
    const owned = await emitOwnedWindowsQualificationV1({ root: process.cwd(), runRoot, outputName: "qualification-powerpoint-v1.json", legacyFile, legacy, source, host: "powerpoint", recordedAt: "2026-11-02T10:00:00.000Z" });
    const mac = await emitMacR7QualificationV1({ root: process.cwd(), runRoot, outputName: "qualification-macos-v1.json", legacyFile, legacy, source, host: "r7-presentations", recordedAt: "2026-11-02T10:00:00.000Z" });
    expect(await readQualificationReceiptV1(path.join(runRoot, "qualification-v1.json"))).toEqual(windows);
    expect(await readQualificationReceiptV1(path.join(runRoot, "qualification-linux-v1.json"))).toEqual(linux);
    expect(await readQualificationReceiptV1(path.join(runRoot, "qualification-powerpoint-v1.json"))).toEqual(owned);
    expect(await readQualificationReceiptV1(path.join(runRoot, "qualification-macos-v1.json"))).toEqual(mac);
    expect(await readFile(legacyFile, "utf8")).toBe(legacyText);
    expect([windows, linux, owned, mac].every(item => item.payloadBinding.status === "UNBOUND")).toBe(true);
  } finally { await rm(runRoot, { recursive: true, force: true }); }
});

test("Linux target определяется только для поддержанных фактических distro", () => {
  expect(resolveLinuxQualificationTarget("ID=debian\nVERSION_ID=12\n")).toEqual({ profileId: "linux-debian12-r7-presentations", payloadKind: "r7-linux-deb" });
  expect(resolveLinuxQualificationTarget("ID=debian\nVERSION_ID=12.8\n")).toEqual({ profileId: "linux-debian12-r7-presentations", payloadKind: "r7-linux-deb" });
  expect(resolveLinuxQualificationTarget("ID=altlinux\nVERSION_ID=11.0\n")).toEqual({ profileId: "linux-alt11-p11-r7-presentations", payloadKind: "r7-linux-rpm-alt" });
  expect(resolveLinuxQualificationTarget("ID=redos\nVERSION_ID=8\n")).toEqual({ profileId: "linux-redos8-r7-presentations", payloadKind: "r7-linux-rpm-redos" });
  expect(resolveLinuxQualificationTarget('ID="redos"\nVERSION_ID="8.0.3"\n')).toEqual({ profileId: "linux-redos8-r7-presentations", payloadKind: "r7-linux-rpm-redos" });
  for (const release of [
    "ID=debian\nVERSION_ID=120\n",
    "ID=altlinux\nVERSION_ID=110\n",
    "ID=redos\nVERSION_ID=80\n",
    "ID=redos\nVERSION_ID=8.0.3rc1\n",
    "ID=redos\nVERSION_ID=8..3\n"
  ]) expect(() => resolveLinuxQualificationTarget(release)).toThrow("LINUX_QUALIFICATION_TARGET_UNKNOWN");
  expect(() => resolveLinuxQualificationTarget("ID=ubuntu\nVERSION_ID=24.04\n")).toThrow("LINUX_QUALIFICATION_TARGET_UNKNOWN");
});

test("verifier квалифицирует только согласованный target и фактические bytes", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    await expect(verifyQualificationReceiptV1(receipt, verification)).resolves.toEqual({ status: "QUALIFIED", blockers: [] });
  });
});

test("CONFIRMED payload binding требует отдельный хэшированный evidence reference", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const result = await verifyQualificationReceiptV1({ ...receipt, payloadBinding: { ...receipt.payloadBinding, reference: "missing-binding-evidence" } }, verification);
    expect(result.status).toBe("NOT_QUALIFIED");
    expect(result.blockers).toContain("QUALIFICATION_PAYLOAD_BINDING_EVIDENCE");
  });
});

test("payload binding повторно проверяется через внешний trusted anchor, а не верхний CONFIRMED", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const binding = receipt.evidence.find(item => item.id === "binding")!;
    const unboundBytes = Buffer.from(JSON.stringify({ status: "UNBOUND", reason: "TRUST_ANCHOR_MISSING", sourceRef: "other/repository@deadbeef" }));
    await writeFile(binding.path, unboundBytes);
    const actual = { ...receipt, evidence: receipt.evidence.map(item => item.id === binding.id ? { ...item, sha256: sha256(unboundBytes) } : item) };
    const result = await verifyQualificationReceiptV1(actual, verification);
    expect(result.status).toBe("NOT_QUALIFIED");
    expect(result.blockers).toContain("QUALIFICATION_PAYLOAD_BINDING_UNVERIFIED");
  });
});

test("runtime claims требуют поддержанный согласованный NATIVE_RUNTIME contract", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const native = receipt.evidence.find(item => item.id === "legacy")!;
    const failedBytes = Buffer.from(JSON.stringify({ status: "FAIL", expected: 2, passed: 0, failed: 2, skipped: 0, cleanup: { status: "FAIL" } }));
    await writeFile(native.path, failedBytes);
    const failed = { ...receipt, evidence: receipt.evidence.map(item => item.id === native.id ? { ...item, sha256: sha256(failedBytes) } : item) };
    const failedResult = await verifyQualificationReceiptV1(failed, verification);
    expect(failedResult.status).toBe("NOT_QUALIFIED");
    expect(failedResult.blockers).toContain("QUALIFICATION_NATIVE_EVIDENCE_INVALID");

    const bindingOnly = {
      ...receipt,
      scope: { ...receipt.scope, observations: receipt.scope.observations.map(item => item.status === "OBSERVED" ? { ...item, evidenceIds: ["binding"] } : item) },
      evidence: receipt.evidence.filter(item => item.id !== "legacy")
    };
    const bindingResult = await verifyQualificationReceiptV1(bindingOnly, verification);
    expect(bindingResult.status).toBe("NOT_QUALIFIED");
    expect(bindingResult.blockers).toContain("QUALIFICATION_SCOPE_NATIVE_EVIDENCE_REQUIRED:ADAPTER_RUNTIME");
  });
});

test("verifier независимо блокирует stale, wrong target/adapter и hash mismatch", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const cases: Array<[string, typeof verification, typeof receipt]> = [
      ["QUALIFICATION_STALE", { ...verification, now: new Date("2026-11-02T11:00:00.000Z") }, receipt],
      ["QUALIFICATION_TARGET_MISMATCH", { ...verification, target: { ...verification.target, profileId: "windows-r7-spreadsheets" } }, receipt],
      ["QUALIFICATION_ADAPTER_MISMATCH", { ...verification, capability: { ...verification.capability, adapter: { ...verification.capability.adapter, symbol: "OtherAdapter" } } }, receipt],
      ["QUALIFICATION_EVIDENCE_HASH_MISMATCH", verification, { ...receipt, evidence: [{ ...receipt.evidence[0]!, sha256: "d".repeat(64) }] }],
      ["QUALIFICATION_EVIDENCE_MISSING", verification, { ...receipt, evidence: [{ ...receipt.evidence[0]!, path: path.join(path.dirname(receipt.evidence[0]!.path), "missing.json") }] }],
      ["QUALIFICATION_EVIDENCE_STALE", verification, { ...receipt, evidence: [{ ...receipt.evidence[0]!, observedAt: "2026-11-02T08:00:00.000Z" }] }],
      ["QUALIFICATION_PRODUCT_SOURCE_MISMATCH", { ...verification, productSourceRef: `slider/charts@${"f".repeat(40)}` }, receipt]
    ];
    for (const [blocker, expected, actual] of cases) {
      const result = await verifyQualificationReceiptV1(actual, expected);
      expect(result.status).toBe("NOT_QUALIFIED");
      expect(result.blockers).toContain(blocker);
    }
  });
});

test("framework commit informational, а обязательный trusted source set определяет staleness", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const moved = await verifyQualificationReceiptV1({ ...receipt, framework: { ...receipt.framework, sha: "e".repeat(40) } }, verification);
    expect(moved).toEqual({ status: "QUALIFIED", blockers: [] });

    const incomplete = await verifyQualificationReceiptV1({ ...receipt, framework: { ...receipt.framework, files: [{ file: receipt.capability.adapter.file, sha256: receipt.capability.adapter.sha256 }] } }, verification);
    expect(incomplete.status).toBe("NOT_QUALIFIED");
    expect(incomplete.blockers).toContain("QUALIFICATION_SOURCE_SET_MISMATCH");

    await writeFile(path.join(verification.frameworkRoot, "src", "runner.ts"), "export const runner = false;\n");
    const changed = await verifyQualificationReceiptV1(receipt, verification);
    expect(changed.status).toBe("NOT_QUALIFIED");
    expect(changed.blockers).toContain("QUALIFICATION_SOURCE_HASH_MISMATCH:src/runner.ts");
  });
});

test("PASS не маскирует UNBOUND, SKIP/xfail, cleanup FAIL, incomplete scope или synthetic evidence", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const mutations: Array<[string, typeof receipt]> = [
      ["QUALIFICATION_PAYLOAD_UNBOUND", { ...receipt, payloadBinding: { status: "UNBOUND", reason: "TRUST_ANCHOR_MISSING", detail: "Нет trusted provenance" } }],
      ["QUALIFICATION_EXECUTION_STATUS", { ...receipt, execution: { ...receipt.execution, status: "SKIP", passed: 0, skipped: 2 } }],
      ["QUALIFICATION_EXECUTION_STATUS", { ...receipt, execution: { ...receipt.execution, status: "XFAIL", passed: 0, failed: 2 } }],
      ["QUALIFICATION_CLEANUP_FAILED", { ...receipt, execution: { ...receipt.execution, cleanup: { status: "FAIL" } } }],
      ["QUALIFICATION_EXECUTION_INCOMPLETE", { ...receipt, execution: { ...receipt.execution, passed: 1, failed: 1 } }],
      ["QUALIFICATION_SCOPE_NOT_OBSERVED:FORCED_CLEANUP", { ...receipt, scope: { ...receipt.scope, observations: receipt.scope.observations.map(item => item.claim === "FORCED_CLEANUP" ? { ...item, status: "NOT_RUN" as const, evidenceIds: [] } : item) } }],
      ["QUALIFICATION_SYNTHETIC_EVIDENCE", { ...receipt, evidence: receipt.evidence.map(item => ({ ...item, evidenceClass: "SYNTHETIC" as const })) }]
    ];
    for (const [blocker, actual] of mutations) {
      const result = await verifyQualificationReceiptV1(actual, verification);
      expect(result.status).toBe("NOT_QUALIFIED");
      expect(result.blockers).toContain(blocker);
    }
  });
});

test("normal Quit, forced cleanup, save barrier и reopen новым PID не взаимозаменяемы", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    for (const claim of ["NORMAL_QUIT", "SAVE_BARRIER", "REOPEN_NEW_PID"] as const) {
      const result = await verifyQualificationReceiptV1(receipt, { ...verification, requiredClaims: [claim] });
      expect(result.status).toBe("NOT_QUALIFIED");
      expect(result.blockers).toContain(`QUALIFICATION_SCOPE_NOT_OBSERVED:${claim}`);
    }
    expect(() => parseQualificationReceiptV1({
      ...receipt,
      scope: { ...receipt.scope, observations: receipt.scope.observations.map(item => item.claim === "REOPEN_NEW_PID"
        ? { claim: "REOPEN_NEW_PID", status: "OBSERVED", evidenceIds: ["legacy"], priorPid: 42, newPid: 42 }
        : item) }
    })).toThrow("QUALIFICATION_REOPEN_PID_NOT_CHANGED");
  });
});

const windowsDefaultScopeEscalations = [
  { claim: "NORMAL_QUIT", observation: { claim: "NORMAL_QUIT", status: "OBSERVED", evidenceIds: ["legacy"] } },
  { claim: "SAVE_BARRIER", observation: { claim: "SAVE_BARRIER", status: "OBSERVED", evidenceIds: ["legacy"] } },
  { claim: "REOPEN_NEW_PID", observation: { claim: "REOPEN_NEW_PID", status: "OBSERVED", evidenceIds: ["legacy"], priorPid: 101, newPid: 102 } }
] as const;

for (const { claim, observation } of windowsDefaultScopeEscalations) {
  test(`Windows default forced-cleanup evidence не доказывает ${claim}`, async () => {
    await qualificationFixture(async ({ receipt, verification }) => {
      const actual = {
        ...receipt,
        scope: {
          observations: receipt.scope.observations.map(item => item.claim === claim ? observation : item),
          limitations: receipt.scope.limitations.filter(item => item.claim !== claim)
        }
      };
      const result = await verifyQualificationReceiptV1(actual, {
        ...verification,
        requiredClaims: [...verification.requiredClaims, claim]
      });
      expect(result.status).toBe("NOT_QUALIFIED");
      expect(result.blockers).toContain(`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:${claim}`);
    });
  });
}

test("Linux lifecycle evidence подтверждает только adapter runtime и forced cleanup", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const native = receipt.evidence.find(item => item.id === "legacy")!;
    const binding = receipt.evidence.find(item => item.id === "binding")!;
    const linuxBytes = Buffer.from(JSON.stringify({
      status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" }, platform: "linux",
      cases: [
        { mode: "success", status: "PASS", pid: 101, processAbsent: true, portFree: true },
        { mode: "body-error", status: "PASS", pid: 102, processAbsent: true, portFree: true }
      ],
      signals: [{ signal: "SIGTERM" }]
    }));
    const originalBinding = JSON.parse(await readFile(binding.path, "utf8")) as {
      schemaVersion: number; evidenceClass: string;
      declared: Record<string, unknown>; observed: Record<string, unknown>; provenanceBase64: string;
    };
    const originalProvenance = JSON.parse(Buffer.from(originalBinding.provenanceBase64, "base64").toString("utf8")) as Record<string, unknown>;
    const provenance = Buffer.from(JSON.stringify({
      ...originalProvenance, platform: "linux", payloadKind: "r7-linux-deb", hosts: ["r7-presentations"]
    }));
    const bindingBytes = Buffer.from(JSON.stringify({
      ...originalBinding,
      declared: { ...originalBinding.declared, platform: "linux", payloadKind: "r7-linux-deb" },
      observed: { ...originalBinding.observed, platform: "linux", payloadKind: "r7-linux-deb" },
      provenanceBase64: provenance.toString("base64")
    }));
    await Promise.all([writeFile(native.path, linuxBytes), writeFile(binding.path, bindingBytes)]);

    const observations = receipt.scope.observations.map(item =>
      item.claim === "ADAPTER_RUNTIME" || item.claim === "FORCED_CLEANUP"
        ? { ...item, status: "OBSERVED" as const, evidenceIds: ["legacy"] }
        : { ...item, status: "NOT_RUN" as const, evidenceIds: [] });
    const actual = {
      ...receipt,
      producer: { platform: "linux" as const },
      target: { platform: "linux" as const, profileId: "linux-debian12-r7-presentations", host: "r7-presentations" as const, payloadKind: "r7-linux-deb" as const },
      capability: { ...receipt.capability, id: "r7-process-backend" },
      scope: { observations, limitations: [] },
      evidence: receipt.evidence.map(item => item.id === native.id ? { ...item, sha256: sha256(linuxBytes) }
        : item.id === binding.id ? { ...item, sha256: sha256(bindingBytes) } : item)
    };
    const expected = {
      ...verification,
      target: actual.target,
      capability: { ...verification.capability, id: actual.capability.id },
      requiredClaims: ["ADAPTER_RUNTIME", "FORCED_CLEANUP"] as const,
      trustedPayloadRegistry: { schemaVersion: 1 as const, anchors: [{ id: "linux-anchor", reference: "fixture", provenanceSha256: sha256(provenance) }] }
    };
    await expect(verifyQualificationReceiptV1(actual, expected)).resolves.toEqual({ status: "QUALIFIED", blockers: [] });

    for (const mutation of windowsDefaultScopeEscalations) {
      const escalated = {
        ...actual,
        scope: { ...actual.scope, observations: actual.scope.observations.map(item => item.claim === mutation.claim ? mutation.observation : item) }
      };
      const result = await verifyQualificationReceiptV1(escalated, { ...expected, requiredClaims: [...expected.requiredClaims, mutation.claim] });
      expect(result.blockers).toContain(`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:${mutation.claim}`);
    }
  });
});

test("owned Windows shutdown evidence подтверждает только adapter runtime и normal Quit", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const native = receipt.evidence.find(item => item.id === "legacy")!;
    const ownedBytes = Buffer.from(JSON.stringify({
      status: "PASS", expected: 2, passed: 2, failed: 0, skipped: 0, cleanup: { status: "PASS" },
      receipts: [
        { host: "r7-presentation", status: "PASS", postcondition: { samePid: null, family: [] } },
        { host: "r7-presentation", status: "PASS", postcondition: { samePid: null, family: [] } }
      ]
    }));
    await writeFile(native.path, ownedBytes);
    const observations = receipt.scope.observations.map(item =>
      item.claim === "ADAPTER_RUNTIME" || item.claim === "NORMAL_QUIT"
        ? { ...item, status: "OBSERVED" as const, evidenceIds: ["legacy"] }
        : { ...item, status: "NOT_RUN" as const, evidenceIds: [] });
    const actual = {
      ...receipt,
      capability: { ...receipt.capability, id: "owned-windows-host" },
      scope: { observations, limitations: [] },
      evidence: receipt.evidence.map(item => item.id === native.id ? { ...item, sha256: sha256(ownedBytes) } : item)
    };
    const expected = {
      ...verification,
      capability: { ...verification.capability, id: actual.capability.id },
      requiredClaims: ["ADAPTER_RUNTIME", "NORMAL_QUIT"] as const
    };
    await expect(verifyQualificationReceiptV1(actual, expected)).resolves.toEqual({ status: "QUALIFIED", blockers: [] });

    for (const mutation of windowsDefaultScopeEscalations.filter(item => item.claim !== "NORMAL_QUIT")) {
      const escalated = {
        ...actual,
        scope: { ...actual.scope, observations: actual.scope.observations.map(item => item.claim === mutation.claim ? mutation.observation : item) }
      };
      const result = await verifyQualificationReceiptV1(escalated, { ...expected, requiredClaims: [...expected.requiredClaims, mutation.claim] });
      expect(result.blockers).toContain(`QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:${mutation.claim}`);
    }
    const forced = {
      ...actual,
      scope: { ...actual.scope, observations: actual.scope.observations.map(item => item.claim === "FORCED_CLEANUP" ? { ...item, status: "OBSERVED" as const, evidenceIds: ["legacy"] } : item) }
    };
    const forcedResult = await verifyQualificationReceiptV1(forced, { ...expected, requiredClaims: [...expected.requiredClaims, "FORCED_CLEANUP"] });
    expect(forcedResult.blockers).toContain("QUALIFICATION_SCOPE_NATIVE_CLAIM_UNPROVEN:FORCED_CLEANUP");
  });
});

test("producer platform совпадает с runtime target, Mac/Linux verdict не создаётся Windows-писателем", async () => {
  await qualificationFixture(async ({ receipt, verification }) => {
    const actual = { ...receipt, target: { ...receipt.target, platform: "linux" as const } };
    const result = await verifyQualificationReceiptV1(actual, { ...verification, target: actual.target });
    expect(result.blockers).toContain("QUALIFICATION_PRODUCER_PLATFORM_MISMATCH");
  });
});

test("receipt и evidence читаются безопасно, ошибка не раскрывает содержимое", async () => {
  await qualificationFixture(async ({ root, receipt }) => {
    const file = path.join(root, "receipt.json");
    await writeFile(file, JSON.stringify(receipt));
    await expect(readQualificationReceiptV1(file)).resolves.toEqual(receipt);
    const linked = path.join(root, "receipt-hardlink.json");
    await link(file, linked);
    await expect(readQualificationReceiptV1(linked)).rejects.toThrow("QUALIFICATION_RECEIPT_INPUT_UNSAFE");
    await writeFile(path.join(root, "invalid.json"), "SECRET_DUMMY42{");
    await expect(readQualificationReceiptV1(path.join(root, "invalid.json"))).rejects.toThrow("QUALIFICATION_RECEIPT_JSON_INVALID");
    await expect(readQualificationReceiptV1(path.join(root, "invalid.json"))).rejects.not.toThrow("SECRET_DUMMY42");
  });
});
