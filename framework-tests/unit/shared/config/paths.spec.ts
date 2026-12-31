import { expect, test } from "@playwright/test";
import { getWorkspacePaths } from "../../../../src/config/paths.js";

test("default workspace paths point to local slider directories", () => {
  const paths = getWorkspacePaths({});

  expect(paths.sliderChartsCore).toContain("slider-charts-core");
  expect(paths.sliderChartsMsOffice).toContain("slider-charts-ms-office");
});

test("environment variables override default workspace paths", () => {
  const paths = getWorkspacePaths({
    SLIDER_CHARTS_CORE_PATH: "D:\\work\\core",
    SLIDER_CHARTS_MS_OFFICE_PATH: "D:\\work\\office"
  });

  expect(paths.sliderChartsCore).toBe("D:\\work\\core");
  expect(paths.sliderChartsMsOffice).toBe("D:\\work\\office");
});
