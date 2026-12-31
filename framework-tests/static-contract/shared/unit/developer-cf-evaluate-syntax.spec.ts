import { readScenarioSource as readFile } from "../../../../src/config/scenario-source.js";
import { Script } from "node:vm";
import { expect, test } from "@playwright/test";
// Проверяется синтаксис фактически отправляемого CDP JavaScript, а не алгоритм CF.
// TypeScript не анализирует JS внутри evaluate template strings.
for(const variant of ["numeric","quoted-numeric","computed","original-rules"]){
 test(`DEV06 evaluate: ${variant} — fixture JS компилируется до CDP`,async()=>{
  const source=await readFile("tests/r7-desktop/developer-cf-comments-release.spec.ts","utf8");
  const context=source.match(/const context = `([\s\S]*?)`;/)?.[1];
  const section=source.slice(source.indexOf("async function ensureTypedFixtureOperand"));
  const template=section.match(/return session\.cdp\.evaluate\(`([\s\S]*?)`\);/)?.[1];
  expect(context,"Фактический контекст evaluate найден").toBeTruthy();expect(template,"Фактический runtime template найден").toBeTruthy();
  const operand=variant==="computed"?"SUM(0.2,0.3)":variant==="numeric"?0.5:'"0.5"';
  const row=variant==="original-rules"?[8,8]:[1,6],column=variant==="original-rules"?[3,3]:[1,1];
  const expression=new Function("context","variant","operand","row","column","return `"+template+"`")(context,variant,operand,row,column) as string;
  // Компиляция без выполнения: DOM, приложение и source methods не подменяются.
  expect(()=>new Script(expression),"Сгенерированный evaluate не содержит SyntaxError").not.toThrow();
 });
}
