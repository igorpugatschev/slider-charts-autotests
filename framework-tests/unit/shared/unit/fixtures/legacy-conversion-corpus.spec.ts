
import { expect,test } from "@playwright/test";
import { chart,gantt,inventory,layoutGantt,table } from "../../../../../shared-tests/shared/unit/fixtures/legacy-conversion-corpus.support.js";
import { CORPUS_SHA256,CORPUS_TYPE_COUNTS,compareCorpusModels,protectedCorpusModel,qualifyCorpusLayoutRounding,validateLegacyCorpusShapes } from "../../../../../src/fixtures/legacy-conversion-corpus.js";
export function register01(){

test("Corpus inventory сортируется и проверяет53/21 без изменения входа", () => {
  const rows = inventory().reverse();
  expect(validateLegacyCorpusShapes(rows).map(row => row.slideNumber)).toEqual(Array.from({ length: 53 }, (_, i) => i + 1));
  expect(rows[0]!.slideNumber).toBe(53); expect(Object.keys(CORPUS_TYPE_COUNTS)).toHaveLength(21);
  expect(CORPUS_SHA256).toMatch(/^[a-f0-9]{64}$/);
});
}

export function register02(){
test("Inventory отклоняет missing, duplicate, OLE и wrong type", () => {
  const missing = inventory(); missing.pop();
  expect(() => validateLegacyCorpusShapes(missing)).toThrow("SHAPE_COUNT_STORAGE");
  const duplicate = inventory(); duplicate[1]!.slideNumber = 1;
  expect(() => validateLegacyCorpusShapes(duplicate)).toThrow("SLIDE_IDENTITY");
  const ole = inventory(); ole[0]!.storage = "ole";
  expect(() => validateLegacyCorpusShapes(ole)).toThrow("SHAPE_COUNT_STORAGE");
  const type = inventory(); type[0]!.chartType = "unknown"; type[0]!.model.chartType = "unknown";
  expect(() => validateLegacyCorpusShapes(type)).toThrow("TYPE_INVENTORY");
});
}

export function register03(){
test("Проекция исключает только версии, сохраняетid/style/геометрию и не мутирует", () => {
  const source = chart(), changed = { ...source, version: 99, editorVersion: "12" };
  expect(compareCorpusModels(source, changed)).toEqual([]);
  expect(protectedCorpusModel(source)).not.toHaveProperty("version"); expect(source.version).toBe(14);
  expect(compareCorpusModels(source, { ...source, id: "other" })).toEqual(["/id"]);
  expect(compareCorpusModels(source, { ...source, aspectRatio: 3 })).toEqual(["/aspectRatio"]);
  expect(compareCorpusModels(source, { ...source, newDefault: true })).toEqual(["/newDefault"]);
});
}

export function register04(){
test("Потеря числа, подписи, формулы и links обнаруживается без утечки значений", () => {
  const source = chart(), changed = structuredClone(source);
  changed.datasets[0]!.values[0] = 999; changed.datasets[0]!.label = "PRIVATE_SENTINEL";
  changed.contexts.formulas.values[0]![0] = "=3+3"; changed.dataLinks = [];
  const paths = compareCorpusModels(source, changed);
  expect(paths).toEqual(["/contexts/formulas/values/0/0", "/dataLinks/0", "/datasets/0/label", "/datasets/0/values/0"]);
  expect(JSON.stringify(paths)).not.toContain("PRIVATE_SENTINEL");
});
}

export function register05(){
test("Gantt сохраняет dates/id/order/row association и array order", () => {
  const source = gantt(), changed = structuredClone(source);
  changed.tasks[0]!.from = 5; changed.tasks[0]!.id = "other"; changed.tasks[0]!.order = 2; changed.tasks[0]!.resourceId = "row2";
  expect(compareCorpusModels(source, changed)).toEqual(["/tasks/0/from", "/tasks/0/id", "/tasks/0/order", "/tasks/0/resourceId"]);
  const reordered = gantt(); reordered.tasks.reverse(); expect(compareCorpusModels(source, reordered).length).toBeGreaterThan(0);
});
}

export function register06(){
test("Table сохраняет строки, формулы и размеры", () => {
  const source = table(), removed = table(); removed.data.values.pop();
  expect(compareCorpusModels(source, removed)).toEqual(["/data/values/1"]);
  const changed = table(); (changed.data.values[1]![0]!.value as { f: string }).f = "=9"; changed.data.rows.sizes[0] = 99;
  expect(compareCorpusModels(source, changed)).toEqual(["/data/rows/sizes/0", "/data/values/1/0/value/f"]);
});
}

export function register07(){
test("Invalid JSON и unsafe missing values отклоняются, JSON pointer экранирован", () => {
  for (const value of [undefined, NaN, new Date(), { chartType: "bar", bad: undefined }, { chartType: "bar", values: new Array(2) }]) expect(() => protectedCorpusModel(value)).toThrow("LEGACY_CORPUS_INVALID");
  expect(compareCorpusModels({ chartType: "bar", "a/b~c": 1 }, { chartType: "bar", "a/b~c": 2 })).toEqual(["/a~1b~0c"]);
});
}

