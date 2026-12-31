import { access } from "node:fs/promises";
import { join } from "node:path";
import { getWorkspacePaths } from "../config/paths.js";

export type RequiredSourceFile = {
  repo: "slider-charts-core" | "slider-charts-ms-office";
  relativePath: string;
  purpose: string;
};

export function getRequiredSourceFiles(): RequiredSourceFile[] {
  return [
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/communication.ts",
      purpose: "Host/editor message and RPC contracts"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/officeMediator.ts",
      purpose: "WebView2 bridge implementation"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/rpcClient.ts",
      purpose: "RPC client over BroadcastChannel"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/rpcServer.ts",
      purpose: "RPC server over BroadcastChannel"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/chartsUpdateService.ts",
      purpose: "Chart update service for linked data flows"
    },
    {
      repo: "slider-charts-core",
      relativePath: "src/ms-office-specific/editor.ts",
      purpose: "Office-specific editor orchestration"
    },
    {
      repo: "slider-charts-ms-office",
      relativePath: "PowerPointAddIn4.ChartEditor/BrowserMessage.cs",
      purpose: "C# WebView2 message envelope"
    },
    {
      repo: "slider-charts-ms-office",
      relativePath: "PowerPointAddIn4.ChartEditor/Service/WebCommunicationService.cs",
      purpose: "C# WebView2 postMessage/callback service"
    },
    {
      repo: "slider-charts-ms-office",
      relativePath: "PowerPointAddIn4.ChartEditor/ChartEditorController.cs",
      purpose: "PowerPoint chart editor orchestration"
    }
  ];
}

export function resolveRequiredSourceFile(file: RequiredSourceFile): string {
  const paths = getWorkspacePaths();
  const repoRoot =
    file.repo === "slider-charts-core" ? paths.sliderChartsCore : paths.sliderChartsMsOffice;

  return join(repoRoot, file.relativePath);
}

export async function getMissingRequiredSourceFiles(): Promise<RequiredSourceFile[]> {
  const missing: RequiredSourceFile[] = [];
  for (const file of getRequiredSourceFiles()) {
    try { await access(resolveRequiredSourceFile(file)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      missing.push(file);
    }
  }
  return missing;
}
