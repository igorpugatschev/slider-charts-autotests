
import { expect,test } from "@playwright/test";
import { withServer } from "../../../../../shared-tests/shared/unit/r7/macos-application.support.js";
import { readMacTargets } from "../../../../../src/r7/macos/r7-application.js";
export function register04(){

test("Mac discovery получает список targets через прямой loopback", async () => {
  await withServer((_request, response) => {
    response.end(JSON.stringify([{ type: "page", url: "file:///test", title: "fixture" }]));
  }, async port => {
    expect(await readMacTargets(port)).toEqual([{ type: "page", url: "file:///test", title: "fixture" }]);
  });
});
}

export function register05(){

test("Mac discovery отклоняет HTTP ошибку", async () => {
  await withServer((_request, response) => { response.writeHead(503); response.end("[]"); }, async port => {
    await expect(readMacTargets(port)).rejects.toThrow("CDP_HTTP_503");
  });
});
}

export function register06(){

test("Mac discovery отклоняет неправильный JSON и форму ответа", async () => {
  for (const body of ["broken", "{}"] ) {
    await withServer((_request, response) => response.end(body), async port => {
      await expect(readMacTargets(port)).rejects.toThrow();
    });
  }
});
}

export function register07(){

test("Mac discovery ограничивает размер ответа", async () => {
  await withServer((_request, response) => response.end("x".repeat(1_048_577)), async port => {
    await expect(readMacTargets(port)).rejects.toThrow("CDP_RESPONSE_TOO_LARGE");
  });
});
}

export function register08(){

test("Mac discovery завершает зависшее соединение по deadline", async () => {
  await withServer(() => undefined, async port => {
    await expect(readMacTargets(port)).rejects.toThrow("CDP_DISCOVERY_TIMEOUT");
  });
});
}