export function register09(){
test('Corpus Gantt rounding opt-in не меняет strict default и исходные модели',()=>{
 const source=layoutGantt(),actual=structuredClone(source),before=structuredClone(source);actual.aspectRatio+=1e-7;actual.milestones[0]!.labelWidth+=1e-5;
 expect(compareCorpusModels(source,actual)).toEqual(['/aspectRatio','/milestones/0/labelWidth']);
 const result=qualifyCorpusLayoutRounding(source,actual);expect(compareCorpusModels(result.expected,actual)).toEqual([]);expect(result.qualifiedPaths.map(x=>x.path)).toEqual(['/aspectRatio','/milestones/0/labelWidth']);expect(source).toEqual(before);expect(actual.aspectRatio).not.toBe(source.aspectRatio);expect(result.qualifiedPaths.every(x=>x.absDelta>0&&x.absDelta<=x.maxAbsDelta)).toBe(true);expect(JSON.stringify(result.qualifiedPaths)).not.toContain('labelWidth:20');
});
}

export function register10(){
test('Corpus Gantt rounding включает точные границы и отвергает overflow',()=>{
 for(const [field,bound] of [['aspectRatio',5e-7],['labelWidth',5e-5]] as const){
  for(const multiplier of [1,-1,1.00001,-1.00001]){
   const source={chartType:'gantt',aspectRatio:0,milestones:[{labelWidth:0}]},actual=structuredClone(source);
   if(field==='aspectRatio')actual.aspectRatio=bound*multiplier;else actual.milestones[0]!.labelWidth=bound*multiplier;
   const result=qualifyCorpusLayoutRounding(source,actual);expect(result.qualifiedPaths.length).toBe(Math.abs(multiplier)===1?1:0);expect(compareCorpusModels(result.expected,actual).length).toBe(Math.abs(multiplier)===1?0:1);
  }
 }
});
}

export function register11(){
test('Corpus qualification не допускает nested paths, data, date, id, order или styles',()=>{
 const source=layoutGantt(),actual=structuredClone(source);actual.aspectRatio+=1e-7;actual.nested.aspectRatio+=1e-7;actual.nested.labelWidth+=1e-5;actual.tasks[0]!.from+=1e-7;actual.tasks[0]!.id='changed';actual.tasks[0]!.order=2;actual.milestones[0]!.date+=1e-5;actual.milestones[0]!.color='#ffffff';actual.milestones.reverse();
 const result=qualifyCorpusLayoutRounding(source,actual),paths=compareCorpusModels(result.expected,actual);
 expect(paths).toEqual(expect.arrayContaining(['/nested/aspectRatio','/nested/labelWidth','/tasks/0/from','/tasks/0/id','/tasks/0/order','/milestones/0/id','/milestones/0/color','/milestones/0/date']));expect(result.qualifiedPaths.map(x=>x.path)).toEqual(['/aspectRatio']);
});
}

export function register12(){
test('Corpus qualification остаётся строгой для остальных chart types и mixed type',()=>{
 for(const type of ['bar','line','table','gantt']){
  const source={chartType:type,aspectRatio:2,milestones:[{labelWidth:20}]},actual=structuredClone(source);actual.aspectRatio+=1e-7;actual.milestones[0]!.labelWidth+=1e-5;if(type==='gantt')actual.chartType='bar';
  const result=qualifyCorpusLayoutRounding(source,actual);expect(result.qualifiedPaths).toEqual([]);expect(compareCorpusModels(result.expected,actual).length).toBeGreaterThan(0);
 }
});
}

export function register13(){
test('Corpus qualification не создаёт missing fields, не приводит строки и не скрывает массивы',()=>{
 const source={chartType:'gantt',aspectRatio:2,milestones:[{labelWidth:20}]};
 for(const actual of [{chartType:'gantt',milestones:[{labelWidth:20}]},{...source,aspectRatio:'2'},{...source,milestones:[]},{...source,milestones:[{}]},{...source,milestones:[{labelWidth:'20'}]}]){
  const result=qualifyCorpusLayoutRounding(source,actual);expect(result.qualifiedPaths).toEqual([]);expect(compareCorpusModels(result.expected,actual).length).toBeGreaterThan(0);
 }
 for(const value of [NaN,Infinity,-Infinity])expect(()=>qualifyCorpusLayoutRounding(source,{...source,aspectRatio:value})).toThrow('MODEL_JSON');
});
}

export function register14(){
test('Corpus qualification audit возвращает только paths и delta, без исходных чисел или подписей',()=>{
 const source={chartType:'gantt',aspectRatio:2,milestones:[{labelWidth:20,label:'PRIVATE_SENTINEL'}]},actual=structuredClone(source);actual.milestones[0]!.labelWidth+=1e-5;
 const result=qualifyCorpusLayoutRounding(source,actual);expect(Object.keys(result.qualifiedPaths[0]!).sort()).toEqual(['absDelta','maxAbsDelta','path']);expect(JSON.stringify(result.qualifiedPaths)).not.toContain('PRIVATE_SENTINEL');expect(qualifyCorpusLayoutRounding(source,source).qualifiedPaths).toEqual([]);
});
}
