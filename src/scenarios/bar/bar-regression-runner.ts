import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type {
  BarAction,
  BarRole,
  BarScenario
} from "./bar-scenario.js";
import type {
  BarAxisState,
  BarLegendState,
  BarAnnotationState,
  BarDataLinkState,
  BarWatermarkState,
  SliderDataState
} from "../../r7/slider/slider-diagram-driver.js";

export interface BarRegressionEvidence {
  fingerprint?: string;
  cancelled?: boolean;
  data?: SliderDataState;
  totalRowToggled?: boolean;
  chartTypesChecked?: string[];
  editorThemesChecked?: string[];
  historyChecked?: boolean;
  modelReopened?: boolean;
  fillChanged?: boolean;
  closeWithoutSaveChecked?: boolean;
  existingChartEdited?: boolean;
  thumbnailChanged?: boolean;
  fillVariantsChecked?: string[];
  borderVariantsChecked?: number;
  borderColorChecked?: string;
  shadowTypesChecked?: string[];
  barWidthsChecked?: number[];
  categoryWidthsChecked?: number[];
  categoryWidthAvailable?: boolean;
  roundedValuesChecked?: number[];
  sortVariantsChecked?: string[];
  segmentLabelVisibilityChecked?: boolean;
  totalLabelVisibilityChecked?: boolean;
  legendItemVisibilityChecked?: boolean;
  labelFontSizesChecked?: number[];
  labelFontFamilyChecked?: string;
  labelFontStylesChecked?: string[];
  labelTypesChecked?: string[];
  labelFormatsChecked?: string[];
  labelAccuraciesChecked?: number[];
  labelMultipliersChecked?: number[];
  labelNegativeStylesChecked?: string[];
  labelTemplateBeforeChecked?: string;
  labelTemplateAfterChecked?: string;
  labelTemplateResetChecked?: boolean;
  labelSeparatorsChecked?: string[];
  labelPostfixesChecked?: string[];
  labelBackgroundVisibilityChecked?: boolean[];
  labelBackgroundColorChecked?: string;
  labelPositionMovedChecked?: boolean;
  labelPositionResetChecked?: boolean;
  labelSegmentVisibilityChecked?: boolean[];
  labelTotalVisibilityChecked?: boolean[];
  axisSettingsChecked?: BarAxisState;
  legendSettingsChecked?: BarLegendState;
  annotationSettingsChecked?: BarAnnotationState;
  dataLinkSettingsChecked?: BarDataLinkState;
  watermarkChecked?: BarWatermarkState;
}

export interface BarRegressionExecutor {
  supports(action: BarAction): boolean;
  prepareScenario(scenario: BarScenario): Promise<number>;
  execute(scenario: BarScenario, action: BarAction): Promise<void>;
  captureEvidence(
    scenario: BarScenario
  ): Promise<BarRegressionEvidence>;
}

export interface BarRegressionEntry {
  scenarioId: string;
  title: string;
  slideNumber: number;
  status: "passed" | "failed";
  actions: BarAction[];
  fingerprint?: string;
  cancelled?: boolean;
  data?: SliderDataState;
  totalRowToggled?: boolean;
  chartTypesChecked?: string[];
  editorThemesChecked?: string[];
  historyChecked?: boolean;
  modelReopened?: boolean;
  fillChanged?: boolean;
  closeWithoutSaveChecked?: boolean;
  existingChartEdited?: boolean;
  thumbnailChanged?: boolean;
  fillVariantsChecked?: string[];
  borderVariantsChecked?: number;
  borderColorChecked?: string;
  shadowTypesChecked?: string[];
  barWidthsChecked?: number[];
  categoryWidthsChecked?: number[];
  categoryWidthAvailable?: boolean;
  roundedValuesChecked?: number[];
  sortVariantsChecked?: string[];
  segmentLabelVisibilityChecked?: boolean;
  totalLabelVisibilityChecked?: boolean;
  legendItemVisibilityChecked?: boolean;
  labelFontSizesChecked?: number[];
  labelFontFamilyChecked?: string;
  labelFontStylesChecked?: string[];
  labelTypesChecked?: string[];
  labelFormatsChecked?: string[];
  labelAccuraciesChecked?: number[];
  labelMultipliersChecked?: number[];
  labelNegativeStylesChecked?: string[];
  labelTemplateBeforeChecked?: string;
  labelTemplateAfterChecked?: string;
  labelTemplateResetChecked?: boolean;
  labelSeparatorsChecked?: string[];
  labelPostfixesChecked?: string[];
  labelBackgroundVisibilityChecked?: boolean[];
  labelBackgroundColorChecked?: string;
  labelPositionMovedChecked?: boolean;
  labelPositionResetChecked?: boolean;
  labelSegmentVisibilityChecked?: boolean[];
  labelTotalVisibilityChecked?: boolean[];
  axisSettingsChecked?: BarAxisState;
  legendSettingsChecked?: BarLegendState;
  annotationSettingsChecked?: BarAnnotationState;
  dataLinkSettingsChecked?: BarDataLinkState;
  watermarkChecked?: BarWatermarkState;
  error?: string;
}

export interface BarRegressionManifest {
  chartType: "bar";
  role: BarRole;
  status: "passed" | "failed";
  entries: BarRegressionEntry[];
}

export interface BarRegressionRunOptions {
  role: BarRole;
  scenarios: BarScenario[];
}

export class BarRegressionRunner {
  constructor(private readonly executor: BarRegressionExecutor) {}

  async run(options: BarRegressionRunOptions): Promise<BarRegressionManifest> {
    const scenarios = options.scenarios.filter(
      scenario => scenario.roles.includes(options.role)
    );
    this.assertSupported(scenarios);

    const manifest: BarRegressionManifest = {
      chartType: "bar",
      role: options.role,
      status: "passed",
      entries: []
    };

    for (const scenario of scenarios) {
      const slideNumber = await this.executor.prepareScenario(scenario);
      try {
        for (const action of scenario.actions) {
          await this.executor.execute(scenario, action);
        }
        const evidence = await this.executor.captureEvidence(scenario);
        manifest.entries.push({
          scenarioId: scenario.id,
          title: scenario.title,
          slideNumber,
          status: "passed",
          actions: [...scenario.actions],
          ...evidence
        });
      } catch (error) {
        manifest.status = "failed";
        manifest.entries.push({
          scenarioId: scenario.id,
          title: scenario.title,
          slideNumber,
          status: "failed",
          actions: [...scenario.actions],
          error: errorMessage(error)
        });
        break;
      }
    }

    return manifest;
  }

  private assertSupported(scenarios: BarScenario[]): void {
    for (const scenario of scenarios) {
      for (const action of scenario.actions) {
        if (!this.executor.supports(action)) {
          throw new Error(
            `Действие bar ${action.kind}/${action.case} ` +
            "не имеет desktop-обработчика"
          );
        }
      }
    }
  }
}

export function assertBarRegressionPassed(
  manifest: BarRegressionManifest
): void {
  if (manifest.status === "passed") {
    return;
  }
  const failed = manifest.entries.find(entry => entry.status === "failed");
  throw new Error(
    `Регресс bar завершился с ошибкой на слайде ${
      failed?.slideNumber ?? "unknown"
    }: ${failed?.error ?? "неизвестная ошибка"}`
  );
}

export async function writeBarRegressionManifest(
  filePath: string,
  manifest: BarRegressionManifest
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(
    filePath,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8"
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
