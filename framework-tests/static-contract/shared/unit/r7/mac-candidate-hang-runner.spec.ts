
import { expect,test } from "@playwright/test";
import { source } from "../../../../../shared-tests/shared/unit/r7/mac-candidate-hang-runner.support.js";
export function register05(){
test("Mac runner снимает opt-in flag до selectors/resume parser и повторно проверяет clear",()=>{
 expect(source.indexOf('selected.indexOf("--recover-owned-hangs")')).toBeLessThan(source.indexOf('selected.indexOf("--resume-from")'));
 expect(source).toContain('if(recovery.recovered)after=await processGuard();');
 expect(source).toContain('const groupStartedAt=Date.now();');
 expect(source).toContain('classification.outcome="BLOCKED_PROCESS";');
});
}
