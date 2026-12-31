import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { SAVE_RESTART_SCENARIOS,evaluateSaveRestart,type SaveRestartScenario } from "../../../src/scenarios/ms-macos-save-restart.js";

export const scope = { runId:"d33ce1f8-6ced-45ab-8a67-fd5b57ae021a", artifactRoot:path.resolve("/tmp/mac-case"),
  documents:{Excel:path.resolve("/tmp/mac-case/book.xlsx"),PowerPoint:path.resolve("/tmp/mac-case/deck.pptx")} };
export const evaluate = (s: SaveRestartScenario, receipt: Record<string,unknown>) => evaluateSaveRestart(s,receipt,scope);
export function complete(s: SaveRestartScenario): Record<string, unknown> {
  return {evidence_binding:{runId:scope.runId,scenarioId:s.id,artifactRoot:scope.artifactRoot,documentBefore:scope.documents[s.host],documentAfter:scope.documents[s.host]},host:s.host,native_input:true,before_cells:[87,178,76],edited_cells:[s.edited,178,76],
    edited_total:s.edited+254,host_after_save_value:s.edited,disk_write_before_quit:true,
    pid_before:100,pid_after:200,same_document:true,restored_value:s.edited,restored_total:s.edited+254,
    editable_after_restart:true,restored_cells:[s.edited,178,76],object_count_preserved:true,
    aspect_ratio_preserved:true,second_saved_value:s.edited_again,second_saved_total:s.edited_again+254,second_disk_write:true};
}
export const pp=SAVE_RESTART_SCENARIOS[0], excel=SAVE_RESTART_SCENARIOS[1];

export const execute = promisify(execFile);