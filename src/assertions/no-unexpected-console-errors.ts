import type { ConsoleMessage, Page } from "@playwright/test";
import { expect } from "@playwright/test";

export async function collectConsoleErrors<T>(
  page: Page,
  action: () => Promise<T>
): Promise<ConsoleMessage[]> {
  const errors: ConsoleMessage[] = [];
  const collect = (message: ConsoleMessage) => {
    if (message.type() === "error") {
      errors.push(message);
    }
  };
  page.on("console", collect);
  try {
    await action();
    return errors;
  } finally {
    page.off("console", collect);
  }
}

export function expectNoUnexpectedConsoleErrors(errors: ConsoleMessage[]): void {
  expect(errors.map((message) => message.text())).toEqual([]);
}
