import { macPreselectedContextClick } from "../../../../../src/r7/macos/windows-candidate-application.js";
import type { CdpConnection } from "../../../../../src/r7/windows/r7-application.js";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { transformWindowsCandidate } from "../../../../../src/r7/macos/windows-candidate-source.js";

const original = "/repo/tests/r7-desktop/example.spec.ts";
const adapter = "/repo/src/r7/macos/windows-candidate-application.ts";
const fixtures = "/generated/r7-fixtures.ts";
const transform = (source: string) => transformWindowsCandidate(source, original, adapter, fixtures);

test("Абсолютные Mac source paths не получают drive/cwd Windows test host", () => {
  const root = "/Users/Mac Writer/project";
  const source = 'import {helper} from "./helper.js";\nimport {loadR7Options} from "../../src/config/r7-options.js";';
  const localAdapter = `${root}/src/r7/macos/windows-candidate-application.ts`;
  const generated = transformWindowsCandidate(source, `${root}/tests/r7-desktop/example.spec.ts`, localAdapter, "/generated/r7-fixtures.ts");
  expect(generated).toContain(`from "${root}/tests/r7-desktop/helper.ts"`);
  expect(generated).toContain(`from "${localAdapter}"`);
  expect(generated).not.toContain("\\");
  expect(generated.split("\n")).toHaveLength(source.split("\n").length + 1);
});

test("Mac candidate меняет импорты и идентификаторы, сохраняя строки", () => {
  const source = `import {\n  loadR7Options\n} from "../../src/config/r7-options.js";\nimport { R7Application } from "../../src/r7/windows/r7-application.js";\nimport { r7Test } from "../../src/fixtures/r7-fixtures.js";\nimport { expect } from "@playwright/test";\nimport { helper } from "./helper.js";\nconst options = loadR7Options();\nawait driver.savePresentation();`;
  const result = transform(source);
  expect(result).toContain(`} from "${adapter}";`);
  expect(result).toContain(`from "${fixtures}";`);
  expect(result).toContain('from "/repo/tests/r7-desktop/helper.ts";');
  expect(result).toContain('from "@playwright/test";');
  expect(result).toContain("const options = loadMacCandidateOptions();");
  expect(result).toContain("await saveMacPresentation();");
  expect(result.split("\n")).toHaveLength(source.split("\n").length + 1);
});

test("Mac candidate сохраняет строки, комментарии и assertions с похожим текстом", () => {
  const source = `// test.fail(true); loadR7Options(); slider.savePresentation()\nconst text = "test.fail(true) loadR7Options slider.savePresentation()";\nconst template = \`test.fail(false)\`;\nexpect(text).toBe("test.fail(true) loadR7Options slider.savePresentation()");`;
  expect(transform(source).split("\n").slice(1).join("\n")).toBe(source);
});

test("Mac candidate снимает multiline Windows xfail, оставляя условие и reason", () => {
  const source = `test.fail(\n  defects.length > 0,\n  "Windows BUG-001"\n);\ntest.fail /* comment with ( */ (true, "reason");`;
  const result = transform(source);
  expect(result).toContain('recordWindowsExpectedFailure(test.info(), \n  defects.length > 0,\n  "Windows BUG-001"\n);');
  expect(result).toContain('recordWindowsExpectedFailure /* comment with ( */ (test.info(), true, "reason");');
  expect(result.split("\n")).toHaveLength(source.split("\n").length + 1);
});

test("Mac candidate преобразует реальные calls, не похожие методы и calls с аргументом", () => {
  const result = transform('await driver.savePresentation(); other.fail(true); await driver.savePresentation("x"); test.fail();');
  expect(result).toContain('await saveMacPresentation(); other.fail(true); await driver.savePresentation("x"); recordWindowsExpectedFailure(test.info(), true);');
  const tree = ts.createSourceFile("candidate.ts", result, ts.ScriptTarget.Latest, true);
  expect((tree as ts.SourceFile & { parseDiagnostics: readonly unknown[] }).parseDiagnostics).toEqual([]);
});

test("Mac candidate сохраняет комментарии и переводы строк внутри callee", () => {
  const source = 'test /* Windows comment */ .\n fail(true, "reason");\nawait slider /* native comment */ . savePresentation();';
  const result = transform(source);
  expect(result).toContain('recordWindowsExpectedFailure /* Windows comment */ \n (test.info(), true, "reason");');
  expect(result).toContain('await saveMacPresentation /* native comment */  ();');
  expect(result.split("\n")).toHaveLength(source.split("\n").length + 1);
});


