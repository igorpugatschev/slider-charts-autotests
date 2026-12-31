import { spawn } from "node:child_process";
import { once } from "node:events";
import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAsyncQueue, createMacGuiCoordinator } from "../../../../../src/macos/gui-resource.js";
import { currentMacWorkspace, withMacWorkspace } from "../../../../../src/macos/scenario-workspace.js";
import { createMacEvidenceWriter } from "../../../../../src/macos/evidence-writer.js";
import { runJsonHelper } from "../../../../../src/scenarios/ms-macos-python-helper.js";

async function temporary(action: (root: string) => Promise<void>) {
  const root=await mkdtemp(path.join(tmpdir(),"qa-mac-isolation-"));
  try { await action(root); } finally { await rm(root,{recursive:true,force:true}); }
}
const deferred = () => { let resolve!: () => void; const promise=new Promise<void>(done=>{resolve=done;}); return {promise,resolve}; };

test("две попытки получают разные документы и evidence даже при одном timestamp",async()=>{
  await temporary(async root=>{
    const identity={scenarioId:"same-case",retry:0,repeatEachIndex:0,project:"r7-macos"};
    const contexts=await Promise.all([0,1].map(async retry=>await withMacWorkspace(root,{...identity,retry},async workspace=>{
      await Promise.resolve();
      expect(currentMacWorkspace()).toEqual(workspace);
      return workspace;
    })));
    expect(new Set(contexts.map(c=>c.runId)).size).toBe(2);
    expect(new Set(contexts.map(c=>c.artifactRoot)).size).toBe(2);
    for(const context of contexts)expect(JSON.parse(await readFile(path.join(context.artifactRoot,"case-identity.json"),"utf8"))).toEqual(context);
    expect(()=>currentMacWorkspace()).toThrow("MAC_SCENARIO_WORKSPACE_REQUIRED");
  });
});

test("case сохраняет lease между restart и пропускает следующий case только после cleanup",async()=>{
  await temporary(async root=>{
    const gui=createMacGuiCoordinator(root), other=createMacGuiCoordinator(root), events:string[]=[];
    const ready=deferred(), finish=deferred();
    const first=gui.run("r7",async()=>{
      events.push("open"); await (await gui.hold("session1"))(); events.push("quit");
      ready.resolve(); await finish.promise;
      await (await gui.hold("session2"))(); events.push("reopen"); events.push("cleanup");
    });
    await ready.promise;
    const second=gui.run("office",async()=>{events.push("office");});
    await expect(other.hold("another-root-office")).rejects.toThrow("MAC_GUI_RESOURCE_CONFLICT");
    finish.resolve(); await Promise.all([first,second]);
    expect(events).toEqual(["open","quit","reopen","cleanup","office"]);
  });
});

test("внешняя operation не блокирует helper активного case",async()=>{
  await temporary(async root=>{
    const gui=createMacGuiCoordinator(root), ready=deferred(), proceed=deferred(), events:string[]=[];
    const first=gui.run("case",async()=>{
      ready.resolve(); await proceed.promise;
      await gui.operation("inner",async()=>{events.push("inner");});
    });
    await ready.promise;
    const outside=gui.operation("outside",async()=>{events.push("outside");});
    proceed.resolve(); await Promise.all([first,outside]);
    expect(events).toEqual(["inner","outside"]);
  });
});

test("GUI queue FIFO, ошибка не отравляет очередь; quarantine блокирует новый запуск",async()=>{
  await temporary(async root=>{
    const queue=createAsyncQueue(), events:number[]=[];
    const results=await Promise.allSettled([1,2,3].map(n=>queue.run(async()=>{events.push(n);if(n===2)throw new Error("case failed");return n;})));
    expect(events).toEqual([1,2,3]);expect(results.map(r=>r.status)).toEqual(["fulfilled","rejected","fulfilled"]);
    const gui=createMacGuiCoordinator(root);
    await expect(gui.run("failed",async()=>{throw new Error("failure");})).rejects.toThrow("failure");
    await gui.run("next",async()=>{});
    await gui.run("quarantine-case",async()=>{
      await gui.quarantine("OWNED_CLEANUP_FAILED");
      await expect(gui.operation("after-failed-cleanup",async()=>{})).rejects.toThrow("MAC_GUI_RESOURCE_QUARANTINED");
    });
    await expect(gui.run("next",async()=>{})).rejects.toThrow("MAC_GUI_RESOURCE_QUARANTINED");
  });
});

