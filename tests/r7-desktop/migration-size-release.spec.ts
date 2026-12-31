// TEST_MIGRATION_COMPAT_ENTRY
import { registerScenario0 } from "../../product-tests/e2e/windows/r7-desktop/migration-size-release.spec.js";
import { registerScenario1 } from "../../product-tests/ui/windows/r7-desktop/migration-size-release.spec.js";

registerScenario0();
registerScenario1();
