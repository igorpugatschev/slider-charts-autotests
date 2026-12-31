import { expect, test } from "@playwright/test";

import { CdpClient } from "../../../../../src/r7/cdp/cdp-client.js";
import { FakeCdpServer } from "../../../../../tests/helpers/fake-cdp-server.js";

test("CDP: событие ошибки не теряется среди ответов и чужих событий", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);
  try {
    const capture = client.captureEvents("Runtime.exceptionThrown");
    expect(capture.events).toEqual([]);
    server.sendEvent("Runtime.consoleAPICalled", { type: "log" });
    server.sendEvent("Runtime.exceptionThrown", { exceptionDetails: { text: "fixture-error" } });
    await expect(client.evaluate<number>("21 * 2")).resolves.toBe(42);
    expect(capture.events).toEqual([{ exceptionDetails: { text: "fixture-error" } }]);
    expect(capture.dropped).toBe(0);
    capture.stop();
  } finally { await client.close(); await server.close(); }
});

test("CDP: на границе буфера сохраняет последние события и число потерь", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);
  try {
    const capture = client.captureEvents("Runtime.exceptionThrown", 2);
    for (const ordinal of [1, 2, 3]) {
      server.sendEvent("Runtime.exceptionThrown", { ordinal });
      await client.evaluate("21 * 2");
      expect(capture.events.length).toBe(Math.min(ordinal, 2));
      expect(capture.dropped).toBe(Math.max(ordinal - 2, 0));
    }
    expect(capture.events).toEqual([{ ordinal: 2 }, { ordinal: 3 }]);
  } finally { await client.close(); await server.close(); }
});

test("CDP: независимые подписки и повторная остановка не мешают друг другу", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);
  try {
    const first = client.captureEvents("Runtime.exceptionThrown", 1);
    const second = client.captureEvents("Runtime.exceptionThrown", 2);
    server.sendEvent("Runtime.exceptionThrown", { ordinal: 1 });
    await client.evaluate("21 * 2");
    first.stop(); first.stop();
    server.sendEvent("Runtime.exceptionThrown", { ordinal: 2 });
    await client.evaluate("21 * 2");
    expect(first.events).toEqual([{ ordinal: 1 }]);
    expect(second.events).toEqual([{ ordinal: 1 }, { ordinal: 2 }]);
    second.stop();
    const third = client.captureEvents("Runtime.exceptionThrown");
    first.stop();
    server.sendEvent("Runtime.exceptionThrown", { ordinal: 3 });
    await client.evaluate("21 * 2");
    expect(third.events).toEqual([{ ordinal: 3 }]);
  } finally { await client.close(); await server.close(); }
});

test("CDP: закрытие останавливает сбор, повторная подписка отвергается", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);
  try {
    const capture = client.captureEvents("Runtime.exceptionThrown");
    server.sendEvent("Runtime.exceptionThrown");
    await client.evaluate("21 * 2");
    expect(capture.events).toEqual([{}]);
    await client.close();
    capture.stop();
    expect(capture.events).toEqual([{}]);
    expect(() => client.captureEvents("Runtime.exceptionThrown")).toThrow("CDP connection closed");
  } finally { await client.close(); await server.close(); }
});

for (const limit of [0, -1, 1.5, NaN, Infinity]) {
  test(`CDP: недопустимый лимит ${limit} не создаёт буфер`, async () => {
    const server = await FakeCdpServer.start();
    const client = await CdpClient.connect(server.url);
    try {
      expect(() => client.captureEvents("Runtime.exceptionThrown", limit)).toThrow(RangeError);
      expect(() => client.captureEvents(" ", 1)).toThrow(RangeError);
      const capture = client.captureEvents("Runtime.exceptionThrown", 1);
      server.sendEvent("Runtime.exceptionThrown", { valid: true });
      await client.evaluate("21 * 2");
      expect(capture.events).toEqual([{ valid: true }]);
    } finally { await client.close(); await server.close(); }
  });
}
