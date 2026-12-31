import process from "node:process";
import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Один TS source guards, без второго loader, конфликтующего с Playwright.
const source = await readFile(new URL("../src/config/framework-isolation.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;
const guards = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));
guards.installFrameworkIsolation(process.env.CHARTS_FRAMEWORK_ROOT || process.cwd());

