import { realpath } from "node:fs/promises";
import path from "node:path";
import { readMacEvidenceFile } from "../src/macos/evidence-verifier.js";
async function inputJson(filename: string): Promise<unknown> {
  const absolute=path.resolve(filename), root=await realpath(path.dirname(absolute));
  return JSON.parse((await readMacEvidenceFile(root,path.join(root,path.basename(absolute)),true)).text!);
}
import { SAVE_RESTART_SCENARIOS, evaluateSaveRestart, type MacEvidenceScope } from "../src/scenarios/ms-macos-save-restart.js";
async function main(): Promise<number> {
  const args=process.argv.slice(2);
  if (args.length===1 && args[0]==="--list") { console.log(JSON.stringify(SAVE_RESTART_SCENARIOS,null,2)); return 0; }
  if (args[0]!=="--receipts" || !args[1] || ![2,4].includes(args.length) || args.length===4 && (args[2]!=="--scope" || !args[3]))
    throw new Error("Укажите --list или --receipts PATH [--scope EXPECTED_SCOPE_PATH]; GUI не запускается");
  const receipts: unknown = await inputJson(args[1]);
  if (!receipts || typeof receipts!=="object" || Array.isArray(receipts)) throw new Error("Некорректный объект receipts");
  // Ожидаемый контекст берётся отдельно; _scope внутри проверяемых receipts не является oracle.
  const scopes: unknown=args[3] ? await inputJson(args[3]) : undefined;
  if(scopes!==undefined && (!scopes || typeof scopes!=="object" || Array.isArray(scopes)))throw new Error("Некорректный expected scope");
  const results=[];
  for(const scenario of SAVE_RESTART_SCENARIOS) {
    const receipt=(receipts as Record<string,unknown>)[scenario.host] ?? {};
    if(!receipt || typeof receipt!=="object" || Array.isArray(receipt))throw new Error("Некорректный receipt host");
    const scope=(scopes as Partial<Record<string,MacEvidenceScope>>|undefined)?.[scenario.host];
    results.push(await evaluateSaveRestart(scenario,receipt as Record<string,unknown>,scope));
  }
  console.log(JSON.stringify(results,null,2));
  return results.every(result=>result.status==="PASS") ? 0 : 1;
}
process.exitCode=await main().catch((error:unknown)=>{console.error(String(error));return 2;});
