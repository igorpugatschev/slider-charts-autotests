import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface VisualCandidateFile {
  name?: string;
  sha256?: string;
}

export interface VisualBaselineComparison {
  enterpriseName: string;
  freeBaselineName: string;
  candidateHashMatchesManifest: boolean;
  approvedFreeBaselineExists: boolean;
  identicalToApprovedFreeBaseline: boolean;
}

export function compareWithApprovedFreeBaselines(
  candidateDirectory: string,
  approvedFreeBaselineDirectory: string,
  files: VisualCandidateFile[]
): VisualBaselineComparison[] {
  return files.map(file => {
    const enterpriseName = file.name ?? "";
    const freeBaselineName = enterpriseName.replace(
      /^bar-enterprise-/,
      "bar-free-"
    );
    const candidatePath = path.join(candidateDirectory, enterpriseName);
    const freeBaselinePath = path.join(
      approvedFreeBaselineDirectory,
      freeBaselineName
    );
    const candidateHash = hashExistingFile(candidatePath);
    const freeBaselineHash = hashExistingFile(freeBaselinePath);
    return {
      enterpriseName,
      freeBaselineName,
      candidateHashMatchesManifest: candidateHash !== undefined &&
        candidateHash === file.sha256,
      approvedFreeBaselineExists: freeBaselineHash !== undefined,
      identicalToApprovedFreeBaseline: candidateHash !== undefined &&
        candidateHash === freeBaselineHash
    };
  });
}

function hashExistingFile(filePath: string): string | undefined {
  if (!existsSync(filePath)) return undefined;
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}
