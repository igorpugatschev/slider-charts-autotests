import { expect, test } from "@playwright/test";

import { CdpClient } from "../../../../../src/r7/cdp/cdp-client.js";
import { FakeCdpServer } from "../../../../../tests/helpers/fake-cdp-server.js";

test("сопоставляет CDP response с исходным request", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await expect(client.evaluate<number>("21 * 2")).resolves.toBe(42);
  } finally {
    await client.close();
    await server.close();
  }
});

test("возвращает protocol error вместе с методом и кодом", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await expect(client.call("Unknown.method")).rejects.toThrow(
      "Unknown.method: CDP -32601"
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test("отправляет mouseMoved, mousePressed и mouseReleased в координату страницы", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchMouseClick(123.5, 456.25);

    expect(server.requests.filter(request =>
      request.method === "Input.dispatchMouseEvent"
    )).toEqual([
      {
        id: 1,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseMoved",
          x: 123.5,
          y: 456.25,
          button: "none",
          clickCount: 0,
          modifiers: 0
        }
      },
      {
        id: 2,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mousePressed",
          x: 123.5,
          y: 456.25,
          button: "left",
          clickCount: 1,
          modifiers: 0
        }
      },
      {
        id: 3,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseReleased",
          x: 123.5,
          y: 456.25,
          button: "left",
          clickCount: 1,
          modifiers: 0
        }
      }
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("передаёт Ctrl modifier во все события клика", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchMouseClick(10, 20, 2);
    expect(server.requests.filter(request =>
      request.method === "Input.dispatchMouseEvent"
    ).map(request => request.params?.modifiers)).toEqual([2, 2, 2]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("отправляет нативный правый клик для открытия контекстного меню", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchMouseContextClick(321.5, 222.25);

    expect(server.requests.filter(request =>
      request.method === "Input.dispatchMouseEvent"
    )).toEqual([
      {
        id: 1,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseMoved",
          x: 321.5,
          y: 222.25,
          button: "none",
          clickCount: 0,
          modifiers: 0
        }
      },
      {
        id: 2,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mousePressed",
          x: 321.5,
          y: 222.25,
          button: "right",
          clickCount: 1
        }
      },
      {
        id: 3,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseReleased",
          x: 321.5,
          y: 222.25,
          button: "right",
          clickCount: 1
        }
      }
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("отправляет отдельное нативное наведение мыши", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchMouseMove(88.5, 144.25);

    expect(server.requests.filter(request =>
      request.method === "Input.dispatchMouseEvent"
    )).toEqual([{
      id: 1,
      method: "Input.dispatchMouseEvent",
      params: {
        type: "mouseMoved",
        x: 88.5,
        y: 144.25,
        button: "none",
        clickCount: 0,
        modifiers: 0
      }
    }]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("разделяет нативные нажатие и отпускание для drag с ожиданием", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchMouseDown(10.5, 20.25);
    await client.dispatchMouseUp(30.5, 40.25);

    expect(server.requests.filter(request =>
      request.method === "Input.dispatchMouseEvent"
    )).toEqual([
      {
        id: 1,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mousePressed",
          x: 10.5,
          y: 20.25,
          button: "left",
          clickCount: 1
        }
      },
      {
        id: 2,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseReleased",
          x: 30.5,
          y: 40.25,
          button: "left",
          clickCount: 1
        }
      }
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("удерживает кнопку мыши на всём native drag", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchMouseDrag({ x: 10, y: 20 }, { x: 30, y: 40 }, 2);

    expect(server.requests.filter(request =>
      request.method === "Input.dispatchMouseEvent"
    ).map(request => request.params)).toEqual([
      { type: "mousePressed", x: 10, y: 20, button: "left", buttons: 1, clickCount: 1 },
      { type: "mouseMoved", x: 20, y: 30, button: "left", buttons: 1 },
      { type: "mouseMoved", x: 30, y: 40, button: "left", buttons: 1 },
      { type: "mouseReleased", x: 30, y: 40, button: "left", buttons: 0, clickCount: 1 }
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("отклоняет native drag с некорректным числом шагов", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await expect(client.dispatchMouseDrag({ x: 0, y: 0 }, { x: 1, y: 1 }, 0))
      .rejects.toThrow("steps");
    expect(server.requests).toEqual([]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("вводит текст через CDP в сфокусированное поле", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.insertText("#2F80ED");

    expect(server.requests).toEqual([{
      id: 1,
      method: "Input.insertText",
      params: { text: "#2F80ED" }
    }]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("подтверждает ввод реальной клавишей Enter через CDP", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.dispatchEnter();

    expect(server.requests).toEqual([
      {
        id: 1,
        method: "Input.dispatchKeyEvent",
        params: {
          type: "rawKeyDown",
          key: "Enter",
          code: "Enter",
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13
        }
      },
      {
        id: 2,
        method: "Input.dispatchKeyEvent",
        params: {
          type: "keyUp",
          key: "Enter",
          code: "Enter",
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13
        }
      }
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("вводит формулу посимвольными keyboard events", async () => {
  const server = await FakeCdpServer.start();
  const client = await CdpClient.connect(server.url);

  try {
    await client.typeText("=Я1");

    expect(server.requests.map(request => request.params)).toEqual([
      { type: "char", text: "=", unmodifiedText: "=" },
      { type: "char", text: "Я", unmodifiedText: "Я" },
      { type: "char", text: "1", unmodifiedText: "1" }
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});
