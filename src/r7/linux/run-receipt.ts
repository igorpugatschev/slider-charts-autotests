/** Неполный объём и неподтверждённая очистка никогда не дают успешный job. */
export function linuxJobReceipt(expected: number, verdict: string, cleanupPassed: boolean) {
  if (!Number.isSafeInteger(expected) || expected <= 0) throw new Error("LINUX_EMPTY_CATALOG");
  const passed = verdict === "PASS" && cleanupPassed ? expected : 0;
  return { status: passed === expected ? "PASS" : "FAIL", expected, passed,
    failed: expected - passed, skipped: 0, cleanup: { status: cleanupPassed ? "PASS" : "FAIL" } };
}
