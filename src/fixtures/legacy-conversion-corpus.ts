import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { inspectSliderShapes } from "../ooxml/pptx-inspector.js";
import type { SliderShape } from "../ooxml/slider-shape.js";

export const CORPUS_SHA256 = "dab05c62f560ce36ddd580c3198c664bd326a440127d42948b3314ec2f47868f";
export const CORPUS_TYPE_COUNTS: Readonly<Record<string, number>> = Object.freeze({ bar: 13, "100percent": 5, waterfall: 1, waterfallDesc: 1, groupedBar: 3, mekko: 1, mekkoNonPercent: 1, compositeBar: 3, compositeGroupedBar: 1, butterflyBar: 1, line: 8, areaUnstacked: 1, area: 1, "100percentArea": 1, bubble: 1, scatter: 1, pie: 1, doughnut: 1, radar: 1, gantt: 4, table: 3 });
function invalid(code: string): never { throw new Error(`LEGACY_CORPUS_INVALID:${code}`); }
export type CorpusJson = null | boolean | number | string | CorpusJson[] | { [key: string]: CorpusJson };
function cloneJson(value: unknown, seen = new Set<object>()): CorpusJson {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (!value || typeof value !== "object" || seen.has(value)) invalid("MODEL_JSON");
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) invalid("MODEL_JSON");
  seen.add(value);
  let result: CorpusJson;
  if (Array.isArray(value)) {
    if (Object.keys(value).length !== value.length) invalid("MODEL_JSON");
    result = value.map(item => cloneJson(item, seen));
  } else {
    result = Object.fromEntries(Object.keys(value).sort().map(key => [key, cloneJson((value as Record<string, unknown>)[key], seen)]));
  }
  seen.delete(value); return result;
}
/** Исключены только top-level версии формата/редактора; id, геометрия и все данные сохраняются. */
export function protectedCorpusModel(model: unknown): Record<string, CorpusJson> {
  const result = cloneJson(model);
  if (!result || Array.isArray(result) || typeof result !== "object" || typeof result.chartType !== "string") invalid("MODEL_TYPE");
  delete result.version; delete result.editorVersion;
  return result;
}
/** Диагностика strict preservation; возвращает только JSON Pointer paths, без значений. */
export function compareCorpusModels(source: unknown, converted: unknown): string[] {
  const paths: string[] = [];
  const escape = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");
  function compare(left: CorpusJson, right: CorpusJson, pointer: string): void {
    if (Object.is(left, right)) return;
    if (Array.isArray(left) && Array.isArray(right)) {
      const length = Math.max(left.length, right.length);
      for (let index = 0; index < length; index++) {
        const child = `${pointer}/${index}`;
        if (index >= left.length || index >= right.length) paths.push(child);
        else compare(left[index]!, right[index]!, child);
      }
    } else if (left && right && typeof left === "object" && typeof right === "object" && !Array.isArray(left) && !Array.isArray(right)) {
      for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
        const child = `${pointer}/${escape(key)}`;
        if (!Object.hasOwn(left, key) || !Object.hasOwn(right, key)) paths.push(child);
        else compare(left[key]!, right[key]!, child);
      }
    } else paths.push(pointer || "/");
  }
  compare(protectedCorpusModel(source), protectedCorpusModel(converted), "");
  return paths;
}
export type CorpusLayoutQualification={path:string;absDelta:number;maxAbsDelta:number};
/**
 * Только явный opt-in Gantt layout. Пределы взяты из ранее проверенного MacCase.saveRestart
 * (tests/r7-macos/mac-test-support.ts): aspectRatio5e-7, labelWidth5e-5, не из текущих отклонений.
 * Здесь paths уже, чем в MacCase: только top-level aspectRatio и milestones[n].labelWidth.
 * compareCorpusModels по умолчанию остаётся строгим; IDs, порядок, даты, styles не нормализуются.
 */
export function qualifyCorpusLayoutRounding(source:unknown,actual:unknown):{expected:Record<string,CorpusJson>;qualifiedPaths:CorpusLayoutQualification[]}{
  const expected=protectedCorpusModel(source),observed=protectedCorpusModel(actual);
  const qualifiedPaths:CorpusLayoutQualification[]=[];
  if(expected.chartType!=="gantt"||observed.chartType!=="gantt")return{expected,qualifiedPaths};
  const field=(left:Record<string,CorpusJson>,right:Record<string,CorpusJson>,key:string,pointer:string,maxAbsDelta:number)=>{
    const before=left[key],after=right[key];
    if(typeof before!=="number"||typeof after!=="number"||!Number.isFinite(before)||!Number.isFinite(after))return;
    const absDelta=Math.abs(before-after);
    if(absDelta>0&&absDelta<=maxAbsDelta){left[key]=after;qualifiedPaths.push({path:pointer,absDelta,maxAbsDelta});}
  };
  field(expected,observed,"aspectRatio","/aspectRatio",5e-7);
  const record=(value:CorpusJson|undefined):value is Record<string,CorpusJson>=>value!==null&&typeof value==="object"&&!Array.isArray(value);
  if(Array.isArray(expected.milestones)&&Array.isArray(observed.milestones)&&expected.milestones.length===observed.milestones.length){
    for(let index=0;index<expected.milestones.length;index++){
      const left=expected.milestones[index],right=observed.milestones[index];
      if(record(left)&&record(right))field(left,right,"labelWidth",`/milestones/${index}/labelWidth`,5e-5);
    }
  }
  return{expected,qualifiedPaths};
}
/** Независимый inventory: один исходный объект на каждом из53 слайдов,21тип. */
export function validateLegacyCorpusShapes(shapes: readonly SliderShape[]): SliderShape[] {
  if (shapes.length !== 53 || shapes.some(shape => shape.storage !== "legacy-shape")) invalid("SHAPE_COUNT_STORAGE");
  const sorted = [...shapes].sort((left, right) => left.slideNumber - right.slideNumber);
  const counts: Record<string, number> = {};
  for (const [index, shape] of sorted.entries()) {
    if (shape.slideNumber !== index + 1) invalid("SLIDE_IDENTITY");
    if (!shape.shapeName || shape.chartType !== shape.model.chartType) invalid("MODEL_IDENTITY");
    protectedCorpusModel(shape.model);
    counts[shape.chartType] = (counts[shape.chartType] ?? 0) + 1;
  }
  if (JSON.stringify(Object.entries(counts).sort()) !== JSON.stringify(Object.entries(CORPUS_TYPE_COUNTS).sort())) invalid("TYPE_INVENTORY");
  return sorted;
}
export async function readLegacyCorpus(filename: string): Promise<SliderShape[]> {
  const digest = async () => createHash("sha256").update(await readFile(filename)).digest("hex");
  if (await digest() !== CORPUS_SHA256) invalid("SOURCE_SHA256");
  const shapes = validateLegacyCorpusShapes(await inspectSliderShapes(filename));
  if (await digest() !== CORPUS_SHA256) invalid("SOURCE_CHANGED");
  return shapes;
}
