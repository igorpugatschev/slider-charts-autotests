import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from
  "../../../../src/presentation/blank-presentation.js";
import { EnterpriseKeyPool } from
  "../../../../src/r7/slider/enterprise-key-pool.js";
import type { EnterpriseKeyLease } from
  "../../../../src/r7/slider/enterprise-key-pool.js";
import {
  EnterpriseActivationError,
  SliderDiagramDriver
} from
  "../../../../src/r7/slider/slider-diagram-driver.js";
import {
  R7Application,
  type R7Session
} from "../../../../src/r7/windows/r7-application.js";

test("Гистограмма с накоплением: один ключ открывает дневную ENTERPRISE-сессию", async () => {
  // claim: accepted ENTERPRISE persists through process restart
  test.setTimeout(300_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 license session отключён");
  if (!options.keysWorkbookPath) {
    throw new Error("путь к локальному пулу ENTERPRISE-ключей не задан");
  }
  const keyPool = new EnterpriseKeyPool(options.keysWorkbookPath);
  await mkdir(options.artifactRoot, { recursive: true });
  const runId = Date.now();
  const presentationPath = path.join(
    options.artifactRoot, `bar-license-session-activation-${runId}.pptx`
  );
  const manifestPath = path.join(
    options.artifactRoot, `bar-license-session-activation-${runId}.json`
  );
  await createBlankPresentation(presentationPath);

  let session: R7Session | undefined;
  const poolBefore = await keyPool.status();
  let poolAfter: typeof poolBefore;
  let initialRole = "UNKNOWN";
  let finalRole = "UNKNOWN";
  let attemptedLease: EnterpriseKeyLease | undefined;
  let consumed = false;
  let consumptionReason: "activated" | "invalid-one-day-key" | null = null;
  let phase = "open-and-activate";
  let activationDiagnostic: Awaited<
    ReturnType<SliderDiagramDriver["activateEnterpriseKey"]>
  > | undefined;
  let activationSessionIsolation: R7Session["isolation"] | undefined;
  let restartedSessionIsolation: R7Session["isolation"] | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    activationSessionIsolation = session.isolation;
    await waitForOfficeUi();
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openCreateChart();
    const initial = await slider.readStoredLicense();
    initialRole = initial.license;
    finalRole = initial.license;
    phase = "validate-free-baseline";
    if (initial.license !== "FREE") {
      throw new Error(
        "ISOLATED_FREE_BASELINE_REQUIRED: унаследованная ENTERPRISE-сессия " +
        "не доказывает активацию или сохранение лицензии после restart"
      );
    }
    phase = "activate-enterprise";
    attemptedLease = await keyPool.acquire();
    activationDiagnostic = await slider.activateEnterpriseKey(attemptedLease.key);
    poolAfter = await keyPool.markUsed(attemptedLease);
    consumed = true;
    consumptionReason = "activated";
    finalRole = "ENTERPRISE";

    await slider.openSliderTab();
    await slider.openCreateChart();
    await slider.selectChartType("bar");
    await slider.createChart();
    const storedAfterActivation = await slider.readStoredLicense();
    const roleAfterActivation = await slider.readBarWatermarkState();
    expect(roleAfterActivation).toMatchObject({
      license: "ENTERPRISE",
      exportWithWatermark: false
    });
    await slider.saveChart();
    await savePresentationAndWait(slider, presentationPath);
    phase = "restart-license-verification";
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(presentationPath);
    restartedSessionIsolation = session.isolation;
    await waitForOfficeUi();
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    const storedAfterRestart = await slider.readStoredLicense();
    const roleAfterRestart = await slider.readBarWatermarkState();
    finalRole = roleAfterRestart.license;
    expect(roleAfterRestart).toMatchObject({
      license: "ENTERPRISE",
      exportWithWatermark: false
    });

    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      scenarioId: "bar.transition.license.session-activation",
      status: "passed",
      initialRole: initial.license,
      finalRole: "ENTERPRISE",
      keyConsumed: consumed,
      keyConsumptionReason: consumptionReason,
      activationDiagnostic,
      supportingStorage: {
        afterActivation: storedAfterActivation,
        afterRestart: storedAfterRestart
      },
      userOracle: {
        afterActivation: roleAfterActivation,
        afterRestart: roleAfterRestart
      },
      isolation: {
        activationSession: activationSessionIsolation,
        restartedSession: restartedSessionIsolation
      },
      keyPool: {
        total: poolAfter.total,
        usedBefore: poolBefore.used,
        usedAfter: poolAfter.used,
        remainingAfter: poolAfter.remaining
      },
      presentationPath
    }, null, 2)}\n`, "utf8");
  } catch (error) {
    if (
      error instanceof EnterpriseActivationError &&
      error.diagnostic.rejection === "invalid-key" &&
      attemptedLease
    ) {
      await keyPool.markUsed(attemptedLease);
      consumed = true;
      consumptionReason = "invalid-one-day-key";
    }
    poolAfter = await keyPool.status();
    const failure = error instanceof EnterpriseActivationError ? {
      kind: "activation-rejected",
      diagnostic: error.diagnostic
    } : phase === "validate-free-baseline" ? {
      kind: "invalid-precondition",
      reason: "isolated-free-baseline-required"
    } : {
      kind: phase === "restart-license-verification" ?
        "license-not-persisted-after-restart" : "automation-error",
      phase
    };
    await writeFile(manifestPath, `${JSON.stringify({
      chartType: "bar",
      scenarioId: "bar.transition.license.session-activation",
      status: "failed",
      initialRole,
      finalRole: error instanceof EnterpriseActivationError ?
        error.diagnostic.license : finalRole,
      keyConsumed: consumed,
      keyConsumptionReason: consumptionReason,
      activationDiagnostic,
      isolation: {
        activationSession: activationSessionIsolation,
        restartedSession: restartedSessionIsolation
      },
      keyPool: {
        total: poolAfter.total,
        usedBefore: poolBefore.used,
        usedAfter: poolAfter.used,
        remainingAfter: poolAfter.remaining
      },
      failure,
      presentationPath
    }, null, 2)}\n`, "utf8");
    throw error;
  } finally {
    await session?.close({ save: false });
  }
});

function waitForOfficeUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 5_000));
}

async function savePresentationAndWait(
  slider: SliderDiagramDriver,
  presentationPath: string
): Promise<void> {
  const previousMtime = (await stat(presentationPath)).mtimeMs;
  await slider.savePresentation();
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if ((await stat(presentationPath)).mtimeMs > previousMtime) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Р-7 не подтвердил сохранение презентации на диск");
}
