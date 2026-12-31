import { randomUUID } from "node:crypto";
import { BroadcastChannel, Worker } from "node:worker_threads";
import { expect, test, type TestInfo } from "@playwright/test";
import { loadCoreSource, type LoadedCore, type RpcMessage, type SourceChannel } from "../../../../src/research/core-headless/source-runtime.js";

async function source(info: TestInfo): Promise<LoadedCore> {
  const core = await loadCoreSource();
  await info.attach("core-source-receipt", { body: JSON.stringify(core.receipt, null, 2), contentType: "application/json" });
  return core;
}
const firstColor = (value: unknown) => (value as { colors: unknown[] }).colors[0];
const fill = (value: string, alpha = 100) => ({ colors: [{ value, alpha }] });

for (const alpha of [0, 40, 100]) test(`ось наследует цвет и alpha=${alpha} без изменения модели`, async () => {
  const info = test.info();
  const core = await source(info);
  const defaults = fill("#808080", alpha);
  const model = {};
  const before = JSON.stringify({ defaults, model });
  expect(firstColor(core.axisColor(defaults, model))).toMatchObject({ value: "#808080", alpha });
  expect(JSON.stringify({ defaults, model })).toBe(before);
});

test("ось: тема, явный цвет, частичная прозрачность и сброс", async () => {
  const info = test.info();
  const core = await source(info);
  const defaults = fill("accent2", 60);
  expect(firstColor(core.axisColor(defaults, {}))).toMatchObject({ value: "accent2", alpha: 60 });
  expect(firstColor(core.axisColor(defaults, { borderColor: fill("#123456", 75) }))).toMatchObject({ value: "#123456", alpha: 75 });
  expect(firstColor(core.axisColor(defaults, { borderColor: { colors: [{ alpha: 0 }] } }))).toMatchObject({ value: "accent2", alpha: 0 });
  expect(firstColor(core.axisColor(defaults, { borderColor: { colors: [] } }))).toMatchObject({ value: "accent2", alpha: 60 });
  expect(firstColor(core.axisColor(defaults, { borderColor: undefined }))).toMatchObject({ value: "accent2", alpha: 60 });
});

function styleFixture(core: LoadedCore, gradient = false) {
  const theme = {
    font: { font: { size: 12, family: "Arial" }, color: fill("#101010") },
    annotations: {
      solid: { line: { borderColor: fill("#222222") } },
      gradient: { line: { borderColor: fill("accent2", 60) } },
      common: { label: { labelFormat: { font: { size: 18 }, color: fill("#abcdef") } } },
      verticalLine: {} as Record<string, unknown>,
    },
  };
  const defaults: Record<string, object> = { line: {}, diffArrow: {}, trendLine: {}, levelLine: {}, verticalLine: {} };
  const annotationsService = {
    defaults,
    getDefaults: core.runtime.getDefaults,
    setDefaults: core.runtime.setDefaults,
  };
  const controller = {
    themeService: { get: () => theme },
    contextService: { getContext: () => ({ useGradient: gradient }) },
    annotationsService,
    getAnnotationsStyle: core.runtime.getAnnotationsStyle,
    valuesStyle: { defaultLabelTypeId: 7 },
  };
  const apply = (type?: string) => core.runtime.applyAnnotationsScheme.call(controller, type);
  return { theme, defaults, apply };
}

for (const gradient of [false, true]) test(`вертикальная линия наследует общий стиль (gradient=${gradient})`, async () => {
  const info = test.info();
  const core = await source(info);
  const fixture = styleFixture(core, gradient);
  const before = JSON.stringify(fixture.theme);
  fixture.apply();
  expect(fixture.defaults.verticalLine).toMatchObject({
    borderColor: fill(gradient ? "accent2" : "#222222", gradient ? 60 : 100),
    label: { font: { size: 18, family: "Arial" }, color: fill("#abcdef") },
    labelType: 7,
  });
  expect(JSON.stringify(fixture.theme)).toBe(before);
});

