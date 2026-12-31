/**
 * Read-only статический осмотр одного payload-артефакта.
 * Не запускает payload, не ищет файлы рядом с ним и пишет только в `.reports`.
 */
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

import { assertEvidenceLocation, openEvidenceRun } from "../src/research/agent-desktop/evidence.js";
import { runDotnetIlspyQuery } from "../src/research/reverse-engineering/dotnet-ilspy-adapter.js";
import { parseStaticResearchRequest } from "../src/research/reverse-engineering/algorithm-model.js";

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requireArgument(name: string): string {
  const value = argument(name);
  if (!value || value.startsWith("--")) throw new Error(`RESEARCH_ARGUMENT:${name}`);
  return value;
}

function javascriptSignals(source: string): Record<string, number> {
  const patterns: Record<string, RegExp> = {
    innerHTML: /\binnerHTML\b/g,
    outerHTML: /\bouterHTML\b/g,
    insertAdjacentHTML: /\binsertAdjacentHTML\b/g,
    eval: /\beval\s*\(/g,
    functionConstructor: /\bFunction\s*\(/g,
    sanitize: /\bsanitiz(?:e|er|ation)\b/gi
  };
  return Object.fromEntries(Object.entries(patterns).map(([name, matcher]) => [name, source.match(matcher)?.length ?? 0]));
}

async function main(): Promise<void> {
  const request = parseStaticResearchRequest({
    adapter: requireArgument("--adapter"),
    payloadFile: requireArgument("--payload"),
    evidenceRoot: requireArgument("--evidence-root"),
    selectors: process.argv.filter((value, index, args) => args[index - 1] === "--selector")
  });
  const evidenceRoot = await assertEvidenceLocation(request.evidenceRoot);
  const target = path.resolve(request.payloadFile);
  const metadata = await lstat(target);
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new Error("RESEARCH_PAYLOAD_NOT_REGULAR_FILE");
  if (metadata.size > 32 * 1024 * 1024) throw new Error("RESEARCH_PAYLOAD_TOO_LARGE");
  const bytes = await readFile(target);
  const run = await openEvidenceRun({
    root: evidenceRoot,
    label: "reverse-engineering",
    metadata: { adapter: request.adapter, payloadSha256: createHash("sha256").update(bytes).digest("hex"), selectors: request.selectors }
  });
  const report = request.adapter === "javascript-bundle-static"
    ? { adapter: request.adapter, kind: "STATIC_JS_SIGNAL_INVENTORY", bytes: bytes.length, signals: javascriptSignals(bytes.toString("utf8")), limitation: "Строковые сигналы не доказывают достижимость, алгоритм или product contract." }
    : await dotnetReport(request.selectors, target, requireArgument("--tool"), bytes.length);
  await run.writeJson("static-report.json", report);
  await run.finish({ status: "OBSERVED", payload: target, report: "static-report.json" });
  process.stdout.write(`${JSON.stringify({ status: "OBSERVED", evidenceDir: run.dir, report }, null, 2)}\n`);
}

async function dotnetReport(selectors: string[], payloadFile: string, tool: string, bytes: number): Promise<Record<string, unknown>> {
  if (!selectors.length) throw new Error("RESEARCH_DOTNET_SELECTOR_REQUIRED");
  const metadata = await lstat(path.resolve(tool));
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new Error("RESEARCH_DOTNET_TOOL_NOT_REGULAR_FILE");
  const methods: Array<{ selector: string; result: Record<string, unknown> }> = [];
  for (const selector of selectors) methods.push({ selector, result: await runDotnetIlspyQuery({ tool, payloadFile, selector }) });
  return { adapter: "dotnet-ilspy-json", kind: "STATIC_DOTNET_DECOMPILATION", bytes, methods, limitation: "Декомпилированный код — source evidence; source binding и независимый product oracle требуются отдельно." };
}

void main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
