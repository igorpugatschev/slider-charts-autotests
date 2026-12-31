/** Физический аудит по отдельно сохранённым expected/reference, без GUI. */
import path from "node:path";
import { realpath } from "node:fs/promises";
import { readMacEvidenceFile, verifyMacEvidenceReceipt, type MacEvidenceExpected, type MacEvidenceReference } from "../src/macos/evidence-verifier.js";
async function main(): Promise<void> {
  const args=process.argv.slice(2);
  if(args.length!==2 || args[0]!=="--expected")throw new Error("Укажите --expected PATH к независимому контексту запуска");
  const absolute=path.resolve(args[1]!), folder=await realpath(path.dirname(absolute));
  const file=path.join(folder,path.basename(absolute));
  const input=JSON.parse((await readMacEvidenceFile(path.dirname(file),file,true)).text!) as {reference:MacEvidenceReference;expected:MacEvidenceExpected};
  const result=await verifyMacEvidenceReceipt(input.reference,input.expected);
  console.log(JSON.stringify({layer:"PHYSICAL_INTEGRITY",...result},null,2));
}
await main().catch(()=>{console.error("MAC_EVIDENCE_AUDIT_REJECTED");process.exitCode=1;});
