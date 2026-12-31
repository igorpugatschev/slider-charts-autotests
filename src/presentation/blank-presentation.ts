import { mkdir } from "node:fs/promises";
import path from "node:path";

interface PresentationGenerator {
  layout: string;
  author: string;
  subject: string;
  title: string;
  company: string;
  lang: string;
  addSlide(): unknown;
  writeFile(options: { fileName: string }): Promise<unknown>;
}

type PptxGenJSConstructor = new () => PresentationGenerator;

export async function createBlankPresentation(
  outputPath: string
): Promise<void> {
  await mkdir(path.dirname(outputPath), { recursive: true });
  const PptxGenJS = (await import("pptxgenjs"))
    .default as unknown as PptxGenJSConstructor;
  const presentation = new PptxGenJS();
  presentation.layout = "LAYOUT_WIDE";
  presentation.author = "Slider Diagram charts-autotests";
  presentation.subject = "Регрессионный набор Slider Diagram";
  presentation.title = path.basename(outputPath);
  presentation.company = "Slider Diagram";
  presentation.lang = "ru-RU";
  presentation.addSlide();
  await presentation.writeFile({ fileName: outputPath });
}
