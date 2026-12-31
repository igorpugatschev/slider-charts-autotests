import { createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { verifyMacPayload } from "../../../../../src/r7/macos/payload-identity.js";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
async function fixture(action: (value: {
  reference: string; root: string; service: string;
  data: { schemaVersion: number; sourceTask?: number; r7PackageSha256: string;
    plugin: { version: string; guid: string; files: { path: string; sha256: string }[] };
    services: { kind: string; sha256: string; packageSha256: string; packageVersion: string }[] };
}) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), "mac-payload-test-"));
  try {
    await mkdir(path.join(root, "plugin"));
    await writeFile(path.join(root, "plugin", "index.js"), "expected");
    const service = path.join(root, "service"); await writeFile(service, "service-ms");
    const reference = path.join(root, "reference.json");
    const data = { schemaVersion: 1, sourceTask: 28554, r7PackageSha256: hash("r7-package"),
      plugin: { version: "11.0.1", guid: "fixture", files: [{ path: "index.js", sha256: hash("expected") }] },
      services: [{ kind: "r7", sha256: hash("service-r7"), packageSha256: hash("r7-package"), packageVersion: "11.0.1" },
        { kind: "ms", sha256: hash("service-ms"), packageSha256: hash("ms-package"), packageVersion: "10.1.0" }] };
    await writeFile(reference, JSON.stringify(data));
    await action({ reference, root, service, data });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test("Mac payload подтверждает plugin и shared service из MS-пакета отдельно", async () => {
  await fixture(async ({ reference, root, service }) => {
    const report = await verifyMacPayload(reference, { pluginRoot: path.join(root, "plugin"), serviceExecutable: service });
    expect(report.plugin).toMatchObject({ matches: true, expected: 1, matched: 1 });
    expect(report.service).toMatchObject({ matchesKnownPackage: true, source: { kind: "ms" } });
  });
});

test("Mac payload принимает reference без метки задачи или с другой меткой", async () => {
  await fixture(async ({ reference, root, service, data }) => {
    for (const sourceTask of [undefined, 29182]) {
      const variant = { ...data, sourceTask };
      if (sourceTask === undefined) delete (variant as { sourceTask?: number }).sourceTask;
      await writeFile(reference, JSON.stringify(variant));
      const report = await verifyMacPayload(reference, { pluginRoot: path.join(root, "plugin"), serviceExecutable: service });
      expect(report.plugin.matches).toBe(true);
      expect(report.sourceTask).toBe(sourceTask ?? null);
    }
  });
});

test("Mac payload отклоняет заданную невалидную метку задачи", async () => {
  await fixture(async ({ reference, root, service, data }) => {
    for (const sourceTask of [0, -1, 1.5]) {
      await writeFile(reference, JSON.stringify({ ...data, sourceTask }));
      await expect(verifyMacPayload(reference, { pluginRoot: path.join(root, "plugin"), serviceExecutable: service }))
        .rejects.toThrow("MAC_PAYLOAD_REFERENCE_INVALID");
    }
  });
});

test("Mac payload обнаруживает изменение и отсутствие файлов", async () => {
  await fixture(async ({ reference, root, service, data }) => {
    await writeFile(path.join(root, "plugin", "index.js"), "tampered");
    data.plugin.files.push({ path: "missing.js", sha256: hash("missing") });
    await writeFile(reference, JSON.stringify(data));
    const report = await verifyMacPayload(reference, { pluginRoot: path.join(root, "plugin"), serviceExecutable: service });
    expect(report.plugin).toMatchObject({ matches: false, matched: 0, different: ["index.js"], missing: ["missing.js"] });
  });
});

test("Mac payload не принимает неизвестный shared service", async () => {
  await fixture(async ({ reference, root, service }) => {
    await writeFile(service, "unknown-service");
    const report = await verifyMacPayload(reference, { pluginRoot: path.join(root, "plugin"), serviceExecutable: service });
    expect(report.service).toMatchObject({ matchesKnownPackage: false, source: null });
  });
});

test("Mac payload отклоняет пустой reference", async () => {
  await fixture(async ({ reference, root, service, data }) => {
    data.plugin.files = []; await writeFile(reference, JSON.stringify(data));
    await expect(verifyMacPayload(reference, { pluginRoot: root, serviceExecutable: service })).rejects.toThrow("REFERENCE_INVALID");
  });
});

test("Mac payload отклоняет traversal, absolute path, secrets и duplicates до чтения", async () => {
  await fixture(async ({ reference, root, service, data }) => {
    for (const name of ["../outside", "/tmp/outside", "a/../../outside", "a\\outside", ".env", "cert/private.key", "auth.json"]) {
      data.plugin.files = [{ path: name, sha256: hash("fixture") }];
      await writeFile(reference, JSON.stringify(data));
      await expect(verifyMacPayload(reference, { pluginRoot: root, serviceExecutable: service })).rejects.toThrow("ASSET_INVALID");
    }
    data.plugin.files = Array.from({ length: 2 }, () => ({ path: "index.js", sha256: hash("expected") }));
    await writeFile(reference, JSON.stringify(data));
    await expect(verifyMacPayload(reference, { pluginRoot: root, serviceExecutable: service })).rejects.toThrow("ASSET_INVALID");
  });
});

test("Mac payload отклоняет symlink вне plugin root", async () => {
  await fixture(async ({ reference, root, service, data }) => {
    await mkdir(path.join(root, "outside"));
    await symlink(path.join(root, "outside"), path.join(root, "plugin", "linked"), "junction");
    await writeFile(path.join(root, "outside", "index.js"), "expected");
    data.plugin.files = [{ path: "linked/index.js", sha256: hash("expected") }];
    await writeFile(reference, JSON.stringify(data));
    await expect(verifyMacPayload(reference, { pluginRoot: path.join(root, "plugin"), serviceExecutable: service })).rejects.toThrow("SYMLINK_ESCAPE");
  });
});
