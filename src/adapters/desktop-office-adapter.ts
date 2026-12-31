import { isDesktopOfficeEnabled } from "../config/test-options.js";

export function requireDesktopOfficeRunner(): void {
  if (!isDesktopOfficeEnabled()) {
    throw new Error(
      "SKIP(reason: SLIDER_OFFICE_RUNNER_ENABLED is not true; Windows/Office runner is not confirmed)"
    );
  }
}
