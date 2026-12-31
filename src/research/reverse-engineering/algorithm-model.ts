/**
 * Строгая модель исследования алгоритма из source и установленного payload.
 * Она описывает test basis, но не превращает source observation в product contract.
 */
export type ResearchInputKind = "number" | "text" | "boolean" | "collection" | "object" | "unknown";
export type ResearchSink = "model" | "file" | "webview-dom" | "html" | "url" | "css" | "unknown";
export type PayloadBinding = "CONFIRMED" | "UNBOUND";
export type ResearchStatus = "PAYLOAD_SOURCE_BOUND" | "PAYLOAD_ANALYZED_SOURCE_UNBOUND";
export type ObligationKind = "positive" | "negative" | "equivalence" | "boundary" | "xss" | "restart";

export interface AlgorithmInput {
  id: string;
  kind: ResearchInputKind;
  sink: ResearchSink;
}

export interface InputDomainCase {
  id: string;
  category: "positive" | "negative" | "boundary" | "xss";
  value: string;
  oracleRequired: true;
}

export interface ResearchObligation {
  id: string;
  inputId?: string;
  kind: ObligationKind;
  basis: string;
  verdict: "NOT_RUN" | "ORACLE_REQUIRED";
}

export interface AlgorithmResearchRecord {
  schemaVersion: 1;
  id: string;
  status: ResearchStatus;
  payload: { binding: PayloadBinding; componentSha256: string };
  flow: {
    input: AlgorithmInput[];
    transformations: string[];
    states: string[];
    outputs: string[];
    sideEffects: string[];
  };
  oracle: string;
  obligations: ResearchObligation[];
}

export type StaticResearchAdapter = "dotnet-ilspy-json" | "javascript-bundle-static";
export interface StaticResearchRequest {
  adapter: StaticResearchAdapter;
  payloadFile: string;
  evidenceRoot: string;
  selectors: string[];
}

const numericCases: readonly InputDomainCase[] = [
  { id: "positive-typical", category: "positive", value: "typical finite value", oracleRequired: true },
  { id: "boundary-min", category: "boundary", value: "declared minimum", oracleRequired: true },
  { id: "boundary-min-neighbor", category: "boundary", value: "minimum - one representable step", oracleRequired: true },
  { id: "boundary-max", category: "boundary", value: "declared maximum", oracleRequired: true },
  { id: "boundary-max-neighbor", category: "boundary", value: "maximum + one representable step", oracleRequired: true },
  { id: "invalid-nan", category: "negative", value: "NaN", oracleRequired: true },
  { id: "invalid-positive-infinity", category: "negative", value: "Infinity", oracleRequired: true },
  { id: "invalid-negative-infinity", category: "negative", value: "-Infinity", oracleRequired: true },
  { id: "invalid-too-small", category: "negative", value: "Number.MIN_VALUE / underflow candidate", oracleRequired: true },
  { id: "invalid-too-large", category: "negative", value: "Number.MAX_VALUE / overflow candidate", oracleRequired: true }
];

const genericCases: readonly InputDomainCase[] = [
  { id: "positive-typical", category: "positive", value: "representative valid value", oracleRequired: true },
  { id: "negative-empty", category: "negative", value: "empty or absent value", oracleRequired: true },
  { id: "negative-wrong-type", category: "negative", value: "wrong runtime type", oracleRequired: true },
  { id: "boundary-empty", category: "boundary", value: "empty collection or minimum length", oracleRequired: true },
  { id: "boundary-large", category: "boundary", value: "maximum supported length or count", oracleRequired: true }
];

const xssCases: readonly InputDomainCase[] = [
  { id: "xss-script", category: "xss", value: "<script>sliderProbe()</script>", oracleRequired: true },
  { id: "xss-svg-event", category: "xss", value: "\"><svg onload=sliderProbe()>", oracleRequired: true },
  { id: "xss-javascript-url", category: "xss", value: "javascript:sliderProbe()", oracleRequired: true }
];

function xssReachable(input: AlgorithmInput): boolean {
  return input.kind === "text" && ["webview-dom", "html", "url", "css"].includes(input.sink);
}

/** Минимальная матрица; конкретные literal min/max добавляются после recovery predicate. */
export function inputDomainCases(input: AlgorithmInput): InputDomainCase[] {
  const cases = input.kind === "number" ? numericCases : genericCases;
  return [...cases, ...(xssReachable(input) ? xssCases : [])];
}

