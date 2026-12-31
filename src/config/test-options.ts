export function isDesktopOfficeEnabled(
  env: Partial<Record<string, string | undefined>> = process.env
): boolean {
  return env.SLIDER_OFFICE_RUNNER_ENABLED === "true";
}
