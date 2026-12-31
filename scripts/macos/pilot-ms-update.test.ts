import assert from "node:assert/strict";
import test from "node:test";
import { pilot } from "./pilot-ms-update.js";

const ready = {
  pkg: "d36d5998f788c9afba3bf56e6d8bda3ff81c611247847061ce05a7bb0e9f5e00",
  editor: "8f97837290f9292f720f4f7df836f096acb643e525b487880bef787d1799800b",
  ca: "ce5954e88649f4f3ccab932c87a9128950ecc0c2ad14d91c08d754d37e5bad11",
  busy: false, backup: false,
};

test("отклоняет даже прежнюю команду установки при совпадении всех файлов", () => {
  for (const mode of ["--install-98998", "--install", ""]) {
    assert.throws(() => pilot(ready, mode), /Только --dry-run/);
  }
});

test("сверяет пакет, редактор, сертификат, процессы и остатки установки", () => {
  assert.equal(pilot(ready, "--dry-run"), "MATCH");
  for (const change of [{ pkg: "другой" }, { editor: "другой" }, { ca: "" }, { busy: true }, { backup: true }]) {
    assert.throws(() => pilot({ ...ready, ...change }, "--dry-run"), /Несовпадение/);
  }
});