test("вертикальная линия: явный стиль, смена общего и сброс override", async () => {
  const info = test.info();
  const fixture = styleFixture(await source(info));
  fixture.theme.annotations.verticalLine = { label: { labelFormat: { font: { size: 24 }, color: fill("#ff0000") } } };
  fixture.apply();
  expect(fixture.defaults.verticalLine).toMatchObject({ label: { font: { size: 24 }, color: fill("#ff0000") } });
  fixture.theme.annotations.common.label.labelFormat.font.size = 20;
  fixture.apply();
  expect(fixture.defaults.verticalLine).toMatchObject({ label: { font: { size: 24 } } });
  fixture.theme.annotations.verticalLine = {};
  fixture.apply();
  expect(fixture.defaults.verticalLine).toMatchObject({ label: { font: { size: 20 }, color: fill("#abcdef") } });
});

test("применение стиля другого типа не меняет вертикальную линию", async () => {
  const info = test.info();
  const fixture = styleFixture(await source(info));
  fixture.apply("levelLine");
  expect(fixture.defaults.verticalLine).toEqual({});
  expect(fixture.defaults.levelLine).toMatchObject({ label: { font: { size: 18 } } });
});

function channel(name: string) {
  const native = new BroadcastChannel(name);
  const sent: RpcMessage[] = [];
  const adapter: SourceChannel = {
    addEventListener: (_type, listener) => native.addEventListener("message", event => listener({ data: event.data as RpcMessage })),
    postMessage: message => { sent.push(structuredClone(message)); native.postMessage(message); },
  };
  return { native, adapter, sent };
}
function message(channel: BroadcastChannel, type: string): Promise<RpcMessage> {
  return new Promise((resolve, reject) => {
    const listener = (event: { data: unknown }): void => {
      const value = event.data as RpcMessage;
      if (value.type !== type) return;
      clearTimeout(timer);
      channel.removeEventListener("message", listener);
      resolve(value);
    };
    const timer = setTimeout(() => { channel.removeEventListener("message", listener); reject(new Error(`MESSAGE_TIMEOUT:${type}`)); }, 1500);
    channel.addEventListener("message", listener);
  });
}

for (const late of [true, false]) for (const hasLinks of [true, false]) test(`окно связей получает данные (lateWorker=${late}, links=${hasLinks})`, async () => {
  const info = test.info();
  const core = await source(info);
  const name = `links-${randomUUID()}`;
  const observer = channel(name);
  let clientChannel: ReturnType<typeof channel> | undefined;
  let worker: ReturnType<typeof channel> | undefined;
  const calls: unknown[] = [];
  const charts = hasLinks ? [{ id: "chart-a", links: [{ path: "fixture.xlsx", sheet: "Data", range: "A1:B2" }] }] : [];
  const start = () => {
    worker = channel(name);
    core.createServer(worker.adapter, { getAll: async (options: unknown) => { calls.push(options); return charts; } });
  };
  try {
    if (!late) { const ready = message(observer.native, "rpc.ready"); start(); await ready; }
    clientChannel = channel(name);
    const client = core.createClient(clientChannel.adapter);
    const observed = message(observer.native, "rpc.request");
    const pending = client.getAll({ shouldHaveLinks: hasLinks });
    await observed;
    if (late) start();
    expect(await pending).toEqual(charts);
    expect(calls).toEqual([{ shouldHaveLinks: hasLinks }]);
    expect(clientChannel.sent.filter(item => item.type === "rpc.request")).toHaveLength(late ? 2 : 1);
  } finally { clientChannel?.native.close(); observer.native.close(); worker?.native.close(); }
});

test("готовность worker не повторяет update и завершённый getAll", async () => {
  const info = test.info();
  const core = await source(info);
  const name = `links-${randomUUID()}`;
  const clientChannel = channel(name), worker = channel(name), observer = channel(name);
  const updates: unknown[] = [];
  try {
    const ready = message(observer.native, "rpc.ready");
    core.createServer(worker.adapter, { getAll: async () => [], update: async (options: unknown) => { updates.push(options); return { failed: [] }; } });
    await ready;
    const client = core.createClient(clientChannel.adapter);
    expect(await client.getAll({ shouldHaveLinks: false })).toEqual([]);
    expect(await client.update({ type: "chart", charts: [] })).toEqual({ failed: [] });
    const count = clientChannel.sent.length;
    const barrier = message(clientChannel.native, "barrier");
    worker.adapter.postMessage({ type: "rpc.ready", data: {} });
    worker.adapter.postMessage({ type: "barrier", data: {} });
    await barrier;
    expect(clientChannel.sent).toHaveLength(count);
    expect(updates).toEqual([{ type: "chart", charts: [] }]);
  } finally { clientChannel.native.close(); worker.native.close(); observer.native.close(); }
});

