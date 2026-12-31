import type { Page } from "@playwright/test";

export async function installWebViewBridgeMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const postedMessages: unknown[] = [];
    const listeners: Array<(event: MessageEvent) => void> = [];

    Reflect.set(window, "__postedWebViewMessages", postedMessages);
    Reflect.set(window, "__dispatchWebViewMessage", (data: unknown) => {
      const event = new MessageEvent("message", { data });
      for (const listener of listeners) {
        listener(event);
      }
    });

    Reflect.set(window, "chrome", {
      webview: {
        postMessage: (message: unknown) => postedMessages.push(message),
        addEventListener: (_type: string, listener: (event: MessageEvent) => void) => {
          listeners.push(listener);
        },
        removeEventListener: (_type: string, listener: (event: MessageEvent) => void) => {
          const index = listeners.indexOf(listener);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        }
      }
    });
  });
}

export async function getPostedWebViewMessages(page: Page): Promise<unknown[]> {
  return page.evaluate(() => Reflect.get(window, "__postedWebViewMessages") as unknown[]);
}
