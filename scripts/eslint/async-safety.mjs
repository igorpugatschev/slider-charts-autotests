import { createHash } from "node:crypto";
import path from "node:path";
import process from "node:process";

const modules = new Set(["node:fs", "fs", "node:child_process", "child_process", "fflate"]);
function binding(source, identifier) {
  let scope = source.getScope(identifier);
  while (scope) {
    const variable = scope.set.get(identifier.name);
    if (variable) return variable.defs[0];
    scope = scope.upper;
  }
}
function imported(source, identifier) {
  const def = binding(source, identifier);
  if (def?.type !== "ImportBinding") return;
  const module = def.parent.source.value;
  if (!modules.has(module)) return;
  const spec = def.node;
  return { module, name: spec.type === "ImportSpecifier" ? (spec.imported.name ?? spec.imported.value) : null };
}
export function blockingApi(node, source) {
  const callee = node.callee;
  if (callee.type === "Identifier") {
    const entry = imported(source, callee);
    if (entry?.name?.endsWith("Sync")) return entry.module.replace(/^node:/, "") + "." + entry.name;
  }
  if (callee.type === "MemberExpression" && callee.object.type === "Identifier") {
    const name = callee.computed ? callee.property.value : callee.property.name;
    if (callee.object.name === "Atomics" && name === "wait" && !binding(source, callee.object)) return "Atomics.wait";
    const entry = imported(source, callee.object);
    if (entry && entry.name === null && typeof name === "string" && name.endsWith("Sync")) return entry.module.replace(/^node:/, "") + "." + name;
  }
}
export function blockingKey(file, api, text) {
  return file + ":" + api + ":" + createHash("sha256").update(text.replace(/\r\n/g, "\n").trim()).digest("hex");
}
/** Baseline — exact call hash + multiplicity; новые вызовы в legacy файле не разрешены. */
export function blockingRule(baseline = {}, root = process.cwd()) {
  return {
    meta: { type: "problem", schema: [], messages: { blocked: "Блокирующий {{api}}: используйте async API; новый вызов отсутствует в legacy baseline." } },
    create(context) {
      const source = context.sourceCode, seen = new Map();
      const file = path.relative(root, context.filename).split(path.sep).join("/");
      return { CallExpression(node) {
        const api = blockingApi(node, source); if (!api) return;
        const key = blockingKey(file, api, source.getText(node));
        const count = (seen.get(key) ?? 0) + 1; seen.set(key, count);
        if (count > (baseline[key] ?? 0)) context.report({ node, messageId: "blocked", data: { api } });
      } };
    }
  };
}
