import path from "node:path";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, test } from "@playwright/test";
import { blockingKey, blockingRule } from "../../../../scripts/eslint/async-safety.mjs";

const root = process.cwd();
async function typed(code: string) {
  const results = await new ESLint({ cwd: root }).lintText(code, { filePath: path.join(root, "scripts/run-r7-percent-grid.ts") });
  return results.flatMap(r => r.messages).filter(m => ["@typescript-eslint/no-floating-promises", "@typescript-eslint/no-misused-promises", "@typescript-eslint/await-thenable"].includes(m.ruleId ?? ""));
}
async function blocking(code: string, baseline: Record<string, number> = {}) {
  const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: {
    files: ["**/*.ts"], languageOptions: { parser: tseslint.parser },
    plugins: { safety: { rules: { blocking: blockingRule(baseline, root) } } }, rules: { "safety/blocking": "error" }
  } });
  const results = await eslint.lintText(code, { filePath: path.join(root, "scripts/probe.ts") });
  return results.flatMap(r => r.messages);
}
for (const [name, code, rule] of [
  ["потерянный Promise", "Promise.resolve(1);", "no-floating-promises"],
  ["void не скрывает Promise", "void Promise.reject(new Error('bad'));", "no-floating-promises"],
  ["async forEach не ожидает callback", "[1].forEach(async () => { await Promise.resolve(); });", "no-misused-promises"],
  ["async callback вместо void", "const use=(f:()=>void)=>f();use(async()=>{await Promise.resolve();});", "no-misused-promises"],
  ["ложный await", "await 42;", "await-thenable"],
  ["потерянный Playwright assertion", "import {expect} from '@playwright/test'; expect(Promise.resolve(1)).resolves.toBe(1);", "no-floating-promises"]
] as const) test(name, async () => {
  const errors = await typed(code); expect(errors.some(e => e.ruleId === `@typescript-eslint/${rule}`)).toBe(true);
});
test("await, all и обработанный catch проходят typed guard", async () => {
  expect(await typed("await Promise.all([Promise.resolve(1),Promise.resolve(2)]); Promise.reject(new Error('bad')).catch(()=>{});")).toEqual([]);
});
for (const [name, code] of [
  ["именованный alias", "import {readFileSync as read} from 'node:fs';read('x');"],
  ["namespace computed", "import * as fs from 'fs';fs['readFileSync']('x');"],
  ["default member", "import cp from 'node:child_process';cp.spawnSync('node');"],
  ["ZIP CPU", "import {unzipSync as unzip} from 'fflate';unzip(new Uint8Array());"],
  ["Atomics", "Atomics.wait(new Int32Array(4),0,0,1);"]
] as const) test(`blocking guard: ${name}`, async () => {
  const errors = await blocking(code); expect(errors).toHaveLength(1); expect(errors[0]?.ruleId).toBe("safety/blocking");
});
test("async API, strings/comments и затенённое имя не объявляются blocking IO", async () => {
  expect(await blocking("import {readFile} from 'node:fs/promises';await readFile('x');const label='spawnSync()';// readFileSync()\nfunction local(Atomics:{wait:()=>void}){Atomics.wait();}function nested(read:()=>void){read();}")).toEqual([]);
});
test("legacy exact hash и multiplicity: второй/изменённый вызов отвергаются", async () => {
  const call="read('x')", prefix="import {readFileSync as read} from 'node:fs';";
  const baseline={ [blockingKey('scripts/probe.ts','fs.readFileSync',call)]:1 };
  expect(await blocking(prefix+call+';',baseline)).toEqual([]);
  expect(await blocking(prefix+call+';'+call+';',baseline)).toHaveLength(1);
  expect(await blocking(prefix+"read('other');",baseline)).toHaveLength(1);
});

test("legacy baseline одинаков для LF/CRLF; изменение аргумента и дубликат всё ещё отклоняются", async () => {
  const prefix="import {readFileSync as read} from 'node:fs';", call="read(\n  'x'\n)";
  const baseline={ [blockingKey('scripts/probe.ts','fs.readFileSync',call)]:1 };
  const windowsCall=call.replace(/\n/g,'\r\n');
  expect(await blocking(prefix+windowsCall+';',baseline)).toEqual([]);
  expect(await blocking(prefix+windowsCall+';'+windowsCall+';',baseline)).toHaveLength(1);
  expect(await blocking(prefix+windowsCall.replace("'x'","'other'")+';',baseline)).toHaveLength(1);
});
