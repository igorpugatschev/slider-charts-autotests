/** Разбор JSON envelope agent-desktop 2.6. Наблюдение инструмента не является product contract. */

export type AdDelivery = "delivered_verified" | "delivered_unverified" | "not_delivered" | string;
export type AdRetry = "safe" | "unsafe" | string;

export interface AdDisposition {
  delivery?: AdDelivery;
  retry?: AdRetry;
  [key: string]: unknown;
}

export interface AdRecovery {
  strategy?: string;
  retryable?: boolean;
  requires_fresh_snapshot?: boolean;
  retry_after_ms?: number;
  [key: string]: unknown;
}

export interface AdError {
  code?: string;
  message?: string;
  suggestion?: string;
  recovery?: AdRecovery;
  disposition?: AdDisposition;
  [key: string]: unknown;
}

export interface AdSuccess<T = unknown> {
  ok: true;
  version: string;
  command: string;
  data: T;
}

export interface AdFailure {
  ok: false;
  version: string;
  command: string;
  error: AdError;
}

export type AdEnvelope<T = unknown> = AdSuccess<T> | AdFailure;

export class AdProtocolError extends Error {
  readonly reason: string;

  constructor(reason: string, detail: string) {
    super(`AGENT_DESKTOP_PROTOCOL_${reason}: ${detail}`);
    this.name = "AdProtocolError";
    this.reason = reason;
  }
}

export class AdCommandError extends Error {
  readonly code: string;
  readonly command: string;
  readonly delivery: AdDelivery | undefined;
  readonly retry: AdRetry | undefined;
  readonly requiresFreshSnapshot: boolean;

  constructor(command: string, error: AdError) {
    super(`AGENT_DESKTOP_COMMAND_FAILED ${command} ${error.code ?? "UNKNOWN"}: ${error.message ?? "без сообщения"}`);
    this.name = "AdCommandError";
    this.code = error.code ?? "UNKNOWN";
    this.command = command;
    this.delivery = error.disposition?.delivery;
    this.retry = error.disposition?.retry;
    this.requiresFreshSnapshot = error.recovery?.requires_fresh_snapshot === true;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Строгий разбор одного envelope. Неизвестный/частичный вывод — ошибка, а не догадка. */
export function parseEnvelope(raw: string): AdEnvelope {
  const text = raw.trim();
  if (!text) throw new AdProtocolError("EMPTY", "пустой stdout");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AdProtocolError("NOT_JSON", text.slice(0, 200));
  }
  if (!isRecord(parsed)) throw new AdProtocolError("NOT_OBJECT", typeof parsed);
  const version = parsed.version;
  const command = parsed.command;
  const ok = parsed.ok;
  if (typeof version !== "string") throw new AdProtocolError("NO_VERSION", JSON.stringify(parsed).slice(0, 200));
  if (typeof command !== "string") throw new AdProtocolError("NO_COMMAND", JSON.stringify(parsed).slice(0, 200));
  if (typeof ok !== "boolean") throw new AdProtocolError("NO_OK", JSON.stringify(parsed).slice(0, 200));
  if (ok) {
    if (!("data" in parsed)) throw new AdProtocolError("NO_DATA", command);
    return { ok: true, version, command, data: parsed.data };
  }
  if (!isRecord(parsed.error)) throw new AdProtocolError("NO_ERROR", command);
  return { ok: false, version, command, error: parsed.error as AdError };
}

/** Возвращает data либо бросает AdCommandError с машинным кодом и disposition. */
export function requireOk<T>(envelope: AdEnvelope<T>): T {
  if (!envelope.ok) throw new AdCommandError(envelope.command, envelope.error);
  return envelope.data;
}
