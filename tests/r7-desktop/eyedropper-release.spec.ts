// TEST_MIGRATION_COMPAT_ENTRY
import { registerEyedropperPersistence } from "../../product-tests/e2e/windows/r7-desktop/eyedropper-release.spec.js";
import { registerEyedropperEdge } from "../../product-tests/ui/windows/r7-desktop/eyedropper-release.spec.js";
import { cases } from "../../shared-tests/windows/r7-desktop/eyedropper-release.support.js";
for (const sample of cases) {
  if (sample.edge) registerEyedropperEdge(sample);
  else registerEyedropperPersistence(sample);
}
