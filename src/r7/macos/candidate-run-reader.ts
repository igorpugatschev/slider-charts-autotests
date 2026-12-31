import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeMacCandidateAudits, planMacCandidateResume } from "./candidate-resume-plan.js";
import { auditMacCandidateRun, resolveCandidateReportPath } from "./candidate-run-audit.js";

async function rejectSymlinks(filename: string) {
  const absolute = path.resolve(filename), parts = absolute.slice(path.parse(absolute).root.length).split(path.sep);
  let current = path.parse(absolute).root;
  for (const part of parts) {
    current = path.join(current, part);
    if ((await lstat(current)).isSymbolicLink()) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:SYMLINK");
  }
}
export async function readCandidateLocalJson(filename: string) {
  await rejectSymlinks(filename);
  const descriptor = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await descriptor.stat();
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:LOCAL_FILE");
    const text = await descriptor.readFile("utf8");
    return { text, value: JSON.parse(text) as unknown };
  } finally { await descriptor.close(); }
}


/** Старый v2 manifest хранил repo-relative путь; принимается только известный artifact dialect. */
export function resolveMacCandidateResumeFolder(value: unknown): string {
  if(typeof value!=="string")throw new Error("MAC_CANDIDATE_AUDIT_INVALID:RESUME_PATH");
  if(path.isAbsolute(value))return path.resolve(value);
  if(!/^artifacts\/r7-macos\/windows-candidate-specs-[A-Za-z0-9]+$/.test(value))throw new Error("MAC_CANDIDATE_AUDIT_INVALID:RESUME_PATH");
  return path.resolve(fileURLToPath(new URL("../../../",import.meta.url)),value);
}

export async function readMacCandidateRun(runFolder: string, ancestors: readonly string[] = []): Promise<{basis: unknown; audit: ReturnType<typeof auditMacCandidateRun>}> {
  const folder = path.resolve(runFolder);
  if(ancestors.includes(folder)||ancestors.length>=16)throw new Error("MAC_CANDIDATE_AUDIT_INVALID:RESUME_CHAIN");
  await rejectSymlinks(folder);
  if (!(await lstat(folder)).isDirectory()) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:RUN_FOLDER");
  const basis = await readCandidateLocalJson(path.join(folder, "collection-parity.json"));
  const manifestPath = path.join(folder, "run-manifest.json"), manifest = await readCandidateLocalJson(manifestPath);
  const groups = (manifest.value as { groups?: unknown[] })?.groups;
  if (!Array.isArray(groups)) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:GROUP_STRUCTURE");
  const reports: Record<string, unknown> = {};
  for (const value of groups) {
    if (!value || typeof value !== "object") throw new Error("MAC_CANDIDATE_AUDIT_INVALID:GROUP_STRUCTURE");
    const group = value as { group?: unknown; mode?: unknown; report?: unknown };
    // Collection paths are validated too, but never read as runtime execution.
    const filename = resolveCandidateReportPath(folder, group.report, group.group as number);
    if (filename && group.mode === "execution") reports[path.basename(filename)] = (await readCandidateLocalJson(filename)).value;
  }
  if ((await readCandidateLocalJson(manifestPath)).text !== manifest.text) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:SNAPSHOT_CHANGED");
  let audit = auditMacCandidateRun(basis.value, manifest.value, reports);
  const resumeFrom=(manifest.value as {resumeFrom?:unknown}).resumeFrom;
  if(resumeFrom!==undefined&&resumeFrom!==null) {
    const previousFolder=resolveMacCandidateResumeFolder(resumeFrom);
    const previous=await readMacCandidateRun(previousFolder,[...ancestors,folder]);
    const previousSources=(await readCandidateLocalJson(path.join(previousFolder,"transform-manifest.json"))).value as {files:unknown};
    const currentSources=(await readCandidateLocalJson(path.join(folder,"transform-manifest.json"))).value as {files:unknown};
    planMacCandidateResume({previousBasis:previous.basis,audit:previous.audit,currentMappedKeys:(basis.value as {mappedKeys:unknown}).mappedKeys,
      previousSourceHashes:previousSources.files,currentSourceHashes:currentSources.files});
    audit=mergeMacCandidateAudits(previous.audit,audit);
  }
  if ((await readCandidateLocalJson(manifestPath)).text !== manifest.text) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:SNAPSHOT_CHANGED");
  return { basis: basis.value, audit };
}
