import { editAndSaveMacOffice, type LiveOfficeCase } from "../src/scenarios/ms-macos-live.js";
import {sharedEntry} from '../src/config/shared-runner.js';
const scoped=await sharedEntry('office');
const [host,pid,document,value,evidenceRoot,...flags]=scoped?.args??process.argv.slice(2);
if (!host || !pid || !document || !value || !evidenceRoot ||
 flags.filter(flag=>!flag.startsWith("--model-id=")).length!==2 || !flags.includes("--allow-native") || !flags.includes("--allow-global-input")) {
  throw Error("USAGE: host pid document value evidenceRoot --allow-native --allow-global-input");
}
console.log(JSON.stringify(await editAndSaveMacOffice({host:host as LiveOfficeCase["host"],pid:Number(pid),
 document,value:Number(value),evidenceRoot,modelId:flags.find(flag=>flag.startsWith("--model-id="))?.slice(11),allowNative:true,allowGlobalInput:true}),null,2));
