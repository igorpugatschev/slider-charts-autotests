import { writeFile } from "node:fs/promises";
import path from "node:path";

import {
  PERCENT_REUSE_ASSESSMENTS,
  percentSourceDerivedSnapshot
} from "../src/scenarios/percent/percent-reuse-catalog.js";
import { PERCENT_ALGORITHM_RULES } from
  "../src/scenarios/percent/percent-algorithm-inventory.js";

const output = path.resolve("docs/qa/percent-source-derived-catalog.json");
const document = {
  schemaVersion: 1,
  chartType: "100percent",
  userChartName: "100% гистограмма с накоплением",
  purpose: "Полный перечень специальных и переносимых правил, подтверждённых исходниками, до реализации остальных проверок.",
  classification: {
    "reuse-unchanged": "пользовательское ожидание не меняется",
    "reuse-parameterized": "сценарий общий, но тип и читаемое состояние параметризуются",
    "new-oracle": "поток общий, но требуется отдельный ожидаемый результат",
    "not-applicable": "правило неприменимо к этому типу диаграммы",
    unknown: "применимость ещё не доказана"
  },
  snapshot: percentSourceDerivedSnapshot(),
  specialRules: PERCENT_ALGORITHM_RULES,
  inheritedRules: PERCENT_REUSE_ASSESSMENTS
};

await writeFile(output, `${JSON.stringify(document, null, 2)}\n`, "utf8");
console.log(`Каталог 100% гистограммы с накоплением записан: ${output}`);
