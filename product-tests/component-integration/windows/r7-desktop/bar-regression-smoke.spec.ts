import path from "node:path";

import { expect, test } from "@playwright/test";

import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { R7BarRegressionExecutor } from "../../../../src/r7/slider/r7-bar-regression-executor.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";
import { BAR_SCENARIOS } from "../../../../src/scenarios/bar/bar-catalog.js";
import {
  BarRegressionRunner,
  assertBarRegressionPassed,
  writeBarRegressionManifest
} from "../../../../src/scenarios/bar/bar-regression-runner.js";
import type { BarRole } from "../../../../src/scenarios/bar/bar-scenario.js";

test.setTimeout(300_000);

test("сохраняет и повторно открывает многослайдовый bar regression deck", async () => {
  const testInfo = test.info();
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 smoke отключён");
  const role = readRegressionRole();

  const scenarios = [
    ...BAR_SCENARIOS
  ];
  const artifactBase = `bar-${role.toLowerCase()}-regression-${Date.now()}`;
  const presentationPath = path.join(
    options.artifactRoot,
    `${artifactBase}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot,
    `${artifactBase}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    const slider = new SliderDiagramDriver(session.cdp);
    const manifest = await new BarRegressionRunner(
      new R7BarRegressionExecutor(slider)
    ).run({ role, scenarios });

    await writeBarRegressionManifest(manifestPath, manifest);
    assertBarRegressionPassed(manifest);
    await slider.savePresentation();
    await waitForSavedBars(presentationPath, scenarios.length - 1);
    await session.close({ save: false });
    session = undefined;

    const savedBars = (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole" && shape.chartType === "bar");
    expect(savedBars.map(shape => shape.slideNumber)).toEqual([
      1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
      21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33
    ]);
    expect(manifest.entries[3]).toMatchObject({
      scenarioId: "bar.creation.right-cancel",
      slideNumber: 4,
      status: "passed",
      cancelled: true
    });
    for (const [index, shape] of savedBars.slice(0, 3).entries()) {
      const creation = scenarios[index]!.creation;
      const model = shape.model as {
        chartOptions?: {
          direction?: string;
          scales?: {
            x?: { display?: boolean };
            y?: { display?: boolean };
          };
        };
        contexts?: {
          style?: {
            useGradient?: boolean;
            useSmooth?: boolean;
          };
        };
        theme?: unknown;
      };
      expect(model.chartOptions?.direction).toBe(creation.direction);
      expect(model.contexts?.style?.useGradient).toBe(creation.gradient);
      expect(model.contexts?.style?.useSmooth).toBe(creation.rounded);
      expect(model.chartOptions?.scales?.x?.display).toBe(creation.axes);
      expect(model.chartOptions?.scales?.y?.display).toBe(creation.axes);
      expect(model.theme !== undefined).toBe(creation.embedTheme);
    }
    for (const entry of manifest.entries.filter(item => item.data)) {
      const shape = savedBars.find(item => item.slideNumber === entry.slideNumber);
      expect(shape).toBeDefined();
      expect(shape!.model.dataLabels).toEqual(
        entry.data!.values[0]!.slice(1)
      );
      expect(shape!.model.datasets).toMatchObject(
        entry.data!.values.slice(1).map(row => ({
          label: row[0],
          values: row.slice(1)
        }))
      );
    }
    const workflowShape = savedBars.find(shape => shape.slideNumber === 11);
    expect(workflowShape).toBeDefined();
    const workflowDatasets = (workflowShape!.model as {
      datasets?: Array<{
        colors?: unknown[];
        initialColor?: unknown;
      }>;
    }).datasets ?? [];
    expect(workflowDatasets.some(dataset =>
      dataset.colors?.some(color =>
        JSON.stringify(color) !== JSON.stringify(dataset.initialColor)
      )
    )).toBe(true);
    expect(manifest.entries[11]).toMatchObject({
      scenarioId: "bar.workflow.close-reedit",
      slideNumber: 12,
      status: "passed",
      closeWithoutSaveChecked: true,
      existingChartEdited: true,
      thumbnailChanged: true
    });
    expect(manifest.entries[12]).toMatchObject({
      scenarioId: "bar.columns.fill",
      slideNumber: 13,
      status: "passed",
      fillVariantsChecked: [
        "theme",
        "custom",
        "transparency",
        "gradient",
        "pattern"
      ]
    });
    const fillShape = savedBars.find(shape => shape.slideNumber === 13);
    expect(fillShape).toBeDefined();
    const fillDatasets = (fillShape!.model as {
      datasets?: Array<{
        defaultColor?: {
          colors?: Array<{
            value?: string;
            alpha?: number;
            pattern?: string;
          }>;
          angle?: number;
        };
        colors?: Array<{
          colors?: Array<{
            value?: string;
            alpha?: number;
            pattern?: string;
          }>;
          angle?: number;
        }>;
      }>;
    }).datasets ?? [];
    expect(fillDatasets[0]?.colors?.[0]).toMatchObject({
      colors: [
        {
          value: "#2F80ED",
          alpha: 65,
          pattern: "diagonallyUp"
        },
        { value: "accent1" }
      ],
      angle: 135
    });
    expect(manifest.entries[13]).toMatchObject({
      scenarioId: "bar.columns.border-shadow",
      slideNumber: 14,
      status: "passed",
      borderVariantsChecked: 33,
      borderColorChecked: "#2F80ED",
      shadowTypesChecked: ["soft", "regular", "retro", "glow", "none"]
    });
    const styleShape = savedBars.find(shape => shape.slideNumber === 14);
    expect(styleShape).toBeDefined();
    const styleOptions = (styleShape!.model as {
      datasets?: Array<{
        options?: {
          borderDash?: number[][];
          borderDashWidth?: number[];
          borderColor?: Array<{
            colors?: Array<{ value?: string }>;
          }>;
          shadowType?: string[];
        };
      }>;
    }).datasets?.[0]?.options;
    expect(styleOptions).toMatchObject({
      borderDash: [[0, 0], [0, 0]],
      borderColor: [
        { colors: [{ value: "#2F80ED" }] },
        { colors: [{ value: "#2F80ED" }] }
      ],
      shadowType: ["regular", "regular"]
    });
    expect(styleOptions?.borderDashWidth?.every(
      value => Math.abs(value - 4 / 3) < 0.000_001
    )).toBe(true);
    expect(manifest.entries[14]).toMatchObject({
      scenarioId: "bar.columns.geometry-sort",
      slideNumber: 15,
      status: "passed",
      barWidthsChecked: [0.1, 1, 0.65],
      categoryWidthAvailable: false,
      roundedValuesChecked: [0, 50, 100, 25],
      sortVariantsChecked: ["desc", "asc", "reverse", "none"]
    });
    const geometryShape = savedBars.find(shape => shape.slideNumber === 15);
    expect(geometryShape).toBeDefined();
    expect(geometryShape!.model).toMatchObject({
      chartOptions: {
        datasets: { bar: { barPercentage: 0.65 } },
        custom: { segmentsSorts: ["none", "none"] }
      },
      contexts: {
        style: { roundedBar: 25 },
        sorted: {
          typeSortedAll: "none",
          typeAreaSorted: "none"
        }
      }
    });
    expect(manifest.entries[15]).toMatchObject({
      scenarioId: "bar.columns.visibility",
      slideNumber: 16,
      status: "passed",
      segmentLabelVisibilityChecked: true,
      totalLabelVisibilityChecked: true,
      legendItemVisibilityChecked: true
    });
    const visibilityShape = savedBars.find(
      shape => shape.slideNumber === 16
    );
    expect(visibilityShape).toBeDefined();
    const visibilityModel = visibilityShape!.model as {
      chartOptions?: {
        hiddenLabels?: {
          final?: boolean;
          segment?: boolean;
        };
        plugins?: {
          legend?: { display?: boolean };
        };
      };
      datasets?: Array<{ conditional?: string }>;
    };
    expect(visibilityModel.chartOptions).toMatchObject({
      hiddenLabels: {
        final: false,
        segment: false
      },
      plugins: {
        legend: { display: true }
      }
    });
    expect(visibilityModel.datasets?.every(
      dataset => dataset.conditional === undefined
    )).toBe(true);
    expect(manifest.entries[16]).toMatchObject({
      scenarioId: "bar.labels.typography",
      slideNumber: 17,
      status: "passed",
      labelFontSizesChecked: [
        2, 4, 6, 8, 9, 10, 11, 12, 14, 16,
        18, 20, 22, 24, 26, 28, 36, 48, 100
      ],
      labelFontFamilyChecked: "Arial",
      labelFontStylesChecked: [
        "normal", "bold", "italic", "bold-italic"
      ],
      labelTypesChecked: [
        "absolute", "percent", "absolute-percent", "percent-absolute"
      ]
    });
    const typographyShape = savedBars.find(
      shape => shape.slideNumber === 17
    );
    expect(typographyShape).toBeDefined();
    const typographyLabels = ((typographyShape!.model as {
      datasets?: Array<{
        labelsOptions?: Array<{
          font?: {
            size?: number;
            family?: string;
            style?: string;
            weight?: string;
          };
          typeId?: number;
        } | null>;
      }>;
    }).datasets ?? []).flatMap(dataset => dataset.labelsOptions ?? []);
    expect(typographyLabels.some(label =>
      label?.font?.family === "Arial" &&
      label.font.style === "italic" &&
      label.font.weight === "bold" &&
      Math.abs((label.font.size ?? 0) - 40 / 3) < 0.000_001
    )).toBe(true);
    expect(typographyLabels.some(label => label?.typeId === 2)).toBe(true);
    expect(manifest.entries[17]).toMatchObject({
      scenarioId: "bar.labels.formats",
      slideNumber: 18,
      status: "passed",
      labelFormatsChecked: ["general", "number", "currency", "percent"],
      labelAccuraciesChecked: [0, 1, 2, 3, 4],
      labelMultipliersChecked: [
        1e6, 1e4, 1e3, 1e2, 1, 1e-1, 1e-2,
        1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-9, 1e-12
      ],
      labelNegativeStylesChecked: ["parentheses", "auto"]
    });
    const formatsShape = savedBars.find(
      shape => shape.slideNumber === 18
    );
    expect(formatsShape).toBeDefined();
    const formatRules = (formatsShape!.model as {
      contexts?: {
        theme?: {
          labels?: {
            rules?: {
              segment?: {
                positive?: {
                  formatId?: string;
                  accuracy?: number;
                  multiplier?: number;
                };
                negative?: { signFormat?: string };
              };
            };
          };
        };
      };
    }).contexts?.theme?.labels?.rules?.segment;
    expect(formatRules?.positive).toMatchObject({
      formatId: "number",
      accuracy: 2,
      multiplier: 1
    });
    expect(formatRules?.negative).toMatchObject({ signFormat: "auto" });
    expect(manifest.entries[18]).toMatchObject({
      scenarioId: "bar.labels.template",
      slideNumber: 19,
      status: "passed",
      labelTemplateBeforeChecked: "AUTO ",
      labelTemplateAfterChecked: " ед.",
      labelTemplateResetChecked: true,
      labelSeparatorsChecked: [
        "1234.5",
        "1 234.5",
        "1234,5",
        "1 234,5",
        "1,234.5",
        "1.234,5"
      ],
      labelPostfixesChecked: [" ед.", "", " ед."]
    });
    const templateShape = savedBars.find(
      shape => shape.slideNumber === 19
    );
    expect(templateShape).toBeDefined();
    const templateRules = (templateShape!.model as {
      contexts?: {
        theme?: {
          labels?: {
            rules?: {
              all?: {
                all?: {
                  decimalSeparator?: string;
                  bitSeparator?: string;
                  templates?: unknown[];
                };
              };
              segment?: {
                positive?: {
                  postfix?: string;
                  templates?: unknown[];
                };
              };
            };
          };
        };
      };
    }).contexts?.theme?.labels?.rules;
    expect(templateRules?.all?.all).toMatchObject({
      decimalSeparator: ",",
      bitSeparator: "."
    });
    expect(templateRules?.all?.all?.templates ?? []).toEqual([]);
    expect(templateRules?.segment?.positive).toMatchObject({
      postfix: " ед."
    });
    expect(templateRules?.segment?.positive?.templates ?? []).toEqual([]);
    expect(manifest.entries[19]).toMatchObject({
      scenarioId: "bar.labels.layout",
      slideNumber: 20,
      status: "passed",
      labelBackgroundVisibilityChecked: [false, true],
      labelBackgroundColorChecked: "#2F80ED",
      labelPositionMovedChecked: true,
      labelPositionResetChecked: true,
      labelSegmentVisibilityChecked: [false, true],
      labelTotalVisibilityChecked: [false, true]
    });
    const layoutShape = savedBars.find(
      shape => shape.slideNumber === 20
    );
    expect(layoutShape).toBeDefined();
    const layoutLabels = ((layoutShape!.model as {
      datasets?: Array<{
        labelsOptions?: Array<{
          align?: unknown;
          hideBackground?: boolean;
          backgroundColor?: {
            colors?: Array<{ value?: string }>;
          };
        } | null>;
      }>;
      chartOptions?: {
        hiddenLabels?: {
          segment?: boolean;
          final?: boolean;
        };
      };
    }).datasets ?? []).flatMap(dataset => dataset.labelsOptions ?? []);
    expect(layoutLabels.some(label =>
      label?.hideBackground === false &&
      label.backgroundColor?.colors?.[0]?.value === "#2F80ED" &&
      label.align === undefined
    )).toBe(true);
    expect(layoutShape!.model).toMatchObject({
      chartOptions: {
        hiddenLabels: {
          segment: false,
          final: false
        }
      }
    });
    for (const index of [20, 21, 22, 23]) {
      expect(manifest.entries[index]?.axisSettingsChecked).toBeDefined();
    }
    for (const index of [24, 25, 26]) {
      expect(manifest.entries[index]?.legendSettingsChecked).toBeDefined();
    }
    const basicLegend = savedBars.find(shape => shape.slideNumber === 25);
    expect(basicLegend!.model).toMatchObject({
      chartOptions: {
        plugins: {
          legend: {
            display: true,
            position: "bottom",
            align: "end",
            labels: { font: { family: "Arial", size: 16 } }
          }
        }
      }
    });
    const externalLegend = savedBars.find(shape => shape.slideNumber === 26);
    expect(externalLegend!.model).toMatchObject({
      chartOptions: { plugins: { legend: { display: false } } },
      contexts: { legend: { detached: true } },
      dependencies: [{ type: "legend" }]
    });
    const dataTable = savedBars.find(shape => shape.slideNumber === 27);
    expect(dataTable!.model).toMatchObject({
      chartOptions: {
        plugins: {
          datatable: {
            display: true,
            grid: { outline: false, vertical: false, horizontal: true },
            legend: { displayLabels: false, displayMarker: true },
            labels: { font: { family: "Arial", size: 14 } }
          }
        }
      }
    });
    for (const index of [27, 28, 29]) {
      expect(manifest.entries[index]?.annotationSettingsChecked).toBeDefined();
    }
    for (const index of [30, 31]) {
      expect(manifest.entries[index]?.dataLinkSettingsChecked).toBeDefined();
    }
    expect(manifest.entries[32]?.watermarkChecked).toMatchObject({
      license: role,
      exportWithWatermark: role === "FREE",
      watermarkConfigured: true
    });

    session = await new R7Application(options).openPresentation(
      presentationPath
    );
    const reopened = new SliderDiagramDriver(session.cdp);
    await expect(reopened.readSlideCount()).resolves.toBe(manifest.entries.length);
    await reopened.openSliderTab();
    for (const entry of manifest.entries.filter(item => !item.cancelled)) {
      await test.step(
        `повторно открыть слайд ${entry.slideNumber}: ${entry.scenarioId}`,
        async () => {
          await reopened.goToSlide(entry.slideNumber);
          await reopened.openExistingChart();
          await expect(reopened.readEditorState()).resolves.toMatchObject({
            chartType: "bar",
            editorOpen: true
          });
          const data = await reopened.readDataState();
          if (entry.data) {
            expect(data).toEqual(entry.data);
          } else {
            expect(data.rows).toBeGreaterThan(1);
            expect(data.columns).toBeGreaterThan(1);
          }
          await expect(reopened.readChartFingerprint()).resolves.toMatch(
            /^[a-f0-9]{64}$/
          );
          await reopened.saveChart();
        }
      );
    }

    await testInfo.attach(`bar-${role.toLowerCase()}-regression`, {
      path: presentationPath,
      contentType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
    await testInfo.attach(`bar-${role.toLowerCase()}-manifest`, {
      path: manifestPath,
      contentType: "application/json"
    });
  } finally {
    await session?.close({ save: false });
  }
});

function readRegressionRole(): BarRole {
  const value = (process.env.SLIDER_R7_ROLE ?? "FREE").toUpperCase();
  if (value === "FREE" || value === "ENTERPRISE") return value;
  throw new Error(`SLIDER_R7_ROLE должен быть FREE или ENTERPRISE: ${value}`);
}

async function waitForSavedBars(
  filePath: string,
  expectedCount: number
): Promise<void> {
  const deadline = Date.now() + 30_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const bars = (await inspectSliderShapes(filePath)).filter(
        shape => shape.storage === "ole" && shape.chartType === "bar"
      );
      if (bars.length === expectedCount) {
        return;
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(
    `Р7 не сохранил ${expectedCount} bar OLE в regression deck`,
    { cause: lastError }
  );
}
