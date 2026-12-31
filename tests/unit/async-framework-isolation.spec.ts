import fs from "node:fs";
import dns from "node:dns";
import net from "node:net";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { runSubprocess } from "../../src/config/async-subprocess.js";
import { frameworkEnvironment, installFrameworkIsolation, isLoopbackHost } from "../../src/config/framework-isolation.js";

test.describe.configure({ mode: "serial" });
test("framework env является копией без credentials и product настроек", () => {
  const original = { PATH: "bin", TMP: "tmp", NODE_OPTIONS: "--enable-source-maps", SLIDER_HOST: "private", USER_EMAIL: "private", PASSWORD: "private", SERVICE_TOKEN: "private", API_KEY: "private", SECRET: "private", TEST_ENV: "private", BASE_URL: "private", UI_BASE_URL: "private", DB_HOST: "private" };
  const extended = { ...original, NODE_PATH: "synthetic", NPM_CONFIG__AUTH: "synthetic", SERVICE_CREDENTIALS: "synthetic", PRIVATE_KEY_FILE: "synthetic" };
  const clean = frameworkEnvironment(extended);
  expect(Object.keys(clean).sort()).toEqual(["PATH", "TMP"]);
  expect(clean).not.toBe(original);
  expect(Object.keys(original)).toHaveLength(13);
});
test("loopback классификация не принимает похожие внешние имена", () => {
  for (const host of ["localhost", "LOCALHOST", "127.0.0.1", "127.5.6.7", "::1", "[::1]"]) expect(isLoopbackHost(host)).toBe(true);
  for (const host of ["localhost.example", "127.example", "128.0.0.1", "::", "example.invalid", undefined]) expect(isLoopbackHost(host)).toBe(false);
});
test("активные env блокируются до чтения, synthetic temp env доступен; restore идемпотентен", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "framework-isolation-"));
  const root = path.join(dir, "framework"); const feed = path.join(dir, "slider-charts-core");
  await mkdir(root); await mkdir(feed);
  const active = path.join(root, ".env"); const product = path.join(feed, ".env.local"); const synthetic = path.join(dir, ".env");
  await Promise.all([active, product, synthetic].map(file => writeFile(file, "fixture")));
  const originalRead = fs.readFileSync; const undo = installFrameworkIsolation(root);
  try {
    expect(() => fs.readFileSync(active)).toThrow("FRAMEWORK_ISOLATION");
    expect(() => fs.readFile(product, () => undefined)).toThrow("FRAMEWORK_ISOLATION");
    expect(() => fs.promises.open(product)).toThrow("FRAMEWORK_ISOLATION");
    expect(() => fs.promises.readFile(pathToFileURL(product))).toThrow("FRAMEWORK_ISOLATION");
    expect(await fs.promises.readFile(synthetic, "utf8")).toBe("fixture");
  } finally { undo(); undo(); }
  expect(fs.readFileSync).toBe(originalRead);
  expect(await fs.promises.readFile(active, "utf8")).toBe("fixture");
  await rm(dir, { recursive: true, force: true });
});
test("внешние DNS и socket отвергаются до underlying fake, restore сохраняет originals", () => {
  const socket = net.Socket.prototype.connect; const lookup = dns.lookup; const promiseLookup = dns.promises.lookup;
  let calls = 0;
  net.Socket.prototype.connect = function () { calls++; return this; };
  dns.lookup = (() => { calls++; }) as unknown as typeof dns.lookup;
  dns.promises.lookup = (() => { calls++; }) as unknown as typeof dns.promises.lookup;
  const undo = installFrameworkIsolation(process.cwd());
  try {
    expect(() => new net.Socket().connect({ host: "external.invalid", port: 443 })).toThrow("FRAMEWORK_ISOLATION");
    expect(() => dns.lookup("external.invalid", () => undefined)).toThrow("FRAMEWORK_ISOLATION");
    expect(() => dns.promises.lookup("external.invalid")).toThrow("FRAMEWORK_ISOLATION");
    expect(() => new net.Socket().connect({ host: "external.invalid", port: 443, path: "" })).toThrow("FRAMEWORK_ISOLATION");
    expect(calls).toBe(0);
    new net.Socket().connect({ path: process.platform === "win32" ? "\\\\.\\pipe\\synthetic" : "/tmp/synthetic.sock" });
    dns.lookup("localhost", () => undefined);
    expect(calls).toBe(2);
  } finally { undo(); net.Socket.prototype.connect = socket; dns.lookup = lookup; dns.promises.lookup = promiseLookup; }
});
test("изоляция разрешает реальный loopback HTTP обмен", async () => {
  const server = http.createServer((_request, response) => response.end("local-control"));
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); if (!address || typeof address === "string") throw Error("address");
  const undo = installFrameworkIsolation(process.cwd());
  try {
    const body = await new Promise<string>((resolve, reject) => {
      const request = http.get({ host: "127.0.0.1", port: address.port }, response => { let value = ""; response.on("data", chunk => { value += String(chunk); }); response.on("end", () => resolve(value)); });
      request.on("error", reject);
    });
    expect(body).toBe("local-control");
  } finally { undo(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});


test("preload действует в отдельном Node worker до его imports", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "framework-preload-"));
  try {
    await writeFile(path.join(dir, ".env"), "fixture");
    const result = await runSubprocess(process.execPath, ["--import", pathToFileURL(path.resolve("scripts/framework-isolation-preload.mjs")).href, "--input-type=module", "-e", 'import fs from "node:fs";try{fs.readFileSync(process.env.CHARTS_FRAMEWORK_ROOT+"/.env");process.exitCode=3}catch(e){if(e.code!=="FRAMEWORK_ISOLATION")throw e;console.log("guard-before-worker-import")}'], { env: { ...frameworkEnvironment(process.env), CHARTS_FRAMEWORK_ROOT: dir }, timeoutMs: 10000 });
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("guard-before-worker-import");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

