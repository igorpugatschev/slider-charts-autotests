// TEST_MIGRATION_COMPAT_ENTRY
import { registerScenario0 } from "../../product-tests/ui/windows/r7-desktop/bar-license-expiry.spec.js";
import { registerScenario1 } from "../../product-tests/e2e/windows/r7-desktop/bar-license-expiry.spec.js";

registerScenario0();
registerScenario1();