test("независимые книги не получают ответы соседнего worker", async () => {
  const info = test.info();
  const core = await source(info);
  const channels = [channel(`book-a-${randomUUID()}`), channel(`book-b-${randomUUID()}`)];
  const workers = channels.map(client => channel(client.native.name));
  try {
    const clients = channels.map(item => core.createClient(item.adapter));
    const requests = workers.map(worker => message(worker.native, "rpc.request"));
    const pending = clients.map(client => client.getAll({ shouldHaveLinks: true }));
    await Promise.all(requests);
    workers.forEach((worker, i) => core.createServer(worker.adapter, { getAll: async () => [{ id: `book-${i}` }] }));
    expect(await Promise.all(pending)).toEqual([[{ id: "book-0" }], [{ id: "book-1" }]]);
  } finally { channels.forEach(item => item.native.close()); workers.forEach(item => item.native.close()); }
});

test("отрицательные контроли обнаруживают прежний цвет и пропуск verticalLine", async () => {
  const axis = await loadCoreSource("axis-old-default");
  expect(firstColor(axis.axisColor(fill("#808080"), {}))).not.toMatchObject({ value: "#808080" });
  const fixture = styleFixture(await loadCoreSource("vertical-line-omitted"));
  fixture.apply();
  expect(fixture.defaults.verticalLine).not.toMatchObject({ label: { font: { size: 18 } } });
});

test("отрицательный контроль: без rpc.ready worker не объявляет готовность", async () => {
  const core = await loadCoreSource("worker-ready-omitted");
  const name = `no-ready-${randomUUID()}`, observer = channel(name), worker = channel(name);
  try {
    const ready = message(observer.native, "rpc.ready");
    core.createServer(worker.adapter, { getAll: async () => [] });
    await expect(ready).rejects.toThrow("MESSAGE_TIMEOUT:rpc.ready");
  } finally { observer.native.close(); worker.native.close(); }
});

test("поздний реальный Worker возвращает данные через source RPCServer", async () => {
  const info = test.info();
  const core = await source(info);
  const name = `thread-${randomUUID()}`, clientChannel = channel(name), observer = channel(name);
  let worker: Worker | undefined;
  try {
    const client = core.createClient(clientChannel.adapter);
    const firstRequest = message(observer.native, "rpc.request");
    const pending = client.getAll({ shouldHaveLinks: true });
    await firstRequest; // Первый запрос отправлен до существования worker: нужен handshake.
    worker = new Worker(`
      const {workerData, BroadcastChannel} = require('node:worker_threads');
      const product = {};
      const deps = name => {
        if(name === './chartsUpdateService') return {ChartsUpdateService: class {
          async getAll(options) {
            if(options.shouldHaveLinks !== true) throw Error('OPTIONS_LOST');
            return [{id: 'worker-chart'}];
          }
        }};
        if(name === './utils') return {px2office: () => {throw Error('NATIVE_OUT_OF_SCOPE')}};
        throw Error('UNEXPECTED_IMPORT');
      };
      Function('exports', 'require', 'process', 'console', workerData.code)(product, deps,
        {env: {RELEASE: true}}, {log(){}, warn(){}, error(){}});
      new product.RPCServer(new BroadcastChannel(workerData.name), {}, {}, 'svg');
    `, { eval: true, workerData: { code: core.serverCode, name } });
    const failure = new Promise<never>((_resolve, reject) => worker!.once("error", reject));
    expect(await Promise.race([pending, failure])).toEqual([{ id: "worker-chart" }]);
    expect(clientChannel.sent).toHaveLength(2);
  } finally {
    clientChannel.native.close(); observer.native.close();
    if (worker) await worker.terminate();
  }
});
