import { readFile } from "node:fs/promises";
export {candidateHangRecoveryEligible as eligible} from '../../../../src/macos/candidate-recovery.js';

// Статический контракт команды отдельно от проверки допуска.
export const source=await readFile(new URL("../../../scripts/run-r7-macos-windows-candidates.ts",new URL("../../../../tests/unit/r7/mac-candidate-hang-runner.spec.ts", import.meta.url).href),"utf8");
export function basis(status="failed"){return{flag:true,mode:"execution",enabled:true,isolationError:false,after:{status:"blocked",pids:[41]},report:{suites:[{specs:[{tests:[{results:[{status}]}]}]}],errors:[]}};}
