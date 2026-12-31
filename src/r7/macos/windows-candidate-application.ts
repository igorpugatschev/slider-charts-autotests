import { currentMacWorkspace } from "../../macos/scenario-workspace.js";
import { randomUUID } from "node:crypto";
import { registerMacCandidateOwner } from "./candidate-process-backend.js";
import type { CdpConnection } from "../windows/r7-application.js";
import type { TestInfo } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadR7Options, type R7Options } from "../../config/r7-options.js";
import { createBlankPresentation } from "../../presentation/blank-presentation.js";
import { MacR7Application, macR7Executable, type MacR7Session } from "./r7-application.js";
import { verifyMacPayload } from "./payload-identity.js";
export type { R7Session } from "../windows/r7-application.js";

let active: MacR7Session | undefined;
export function loadMacCandidateOptions(): R7Options {
  return { ...loadR7Options(), enabled: process.env.SLIDER_R7_MAC_ENABLED === "true",
    executablePath: macR7Executable, artifactRoot: currentMacWorkspace().artifactRoot, startupTimeoutMs:45_000 };
}
// Единственная GUI lane; исходные Windows specs и их launcher не изменяются.
export class R7Application {
  constructor(private readonly options: R7Options) {}
  async openPresentation(file: string) {
    if (process.platform !== "darwin" || !this.options.enabled) throw new Error("MAC_CANDIDATE_DISABLED");
    await mkdir(this.options.artifactRoot, { recursive:true });
    const identity = await verifyMacPayload(process.env.SLIDER_R7_MAC_PAYLOAD_MANIFEST ?? path.resolve("artifacts/r7-macos/mac-payload-reference.json"));
    if (!identity.plugin.matches || !identity.service.matchesKnownPackage) throw new Error("MAC_PAYLOAD_MISMATCH");
    const session = await new MacR7Application({ ...this.options, executablePath:macR7Executable }).openPresentation(file);
    active = session;
    try {
    const unregister=await registerMacCandidateOwner({pid:session.pid,artifactRoot:this.options.artifactRoot,
      debugPort:this.options.debugPort,close:options=>session.close(options)});
    const close=session.close.bind(session);
    session.close=async options=>{try{await close(options);}finally{unregister();if(active===session)active=undefined;}};
    await writeFile(`${file}.mac-payload.json`, JSON.stringify(identity,null,2));
    return session;
    } catch (error) { await session.close({ save: false }); throw error; }
  }
  async launchNewPresentation() {
    await mkdir(this.options.artifactRoot,{recursive:true});
    const file=path.join(this.options.artifactRoot,`new-${randomUUID()}.pptx`);
    await createBlankPresentation(file);
    return this.openPresentation(file);
  }
}
export async function saveMacPresentation() {
  if (!active) throw new Error("MAC_SESSION_REQUIRED");
  await active.savePresentationThroughMenu();
}

// Crash/recovery specs требуют отдельного Mac owner/discovery oracle.
// Явная ошибка не позволяет незаметно запустить PowerShell на Mac.
export class WindowsTargetDiscovery {
  async owner(port:number): Promise<never> { void port; throw new Error("MAC_DISCOVERY_ADAPTER_REQUIRED"); }
  async waitForPresentation(port:number,timeout:number,title?:string): Promise<never> { void [port,timeout,title]; throw new Error("MAC_DISCOVERY_ADAPTER_REQUIRED"); }
}

export function recordWindowsExpectedFailure(info: TestInfo, condition: boolean, reason?: string) {
  if (condition) info.annotations.push({type:"windows-expected-failure",description:reason ?? "Windows annotation; Mac ожидается независимо"});
}


/** Mac context menu появляется на press: сначала обычное native выделение. */
export async function macPreselectedContextClick(cdp: CdpConnection, x: number, y: number) {
  if(!Number.isFinite(x)||!Number.isFinite(y))throw new Error("MAC_CONTEXT_COORDINATES_INVALID");
  await cdp.dispatchMouseClick(x,y);
  const deadline=Date.now()+3000;
  let selected=false;
  while(Date.now()<deadline) {
    selected=await cdp.evaluate<boolean>(`(() => {
      const outer=document.querySelector('iframe[name="frameEditor"]');
      const frame=outer?.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
      const win=frame?.contentWindow;
      const chart=win?.SliderChartEditor?.registry.getEditorController().getChartController().currentChart;
      const selection=chart?.$selection?.selection;
      win.__qaMacContextGesture={mechanism:'native-left-selection-then-native-RMB',selectionType:selection?.type??null};
      return selection?.type==='element';
    })()`);
    if(selected)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  if(!selected)throw new Error("MAC_CONTEXT_PRESELECTION_NOT_READY");
  await cdp.dispatchMouseContextClick(x,y);
  const menuDeadline=Date.now()+3000;
  while(Date.now()<menuDeadline) {
    const ready=await cdp.evaluate<boolean>(`(() => {
      const outer=document.querySelector('iframe[name="frameEditor"]');
      const frame=outer?.contentDocument.querySelector('iframe[name="pluginFrameEditor"]');
      const doc=frame?.contentDocument,win=frame?.contentWindow;
      return [...(doc?.querySelectorAll('.radial-menu .menu-option_content')??[])].some(e=>{
        const r=e.getBoundingClientRect(),style=win.getComputedStyle(e);
        return !e.classList.contains('menu-option_content__invisible')&&!e.classList.contains('menu-option_content__disabled')&&r.width>0&&r.height>0&&style.visibility!=='hidden'&&style.display!=='none';
      });
    })()`);
    if(ready)return;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error("MAC_CONTEXT_MENU_NOT_READY");
}
