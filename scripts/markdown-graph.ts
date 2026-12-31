import path from "node:path";
import { existsSync, readFileSync } from "node:fs";

export interface MarkdownGraph {
  nodes: Array<{ id: string; path: string; title: string }>;
  edges: Array<{ from: string; to: string; evidence: Array<{ path: string; line: number; text: string }> }>;
  unresolved: Array<{ from: string; target: string; line: number }>;
  summary: { markdown_files: number; links: number; isolated_markdown: string[]; unresolved_links: number };
}

// В граф попадают только явные локальные ссылки. Упоминание пути без ссылки не считается зависимостью.
export function buildMarkdownGraph(root: string, paths: string[]): MarkdownGraph {
  const available = new Set(paths.map(value => value.replaceAll("\\", "/")));
  available.add("docs/codemap/codemap.html");
  const markdown = [...available].filter(value => value.endsWith(".md")).sort();
  const nodes = new Map(markdown.map(value => [value, {
    id: value, path: value,
    title: readFileSync(path.join(root, value), "utf8").match(/^#\s+(.+)$/m)?.[1] ?? value
  }]));
  const edges = new Map<string, MarkdownGraph["edges"][number]>();
  const unresolved: MarkdownGraph["unresolved"] = [];
  for (const file of markdown) {
    const source = readFileSync(path.join(root, file), "utf8");
    const definitions = new Map([...source.matchAll(/^\s*\[([^\]]+)\]:\s*(\S+)/gm)]
      .map(match => [match[1]!.toLowerCase(), match[2]!]));
    let fence: string | undefined;
    source.split(/\r?\n/).forEach((line, index) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (marker) { fence = fence ? undefined : marker[1]![0]; return; }
      if (fence) return;
      const links = [...line.matchAll(/\[[^\]\n]+\]\((<[^>]+>|[^)]+)\)/g)]
        .filter(match => line.slice(0, match.index).split("`").length % 2 === 1)
        .map(match => ({ target: match[1]!, text: match[0] }));
      for (const match of line.matchAll(/\[[^\]\n]+\]\[([^\]\n]+)\]/g)) {
        const target = definitions.get(match[1]!.toLowerCase());
        if (target) links.push({ target, text: match[0] });
      }
      for (const link of links) {
        const raw = link.target.trim().replace(/^<([^>]+)>$/, "$1").split(/\s+["']/)[0]!;
        if (!raw || raw.startsWith("#") || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(raw)) continue;
        let target: string;
        try { target = decodeURIComponent(raw.split(/[?#]/)[0]!); }
        catch { target = raw.split(/[?#]/)[0]!; }
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
        if (resolved === ".." || resolved.startsWith("../")) continue;
        const actual = available.has(resolved) ? resolved :
          ["README.md", "SKILL.md"].map(name => path.posix.join(resolved, name))
            .find(candidate => available.has(candidate));
        const evidenceFile = resolved.startsWith("artifacts/bugs/") && existsSync(path.join(root, resolved)) ? resolved : undefined;
        if (!actual && !evidenceFile) { unresolved.push({ from: file, target: resolved, line: index + 1 }); continue; }
        const destination = actual ?? evidenceFile!;
        if (!nodes.has(destination)) nodes.set(destination, { id: destination, path: destination, title: path.posix.basename(destination) });
        const key = `${file}\0${destination}`;
        if (!edges.has(key)) edges.set(key, { from: file, to: destination, evidence: [] });
        edges.get(key)!.evidence.push({ path: file, line: index + 1, text: link.text });
      }
    });
  }
  const sortedEdges = [...edges.values()].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const connected = new Set(sortedEdges.flatMap(edge => [edge.from, edge.to]));
  return {
    nodes: [...nodes.values()].sort((a, b) => a.path.localeCompare(b.path)),
    edges: sortedEdges,
    unresolved: unresolved.sort((a, b) => a.from.localeCompare(b.from) || a.line - b.line),
    summary: {
      markdown_files: markdown.length,
      links: sortedEdges.length,
      isolated_markdown: markdown.filter(file => !connected.has(file)),
      unresolved_links: unresolved.length
    }
  };
}
