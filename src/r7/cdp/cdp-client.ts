import WebSocket from "ws";

interface CdpError {
  code: number;
  message: string;
}

interface CdpResponse<TResult> {
  id: number;
  result?: TResult;
  error?: CdpError;
}

export interface CdpEventCapture {
  readonly events: ReadonlyArray<Record<string, unknown>>;
  readonly dropped: number;
  stop(): void;
}

interface EventBuffer {
  events: Array<Record<string, unknown>>;
  dropped: number;
  limit: number;
}

interface PendingCall {
  method: string;
  resolve(value: unknown): void;
  reject(error: Error): void;
  timeout: NodeJS.Timeout;
}

export class CdpProtocolError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    message: string
  ) {
    super(`${method}: CDP ${code}: ${message}`);
  }
}

export class CdpClient {
  private sequence = 0;
  private readonly pending = new Map<number, PendingCall>();
  private readonly eventBuffers = new Map<string, Set<EventBuffer>>();

  private constructor(
    private readonly socket: WebSocket,
    private readonly timeoutMs = 10_000
  ) {
    socket.on("message", raw => this.receive(raw.toString()));
    socket.on("close", () => {
      this.eventBuffers.clear();
      this.rejectPending(new Error("CDP connection closed"));
    });
    socket.on("error", error => this.rejectPending(error));
  }

  static async connect(url: string, timeoutMs = 10_000): Promise<CdpClient> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    return new CdpClient(socket, timeoutMs);
  }

  captureEvents(method: string, limit = 100): CdpEventCapture {
    if (!method.trim() || !Number.isSafeInteger(limit) || limit < 1) {
      throw new RangeError("CDP event capture requires a method and positive integer limit");
    }
    if (this.socket.readyState !== WebSocket.OPEN) {
      throw new Error("CDP connection closed");
    }
    const buffer: EventBuffer = { events: [], dropped: 0, limit };
    const buffers = this.eventBuffers.get(method) ?? new Set<EventBuffer>();
    buffers.add(buffer);
    this.eventBuffers.set(method, buffers);
    return {
      get events() { return buffer.events; },
      get dropped() { return buffer.dropped; },
      stop: () => {
        buffers.delete(buffer);
        if (buffers.size === 0 && this.eventBuffers.get(method) === buffers) {
          this.eventBuffers.delete(method);
        }
      }
    };
  }

  call<TResult>(
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<TResult> {
    const id = ++this.sequence;
    return new Promise<TResult>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method}: CDP timeout ${this.timeoutMs}ms`));
      }, this.timeoutMs);

      this.pending.set(id, {
        method,
        resolve,
        reject,
        timeout
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const response = await this.call<{
      result: { value?: T; subtype?: string; description?: string };
      exceptionDetails?: { text: string };
    }>("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });

    if (response.exceptionDetails || response.result.subtype === "error") {
      throw new Error(
        response.result.description ?? response.exceptionDetails?.text
      );
    }
    return response.result.value as T;
  }

  async dispatchMouseMove(x: number, y: number, modifiers = 0): Promise<void> {
    await this.call("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
      clickCount: 0,
      modifiers
    });
  }

  async dispatchMouseDown(x: number, y: number): Promise<void> {
    await this.call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount: 1
    });
  }

  async dispatchMouseUp(x: number, y: number): Promise<void> {
    await this.call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: 1
    });
  }

  // Native drag: удержание кнопки передаётся в buttons, как у реального пользователя.
  async dispatchMouseDrag(
    from: { x: number; y: number },
    to: { x: number; y: number },
    steps = 6
  ): Promise<void> {
    if (!Number.isInteger(steps) || steps < 1) {
      throw new Error("steps: нужно целое число ≥ 1");
    }
    await this.call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: from.x,
      y: from.y,
      button: "left",
      buttons: 1,
      clickCount: 1
    });
    for (let step = 1; step <= steps; step += 1) {
      await this.call("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: from.x + (to.x - from.x) * step / steps,
        y: from.y + (to.y - from.y) * step / steps,
        button: "left",
        buttons: 1
      });
    }
    await this.call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: to.x,
      y: to.y,
      button: "left",
      buttons: 0,
      clickCount: 1
    });
  }

  async dispatchMouseClick(x: number, y: number, modifiers = 0): Promise<void> {
    await this.dispatchMouseMove(x, y, modifiers);
    await new Promise(resolve => setTimeout(resolve, 50));
    const common = {
      x,
      y,
      button: "left",
      clickCount: 1,
      modifiers
    };
    await this.call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      ...common
    });
    await this.call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      ...common
    });
  }

  async dispatchMouseContextClick(x: number, y: number): Promise<void> {
    await this.dispatchMouseMove(x, y);
    await new Promise(resolve => setTimeout(resolve, 50));
    const common = {
      x,
      y,
      button: "right",
      clickCount: 1
    };
    await this.call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      ...common
    });
    await this.call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      ...common
    });
  }

  async insertText(text: string): Promise<void> {
    await this.call("Input.insertText", { text });
  }

  async typeText(text: string): Promise<void> {
    for (const character of text) {
      await this.call("Input.dispatchKeyEvent", {
        type: "char",
        text: character,
        unmodifiedText: character
      });
    }
  }

  async dispatchEnter(): Promise<void> {
    const common = {
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13
    };
    await this.call("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      ...common
    });
    await this.call("Input.dispatchKeyEvent", {
      type: "keyUp",
      ...common
    });
  }

  async dispatchPaste(): Promise<void> {
    const common = {
      key: "v",
      code: "KeyV",
      windowsVirtualKeyCode: 86,
      nativeVirtualKeyCode: 86,
      modifiers: 2
    };
    await this.call("Input.dispatchKeyEvent", {
      type: "keyDown",
      commands: ["paste"],
      ...common
    });
    await this.call("Input.dispatchKeyEvent", {
      type: "keyUp",
      ...common
    });
  }

  async close(): Promise<void> {
    if (this.socket.readyState === WebSocket.CLOSED) {
      return;
    }
    await new Promise<void>(resolve => {
      this.socket.once("close", resolve);
      this.socket.close();
    });
  }

  private receive(raw: string): void {
    const response = JSON.parse(raw) as CdpResponse<unknown> & {
      method?: string;
      params?: Record<string, unknown>;
    };
    if (response.id === undefined && response.method) {
      for (const buffer of this.eventBuffers.get(response.method) ?? []) {
        if (buffer.events.length === buffer.limit) {
          buffer.events.shift();
          buffer.dropped += 1;
        }
        buffer.events.push(response.params ?? {});
      }
      return;
    }
    const pending = this.pending.get(response.id);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timeout);
    this.pending.delete(response.id);

    if (response.error) {
      pending.reject(new CdpProtocolError(
        pending.method,
        response.error.code,
        response.error.message
      ));
      return;
    }
    pending.resolve(response.result);
  }

  private rejectPending(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
  }
}
