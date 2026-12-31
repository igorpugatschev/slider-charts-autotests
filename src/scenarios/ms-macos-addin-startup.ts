import path from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {withOfficeHelperSession, type OfficeHelperResponse} from "./ms-macos-python-helper.js";
export interface MacAddinOwner {
  host: "Excel" | "PowerPoint"; pid: number; document: string;
  allowNative: boolean; allowGlobalInput: boolean;
}
export type AddinCall = (request: Record<string, unknown>) => Promise<OfficeHelperResponse>;
interface Element {role: string; title: string}
interface Observation {elements: Element[]}
function has(state: Observation, role: string, title: string) {
  return state.elements.some(element=>element.role===role && element.title===title);
}
function ready(state: Observation) {
  return ["Создать диаграмму","Ссылки на данные"].every(title=>has(state,"AXButton",title));
}
async function startup(owner: MacAddinOwner, call: AddinCall, limits: {timeoutMs:number;intervalMs:number}) {
  const steps: {action:string;control?:string;response:OfficeHelperResponse}[]=[];
  const step=async(action:string,control?:string)=>{
    const response=await call({action,control,host:owner.host,pid:owner.pid,path:owner.document,
      allowNative:true,globalInput:true});
    steps.push({action,control,response});
    if(!response.ok)throw Error(response.error??"OFFICE_ADDIN_STARTUP_FAILED");
    return response.result;
  };
  const observe=async()=>await step("native-observe") as Observation;
  let state=await observe();
  const route=has(state,"AXRadioButton","Слайдер диаграммы")?"already-loaded":"addin-entry";
  if(route==="addin-entry") {
    if(!has(state,"AXButton","Надстройки"))await step("native-addin-control","home");
    await step("native-addin-control","addins");
    await observe(); // Новый снимок между открытием popover и действием.
    await step("native-addin-control","entry");
  }
  const deadline=Date.now()+limits.timeoutMs;
  do {
    if(route==="addin-entry")state=await observe();
    if(has(state,"AXRadioButton","Слайдер диаграммы") && !ready(state)) {
      await step("native-addin-control","ribbon");
      state=await observe();
    }
    if(ready(state))return {status:"UI_READY" as const,route,host:owner.host,pid:owner.pid,steps};
    await delay(limits.intervalMs);
    state=await observe();
  } while(Date.now()<deadline);
  throw Error("OFFICE_ADDIN_READINESS_TIMEOUT");
}
/** Шаг подготовки runner: не устанавливает пакет, не создаёт и не закрывает документ. */
export async function ensureMacOfficeAddin(owner: MacAddinOwner, call?: AddinCall,
  limits = {timeoutMs: 30_000, intervalMs: 150}) {
  if(owner.allowNative!==true || owner.allowGlobalInput!==true)throw Error("OFFICE_NATIVE_OPT_IN_REQUIRED");
  if(!["Excel","PowerPoint"].includes(owner.host) || !Number.isSafeInteger(owner.pid) || owner.pid<=0 ||
    typeof owner.document!=="string" || !path.isAbsolute(owner.document) ||
    path.extname(owner.document)!==(owner.host==="Excel"?".xlsx":".pptx"))
    throw Error("OFFICE_OWNER_INVALID");
  return call?await startup(owner,call,limits):
    await withOfficeHelperSession(async session=>await startup(owner,session,limits));
}