function obligation(input: AlgorithmInput, domain: InputDomainCase): ResearchObligation {
  const kind: ObligationKind = domain.category === "xss" ? "xss" : domain.category === "boundary" ? "boundary" : domain.category === "positive" ? "positive" : "negative";
  return {
    id: `${input.id}:${domain.id}`,
    inputId: input.id,
    kind,
    basis: domain.value,
    verdict: "ORACLE_REQUIRED"
  };
}

export function buildAlgorithmResearchRecord(input: Omit<AlgorithmResearchRecord, "schemaVersion" | "status" | "oracle" | "obligations">): AlgorithmResearchRecord {
  const obligations = input.flow.input.flatMap(item => inputDomainCases(item).map(domain => obligation(item, domain)));
  if (input.flow.sideEffects.includes("document-save")) {
    obligations.push({ id: "persistence:restart", kind: "restart", basis: "saved document must be reopened by a new owned process", verdict: "ORACLE_REQUIRED" });
  }
  return {
    ...input,
    schemaVersion: 1,
    status: input.payload.binding === "CONFIRMED" ? "PAYLOAD_SOURCE_BOUND" : "PAYLOAD_ANALYZED_SOURCE_UNBOUND",
    oracle: "ORACLE_REQUIRED",
    obligations
  };
}

export function validateAlgorithmResearchRecord(record: AlgorithmResearchRecord): string[] {
  const errors: string[] = [];
  if (record.schemaVersion !== 1 || !record.id) errors.push("RESEARCH_RECORD_INVALID");
  if (!/^[a-f0-9]{64}$/.test(record.payload.componentSha256)) errors.push("RESEARCH_PAYLOAD_SHA256_INVALID");
  if (!record.oracle.trim()) errors.push("RESEARCH_ORACLE_REQUIRED");
  for (const input of record.flow.input) {
    if (xssReachable(input) && !record.obligations.some(item => item.inputId === input.id && item.kind === "xss")) {
      errors.push(`RESEARCH_XSS_OBLIGATION_MISSING:${input.id}`);
    }
    if (!record.obligations.some(item => item.inputId === input.id && item.kind === "positive")) errors.push(`RESEARCH_POSITIVE_OBLIGATION_MISSING:${input.id}`);
    if (!record.obligations.some(item => item.inputId === input.id && item.kind === "negative")) errors.push(`RESEARCH_NEGATIVE_OBLIGATION_MISSING:${input.id}`);
    if (!record.obligations.some(item => item.inputId === input.id && item.kind === "boundary")) errors.push(`RESEARCH_BOUNDARY_OBLIGATION_MISSING:${input.id}`);
  }
  return errors;
}

const sensitivePath = /(?:^|[\\/])(?:\.env(?:\.|$)|auth\.json|[^\\/]*(?:secret|token)[^\\/]*|[^\\/]*\.(?:key|pem|p12|pfx))$/i;
function absolutePath(value: string): boolean {
  return /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(value);
}

/** Разбирает намерение исследования; исполнение отдельно и всегда через shell:false. */
export function parseStaticResearchRequest(value: unknown): StaticResearchRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("RESEARCH_REQUEST");
  const raw = value as Record<string, unknown>;
  if (!(["dotnet-ilspy-json", "javascript-bundle-static"] as const).includes(raw.adapter as StaticResearchAdapter)) throw new Error("RESEARCH_ADAPTER");
  if (typeof raw.payloadFile !== "string" || !absolutePath(raw.payloadFile) || sensitivePath.test(raw.payloadFile)) throw new Error("RESEARCH_PAYLOAD_PATH");
  if (typeof raw.evidenceRoot !== "string" || !raw.evidenceRoot.replace(/\\/g, "/").split("/").includes(".reports")) throw new Error("RESEARCH_EVIDENCE_ROOT");
  if (!Array.isArray(raw.selectors) || raw.selectors.some(item => typeof item !== "string" || !item.trim() || item.length > 512)) throw new Error("RESEARCH_SELECTORS");
  return { adapter: raw.adapter as StaticResearchAdapter, payloadFile: raw.payloadFile, evidenceRoot: raw.evidenceRoot, selectors: [...raw.selectors] as string[] };
}
