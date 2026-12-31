import { quote } from "./process-backend.js";

/**
 * Работа с X-дисплеем в Linux-госте.
 *
 * Вынесено из сценария, чтобы команды можно было проверять unit-тестами:
 * в сценарии остаются только вызовы и решения по результату.
 */

/** Номер дисплея из строки вида `:99` или `host:99`. */
export function displayNumber(display: string): string {
  const match = /^(?:[A-Za-z0-9_.-]+)?:(\d+)(?:\.\d+)?$/.exec(display);
  if (!match) throw new Error(`DISPLAY_INVALID: ${display}`);
  return match[1]!;
}

/**
 * Команда проверки готовности дисплея. `xdpyinfo` есть не везде (минимальные
 * rpm-дистрибутивы), поэтому есть резервная проверка: живой Xvfb и его lock.
 */
export function buildDisplayProbeCommand(display: string): string {
  const number = displayNumber(display);
  return [
    "if command -v xdpyinfo >/dev/null 2>&1; then",
    `  DISPLAY=${display} xdpyinfo >/dev/null 2>&1 && echo READY || true`,
    "else",
    `  pgrep -f "Xvfb ${display}" >/dev/null 2>&1 && test -e /tmp/.X${number}-lock && echo READY || true`,
    "fi"
  ].join("\n");
}

export function isDisplayReady(output: string): boolean {
  return output.includes("READY");
}

/**
 * Команда запуска Xvfb. `setsid` обязателен: без него сервер умирает вместе с
 * shell-сессией, и редактор получает «could not connect to display».
 * Существующие lock/socket не принадлежат этому запуску и никогда не удаляются.
 */
export function buildStartDisplayCommand(display: string, geometry = "1920x1080x24"): string {
  const number = displayNumber(display);
  return [
    `if test -e /tmp/.X${number}-lock || test -L /tmp/.X${number}-lock || test -e /tmp/.X11-unix/X${number} || test -L /tmp/.X11-unix/X${number}; then echo XVFB_DISPLAY_OCCUPIED >&2; exit 1; fi`,
    `setsid nohup Xvfb ${display} -screen 0 ${geometry} -nolisten tcp </dev/null >/tmp/xvfb-runner.log 2>&1 &`
  ].join("\n");
}

/**
 * Команда снятия кадра. Захват идёт через X11: `Page.captureScreenshot` в этом
 * CEF не отвечает и вешает вызов на минуту.
 */
export function buildScreenCaptureCommand(display: string, file: string): string {
  displayNumber(display);
  return `DISPLAY=${display} import -window root ${quote(file)} 2>${quote(`${file}.stderr`)} && echo SHOT_OK || true`;
}

export function isScreenCaptureSucceeded(output: string): boolean {
  return output.includes("SHOT_OK");
}
