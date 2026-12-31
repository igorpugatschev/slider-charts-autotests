export interface CdpTarget {
  type: string;
  url: string;
  title: string;
  webSocketDebuggerUrl?: string;
}

export function selectPresentationTarget(
  targets: CdpTarget[],
  expectedTitle?: string
): CdpTarget {
  const matching = targets.filter(candidate =>
    candidate.type === "page" &&
    candidate.url.includes("doctype=presentation") &&
    candidate.webSocketDebuggerUrl &&
    (!expectedTitle || new URL(candidate.url).searchParams.get("title") === expectedTitle)
  );
  if (matching.length > 1) {
    throw new Error("Найдено несколько окон презентации: выбор неоднозначен");
  }
  const target = matching[0];
  if (!target) {
    throw new Error("Presentation CDP target не найден");
  }
  return target;
}

export async function findPresentationTarget(
  port: number,
  fetcher: typeof fetch = fetch,
  expectedTitle?: string
): Promise<CdpTarget> {
  const response = await fetcher(`http://127.0.0.1:${port}/json`);
  if (!response.ok) {
    throw new Error(`CDP target discovery завершился HTTP ${response.status}`);
  }
  return selectPresentationTarget(await response.json() as CdpTarget[], expectedTitle);
}
