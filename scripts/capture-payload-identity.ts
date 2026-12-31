import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { captureInstalledPayloadIdentity, parseDeclaredPayloadMetadata, parseTrustedProvenanceRegistry, verifyPayloadSourceBinding } from "../src/payload/payload-source-binding.js";
import { readSafeMetadataFile } from "../src/payload/safe-metadata-reader.js";

interface Arguments { request: string; output: string; provenance?: string }
const SECRET_INPUT = /(^|[\\/])(?:\.env(?:\..*)?|auth\.json|[^\\/]*(?:secret|token)[^\\/]*|[^\\/]*\.(?:key|pem))$/i;

function args(values: string[]): Arguments {
  const result: Partial<Arguments> = {};
  for (let index = 0; index < values.length; index += 2) {
    const flag = values[index], value = values[index + 1];
    if (!value || !["--request", "--output", "--provenance"].includes(flag ?? "")) throw new Error("PAYLOAD_CLI_USAGE");
    const key = flag!.slice(2) as keyof Arguments;
    if (result[key] !== undefined) throw new Error("PAYLOAD_CLI_DUPLICATE_ARGUMENT");
    result[key] = path.resolve(value);
  }
  if (!result.request || !result.output) throw new Error("PAYLOAD_CLI_USAGE");
  if ([result.request, result.provenance].some(file => file && SECRET_INPUT.test(file))) {
    throw new Error("PAYLOAD_CLI_SECRET_PATH");
  }
  return result as Arguments;
}

async function boundedJson(file: string, limit: number): Promise<{ raw: Buffer; value: unknown }> {
  const raw = await readSafeMetadataFile(file, limit);
  if (!raw.length) throw new Error("PAYLOAD_CLI_INPUT_INVALID");
  try { return { raw, value: JSON.parse(raw.toString("utf8")) as unknown }; }
  catch { throw new Error("PAYLOAD_CLI_JSON_INVALID"); }
}

function stableErrorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^PAYLOAD_[A-Z0-9_]+$/.test(message) ? message : "PAYLOAD_CLI_FAILURE";
}

export async function capturePayloadIdentityCli(values: string[]): Promise<0 | 2> {
  const options = args(values);
  const root = fileURLToPath(new URL("../", import.meta.url));
  const request = await boundedJson(options.request, 1024 * 1024);
  const trust = await boundedJson(path.join(root, "configs", "payload-build-trust.json"), 1024 * 1024);
  const declared = parseDeclaredPayloadMetadata(request.value);
  const observed = await captureInstalledPayloadIdentity(declared);
  const provenance = options.provenance ? await boundedJson(options.provenance, 16 * 1024 * 1024) : undefined;
  const binding = verifyPayloadSourceBinding({ declared, observed, ...(provenance ? { provenanceBytes: provenance.raw } : {}), trustedRegistry: parseTrustedProvenanceRegistry(trust.value) });
  const report = {
    schemaVersion: 1,
    status: binding.status === "CONFIRMED" ? "BOUND" : "UNBOUND",
    declared: { evidenceClass: "DECLARED_METADATA", payloadId: declared.payloadId, payloadKind: declared.payloadKind, platform: declared.platform, host: declared.host, vendorHost: declared.vendorHost },
    observed,
    binding
  };
  await writeFile(options.output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  process.stdout.write(JSON.stringify(report) + "\n");
  return binding.status === "CONFIRMED" ? 0 : 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await capturePayloadIdentityCli(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${stableErrorCode(error)}\n`); process.exitCode = 1; }
}
