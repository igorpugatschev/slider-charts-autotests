// TEST_MIGRATION_COMPAT_ENTRY
// Порядок регистрации исходных сценариев сохранён.
import { register03 as register03_1 } from "../../../framework-tests/component-integration/shared/unit/framework/async-dependencies.spec.js";
import { register04 as register04_2 } from "../../../framework-tests/static-contract/shared/unit/framework/async-dependencies.spec.js";
import { register01 as register01_0,register02 as register02_0 } from "../../../framework-tests/unit/shared/unit/framework/async-dependencies.spec.js";
register01_0();
register02_0();
register03_1();
register04_2();
