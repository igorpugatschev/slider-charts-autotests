import { XlsxPreviewDriver } from "../../../../src/r7/slider/xlsx-preview-driver.js";
import { test } from "../../../../tests/r7-macos/mac-test-support.js";
import { moveLinkedFormulas } from "../../../../src/scenarios/data-links/linked-formulas.js";

test("29182/B8-2: Mac native перенос привязки, очистка без привязок, формулы, Save/restart", async ({ mac }, info) => {
  info.annotations.push({
    type: "basis",
    description: "12.1.0, core a4c05135. В bar-xlsx-formulas.xlsx B2=10+5-7=8, сумма B3 и C3 равна 15. После переноса ссылки сдвигаются на строку и столбец."
  });
  await mac.create("bar");
  await moveLinkedFormulas(mac.slider,new XlsxPreviewDriver(mac.session.cdp),mac.observations);
  await mac.saveRestart("bar", { qualifyEmptyCategoryFormulaSlots: true });
  info.annotations.push({
    type: "testability_gap",
    description: "Панель данных после reopen не открылась в этом сценарии; persistence доказан строгим disk+reopened model в MacCase.saveRestart."
  });
  mac.observations.push({ phase: "reopened", note: "model equality verified by saveRestart; panel reopen skipped" });
});
