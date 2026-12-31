/**
 * Уменьшенный корпус legacy-диаграмм для сред с ограниченной памятью.
 *
 * Канонический корпус `CORPUS_SHA256` содержит 53 legacy-диаграммы; на Mac с 8 ГБ RAM
 * штатная конвертация обрывается `RangeError: createImageData ... Out of memory`.
 * Чтобы отделить ограничение среды от продуктового дефекта, из канонического корпуса
 * строится производный файл меньшего размера САМИМ продуктом (R7 SDK DeleteSlide +
 * штатный Save), а ожидания теста выводятся из производного файла.
 *
 * Канонический корпус не изменяется: он копируется, а исходный SHA сверяется после прогона.
 *
 * Использование:
 *   npx tsx scripts/macos/build-corpus-subset.ts --source <pptx> --keep 15 --output <pptx> --manifest <json>
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { MacR7Application, macR7Executable } from "../../src/r7/macos/r7-application.js";
import { loadR7Options } from "../../src/config/r7-options.js";
import { withMacWorkspace } from "../../src/macos/scenario-workspace.js";

const HOST = `const outer=document.querySelector('iframe[name="frameEditor"]'),doc=outer?.contentDocument,win=outer?.contentWindow,api=win?.Asc?.editor??win?.editor,logic=api?.WordControl?.m_oLogicDocument;`;

interface Options {
  source: string;
  keep: number;
  output: string;
  manifest: string;
}

function parseArgs(argv: string[]): Options {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (!argument.startsWith("--")) throw new Error(`НЕИЗВЕСТНЫЙ_АРГУМЕНТ:${argument}`);
    const key = argument.slice(2);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`АРГУМЕНТ_БЕЗ_ЗНАЧЕНИЯ:${key}`);
    values.set(key, value);
    index += 1;
  }
  for (const required of ["source", "keep", "output", "manifest"]) {
    if (!values.has(required)) throw new Error(`НЕТ_ОБЯЗАТЕЛЬНОГО_АРГУМЕНТА:${required}`);
  }
  const keep = Number(values.get("keep"));
  if (!Number.isInteger(keep) || keep < 1) throw new Error("KEEP_ДОЛЖЕН_БЫТЬ_ПОЛОЖИТЕЛЬНЫМ_ЦЕЛЫМ");
  return {
    source: path.resolve(values.get("source")!),
    keep,
    output: path.resolve(values.get("output")!),
    manifest: path.resolve(values.get("manifest")!),
  };
}

async function sha256(file: string): Promise<string> {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  await mkdir(path.dirname(options.output), { recursive: true });
  await mkdir(path.dirname(options.manifest), { recursive: true });
  const sourceHashBefore = await sha256(options.source);

  await withMacWorkspace(path.dirname(options.output), {
    scenarioId: "CORPUS-SUBSET-BUILD",
    retry: 0,
    repeatEachIndex: 0,
    project: "corpus-subset-build",
  }, async (workspace) => {
    const working = path.join(workspace.artifactRoot, path.basename(options.output));
    await copyFile(options.source, working);
    const appOptions = {
      ...loadR7Options(),
      executablePath: macR7Executable,
      artifactRoot: workspace.artifactRoot,
      startupTimeoutMs: 90_000,
    };
    const session = await new MacR7Application(appOptions).openPresentation(working);
    try {
      const count = async (): Promise<number> => session.cdp.evaluate<number>(`(()=>{${HOST}return logic?.Slides?.length??0;})()`);
      const before = await count();
      if (before <= options.keep) throw new Error(`CORPUS_ALREADY_SMALLER:${before}`);
      const deleted: number[] = [];
      while (await count() > options.keep) {
        const current = await count();
        const index = current - 1;
        await session.cdp.evaluate(`(()=>{${HOST}if(typeof api?.DeleteSlide!=='function')throw new Error('TESTABILITY_GAP: DeleteSlide');const r=api.DeleteSlide(${index});return r===undefined?null:JSON.stringify(r);})()`);
        const after = await count();
        if (after >= current) throw new Error(`SLIDE_DELETE_NO_EFFECT:${current}->${after}`);
        deleted.push(index);
      }
      await session.savePresentationThroughMenu();
      await session.close({ save: false });
      const subsetHash = await sha256(working);
      const manifest = {
        schemaVersion: 1,
        kind: "legacy-conversion-corpus-subset",
        createdAt: new Date().toISOString(),
        source: options.source,
        sourceSha256: sourceHashBefore,
        sourceSlideCount: before,
        keepSlideCount: options.keep,
        removedSlideIndices: deleted,
        subsetFile: path.basename(options.output),
        subsetSha256: subsetHash,
        builder: "R7 SDK DeleteSlide + штатный Save",
        deviation: "Канонический корпус 53 диаграмм недоступен на Mac с 8 ГБ RAM: конвертация обрывается Out of memory. Производный корпус используется только для проверки поведения конвертации/Save; полный прогон 53 остаётся BLOCKED_ENV.",
      };
      await writeFile(options.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
      await copyFile(working, options.output);
      console.log(JSON.stringify({ ...manifest, output: options.output, manifest: options.manifest }, null, 2));
    } finally {
      await session.close({ save: false });
    }
  });

  const sourceHashAfter = await sha256(options.source);
  if (sourceHashAfter !== sourceHashBefore) throw new Error("CORPUS_SOURCE_CHANGED");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
