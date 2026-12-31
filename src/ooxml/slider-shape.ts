export const SLIDER_SHAPE_PREFIX = "SLIDERAIWATERFALLCHART!";

export interface SliderShape {
  slideNumber: number;
  storage: "ole" | "legacy-shape";
  shapeName: string;
  chartType: string;
  schemaVersion: number;
  editorVersion: string;
  model: Record<string, unknown>;
}
