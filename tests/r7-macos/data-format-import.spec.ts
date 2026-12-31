// TEST_MIGRATION_COMPAT_ENTRY
import { registerScenario0, registerScenario1 } from "../../product-tests/e2e/macos/r7-macos/data-format-import.spec.js";
import { registerScenario2 } from "../../product-tests/component-integration/macos/r7-macos/data-format-import.spec.js";

registerScenario0();
registerScenario1();
registerScenario2();
