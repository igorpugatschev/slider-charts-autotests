import { expect,test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildMarkdownGraph } from "../../../../../scripts/markdown-graph.js";

export function register02(){

test("HTML и JSON карты содержат одинаковые модули, потоки и ссылки", async () => {
  const root = fileURLToPath(new URL("../../../../../", import.meta.url));
  const model = JSON.parse(await readFile(path.join(root, "docs/codemap/codemap.json"), "utf8"));
  const html = await readFile(path.join(root, "docs/codemap/codemap.html"), "utf8");
  const embedded = html.match(/<script>const model=([\s\S]*?);const nodes=/);
  expect(embedded).not.toBeNull();
  expect(JSON.parse(embedded![1]!)).toEqual(model);
  expect(model.document_graph).toBeUndefined();
  const graph = buildMarkdownGraph(root, trackedFiles(root));
  expect(graph.unresolved).toEqual([]);
  expect(graph.summary.isolated_markdown).toEqual([]);
});
}

/** Tracked и новые файлы, кроме самой тройки карты: так же, как в генераторе. */
function trackedFiles(root: string): string[] {
  return execFileSync("git", ["-c", `safe.directory=${root.replaceAll("\\", "/")}`,
    "ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split(/\r?\n/)
    .filter(Boolean)
    .filter(file => !["docs/codemap/codemap.html", "docs/codemap/codemap.json", "docs/codemap/codemap.lock"].includes(file));
}
