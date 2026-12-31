import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RpcCommandSchema } from "../../../../src/contracts/rpc.js";

test("valid RPC command fixture matches schema", () => {
  const payload = JSON.parse(readFileSync("data/contracts/rpc.get-all.request.json", "utf8"));
  const result = RpcCommandSchema.safeParse(payload);

  expect(result.success).toBe(true);
});

test("RPC command rejects unknown command", () => {
  const result = RpcCommandSchema.safeParse({ cmd: "unknown", id: "rpc-1" });

  expect(result.success).toBe(false);
});
