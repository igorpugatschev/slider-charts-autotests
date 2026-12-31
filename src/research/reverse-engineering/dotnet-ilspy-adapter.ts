import { runSubprocess, type SubprocessResult } from "../../config/async-subprocess.js";

export interface DotnetIlspyQuery {
  tool: string;
  payloadFile: string;
  selector: string;
}

export type DotnetRunner = (command: string, args: readonly string[]) => Promise<SubprocessResult>;

/**
 * Вызывает только явно переданный локальный ILSpy-compatible CLI. Установка,
 * поиск в PATH и запуск analysed payload намеренно отсутствуют.
 */
export async function runDotnetIlspyQuery(query: DotnetIlspyQuery, runner: DotnetRunner = (command, args) => runSubprocess(command, args, {
  maxOutputBytes: 8 * 1024 * 1024,
  timeoutMs: 120_000
})): Promise<Record<string, unknown>> {
  const result = await runner(query.tool, ["decompile", query.payloadFile, "--json", "--method", query.selector]);
  if (result.code !== 0 || result.timedOut || result.aborted || result.truncated) throw new Error("RESEARCH_DOTNET_TOOL_FAILED");
  let output: unknown;
  try { output = JSON.parse(result.stdout) as unknown; }
  catch { throw new Error("RESEARCH_DOTNET_TOOL_INVALID_JSON"); }
  if (!output || typeof output !== "object" || Array.isArray(output)) throw new Error("RESEARCH_DOTNET_TOOL_INVALID_JSON");
  return output as Record<string, unknown>;
}
