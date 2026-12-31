// TEST_MIGRATION_COMPAT_ENTRY
// Порядок регистрации исходных сценариев сохранён.
import { register05 as register05_1 } from "../../../framework-tests/static-contract/shared/unit/r7/mac-candidate-hang-runner.spec.js";
import { register01 as register01_0,register02 as register02_0,register03 as register03_0,register04 as register04_0 } from "../../../framework-tests/unit/shared/unit/r7/mac-candidate-hang-runner.spec.js";
register01_0();
register02_0();
register03_0();
register04_0();
register05_1();
