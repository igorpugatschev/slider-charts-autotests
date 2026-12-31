import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { expect, test } from "@playwright/test";

import { getWorkspacePaths } from "../../../../../src/config/paths.js";

const run = promisify(execFile);

test("отчёт окружения связывает каждый источник с его собственной ревизией", async () => {
  const info = test.info();
  const [core, office] = await Promise.all(["core", "office"].map(async name => {
    const cwd = info.outputPath(`source ${name}`);
    await run("git", ["init", "--quiet", cwd]);
    await run("git", ["-c", "user.name=QA", "-c", "user.email=qa@example.invalid",
      "commit", "--no-gpg-sign", "--allow-empty", "-m", name], { cwd });
    const { stdout } = await run("git", ["rev-parse", "--short", "HEAD"], { cwd });
    return { cwd, sha: stdout.trim() };
  }));
  const summary = (officePath: string) => run(process.execPath, ["--import", "tsx", "scripts/print-environment.ts"], {
    env: { ...process.env, SLIDER_CHARTS_CORE_PATH: core!.cwd, SLIDER_CHARTS_MS_OFFICE_PATH: officePath }
  });
  const { stdout } = await summary(office!.cwd);
  expect(stdout.trim().split(/\r?\n/)).toEqual([
    `node=${process.version}`, `slider-charts-core=${core!.cwd}#${core!.sha}`,
    `slider-charts-ms-office=${office!.cwd}#${office!.sha}`
  ]);
  await expect(summary(info.outputPath("missing"))).rejects.toMatchObject({ code: 1 });
});

test("по умолчанию ищет source-feed репозитории рядом с framework", () => {
  const result = getWorkspacePaths({});

  expect(result.sliderChartsCore).toBe(
    path.resolve("..", "slider-charts-core")
  );
  expect(result.sliderChartsMsOffice).toBe(
    path.resolve("..", "slider-charts-ms-office")
  );
});

test("поддерживает переносимый workspace root и точечные overrides", () => {
  const result = getWorkspacePaths({
    SLIDER_WORKSPACE_ROOT: "D:\\qa\\slider",
    SLIDER_CHARTS_CORE_PATH: "E:\\sources\\slider-charts-core",
    SLIDER_EDITOR_BASE_URL: "http://127.0.0.1:6000"
  });

  expect(result).toEqual({
    sliderChartsCore: "E:\\sources\\slider-charts-core",
    sliderChartsMsOffice: path.join(
      "D:\\qa\\slider", "slider-charts-ms-office"
    ),
    editorBaseUrl: "http://127.0.0.1:6000"
  });
});
