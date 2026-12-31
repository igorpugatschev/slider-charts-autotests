import type { AddressInfo } from "node:net";

import { WebSocketServer } from "ws";

interface CdpRequest {
  id: number;
  method: string;
  params?: Record<string, unknown>;
}

export class FakeCdpServer {
  private constructor(
    private readonly server: WebSocketServer,
    readonly url: string,
    readonly requests: CdpRequest[]
  ) {}

  static async start(): Promise<FakeCdpServer> {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    const requests: CdpRequest[] = [];
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    server.on("connection", socket => {
      socket.on("message", raw => {
        const request = JSON.parse(raw.toString()) as CdpRequest;
        requests.push(request);
        if (request.method === "Runtime.evaluate") {
          socket.send(JSON.stringify({
            id: request.id,
            result: {
              result: {
                type: "number",
                value: request.params?.expression === "21 * 2" ? 42 : null
              }
            }
          }));
          return;
        }
        if (request.method === "Input.dispatchMouseEvent" ||
            request.method === "Input.dispatchKeyEvent" ||
            request.method === "Input.insertText") {
          socket.send(JSON.stringify({ id: request.id, result: {} }));
          return;
        }

        socket.send(JSON.stringify({
          id: request.id,
          error: { code: -32601, message: "Method not found" }
        }));
      });
    });

    const address = server.address() as AddressInfo;
    return new FakeCdpServer(
      server,
      `ws://127.0.0.1:${address.port}/devtools/page/test`,
      requests
    );
  }

  sendEvent(method: string, params: Record<string, unknown> = {}): void {
    for (const client of this.server.clients) {
      client.send(JSON.stringify({ method, params }));
    }
  }

  async close(): Promise<void> {
    for (const client of this.server.clients) {
      client.terminate();
    }
    await new Promise<void>((resolve, reject) => {
      this.server.close(error => error ? reject(error) : resolve());
    });
  }
}