test("Mac candidate переводит только точный Windows save loop в native menu", () => {
  const save=`for(const type of ['keyDown','keyUp'])await session.cdp.call('Input.dispatchKeyEvent',{type,key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});`;
  expect(transform(save).split("\n")[1]).toBe("await saveMacPresentation();");
  const other=save.replace("key:'s'","key:'a'");
  expect(transform(other).split("\n").slice(1).join("\n")).toBe(other);
  const backend=transform('import {WindowsProcessBackend} from "../../src/r7/windows/process-backend.js";');
  expect(backend).toContain('/repo/src/r7/macos/candidate-process-backend.ts');
});


test("Mac arrow gesture адаптируется только в известных native arrow specs", () => {
  const source='await session.cdp.dispatchMouseContextClick(p.x,p.y);';
  const arrow=transformWindowsCandidate(source,"/repo/tests/r7-desktop/arrows-family-regression-release.spec.ts",adapter,fixtures);
  expect(arrow).toContain('await macPreselectedContextClick(session.cdp, p.x,p.y);');
  expect(arrow.split("\n")).toHaveLength(2);
  expect(transform(source).split("\n")[1]).toBe(source);
});


test("Mac context gesture выполняет только trusted native clicks после read-only barrier", async () => {
  const calls:string[]=[];
  const cdp={dispatchMouseClick:async(x:number,y:number)=>{calls.push(`left:${x}:${y}`);},
    evaluate:async()=>{calls.push("read");return true;},
    dispatchMouseContextClick:async(x:number,y:number)=>{calls.push(`right:${x}:${y}`);}} as unknown as CdpConnection;
  await macPreselectedContextClick(cdp,10,20);
  expect(calls).toEqual(["left:10:20","read","right:10:20","read"]);
  calls.length=0;
  await expect(macPreselectedContextClick(cdp,NaN,20)).rejects.toThrow("MAC_CONTEXT_COORDINATES_INVALID");
  expect(calls).toEqual([]);
});


test("Mac candidate remap только named value SliderDiagramDriver точного shared модуля",()=>{
 const driver='/repo/src/r7/macos/slider-diagram-driver.ts';
 for(const clause of ['{ SliderDiagramDriver }','{ SliderDiagramDriver as Driver, type SliderDataValue }']){
  const source=`import ${clause} from "../../src/r7/slider/slider-diagram-driver.js";\nexpect(value).toEqual([1,2]);`;
  const generated=transform(source);expect(generated).toContain(`from "${driver}"`);expect(generated).toContain('expect(value).toEqual([1,2]);');expect(source).toContain('from "../../src/r7/slider/slider-diagram-driver.js"');expect(generated.split('\n')).toHaveLength(source.split('\n').length+1);
 }
});
test("Mac driver mapping не трогает unknown/type/namespace imports или похожие пути",()=>{
 for(const clause of ['{ type SliderDiagramDriver }','type { SliderDiagramDriver }','{ SliderDataValue }','* as Driver','Driver','Driver, { SliderDiagramDriver }']){
  const generated=transform(`import ${clause} from "../../src/r7/slider/slider-diagram-driver.js";`);
  expect(generated.split('\n')[1]).toContain('from "/repo/src/r7/slider/slider-diagram-driver.ts"');
 }
 expect(transform('import {SliderDiagramDriver} from "../../src/other/slider/slider-diagram-driver.js";').split('\n')[1]).toContain('from "/repo/src/other/slider/slider-diagram-driver.ts"');
 expect(transform('const name="../../src/r7/slider/slider-diagram-driver.js";')).toContain('const name="../../src/r7/slider/slider-diagram-driver.js";');
});


test("Mac candidates получают auto-fixture для всего test scope без сдвига исходных строк",async()=>{
  const source='import { expect, test as base, type TestInfo } from "@playwright/test";\nbase("case", async()=>{});';
  const result=transform(source);
  expect(result).toContain('from "/repo/src/fixtures/macos-gui-fixtures.ts"');
  expect(result).toContain('test as base, type TestInfo');
  expect(result.split("\n")).toHaveLength(source.split("\n").length+1);
});
