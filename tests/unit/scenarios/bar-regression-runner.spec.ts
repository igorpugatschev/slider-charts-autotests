// TEST_MIGRATION_COMPAT_ENTRY
import { register004 } from "../../../framework-tests/component-integration/shared/unit/scenarios/bar-regression-runner.spec.js";
import { register001,register002,register003 } from "../../../framework-tests/unit/shared/unit/scenarios/bar-regression-runner.spec.js";

register001();
register002();
register003();
register004();
