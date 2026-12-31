import { verifyMacEvidenceReceipt, readMacEvidenceFile, type MacEvidenceReference } from "../macos/evidence-verifier.js";
/** Аудит доказательств Office Mac; не запускает GUI. */
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
export interface MacEvidenceScope {
  runId: string; artifactRoot: string; startedAt?: string;
  proofs?: Record<"beforeRestart" | "afterRestart" | "secondSave", MacEvidenceReference>;
  documents: Record<"Excel" | "PowerPoint", string>;
}
export function validMacEvidenceScope(scope: MacEvidenceScope): boolean {
  if (!scope || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(scope.runId) ||
      typeof scope.artifactRoot !== "string" || !path.isAbsolute(scope.artifactRoot) ||
      path.resolve(scope.artifactRoot) !== scope.artifactRoot || !scope.documents) return false;
  return (["Excel", "PowerPoint"] as const).every(host => {
    const file=scope.documents[host];
    if (typeof file !== "string" || path.resolve(file) !== file || path.extname(file) !== (host === "Excel" ? ".xlsx" : ".pptx")) return false;
    const relative=path.relative(scope.artifactRoot, file);
    return !!relative && !relative.startsWith("..") && !path.isAbsolute(relative);
  });
}
export interface SaveRestartScenario {
  id: string; host: "PowerPoint" | "Excel"; suffix: string;
  initial: number; edited: number; edited_again: number; steps: readonly string[];
}
function scenario(host: SaveRestartScenario["host"], edited: number, again: number): SaveRestartScenario {
  return { id: `MS-MAC-${host === "Excel" ? "EXCEL" : "PP"}-SAVE-RESTART-001`,
    host, suffix: host === "Excel" ? ".xlsx" : ".pptx", initial: 87, edited, edited_again: again,
    steps: ["Открыть собственную копию документа и выделить диаграмму",
      "Открыть редактор: B2=87, B3=178, B4=76", `Заменить B2 на ${edited}, Enter`,
      `Проверить значение ${edited} и итог ${edited + 254}`,
      "SaveChart; дождаться закрытия редактора, проверить изображение",
      "Save host; дождаться записи и зафиксировать SHA256",
      "Штатно завершить собственный процесс Office",
      "Открыть тот же файл; подтвердить новый PID",
      "Проверить изображение, число объектов и пропорции",
      "Открыть прежний объект; проверить B2/B3/B4",
      `Заменить B2 на ${again}; SaveChart и Save host`, "Проверить вторую запись на диск"] };
}
export const SAVE_RESTART_SCENARIOS = [scenario("PowerPoint", 123, 124), scenario("Excel", 135, 136)] as const;
export type AuditStatus = "PASS" | "FAIL" | "NOT_TESTED";
export async function evaluateSaveRestart(s: SaveRestartScenario, receipt: Record<string, unknown>, scope?: MacEvidenceScope) {
  receipt=structuredClone(receipt);
  scope=scope ? structuredClone(scope) : undefined;
  const checks: {check: string; status: AuditStatus}[] = [];
  const check = (name: string, actual: unknown, expected: unknown) => {
    const status: AuditStatus = actual == null ? "NOT_TESTED" : isDeepStrictEqual(actual, expected) ? "PASS" : "FAIL";
    checks.push({ check: name, status });
  };
  if (!scope) checks.push({ check: "evidence_binding", status: "NOT_TESTED" });
  else {
    check("expected_scope_valid", validMacEvidenceScope(scope), true);
    check("evidence_binding", receipt.evidence_binding, {
      runId: scope.runId, scenarioId: s.id, artifactRoot: scope.artifactRoot,
      documentBefore: scope.documents?.[s.host], documentAfter: scope.documents?.[s.host]
    });
  }
  if (!scope?.startedAt || !scope.proofs) checks.push({check:"physical_files",status:"NOT_TESTED"});
  else {
    try {
      const snapshots: string[]=[];
      let previousAt=0;
      for (const phase of ["beforeRestart","afterRestart","secondSave"] as const) {
        const actual=await verifyMacEvidenceReceipt(scope.proofs[phase],{
          runId:scope.runId,scenarioId:s.id,artifactRoot:scope.artifactRoot,startedAt:scope.startedAt,
          host:s.host,documentPath:scope.documents[s.host],phase
        });
        const at=Date.parse(actual.recordedAt);
        if (at<previousAt) throw new Error("MAC_EVIDENCE_PHASE_ORDER");
        previousAt=at;
        const snapshot=actual.files.find(file=>file.role==="document-snapshot");
        if(!snapshot)throw new Error("MAC_EVIDENCE_DOCUMENT_SNAPSHOT_REQUIRED");
        snapshots.push(snapshot.sha256);
      }
      if(snapshots[0]!==snapshots[1])throw new Error("MAC_EVIDENCE_RESTART_DOCUMENT_CHANGED");
      const final=await readMacEvidenceFile(scope.artifactRoot,scope.documents[s.host]);
      if(final.sha256!==snapshots[2])throw new Error("MAC_EVIDENCE_FINAL_DOCUMENT_CHANGED");
      check("physical_files",true,true);
    } catch {
      check("physical_files",false,true);
    }
  }
  const old = receipt.pid_before, next = receipt.pid_after;
  const restart = old == null || next == null ? null :
    Number.isSafeInteger(old) && Number.isSafeInteger(next) && Number(old) > 0 && Number(next) > 0 && old !== next;
  const expected: Record<string, unknown> = {
    host: s.host, native_input: true, before_cells: [87,178,76], edited_cells: [s.edited,178,76],
    edited_total: s.edited + 254, host_after_save_value: s.edited, disk_write_before_quit: true,
    same_document: true, restored_value: s.edited, restored_total: s.edited + 254,
    editable_after_restart: true, restored_cells: [s.edited,178,76], object_count_preserved: true,
    aspect_ratio_preserved: true, second_saved_value: s.edited_again,
    second_saved_total: s.edited_again + 254, second_disk_write: true
  };
  for (const [key, value] of Object.entries(expected)) check(key, receipt[key], value);
  check("new_process", restart, true);
  const status: AuditStatus = checks.some(c => c.status === "FAIL") ? "FAIL" :
    checks.some(c => c.status === "NOT_TESTED") ? "NOT_TESTED" : "PASS";
  return { scenario: s.id, status, layer: "RECEIPT_AUDIT" as const, checks };
}
