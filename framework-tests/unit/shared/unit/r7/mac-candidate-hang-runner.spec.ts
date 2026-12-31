
import { expect,test } from "@playwright/test";
import { basis,eligible } from "../../../../../shared-tests/shared/unit/r7/mac-candidate-hang-runner.support.js";
export function register01(){
test("Mac runner recovery разрешён только actual failed или timedOut report",()=>{expect(eligible(basis())).toBe(true);expect(eligible(basis("timedOut"))).toBe(true);for(const status of ["passed","skipped","interrupted","unknown"])expect(eligible(basis(status))).toBe(false);});
}

export function register02(){
test("Mac runner recovery сохраняет actual failure при дополнительных runner errors",()=>{const input=basis();input.report.errors.push({message:"cleanup failed"} as never);expect(eligible(input)).toBe(true);});
}

export function register03(){
test("Mac runner recovery выключен по умолчанию и запрещён при неизвестном owner",()=>{
 for(const override of [{flag:false},{mode:"collection"},{enabled:false},{isolationError:true},{after:{status:"clear",pids:[]}},{after:{status:"unavailable",pids:[41]}},{after:{status:"blocked",pids:[41,42]}},{after:{status:"blocked",pids:[0]}},{report:undefined},{report:{errors:[{}],suites:[]}}])expect(eligible({...basis(),...override})).toBe(false);
});
}

export function register04(){
test("Mac runner malformed report не даёт recovery",()=>{for(const report of [{suites:[null],errors:[]},{suites:[{specs:[{tests:4}]}],errors:[]},{suites:[{specs:[{tests:[{results:null}]}]}],errors:[]},{suites:[],errors:null}])expect(eligible({...basis(),report})).toBe(false);});
}
