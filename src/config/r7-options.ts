import path from "node:path";

export interface R7Options {
  enabled: boolean;
  executablePath: string;
  debugPort: number;
  keysWorkbookPath?: string;
  artifactRoot: string;
  startupTimeoutMs: number;
}

export function loadR7Options(
  env: NodeJS.ProcessEnv = process.env
): R7Options {
  return {
    enabled: env.SLIDER_R7_RUNNER_ENABLED === "true",
    executablePath:
      env.SLIDER_R7_EXECUTABLE ??
      "C:\\Program Files\\R7-Office\\Editors-2025.4.1\\DesktopEditors.exe",
    debugPort: Number(env.SLIDER_R7_DEBUG_PORT ?? "8080"),
    keysWorkbookPath: env.SLIDER_R7_KEYS_WORKBOOK ?? path.resolve(
      ".local", "license", "1DAY Slider Ai Key.xlsx"
    ),
    artifactRoot: path.resolve(env.SLIDER_R7_ARTIFACT_ROOT ?? "artifacts"),
    startupTimeoutMs: Number(env.SLIDER_R7_STARTUP_TIMEOUT_MS ?? "30000")
  };
}
