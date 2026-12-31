import { expect,test } from "@playwright/test";
import { mkdtemp,readFile,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { buildMarkdownGraph } from "../../../../../scripts/markdown-graph.js";
export function register01(){

test("граф документов учитывает только существующие ссылки вне примеров кода", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "charts-md-graph-"));
  try {
    await writeFile(path.join(root, "README.md"), "# Главная\n[Документ](guide.md)\n`[Red](0.00)`\n```md\n[Ложная](missing.md)\n```\n");
    await writeFile(path.join(root, "guide.md"), "# Инструкция\n");
    await writeFile(path.join(root, "orphan.md"), "# Без связей\n");
    const graph = buildMarkdownGraph(root, ["README.md", "guide.md", "orphan.md"]);
    expect(graph.edges.map(edge => [edge.from, edge.to])).toEqual([["README.md", "guide.md"]]);
    expect(graph.edges[0]?.evidence[0]?.line).toBe(2);
    expect(graph.summary.isolated_markdown).toEqual(["orphan.md"]);
    expect(graph.unresolved).toEqual([]);
    expect(await readFile(path.join(root, "guide.md"), "utf8")).toContain("Инструкция");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
}
