import { test } from "@playwright/test";
import { isDesktopOfficeEnabled } from "../../../../src/config/test-options.js";

test("PowerPoint add-in launch smoke", async () => {
  test.skip(
    !isDesktopOfficeEnabled(),
    "SKIP(reason: SLIDER_OFFICE_RUNNER_ENABLED is not true; Windows/Office runner is not confirmed)"
  );

  throw new Error("Desktop Office automation driver is not implemented yet");
});
