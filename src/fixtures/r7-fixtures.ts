import { test as base } from "@playwright/test";

import { loadR7Options } from "../config/r7-options.js";
import {
  R7Application,
  type R7Session
} from "../r7/windows/r7-application.js";
import { SliderDiagramDriver } from "../r7/slider/slider-diagram-driver.js";

interface R7Fixtures {
  r7Session: R7Session;
  slider: SliderDiagramDriver;
}

export const r7Test = base.extend<R7Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright требует destructuring.
  r7Session: async ({}, use, testInfo) => {
    const options = loadR7Options();
    testInfo.skip(
      !options.enabled,
      "SLIDER_R7_RUNNER_ENABLED is not true; desktop R7 smoke отключён"
    );

    const session = await new R7Application(options).launchNewPresentation();
    try {
      await use(session);
    } finally {
      await session.close({ save: false });
    }
  },
  slider: async ({ r7Session }, use) => {
    await use(new SliderDiagramDriver(r7Session.cdp));
  }
});
