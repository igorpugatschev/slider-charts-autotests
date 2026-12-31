import { getWorkspacePaths } from "../config/paths.js";
import { getGitPorcelainStatus, type GitStatusResult } from "./git-status.js";

export type ProductRepoStatus = {
  name: "slider-charts-core" | "slider-charts-ms-office";
  path: string;
  status: GitStatusResult;
};

export async function getProductRepoStatuses(): Promise<ProductRepoStatus[]> {
  const paths = getWorkspacePaths();

  return [
    {
      name: "slider-charts-core",
      path: paths.sliderChartsCore,
      status: await getGitPorcelainStatus(paths.sliderChartsCore)
    },
    {
      name: "slider-charts-ms-office",
      path: paths.sliderChartsMsOffice,
      status: await getGitPorcelainStatus(paths.sliderChartsMsOffice)
    }
  ];
}
