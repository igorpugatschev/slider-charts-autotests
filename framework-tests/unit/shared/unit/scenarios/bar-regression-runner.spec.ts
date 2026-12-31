import { expect,test } from "@playwright/test";
import { BAR_SCENARIOS } from "../../../../../src/scenarios/bar/bar-catalog.js";
import {
BarRegressionRunner,
assertBarRegressionPassed,
type BarRegressionExecutor
} from "../../../../../src/scenarios/bar/bar-regression-runner.js";

export function register001() {
test("выполняет каждый сценарий bar на отдельном слайде и создаёт манифест", async () => {
  const events: string[] = [];
  let nextSlide = 2;
  const executor: BarRegressionExecutor = {
    supports: () => true,
    prepareScenario: async scenario => {
      events.push(`slide:${scenario.id}`);
      return nextSlide++;
    },
    execute: async (scenario, action) => {
      events.push(`action:${scenario.id}:${action.kind}:${action.case}`);
    },
    captureEvidence: async scenario => ({
      fingerprint: `sha-${scenario.id}`
    })
  };
  const scenarios = BAR_SCENARIOS.slice(0, 2);

  const manifest = await new BarRegressionRunner(executor).run({
    role: "FREE",
    scenarios
  });

  expect(manifest.status).toBe("passed");
  expect(manifest.entries).toEqual([
    expect.objectContaining({
      scenarioId: scenarios[0]!.id,
      slideNumber: 2,
      status: "passed",
      fingerprint: `sha-${scenarios[0]!.id}`
    }),
    expect.objectContaining({
      scenarioId: scenarios[1]!.id,
      slideNumber: 3,
      status: "passed",
      fingerprint: `sha-${scenarios[1]!.id}`
    })
  ]);
  expect(events[0]).toBe(`slide:${scenarios[0]!.id}`);
  expect(events).toContain(
    `action:${scenarios[0]!.id}:set-creation:up-rounded`
  );
  expect(events).toContain(
    `action:${scenarios[1]!.id}:set-creation:down-plain`
  );
  expect(() => assertBarRegressionPassed(manifest)).not.toThrow();
});
}

export function register002() {
test("останавливается до изменения презентации при отсутствующем обработчике", async () => {
  let preparedSlides = 0;
  const executor: BarRegressionExecutor = {
    supports: action => action.kind !== "set-shadow",
    prepareScenario: async () => {
      preparedSlides += 1;
      return preparedSlides;
    },
    execute: async () => undefined,
    captureEvidence: async () => ({})
  };
  const scenario = BAR_SCENARIOS.find(
    candidate => candidate.id === "bar.columns.border-shadow"
  )!;

  await expect(new BarRegressionRunner(executor).run({
    role: "FREE",
    scenarios: [scenario]
  })).rejects.toThrow(
    "Действие bar set-shadow/all-types не имеет desktop-обработчика"
  );
  expect(preparedSlides).toBe(0);
});
}

export function register003() {
test("фиксирует ошибку сценария в манифесте и не начинает следующий слайд", async () => {
  let preparedSlides = 0;
  const executor: BarRegressionExecutor = {
    supports: () => true,
    prepareScenario: async () => ++preparedSlides,
    execute: async scenario => {
      if (scenario.id === BAR_SCENARIOS[0]!.id) {
        throw new Error("ошибка UI");
      }
    },
    captureEvidence: async () => ({})
  };

  const manifest = await new BarRegressionRunner(executor).run({
    role: "FREE",
    scenarios: BAR_SCENARIOS.slice(0, 2)
  });

  expect(manifest.status).toBe("failed");
  expect(manifest.entries).toEqual([
    expect.objectContaining({
      scenarioId: BAR_SCENARIOS[0]!.id,
      slideNumber: 1,
      status: "failed",
      error: "ошибка UI"
    })
  ]);
  expect(preparedSlides).toBe(1);
  expect(() => assertBarRegressionPassed(manifest)).toThrow(
    "Регресс bar завершился с ошибкой на слайде 1"
  );
});
}
