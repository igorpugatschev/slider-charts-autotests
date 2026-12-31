import { expect, test } from "@playwright/test";

import {
  buildAlgorithmResearchRecord,
  inputDomainCases,
  parseStaticResearchRequest,
  validateAlgorithmResearchRecord
} from "../../src/research/reverse-engineering/algorithm-model.js";
import { runDotnetIlspyQuery } from "../../src/research/reverse-engineering/dotnet-ilspy-adapter.js";

test("матрица числового input содержит классы, границы и невозможные соседние значения", () => {
  const cases = inputDomainCases({ id: "opacity", kind: "number", sink: "model" });
  expect(cases.map(item => item.id)).toEqual(expect.arrayContaining([
    "positive-typical", "boundary-min", "boundary-max", "invalid-nan",
    "invalid-positive-infinity", "invalid-negative-infinity", "invalid-too-small", "invalid-too-large"
  ]));
  expect(cases.every(item => item.oracleRequired)).toBe(true);
});

test("текстовый input, достигающий WebView sink, всегда получает XSS probes", () => {
  const cases = inputDomainCases({ id: "label", kind: "text", sink: "webview-dom" });
  expect(cases.filter(item => item.category === "xss").map(item => item.value)).toEqual(expect.arrayContaining([
    "<script>sliderProbe()</script>",
    "\"><svg onload=sliderProbe()>",
    "javascript:sliderProbe()"
  ]));
});

test("record превращает input, transformation и side effect в fail-closed test obligations", () => {
  const record = buildAlgorithmResearchRecord({
    id: "R7-LABEL-001",
    payload: { binding: "UNBOUND", componentSha256: "a".repeat(64) },
    flow: {
      input: [{ id: "label", kind: "text", sink: "webview-dom" }],
      transformations: ["sanitizeLabel"],
      states: ["chart.label"],
      outputs: ["rendered-label"],
      sideEffects: ["document-save"]
    }
  });
  expect(record.status).toBe("PAYLOAD_ANALYZED_SOURCE_UNBOUND");
  expect(record.obligations.some(item => item.kind === "xss" && item.inputId === "label")).toBe(true);
  expect(record.obligations.some(item => item.kind === "restart")).toBe(true);
  expect(validateAlgorithmResearchRecord(record)).toEqual([]);
});

test("record не проходит validation без oracle, а XSS обязателен для достижимого text sink", () => {
  const record = buildAlgorithmResearchRecord({
    id: "R7-LABEL-002",
    payload: { binding: "CONFIRMED", componentSha256: "b".repeat(64) },
    flow: { input: [{ id: "label", kind: "text", sink: "webview-dom" }], transformations: [], states: [], outputs: [], sideEffects: [] }
  });
  record.obligations = record.obligations.filter(item => item.kind !== "xss");
  record.oracle = "";
  expect(validateAlgorithmResearchRecord(record)).toEqual(expect.arrayContaining([
    "RESEARCH_ORACLE_REQUIRED", "RESEARCH_XSS_OBLIGATION_MISSING:label"
  ]));
});

test("static research request допускает только явный regular payload и read-only adapter", () => {
  expect(parseStaticResearchRequest({
    adapter: "dotnet-ilspy-json",
    payloadFile: "C:\\payload\\SliderDiagram.dll",
    evidenceRoot: ".reports\\reverse-engineering",
    selectors: ["SliderDiagram.Editor.Save"]
  })).toMatchObject({ adapter: "dotnet-ilspy-json", selectors: ["SliderDiagram.Editor.Save"] });
  expect(() => parseStaticResearchRequest({
    adapter: "dotnet-ilspy-json", payloadFile: ".env", evidenceRoot: ".reports", selectors: []
  })).toThrow("RESEARCH_PAYLOAD_PATH");
  expect(() => parseStaticResearchRequest({
    adapter: "dotnet-ilspy-json", payloadFile: "C:\\payload\\x.dll", evidenceRoot: "reports", selectors: []
  })).toThrow("RESEARCH_EVIDENCE_ROOT");
});

test(".NET adapter запускает только явный local tool без shell и отвергает неуспешный декомпилятор", async () => {
  const calls: Array<{ command: string; args: readonly string[] }> = [];
  const result = await runDotnetIlspyQuery({
    tool: "C:\\tools\\ilspy.exe",
    payloadFile: "C:\\payload\\SliderDiagram.dll",
    selector: "SliderDiagram.Editor.Save"
  }, async (command, args) => {
    calls.push({ command, args });
    return { code: 0, stdout: "{\"kind\":\"method\"}", stderr: "", log: "", truncated: false, timedOut: false, aborted: false, signal: null, pid: 1 };
  });
  expect(calls).toEqual([{ command: "C:\\tools\\ilspy.exe", args: ["decompile", "C:\\payload\\SliderDiagram.dll", "--json", "--method", "SliderDiagram.Editor.Save"] }]);
  expect(result).toEqual({ kind: "method" });
  await expect(runDotnetIlspyQuery({ tool: "C:\\tools\\ilspy.exe", payloadFile: "C:\\payload\\x.dll", selector: "X" }, async () => ({ code: 1, stdout: "", stderr: "failure", log: "failure", truncated: false, timedOut: false, aborted: false, signal: null, pid: 1 })))
    .rejects.toThrow("RESEARCH_DOTNET_TOOL_FAILED");
});
