
import { expect,test } from "@playwright/test";
import { child } from "../../../../shared-tests/shared/unit/async-subprocess.support.js";
export function register08(){
test("timeout остаётся interrupted даже если SIGTERM handler возвращает0", async () => {
  test.skip(process.platform === "win32", "POSIX signal handler");
  const result = await child('process.on("SIGTERM",()=>process.exit(0));setInterval(()=>{},1000)', { timeoutMs: 300 });
  expect(result.timedOut).toBe(true); expect(() => process.kill(result.pid!, 0)).toThrow();
});
}

export function register13(){

test("SIGTERM-ignoring child завершается после grace без преждевременного resolve", async () => {
  test.skip(process.platform === "win32", "POSIX escalation");
  const controller = new AbortController();
  const result = await child('process.on("SIGTERM",()=>{});console.log("ready");setInterval(()=>{},1000)', {
    signal: controller.signal, killGraceMs: 40,
    onOutput: event => { if (event.text.includes("ready")) controller.abort(); }
  });
  expect(result).toMatchObject({ aborted: true, signal: "SIGKILL" });
  expect(() => process.kill(result.pid!, 0)).toThrow();
});
}
