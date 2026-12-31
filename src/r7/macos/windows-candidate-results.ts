export type MacCandidateOutcome = "PASS" | "FAILED" | "INCOMPLETE" | "BLOCKED_DISABLED" | "BLOCKED_PROCESS" | "COLLECTION_ONLY";
export type MacCandidateResult = {
  outcome: MacCandidateOutcome;
  counts: { passed: number; skipped: number; failed: number; timedOut: number; interrupted: number };
  reason: string;
};

/** Разрешённые selectors не могут менять reporter, output или единственную GUI lane. */
export function validateMacCandidateCli(args: readonly string[]): void {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === "--list") continue;
    if (arg === "--grep" || arg === "-g") {
      if (!args[++index] || args[index]!.startsWith("-")) throw new Error("MAC_CANDIDATE_GREP_ARGUMENT_REQUIRED");
      continue;
    }
    if (arg.startsWith("-") || !/^[\w./-]+\.spec\.ts$/.test(arg)) throw new Error(`MAC_CANDIDATE_CLI_NOT_ALLOWED: ${arg}`);
  }
}

/** Filename selectors отделяются от общих flags: Playwright объединяет filenames через OR. */
export function planMacCandidateIsolatedSpecs(args: readonly string[], available: readonly string[]) {
  validateMacCandidateCli(args);
  if (!available.length) throw new Error("MAC_ISOLATED_SPECS_EMPTY");
  const selected: string[] = [], commonArgs: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === "--grep" || arg === "-g") { commonArgs.push(arg, args[++index]!); continue; }
    if (arg === "--list") { commonArgs.push(arg); continue; }
    if (!/^[\w.-]+\.spec\.ts$/.test(arg) || !available.includes(arg)) throw new Error(`MAC_ISOLATED_EXACT_FILENAME_REQUIRED: ${arg}`);
    if (selected.includes(arg)) throw new Error(`MAC_ISOLATED_DUPLICATE_FILENAME: ${arg}`);
    selected.push(arg);
  }
  return { groups: (selected.length ? selected : [...available].sort()).map(file => [file]), commonArgs };
}

export function macCandidateExactSpecSelector(file: string): string {
  return `(?:^|/)${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
}

/** Только полный executable comm; похожие приложения и другие процессы не блокируют lane. */
export function parseMacCandidateProcessPids(stdout: string, executable: string): number[] {
  if (!stdout.trim()) throw new Error("MAC_PROCESS_SNAPSHOT_INVALID");
  const pids: number[] = [];
  for (const line of stdout.split(/\r?\n/).filter(line => line.trim())) {
    const match = line.match(/^\s*([1-9]\d*)\s+(.+?)\s*$/);
    if (!match) throw new Error("MAC_PROCESS_SNAPSHOT_INVALID");
    if (match[2] === executable) pids.push(Number(match[1]));
  }
  return [...new Set(pids)];
}

/** Проверяются error channels отчёта; упоминание токена в названии/annotation не ошибка. */
export function hasMacCandidateIsolationError(report: unknown): boolean {
  if (!report || typeof report !== "object") return false;
  for (const [key, value] of Object.entries(report)) {
    if ((key === "error" || key === "errors") && /\b(?:R7_PROCESS_CONFLICT|CDP_(?:[A-Z_]*OWNER[A-Z_]*|LISTENER_METADATA|PORT_OCCUPIED))\b/.test(JSON.stringify(value))) return true;
    if (Array.isArray(value) ? value.some(hasMacCandidateIsolationError) : hasMacCandidateIsolationError(value)) return true;
  }
  return false;
}

/** Чистая классификация actual JSON: exitCode=0 и expectedStatus сами по себе не PASS. */
export function classifyMacCandidateResults(input: {
  mode: "collection" | "execution"; enabled: boolean; expectedCases: number;
  exitCode: number; report?: unknown;
}): MacCandidateResult {
  const counts = { passed: 0, skipped: 0, failed: 0, timedOut: 0, interrupted: 0 };
  const result = (outcome: MacCandidateOutcome, reason: string): MacCandidateResult => ({ outcome, reason, counts });
  if (input.mode === "collection") return result("COLLECTION_ONLY", "Collection не является runtime execution");
  if (!input.enabled) return result("BLOCKED_DISABLED", "Mac runner выключен");
  const report = input.report as { suites?: unknown[]; errors?: unknown[] } | undefined;
  if (!report || !Array.isArray(report.suites) || !Array.isArray(report.errors) || report.errors.length) return result("INCOMPLETE", "Отчёт отсутствует, некорректен или содержит runner errors");
  let invalid = false;
  const visit = (value: unknown): void => {
    if (!value || typeof value !== "object") { invalid = true; return; }
    const suite = value as { suites?: unknown[]; specs?: Array<{ tests?: Array<{ results?: Array<{ status?: string; errors?: unknown[]; error?: unknown }> }> }> };
    if ((suite.suites !== undefined && !Array.isArray(suite.suites)) || (suite.specs !== undefined && !Array.isArray(suite.specs))) { invalid = true; return; }
    for (const spec of suite.specs ?? []) {
      if (!Array.isArray(spec.tests) || !spec.tests.length) invalid = true;
      for (const test of spec.tests ?? []) {
        if (!Array.isArray(test.results) || test.results.length !== 1) { invalid = true; continue; }
        const actual = test.results[0]!;
        if (!Object.hasOwn(counts, actual.status ?? "")) { invalid = true; continue; }
        counts[actual.status as keyof typeof counts]++;
        if (actual.status === "passed" && (actual.error || actual.errors?.length)) invalid = true;
      }
    }
    for (const nested of suite.suites ?? []) visit(nested);
  };
  try { report.suites.forEach(visit); }
  catch { return result("INCOMPLETE", "Некорректная вложенная структура actual report"); }
  const actualCases = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (invalid || !Number.isInteger(input.expectedCases) || input.expectedCases <= 0 || actualCases !== input.expectedCases) return result("INCOMPLETE", "Пустой, неполный или несогласованный actual report");
  if (counts.skipped || counts.timedOut || counts.interrupted) return result("INCOMPLETE", "Есть skipped/timedOut/interrupted cases");
  if (counts.failed || input.exitCode !== 0) return result("FAILED", "Есть actual failures или ненулевой exitCode");
  return result("PASS", "Все выбранные cases фактически passed; scope ограничен assertions этих cases");
}
