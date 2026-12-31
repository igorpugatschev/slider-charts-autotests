import path from "node:path";

export type WorkspaceEnv = Partial<Record<string, string | undefined>>;

export type WorkspacePaths = {
  sliderChartsCore: string;
  sliderChartsMsOffice: string;
  editorBaseUrl: string;
};

export function getWorkspacePaths(env: WorkspaceEnv = process.env): WorkspacePaths {
  const workspaceRoot = env.SLIDER_WORKSPACE_ROOT ?? path.resolve("..");
  return {
    sliderChartsCore: env.SLIDER_CHARTS_CORE_PATH ??
      path.join(workspaceRoot, "slider-charts-core"),
    sliderChartsMsOffice:
      env.SLIDER_CHARTS_MS_OFFICE_PATH ??
      path.join(workspaceRoot, "slider-charts-ms-office"),
    editorBaseUrl: env.SLIDER_EDITOR_BASE_URL ?? "http://127.0.0.1:5173"
  };
}
