
import { expect,test } from "@playwright/test";
import { mkdir,readFile,realpath,rm,writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { child,temporary } from "../../../../shared-tests/shared/unit/async-subprocess.support.js";
import { runSubprocess } from "../../../../src/config/async-subprocess.js";
export function register01(){
test("stdout/stderr полностью доступны после close, nonzero сохраняется", async () => {
  const result = await child('process.stdout.write("out");process.stderr.write("err");process.exitCode=7');
  expect(result).toMatchObject({ code: 7, signal: null, stdout: "out", stderr: "err", truncated: false });
});
}

export function register02(){
test("аргументы передаются буквально без shell; env caller неизменён", async () => {
  const env = { ...process.env, ASYNC_TEST_LITERAL: "original" };
  const args = ['$(echo unsafe)', 'a b', 'semi;colon'];
  const result = await runSubprocess(process.execPath, ['-e', 'console.log(JSON.stringify([process.argv.slice(1),process.env.ASYNC_TEST_LITERAL]))', ...args], { env });
  expect(JSON.parse(result.stdout)).toEqual([args, "original"]);
  expect(env.ASYNC_TEST_LITERAL).toBe("original");
});
}

export function register03(){
test("ошибка spawn — rejection, не exit0", async () => {
  await expect(runSubprocess(path.join(os.tmpdir(), "missing-subprocess-executable-no-such-file"), [])).rejects.toMatchObject({ code: "ENOENT" });
});
}

export function register04(){
test("вывод ограничен; oversized stream дочитывается до завершения", async () => {
  const result = await child('process.stdout.write("x".repeat(200000))', { maxOutputBytes: 100 });
  expect(result).toMatchObject({ code: 0, truncated: true });
  expect(Buffer.byteLength(result.log)).toBe(100);
  const zero = await child('process.stdout.write("x")', { maxOutputBytes: 0 });
  expect(zero.log).toBe(""); expect(zero.truncated).toBe(true);
});
}

export function register05(){
test("UTF8 сохраняется при раздельных chunks", async () => {
  const result = await child('process.stdout.write(Buffer.from([0xd0]));setTimeout(()=>process.stdout.write(Buffer.from([0xaf])),20)');
  expect(result.stdout).toBe("Я");
});
}

export function register06(){
test("pre-abort не запускает процесс с побочным эффектом", async () => temporary(async root => {
  const signal = AbortSignal.abort();
  const marker = path.join(root, "marker");
  const args = ["-e", 'require("fs").writeFileSync(process.argv[1],"written")', marker];
  const positive = await runSubprocess(process.execPath, args);
  expect(positive.code).toBe(0);
  expect(await readFile(marker, "utf8")).toBe("written");
  await rm(marker);
  await expect(runSubprocess(process.execPath, args, { signal })).rejects.toThrow("BEFORE_START");
  await expect(readFile(marker)).rejects.toMatchObject({ code: "ENOENT" });
}));
}

export function register07(){
test("output приходит до close; abort ждёт завершения собственного PID", async () => {
  const controller = new AbortController(); let outputBeforeClose = false, settled = false;
  const promise = child('console.log("ready");setInterval(()=>{},1000)', { signal: controller.signal,
    onOutput: event => { if (event.text.includes("ready")) { outputBeforeClose = !settled; controller.abort(); } } });
  const result = await promise; settled = true;
  expect(outputBeforeClose).toBe(true); expect(result.aborted).toBe(true);
  expect(() => process.kill(result.pid!, 0)).toThrow();
});
}

export function register09(){
test("timeout завершает только собственный Node child и ждёт close на любой платформе", async () => {
  const result = await child('setInterval(()=>{},1000)', { timeoutMs: 1500 });
  expect(result.timedOut).toBe(true);
  expect(result.aborted).toBe(false);
  expect(result.pid).toEqual(expect.any(Number));
  expect(() => process.kill(result.pid!, 0)).toThrow();
});
}

export function register10(){
test("ошибка output observer не теряется и child завершается", async () => {
  await expect(child('console.log("ready");setInterval(()=>{},1000)', { onOutput: () => { throw Error("OBSERVER_BROKEN"); } })).rejects.toThrow("OBSERVER_BROKEN");
});
}

export function register11(){
test("недопустимые лимиты отклоняются до spawn", async () => {
  for (const options of [{ maxOutputBytes: -1 }, { timeoutMs: 0 }, { killGraceMs: -1 }]) {
    await expect(child('process.exit(0)', options)).rejects.toThrow("INVALID_LIMIT");
  }
});
}

export function register12(){
test("CLI pilot: все10wrapper сохраняют spec/env,stdout/stderr,exit0/7 без GUI", async () => temporary(async root => {
  const cli = path.join(root, "node_modules/@playwright/test/cli.js"); await mkdir(path.dirname(cli), { recursive: true });
  await writeFile(cli, 'console.log(JSON.stringify({args:process.argv.slice(2),enabled:process.env.SLIDER_R7_RUNNER_ENABLED}));console.error("literal-stderr");process.exitCode=Number(process.env.ASYNC_CLI_EXIT);');
  for (const exitCode of [0, 7]) for (const name of ["grid", "axis-visibility", "legend", "legend-item", "data-table", "external-legend", "annotation-lines", "annotation-edit", "annotation-delete", "gap-connector"]) {
    const result = await runSubprocess(process.execPath, ["--import", import.meta.resolve("tsx"), path.resolve(`scripts/run-r7-percent-${name}.ts`)], { cwd: root, env: { ...process.env, ASYNC_CLI_EXIT: String(exitCode) } });
    expect(result.code).toBe(exitCode);
    expect(result.stderr).toContain("literal-stderr");
    expect(JSON.parse(result.stdout)).toEqual({ args: ["test", "--project=r7-desktop", name === "annotation-delete" ? "tests/r7-desktop/percent-annotation-delete-history.spec.ts" : `tests/r7-desktop/percent-${name}-regression.spec.ts`], enabled: "true" });
  }
}));
}

export function register14(){

test("независимые children перекрывают ожидания с раздельными env/cwd", async () => temporary(async root => {
  const names = ["first", "second"];
  const pending = names.map(name => runSubprocess(process.execPath, ["-e", 'console.log(JSON.stringify([process.env.ASYNC_CASE,process.cwd()]));setTimeout(()=>{},30)'], { cwd: root, env: { ...process.env, ASYNC_CASE: name } }));
  const results = await Promise.all(pending);
  const canonical = await realpath(root);
  expect(results.map(r => JSON.parse(r.stdout))).toEqual(names.map(name => [name, canonical]));
  expect(new Set(results.map(r => r.pid)).size).toBe(2);
}));
}
