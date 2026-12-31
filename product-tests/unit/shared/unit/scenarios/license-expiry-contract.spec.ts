import { expect,test } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { UserInfoConstructor } from "../../../../../shared-tests/shared/unit/scenarios/license-expiry-contract.support.js";
import { getWorkspacePaths } from "../../../../../src/config/paths.js";

export function register001() {
test("UserInfo применяет границы срока для ENTERPRISE и FREE", async () => {
  const sourcePath = path.join(
    getWorkspacePaths().sliderChartsCore,
    "src", "r7-specific", "userInfo.ts"
  );
  const module = await import(pathToFileURL(sourcePath).href) as {
    UserInfo: UserInfoConstructor;
  };
  const { UserInfo } = module;
  const originalNow = Date.now;
  const now = Date.UTC(2026, 7, 21, 10, 0, 0);
  Date.now = () => now;
  try {
    const create = (
      license: string,
      expiration: number | Date,
      overrides: Record<string, unknown> = {}
    ) => new UserInfo({
      canUsePlugin: true,
      email: "qa-expiry-contract@example.invalid",
      license,
      licenseExpirationDate: expiration,
      ...overrides
    });

    expect(create("enterprise", now + 1).isAbleToUsePlugin()).toBe(true);
    expect(create("enterprise", now).isAbleToUsePlugin()).toBe(false);
    expect(create("enterprise", now - 1).isAbleToUsePlugin()).toBe(false);
    expect(create("enterprise", new Date("invalid")).isAbleToUsePlugin())
      .toBe(false);
    expect(create("free", now - 1).isAbleToUsePlugin()).toBe(true);
    expect(create("demo", now - 1).isAbleToUsePlugin()).toBe(true);
    expect(create("enterprise", now + 1, { email: "none" }).isValid())
      .toBe(false);
    expect(create("enterprise", now + 1, { canUsePlugin: false })
      .isAbleToUsePlugin()).toBe(false);
    expect(create("enterprise", now + 1).getLicenseName())
      .toBe("ENTERPRISE");
  } finally {
    Date.now = originalNow;
  }
});
}
