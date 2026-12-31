
import { expect,test } from "@playwright/test";
import path from "node:path";
import { complete,evaluate,excel,pp,scope } from "../../../../shared-tests/shared/unit/ms-macos-save-restart.support.js";
import { SAVE_RESTART_SCENARIOS,evaluateSaveRestart } from "../../../../src/scenarios/ms-macos-save-restart.js";
export function register01(){
for (const s of SAVE_RESTART_SCENARIOS) {
  test(`${s.host}: декларации без файлов не дают PASS`, async () => { expect((await evaluate(s,complete(s))).status).toBe("NOT_TESTED"); });
  test(`${s.host}: каждое отсутствующее поле`, async () => {
    for (const key of Object.keys(complete(s))) {const r=complete(s);delete r[key];expect((await evaluate(s,r)).status,key).toBe("NOT_TESTED");}
  });
  test(`${s.host}: 12 шагов с PID и SHA256`, async () => {expect(s.steps).toHaveLength(12);expect(s.steps.join(" ")).toContain("PID");expect(s.steps.join(" ")).toContain("SHA256");});
}
}

export function register02(){
for (const [label,s,key,value,expected] of [
  ["тот же PID",pp,"pid_after",100,"FAIL"], ["старое значение",excel,"restored_value",87,"FAIL"],
  ["картинка без модели",pp,"restored_cells",null,"NOT_TESTED"],
  ["искажение пропорций",excel,"aspect_ratio_preserved",false,"FAIL"],
  ["нет второй записи",excel,"second_disk_write",null,"NOT_TESTED"],
  ["boolean PID",pp,"pid_before",true,"FAIL"], ["строка PID",pp,"pid_before","100","FAIL"],
  ["ноль PID",pp,"pid_after",0,"FAIL"], ["число вместо true",pp,"native_input",1,"FAIL"]] as const) {
  test(label, async () => {expect((await evaluate(s,{...complete(s),[key]:value})).status).toBe(expected);});
}
}

export function register05(){

test("старые receipts без ожидаемого scope не дают PASS",async()=>{
  expect((await evaluateSaveRestart(pp,complete(pp))).status).toBe("NOT_TESTED");
});
}

export function register06(){
for(const [name,changed] of [
  ["чужой run",{runId:"5ab2d39d-e937-4dc1-9cea-774397f043fa"}],
  ["чужой сценарий",{scenarioId:excel.id}],
  ["другой файл после restart",{documentAfter:path.resolve("/tmp/mac-case/other.pptx")}],
  ["чужая папка evidence",{artifactRoot:path.resolve("/tmp/another-case")}]
] as const) {
  test(name,async()=>{
    const receipt=complete(pp);receipt.evidence_binding={...(receipt.evidence_binding as object),...changed};
    expect((await evaluate(pp,receipt)).status).toBe("FAIL");
  });
}
}

export function register07(){
test("scope с документом за пределами artifacts отклоняется",async()=>{
  expect((await evaluateSaveRestart(pp,complete(pp),{...scope,artifactRoot:path.resolve("/tmp/another-case")})).status).toBe("FAIL");
});
}
