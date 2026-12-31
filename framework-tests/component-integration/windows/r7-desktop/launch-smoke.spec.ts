import { expect } from "@playwright/test";

import { r7Test } from "../../../../src/fixtures/r7-fixtures.js";

r7Test("открывает пустую презентацию в режиме отладки", async ({
  r7Session
}) => {
  const state = await r7Session.cdp.evaluate<string>("document.readyState");
  expect(state).toBe("complete");
});
