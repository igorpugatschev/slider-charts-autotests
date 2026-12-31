import { expect, test } from "@playwright/test";

import {
  buildDisplayProbeCommand,
  buildScreenCaptureCommand,
  buildStartDisplayCommand,
  displayNumber,
  isDisplayReady,
  isScreenCaptureSucceeded
} from "../../../../../src/r7/linux/display.js";

test("номер дисплея извлекается из строки DISPLAY", () => {
  expect(displayNumber(":99")).toBe("99");
  expect(displayNumber("127.0.0.1:95")).toBe("95");
});

test("некорректный DISPLAY отклоняется", () => {
  expect(() => displayNumber("localhost")).toThrow(/DISPLAY_INVALID/);
});

test("проверка дисплея использует xdpyinfo, если он есть", () => {
  const command = buildDisplayProbeCommand(":99");

  expect(command).toContain("command -v xdpyinfo");
  expect(command).toContain("DISPLAY=:99 xdpyinfo");
});

test("без xdpyinfo проверка опирается на процесс Xvfb и lock-файл", () => {
  const command = buildDisplayProbeCommand(":95");

  // Минимальные rpm-дистрибутивы не содержат xdpyinfo.
  expect(command).toContain('pgrep -f "Xvfb :95"');
  expect(command).toContain("test -e /tmp/.X95-lock");
});

test("готовность дисплея распознаётся по маркеру READY", () => {
  expect(isDisplayReady("READY\n")).toBe(true);
  expect(isDisplayReady("")).toBe(false);
  expect(isDisplayReady("not ready")).toBe(false);
});

test("запуск дисплея идёт через setsid и снимает остаточный lock", () => {
  const command = buildStartDisplayCommand(":99");

  // Без setsid Xvfb умирает вместе с shell-сессией.
  expect(command).toContain("setsid nohup Xvfb :99");
  // Исторический title/ID сохранён; новый контракт отказывает при чужом lock.
  expect(command).not.toContain("rm -f");
  expect(command).toContain("XVFB_DISPLAY_OCCUPIED");
  expect(command).toContain("-nolisten tcp");
});

test("захват кадра идёт через X11, а не через CDP", () => {
  const command = buildScreenCaptureCommand(":99", "/artifacts/editor.png");

  expect(command).toContain("DISPLAY=:99 import -window root /artifacts/editor.png");
  expect(command).not.toContain("captureScreenshot");
});

test("успех захвата кадра определяется маркером SHOT_OK", () => {
  expect(isScreenCaptureSucceeded("SHOT_OK\n")).toBe(true);
  expect(isScreenCaptureSucceeded("")).toBe(false);
});