test("late task теряет право на GUI после выхода case",async()=>{
  await temporary(async root=>{
    const gui=createMacGuiCoordinator(root), gate=deferred();let late!:Promise<void>;
    await gui.run("case",async()=>{
      late=(async()=>{await gate.promise;await gui.operation("late",async()=>{});})();
    });
    gate.resolve();await expect(late).rejects.toThrow("MAC_GUI_SCOPE_EXPIRED");
  });
});

test("повторные session receipts сохраняют immutable history, latest не выходит из workspace",async()=>{
  await temporary(async root=>{
    const file=path.join(root,"document.pptx.startup.json");
    const first=createMacEvidenceWriter(root), second=createMacEvidenceWriter(root);
    await first(file,"old PID");await first(file,"late registration");await second(file,"new PID");
    const folders=await readdir(path.join(root,"sessions"));
    const history:string[]=[];
    for(const folder of folders)for(const name of await readdir(path.join(root,"sessions",folder)))history.push(await readFile(path.join(root,"sessions",folder,name),"utf8"));
    expect(history.sort()).toEqual(["old PID","late registration","new PID"].sort());
    expect(await readFile(file,"utf8")).toBe("new PID");
    await expect(first(path.join(root,"../foreign.json"),"no")).rejects.toThrow("MAC_EVIDENCE_OUTSIDE_WORKSPACE");
  });
});

test("helper timeout ждёт close собственного процесса; ошибка не мешает следующему",async()=>{
  await expect(runJsonHelper(process.execPath,["-e","setInterval(()=>{},1000)"],{}, {timeoutMs:50,outputBytes:100})).rejects.toThrow("PYTHON_HELPER_TIMEOUT");
  await expect(runJsonHelper(process.execPath,["-e","process.stdout.write('x'.repeat(10000));setInterval(()=>{},1000)"],{}, {timeoutMs:5000,outputBytes:100})).rejects.toThrow("PYTHON_HELPER_OUTPUT_LIMIT");
  expect(await runJsonHelper(process.execPath,["-e","process.stdout.write(JSON.stringify({ok:true}))"],{})).toEqual({ok:true});
  await expect(runJsonHelper(process.execPath,["-e","process.stdout.write('null')"],{})).rejects.toThrow("PYTHON_HELPER_PROTOCOL");
});


test("отдельный Node-процесс не обходит общую GUI lane",async()=>{
  await temporary(async root=>{
    const module=new URL("../../../src/macos/gui-resource.ts",new URL("../../../../../tests/unit/framework/mac-scenario-isolation.spec.ts", import.meta.url).href).href;
    const script=`import { createMacGuiCoordinator } from ${JSON.stringify(module)};
      const release=await createMacGuiCoordinator(process.argv[1]).hold('child-office');
      process.stdout.write('ready');for await (const chunk of process.stdin) {void chunk;break;}await release();`;
    const child=spawn(process.execPath,["--import","tsx","--input-type=module","-e",script,root],{stdio:["pipe","pipe","pipe"]});
    const closed=once(child,"close");child.stderr.resume();
    try {
      const [ready]=await once(child.stdout,"data");expect(String(ready)).toBe("ready");
      await expect(createMacGuiCoordinator(root).hold("parent-r7")).rejects.toThrow("MAC_GUI_RESOURCE_CONFLICT");
      child.stdin.end("done");expect((await closed)[0]).toBe(0);
      await (await createMacGuiCoordinator(root).hold("after-close"))();
    } finally {if(child.exitCode===null){child.kill("SIGKILL");await closed;}}
  });
});
