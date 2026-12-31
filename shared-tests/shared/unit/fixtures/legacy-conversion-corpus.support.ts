import { CORPUS_TYPE_COUNTS } from "../../../../src/fixtures/legacy-conversion-corpus.js";
import type { SliderShape } from "../../../../src/ooxml/slider-shape.js";


export function inventory(): SliderShape[] {
  return Object.entries(CORPUS_TYPE_COUNTS).flatMap(([chartType, count]) => Array.from({ length: count }, () => chartType)).map((chartType, index) => ({ slideNumber: index + 1, storage: "legacy-shape", shapeName: `SLIDERAIWATERFALLCHART!${index}`, chartType, schemaVersion: 14, editorVersion: "10", model: { chartType, id: String(index) } }));
}
export const chart = () => ({ chartType: "bar", id: "chart1", version: 14, editorVersion: "10", dataLabels: ["A", "B"], datasets: [{ label: "Series", values: [1, 2] }], contexts: { formulas: { values: [["=1+1", null]] } }, dataLinks: [{ path: "test.xlsx", range: "A1:B2" }], aspectRatio: 2 });
export const gantt = () => ({ chartType: "gantt", rows: [{ id: "row1", label: "Row" }], tasks: [{ id: "task1", resourceId: "row1", from: 1, to: 2, order: 0 }, { id: "task2", resourceId: "row1", from: 3, to: 4, order: 1 }], milestones: [{ id: "m1", date: 3 }], timeRanges: [], dateRange: { from: 1, to: 4 }, dependencies: [{ from: "task1", to: "task2" }] });
export const table = () => ({ chartType: "table", data: { values: [[{ value: { v: "Header", ct: { t: "s" } } }], [{ value: { v: 2, f: "=1+1", ct: { t: "n" } } }]], rows: { sizes: [20, 30] }, columns: { sizes: [100] } }, dataLinks: [] });


export function layoutGantt(){return{...gantt(),aspectRatio:2,milestones:[{id:'m1',date:3,labelWidth:20,color:'#123456'},{id:'m2',date:4,labelWidth:25,color:'#789abc'}],nested:{aspectRatio:2,labelWidth:20}};}