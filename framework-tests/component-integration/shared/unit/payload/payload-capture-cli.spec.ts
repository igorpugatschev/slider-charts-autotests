import { link, mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { runSubprocess } from "../../../../../src/config/async-subprocess.js";

async function validDeclaration(root: string): Promise<Record<string, unknown>> {
  const productRoot = path.join(root, "product");
  await mkdir(productRoot, { recursive: true });
  const components = [
    { id: "slider-plugin", kind: "plugin", path: path.join(productRoot, "plugin.js"), bytes: "fixture-plugin" },
    { id: "slider-core", kind: "core", path: path.join(productRoot, "core.js"), bytes: "fixture-core" },
    { id: "slider-service", kind: "service", path: path.join(productRoot, "service.bin"), bytes: "fixture-service" }
  ];
  await Promise.all(components.map(component => writeFile(component.path, component.bytes)));
  return {
    schemaVersion: 1,
    payloadId: "fixture-cli",
    payloadKind: "r7-windows-installer",
    platform: "windows",
    host: "r7-presentations",
    productRoot,
    vendorHost: { application: "Р-7", version: "declared" },
    components: components.map(component => ({ id: component.id, kind: component.kind, path: component.path }))
  };
}

async function invokeCli(argumentsList: string[]) {
  return runSubprocess(process.execPath, [
    "node_modules/tsx/dist/cli.mjs",
    "scripts/capture-payload-identity.ts",
    ...argumentsList
  ], cliOptions);
}

// У дочернего CLI должен быть чистый stderr даже при конфликте флагов цвета раннера.
const cliOptions = { timeoutMs: 30_000, maxOutputBytes: 256 * 1024, env: { ...process.env, FORCE_COLOR: undefined } };

test("async CLI читает только явные fixture-компоненты и без trust anchor остаётся UNBOUND", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-cli-")));
  try {
    const productRoot = path.join(root, "product");
    await mkdir(productRoot);
    const components = [
      { id: "slider-plugin", kind: "plugin", path: path.join(productRoot, "plugin.js"), bytes: "fixture-plugin" },
      { id: "slider-core", kind: "core", path: path.join(productRoot, "core.js"), bytes: "fixture-core" },
      { id: "slider-service", kind: "service", path: path.join(productRoot, "service.bin"), bytes: "fixture-service" }
    ];
    await Promise.all(components.map(component => writeFile(component.path, component.bytes)));
    await writeFile(path.join(productRoot, ".env"), "MUST_NOT_BE_SCANNED");
    const request = path.join(root, "request.json");
    const output = path.join(root, "result.json");
    await writeFile(request, JSON.stringify({
      schemaVersion: 1,
      payloadId: "fixture-cli",
      payloadKind: "r7-windows-installer",
      platform: "windows",
      host: "r7-presentations",
      productRoot,
      vendorHost: { application: "Р-7", version: "declared" },
      components: components.map(component => ({ id: component.id, kind: component.kind, path: component.path }))
    }));

    const result = await runSubprocess(process.execPath, [
      "node_modules/tsx/dist/cli.mjs",
      "scripts/capture-payload-identity.ts",
      "--request", request,
      "--output", output
    ], cliOptions);
    expect(result.code).toBe(2);
    const report = JSON.parse(await readFile(output, "utf8")) as Record<string, unknown>;
    expect(report.binding).toMatchObject({ status: "UNBOUND", reason: "PROVENANCE_ABSENT" });
    expect(report.observed).toMatchObject({ evidenceClass: "OBSERVED_BYTES" });
    expect(JSON.stringify(report)).not.toContain("MUST_NOT_BE_SCANNED");
    expect((report.observed as { components: unknown[] }).components).toHaveLength(3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("async CLI отклоняет unknown request fields без частичного PASS", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-cli-invalid-")));
  try {
    const request = path.join(root, "request.json");
    const output = path.join(root, "result.json");
    await writeFile(request, JSON.stringify({ schemaVersion: 1, unknown: true }));
    const result = await runSubprocess(process.execPath, [
      "node_modules/tsx/dist/cli.mjs",
      "scripts/capture-payload-identity.ts",
      "--request", request,
      "--output", output
    ], cliOptions);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("PAYLOAD_DECLARATION_UNKNOWN_FIELD");
    await expect(readFile(output, "utf8")).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("async CLI не читает request или provenance из secret-like paths", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-cli-secret-")));
  try {
    for (const [flag, name] of [["--request", ".env"], ["--provenance", "build-token.json"]] as const) {
      const secret = path.join(root, name);
      const output = path.join(root, `${name.replaceAll(".", "-")}.result.json`);
      await writeFile(secret, "{}");
      const argumentsList = flag === "--request"
        ? ["--request", secret, "--output", output]
        : ["--request", path.join(root, "missing-request.json"), "--output", output, "--provenance", secret];
      const result = await runSubprocess(process.execPath, [
        "node_modules/tsx/dist/cli.mjs",
        "scripts/capture-payload-identity.ts",
        ...argumentsList
      ], cliOptions);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("PAYLOAD_CLI_SECRET_PATH");
      await expect(readFile(output, "utf8")).rejects.toThrow();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("async CLI отклоняет valid metadata через linked parent до чтения request и provenance", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-cli-linked-")));
  try {
    const declaration = await validDeclaration(root);
    const privateDirectory = path.join(root, "private-fixture");
    await mkdir(privateDirectory);
    await writeFile(path.join(privateDirectory, "request.json"), JSON.stringify(declaration));
    await writeFile(path.join(privateDirectory, "provenance.json"), "{}");
    const linkedDirectory = path.join(root, "linked-input");
    await symlink(privateDirectory, linkedDirectory, process.platform === "win32" ? "junction" : "dir");
    const safeRequest = path.join(root, "request.json");
    await writeFile(safeRequest, JSON.stringify(declaration));

    for (const [name, argumentsList] of [
      ["request", ["--request", path.join(linkedDirectory, "request.json")]],
      ["provenance", ["--request", safeRequest, "--provenance", path.join(linkedDirectory, "provenance.json")]]
    ] as const) {
      const output = path.join(root, `${name}.result.json`);
      const result = await invokeCli([...argumentsList, "--output", output]);
      expect(result.code).toBe(1);
      expect(result.stderr.trim()).toBe("PAYLOAD_CLI_INPUT_UNSAFE");
      await expect(readFile(output, "utf8")).rejects.toThrow();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("async CLI отклоняет hardlinked metadata input", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-cli-hardlink-")));
  try {
    const original = path.join(root, "original.json");
    const request = path.join(root, "request.json");
    const output = path.join(root, "result.json");
    await writeFile(original, JSON.stringify(await validDeclaration(root)));
    await link(original, request);
    const result = await invokeCli(["--request", request, "--output", output]);
    expect(result.code).toBe(1);
    expect(result.stderr.trim()).toBe("PAYLOAD_CLI_INPUT_UNSAFE");
    await expect(readFile(output, "utf8")).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("async CLI возвращает стабильный JSON error без sentinel content", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "payload-cli-json-")));
  try {
    const request = path.join(root, "request.json");
    const output = path.join(root, "result.json");
    const sentinel = "DUMMY42";
    await writeFile(request, sentinel);
    const result = await invokeCli(["--request", request, "--output", output]);
    expect(result.code).toBe(1);
    expect(result.stderr.trim()).toBe("PAYLOAD_CLI_JSON_INVALID");
    expect(result.stderr).not.toContain(sentinel);
    expect(result.stderr).not.toContain("SyntaxError");
    await expect(readFile(output, "utf8")).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
