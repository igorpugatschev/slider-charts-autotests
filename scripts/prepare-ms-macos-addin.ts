/** Подготовка после установки: открытый собственный документ и явные opt-in в owner JSON. */
import {readFile, writeFile} from "node:fs/promises";
import {ensureMacOfficeAddin, type MacAddinOwner} from "../src/scenarios/ms-macos-addin-startup.js";

async function main() {
  const args=process.argv.slice(2);
  if(args.length!==4 || args[0]!=="--owner" || !args[1] || args[2]!=="--evidence" || !args[3])
    throw Error("Укажите --owner OWNER_JSON --evidence NEW_RESULT_JSON");
  const owner: unknown=JSON.parse(await readFile(args[1],"utf8"));
  if(!owner || typeof owner!=="object" || Array.isArray(owner))throw Error("OFFICE_OWNER_INVALID");
  // Резервируем evidence до GUI: существующий отчёт никогда не перезаписывается.
  await writeFile(args[3],JSON.stringify({status:"STARTED",at:new Date().toISOString()}),{flag:"wx",mode:0o600});
  try {
    const result=await ensureMacOfficeAddin(owner as MacAddinOwner);
    await writeFile(args[3],JSON.stringify(result,null,2));
    console.log(JSON.stringify({status:result.status,route:result.route,host:result.host,evidence:args[3]}));
  } catch(error) {
    await writeFile(args[3],JSON.stringify({status:"FAILED",error:String(error)},null,2));
    throw error;
  }
}
process.exitCode=await main().then(()=>0,(error:unknown)=>{console.error(String(error));return 1;});
