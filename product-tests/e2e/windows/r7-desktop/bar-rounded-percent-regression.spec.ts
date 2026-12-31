import { createHash } from "node:crypto";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { getLegacyRoundingVisualFile, validateLegacyRoundingFixture } from "../../../../src/fixtures/legacy-rounding-fixture.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { SliderDiagramDriver, type BarRoundedElementGeometry } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";
import { PHASE, SKIP_LEGACY_CURRENT, MATRIX_FILTER, LEGACY_CHART_TYPE, LEGACY_PRESENTATION, LEGACY_CURRENT_PRESENTATION, LEGACY_EVIDENCE, LEGACY_CURRENT_EVIDENCE, BUILD_UNDER_TEST, GEOMETRY_DEPENDENCY_DATA, runCurrentRoundingMatrix, expectGeometryClose, expectDistinctPerColumnPercentages, waitForOfficeUi, waitForSavedOleCount } from "../../../../shared-tests/windows/r7-desktop/bar-rounded-percent-regression.support.js";

export function registerScenario1(): void {


test("скругление: старая диаграмма визуально не меняется после миграции",
  async ({ browserName }, testInfo) => {
    void browserName;
    test.skip(
      PHASE !== "current" || SKIP_LEGACY_CURRENT,
      "требуется подготовленный compatibility-fixture legacy OLE"
    );
    test.fail(
      LEGACY_CHART_TYPE === "bar",
      "BUG-R7-BAR-012: runtime migration не сохраняется в durable OLE model"
    );
    test.setTimeout(150_000);
    const options = loadR7Options();
    test.skip(!options.enabled, "desktop R7 regression отключён");
    const legacyPresentationPath = path.join(
      options.artifactRoot,
      LEGACY_PRESENTATION
    );
    const presentationPath = path.join(
      options.artifactRoot,
      LEGACY_CURRENT_PRESENTATION
    );
    const evidencePath = path.join(options.artifactRoot, LEGACY_EVIDENCE);
    const currentEvidencePath = path.join(
      options.artifactRoot,
      LEGACY_CURRENT_EVIDENCE
    );
    const rawLegacy = JSON.parse(await readFile(evidencePath, "utf8")) as
      unknown;
    const visualFile = getLegacyRoundingVisualFile(rawLegacy);
    const currentPresentationSha256 = createHash("sha256")
      .update(await readFile(legacyPresentationPath)).digest("hex");
    const legacyShapes = (await inspectSliderShapes(legacyPresentationPath))
      .filter(shape => shape.storage === "ole");
    const currentOleCount = legacyShapes.length;
    const legacyModel = legacyShapes.find(shape =>
      shape.slideNumber === 1 && shape.chartType === LEGACY_CHART_TYPE
    )?.model as {
      version?: number;
      contexts?: {
        style?: { roundedBar?: number; roundedBarShared?: boolean };
      };
      datasets?: Array<{ options?: { roundedBar?: unknown[] } }>;
    } | undefined;
    const visualPath = path.join(options.artifactRoot, visualFile);
    const visualSha256 = createHash("sha256")
      .update(await readFile(visualPath)).digest("hex");
    const legacy = validateLegacyRoundingFixture<BarRoundedElementGeometry>(
      rawLegacy,
      {
        presentationSha256: currentPresentationSha256,
        oleCount: currentOleCount,
        visualFile,
        visualSha256
      },
      { requireVisualApproval: false }
    );
    expect(legacyModel?.version, "fixture должен содержать legacy-модель")
      .toBeLessThan(16);
    expect(legacyModel?.contexts?.style?.roundedBarShared,
      "legacy-модель не должна содержать shared/individual marker")
      .toBeUndefined();
    expect(legacyModel?.contexts?.style?.roundedBar,
      "legacy pixel value должен совпадать с capture control")
      .toBeCloseTo(legacy.legacyPixelValue, 4);
    expect(
      legacyModel?.datasets?.flatMap(dataset =>
        dataset.options?.roundedBar ?? []
      ).filter(value => Number.isFinite(Number(value))) ?? [],
      "legacy-модель не должна содержать индивидуальные проценты"
    ).toEqual([]);
    await copyFile(legacyPresentationPath, presentationPath);

    let session: R7Session | undefined;
    try {
      session = await new R7Application(options).openPresentation(presentationPath);
      await waitForOfficeUi();
      const slider = new SliderDiagramDriver(session.cdp);
      const presentationAccess = await slider.readPresentationAccessState();
      await testInfo.attach("presentation-access-before-migration", {
        body: Buffer.from(JSON.stringify(presentationAccess, null, 2)),
        contentType: "application/json"
      });
      await slider.openSliderTab();
      await slider.goToSlide(1);
      await slider.openExistingChart({ allowModelMigration: true });
      const migratedControl = await slider.readBarRoundedControl();
      const migratedRuntime = await slider.readBarRoundedRuntimeState();
      expect(migratedControl).toMatchObject({ min: 0, max: 100 });
      expect(migratedRuntime.style.roundedBarShared,
        "после migration скругление должно стать индивидуальным")
        .toBe(false);
      expectDistinctPerColumnPercentages(migratedRuntime.datasetPercentages);
      const migratedFingerprint = await slider.readChartFingerprint();
      const migratedShapeFingerprint = (
        await slider.readChartShapeFingerprint()
      ).fingerprint;
      const migratedGeometry = await slider.readBarRoundedGeometry();
      await writeFile(currentEvidencePath, `${JSON.stringify({
        buildUnderTest: BUILD_UNDER_TEST,
        status: "observed-before-verdict",
        presentationAccess,
        legacy,
        migrated: {
          control: migratedControl,
          runtime: migratedRuntime,
          legacyPixelValue: legacy.legacyPixelValue,
          fingerprint: migratedFingerprint,
          shapeFingerprint: migratedShapeFingerprint,
          geometry: migratedGeometry
        }
      }, null, 2)}\n`, "utf8");
      expectGeometryClose(migratedGeometry, legacy.geometry, true);
      expect(migratedControl.value,
        "legacy pixel value должен быть представлен новым процентом")
        .toBeGreaterThan(0);
      await slider.saveChart();
      await new Promise(resolve => setTimeout(resolve, 1_500));
      await slider.savePresentation();
      await waitForSavedOleCount(presentationPath, 1);
      await session.close({ save: false });
      session = undefined;

      const shapes = await inspectSliderShapes(presentationPath);
      const model = shapes.find(shape =>
        shape.storage === "ole" && shape.slideNumber === 1 &&
        shape.chartType === LEGACY_CHART_TYPE
      )?.model as {
        version?: number;
        contexts?: {
          style?: { roundedBar?: number; roundedBarShared?: boolean };
        };
        datasets?: Array<{ options?: { roundedBar?: unknown[] } }>;
      } | undefined;
      await writeFile(currentEvidencePath, `${JSON.stringify({
        buildUnderTest: BUILD_UNDER_TEST,
        presentationAccess,
        legacy,
        migrated: {
          control: migratedControl,
          runtime: migratedRuntime,
          fingerprint: migratedFingerprint,
          shapeFingerprint: migratedShapeFingerprint,
          geometry: migratedGeometry,
          savedModelVersion: model?.version,
          savedRoundedBar: model?.contexts?.style?.roundedBar,
          savedRoundedBarShared: model?.contexts?.style?.roundedBarShared,
          savedDatasetRoundedBar: model?.datasets?.map(dataset =>
            dataset.options?.roundedBar
          )
        }
      }, null, 2)}\n`, "utf8");
      expect.soft(model?.version, "OLE-модель должна мигрировать в v16")
        .toBeGreaterThanOrEqual(16);
      expect.soft(model?.contexts?.style?.roundedBarShared,
        "OLE должен сохранить individual migration mode")
        .toBe(false);
      expectDistinctPerColumnPercentages(
        (model?.datasets ?? []).map((dataset, datasetIndex) => ({
          datasetIndex,
          roundedBar: (dataset.options?.roundedBar ?? []).map(value =>
            Number.isFinite(Number(value)) ? Number(value) : null
          )
        })),
        true
      );
      expect.soft(
        model?.contexts?.style?.roundedBar,
        "OLE должен сохранить показанный процент"
      ).toBeCloseTo(
        migratedControl.value,
        4
      );
      expect.soft(
        legacy.shapeFingerprint
          ? migratedShapeFingerprint
          : migratedFingerprint,
        "форма legacy-диаграммы не должна меняться"
      ).toBe(legacy.shapeFingerprint ?? legacy.fingerprint);
      expectGeometryClose(migratedGeometry, legacy.geometry, true);

      session = await new R7Application(options).openPresentation(
        presentationPath
      );
      await waitForOfficeUi();
      const reopened = new SliderDiagramDriver(session.cdp);
      await reopened.openSliderTab();
      await reopened.goToSlide(1);
      await reopened.openExistingChart({ allowModelMigration: true });
      const reopenedControl = await reopened.readBarRoundedControl();
      const reopenedRuntime = await reopened.readBarRoundedRuntimeState();
      const reopenedShape = await reopened.readChartShapeFingerprint();
      const reopenedGeometry = await reopened.readBarRoundedGeometry();
      await writeFile(currentEvidencePath, `${JSON.stringify({
        buildUnderTest: BUILD_UNDER_TEST,
        presentationAccess,
        legacy,
        migrated: {
          control: migratedControl,
          runtime: migratedRuntime,
          fingerprint: migratedFingerprint,
          shapeFingerprint: migratedShapeFingerprint,
          geometry: migratedGeometry,
          savedModelVersion: model?.version,
          savedRoundedBar: model?.contexts?.style?.roundedBar,
          savedRoundedBarShared: model?.contexts?.style?.roundedBarShared,
          savedDatasetRoundedBar: model?.datasets?.map(dataset =>
            dataset.options?.roundedBar
          )
        },
        reopened: {
          control: reopenedControl,
          runtime: reopenedRuntime,
          shapeFingerprint: reopenedShape.fingerprint,
          geometry: reopenedGeometry
        }
      }, null, 2)}\n`, "utf8");
      expect(reopenedControl.value).toBeCloseTo(migratedControl.value, 4);
      expect(reopenedRuntime).toEqual(migratedRuntime);
      expectGeometryClose(reopenedGeometry, migratedGeometry, true);
    } finally {
      await session?.close({ save: false });
    }
  });
}

export function registerScenario2(): void {


test("скругление: 0–100 преобразуются с учётом геометрии диаграммы",
  async () => {
    test.skip(
      MATRIX_FILTER === "geometry-dependency" || MATRIX_FILTER === "small-segments",
      "выбрана матрица геометрической зависимости"
    );
    test.setTimeout(1_800_000);
    await runCurrentRoundingMatrix("default");
  });
}

export function registerScenario3(): void {


test("скругление: изменение данных изменяет геометрический предел",
  async () => {
    test.skip(MATRIX_FILTER === "default", "выбрана обычная матрица");
    test.setTimeout(1_800_000);
    await runCurrentRoundingMatrix("geometry-dependency", GEOMETRY_DEPENDENCY_DATA);
  });
}
