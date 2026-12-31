import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { resolveScenarioSources } from "../../config/scenario-source.js";
import { transformWindowsCandidate } from "./windows-candidate-source.js";

export interface CandidateModule { original: string; generated: string; source: string; text: string; }
/** Готовит замкнутые части одного legacy entry; ничего не исполняет и не пишет. */
export async function prepareWindowsCandidateSources(options: {
  root: string; legacyOriginal: string; output: string; adapter: string; fixtures: string;
}): Promise<{ modules: CandidateModule[]; sourceSha256: string; generatedSha256: string; windowsExpectedFailures: number }> {
  const { root, legacyOriginal, output, adapter, fixtures } = options;
  const sources = await resolveScenarioSources(legacyOriginal, root);
  const originals = sources.length === 1 ? sources : [legacyOriginal, ...sources];
  const destinations = originals.map((original, index) => index === 0
    ? path.join(output, path.basename(legacyOriginal))
    : path.join(output, "parts", path.relative(root, original)));
  const relocated = new Map(originals.map((original, index) => [original.replaceAll("\\", "/"), destinations[index]!]));
  const modules = await Promise.all(originals.map(async (original, index) => {
    const source = await readFile(original, "utf8");
    return { original, generated: destinations[index]!, source,
      text: transformWindowsCandidate(source, original, adapter, fixtures, relocated) };
  }));
  const digest = (key: "source" | "text") => createHash("sha256").update(modules.length === 1 ? modules[0]![key] : JSON.stringify(modules.map(item => item[key]))).digest("hex");
  return { modules, sourceSha256: digest("source"), generatedSha256: digest("text"),
    windowsExpectedFailures: modules.reduce((count, item) => count + [...item.source.matchAll(/\btest\.fail\s*\(/g)].length, 0) };
}
