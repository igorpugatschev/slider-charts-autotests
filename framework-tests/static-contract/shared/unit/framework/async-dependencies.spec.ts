
import { expect,test } from "@playwright/test";
import { readFile,readdir } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
export function register04(){

test("цепочка Mac-сценариев и preflight не содержит синхронного IO и процессов", async () => {
  const roots: string[] = [];
  for (const dir of ["tests/r7-desktop", "tests/r7-macos", "scripts", "src/scenarios"]) {
    for (const name of await readdir(dir)) {
      if ((dir.startsWith("tests/") && name.endsWith(".spec.ts")) ||
          (dir === "scripts" && /^(run|audit)-.*macos.*\.ts$/.test(name)) ||
          (dir === "src/scenarios" && /^ms-macos.*\.ts$/.test(name))) roots.push(path.resolve(dir, name));
    }
  }
  roots.push(...["scripts/qa-guard.ts", "scripts/qa-inventory.ts", "scripts/print-environment.ts",
    "src/assertions/product-repos-clean.ts"].map((file) => path.resolve(file)));
  const pending = [...roots], seen = new Set<string>(), violations: string[] = [];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = ts.createSourceFile(file, await readFile(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)) {
        const specifier = node.moduleSpecifier.text;
        if (specifier.startsWith(".")) pending.push(path.resolve(path.dirname(file), specifier.replace(/\.js$/, ".ts")));
        if (/^(node:)?(fs|child_process|zlib)$/.test(specifier) || specifier === "fflate") {
          const clause = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : undefined;
          if (clause && ts.isNamedImports(clause)) for (const item of clause.elements) {
            const name = (item.propertyName ?? item.name).text;
            if (name.endsWith("Sync")) violations.push(`${path.relative(process.cwd(), file)}: ${name}`);
          }
        }
      }
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText(source);
        if (/(?:^|\.)(?:\w+Sync|existsSync)$/.test(name)) violations.push(`${path.relative(process.cwd(), file)}: ${name}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(seen.size).toBeGreaterThan(190);
  expect(violations).toEqual([]);
});
}
