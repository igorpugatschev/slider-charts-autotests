import { expect, test } from "@playwright/test";

import {
  buildLaunchCommand,
  buildScpArgs,
  buildSshArgs,
  mapCdpUrl,
  parsePsProcesses,
  parseSsListeners,
  resolveLinuxR7Config
} from "../../../../../src/r7/linux/linux-host.js";
import { LinuxProcessBackend } from "../../../../../src/r7/linux/process-backend.js";

test("конфигурация Linux-хоста берётся из окружения и остаётся переносимой", () => {
  const config = resolveLinuxR7Config({
    env: {
      SLIDER_R7_LINUX_HOST: "127.0.0.1",
      SLIDER_R7_LINUX_PORT: "2201",
      SLIDER_R7_LINUX_USER: "slider",
      SLIDER_R7_LINUX_KEY: "../provision/id_ed25519",
      SLIDER_R7_LINUX_DISPLAY: ":99"
    }
  });

  expect(config.host).toBe("127.0.0.1");
  expect(config.port).toBe(2201);
  expect(config.user).toBe("slider");
  expect(config.display).toBe(":99");
  expect(config.keyPath.endsWith("id_ed25519")).toBe(true);
});

test("без явных значений конфигурация содержит безопасные значения по умолчанию", () => {
  const config = resolveLinuxR7Config({ env: {} });

  expect(config.host).toBe("127.0.0.1");
  expect(config.port).toBe(2201);
  expect(config.user).toBe("slider");
  expect(config.display).toBe(":99");
});

test("аргументы ssh несут ключ, порт и отключение строгой проверки хоста", () => {
  const config = resolveLinuxR7Config({ env: { SLIDER_R7_LINUX_KEY: "C:\\keys\\id" } });

  const args = buildSshArgs(config, "echo ok");

  expect(args).toEqual(expect.arrayContaining(["-p", "2201", "-i", "C:\\keys\\id"]));
  expect(args).toEqual(expect.arrayContaining(["-o", "StrictHostKeyChecking=no"]));
  expect(args[args.length - 1]).toBe("echo ok");
  expect(args).toContain("slider@127.0.0.1");
});

test("аргументы scp копируют в гостя и обратно", () => {
  const config = resolveLinuxR7Config({ env: {} });

  const toGuest = buildScpArgs(config, "C:\\local\\a.deb", "/home/slider/a.deb");
  expect(toGuest).toEqual(expect.arrayContaining(["-P", "2201"]));
  expect(toGuest).toContain("slider@127.0.0.1:/home/slider/a.deb");
});

test("команда запуска редактора поднимает его в фоне с DISPLAY", () => {
  const command = buildLaunchCommand("/usr/bin/r7-office", ["--ascdesktop-support-debug-info"], ":99");

  expect(command).toContain("DISPLAY=:99");
  expect(command).toContain("/usr/bin/r7-office");
  expect(command).toContain("--ascdesktop-support-debug-info");
  expect(command).toContain("&");
  expect(command).toContain("echo $!");
});

test("разбор ss находит владельца loopback-порта", () => {
  const output = [
    'State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process',
    'LISTEN 0      511        127.0.0.1:8080       0.0.0.0:*     users:(("r7-office",pid=4242,fd=31))'
  ].join("\n");

  const listeners = parseSsListeners(output);

  expect(listeners).toHaveLength(1);
  expect(listeners[0]).toEqual({ pid: 4242, address: "127.0.0.1:8080", port: 8080, command: "r7-office" });
});

test("разбор ss игнорирует строки без владельца и не-loopback адреса", () => {
  const output = [
    'LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=700,fd=3))',
    'LISTEN 0 128 *:8080 *:* users:(("r7-office",pid=4242,fd=31))'
  ].join("\n");

  const listeners = parseSsListeners(output);

  expect(listeners).toHaveLength(1);
  expect(listeners[0]?.pid).toBe(700);
});

test("разбор ps находит процессы по точному исполняемому файлу", () => {
  const output = [
    "  4242 /usr/bin/r7-office",
    "  4243 /usr/bin/r7-office --type=renderer",
    "    1 /sbin/init"
  ].join("\n");

  const pids = parsePsProcesses(output, "/usr/bin/r7-office");

  expect(pids).toEqual([4242, 4243]);
});

test("CDP-адрес переписывается на локальный порт туннеля", () => {
  const mapped = mapCdpUrl("ws://127.0.0.1:8080/devtools/page/ABC", 18080);

  expect(mapped).toBe("ws://127.0.0.1:18080/devtools/page/ABC");
});

test("CDP-адрес с другим хостом отклоняется", () => {
  expect(() => mapCdpUrl("ws://10.0.2.15:8080/devtools/page/ABC", 18080)).toThrow(/CDP_ENDPOINT_UNKNOWN/);
});

test("завершение процесса эскалирует до SIGKILL, если SIGTERM не сработал", async () => {
  // CEF игнорирует SIGTERM: без SIGKILL следующий запуск упирается в
  // single-instance lock и молча завершается.
  const commands: string[] = [];
  let alive = true;
  let now = 0;
  const host = {
    exec: async (command: string) => {
      commands.push(command);
      if (command.startsWith("kill -KILL")) alive = false;
      if(command.includes("/stat"))return {code:0,stdout:alive?"/opt/r7-office/desktopeditors/DesktopEditors\n4242 (editor) "+["S",...Array.from({length:18},()=>"0"),"12345"].join(" "):"",stderr:""};
      if (command.includes("readlink /proc/")) {
        return { code: 0, stdout: alive ? "/opt/r7-office/desktopeditors/DesktopEditors" : "", stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    }
  };
  const backend = new LinuxProcessBackend(host as never, {
    host: "127.0.0.1",
    port: 2201,
    user: "slider",
    keyPath: "/tmp/id",
    display: ":99",
    executable: "/opt/r7-office/desktopeditors/DesktopEditors"
  }, {now:()=>now,sleep:async(milliseconds:number)=>{now+=milliseconds;}});

  await backend.terminate(4242);

  expect(commands.some(command => command.startsWith("kill -TERM 4242"))).toBe(true);
  expect(commands.some(command => command.startsWith("kill -KILL 4242"))).toBe(true);
});
