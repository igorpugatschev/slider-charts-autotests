import { readMacCandidateRun } from "../src/r7/macos/candidate-run-reader.js";

try {
  if (process.argv.length !== 3 || !process.argv[2] || process.argv[2].startsWith("-")) throw new Error("MAC_CANDIDATE_AUDIT_INVALID:ONE_RUN_FOLDER_REQUIRED");
  const { audit } = await readMacCandidateRun(process.argv[2]);
  process.stdout.write(`${JSON.stringify(audit, null, 2)}\n`);
} catch (error) {
  const code = String(error).match(/MAC_CANDIDATE_AUDIT_INVALID:([A-Z_]+)/)?.[1] ?? "LOCAL_READ_OR_JSON";
  process.stdout.write(`${JSON.stringify({ auditStatus: "INVALID", code })}\n`);
  process.exitCode = 2;
}
