// TEST_MIGRATION_COMPAT_ENTRY
// Порядок регистрации исходных сценариев сохранён.
import { register01 as register01_0 } from "../../../framework-tests/component-integration/shared/unit/framework/markdown-graph.spec.js";
import { register02 as register02_1 } from "../../../framework-tests/static-contract/shared/unit/framework/markdown-graph.spec.js";
register01_0();
register02_1();
