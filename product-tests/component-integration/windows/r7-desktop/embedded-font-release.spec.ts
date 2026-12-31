import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { strFromU8, strToU8 } from "fflate";
import { expect, test } from "@playwright/test";
import { loadR7Options } from "../../../../src/config/r7-options.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

for (const variant of ["none", "complete", "duplicate", "broken"] as const) {
test(` 28812: внедрённый шрифт — ${variant}`, async () => {
  test.setTimeout(180_000);
  const options=loadR7Options(); test.skip(!options.enabled,"desktop Р‑7 выключен");
  await mkdir(options.artifactRoot,{recursive:true});
  const file=path.join(options.artifactRoot,`embedded-font-${variant}-${Date.now()}.pptx`);
  await createBlankPresentation(file);
  const evidence: Record<string,unknown>={taskId:28812,variant,expectedFamily:"FontAwesome"};
  if (variant !== "none") {
    const bytes=await readFile(path.resolve("data/common/fonts/fontawesome-complete.eot"));
    expect(bytes.readUInt32LE(0)).toBe(bytes.length);
    expect(bytes.readUInt32LE(12)&1).toBe(0);
    expect(bytes.readUInt16LE(34)).toBe(0x504c);
    const ttf=bytes.subarray(bytes.length-bytes.readUInt32LE(4));
    expect(ttf.subarray(0,4).toString("hex")).toBe("00010000");
    evidence.font={size:bytes.length,ttfSize:ttf.length,flags:bytes.readUInt32LE(12)};
    const archive=(await unzipArchive(await readFile(file)));
    const declaration='<p:embeddedFont><p:font typeface="FontAwesome"/><p:regular r:id="rIdEmbeddedQA"/></p:embeddedFont>';
    let presentation=strFromU8(archive["ppt/presentation.xml"]!);
    presentation=presentation.replace(/\s(?:embedTrueTypeFonts|saveSubsetFonts)="[^"]*"/g,'');
    presentation=presentation.replace('<p:presentation ','<p:presentation embedTrueTypeFonts="1" saveSubsetFonts="0" ');
    const list='<p:embeddedFontLst>'+declaration+(variant === "duplicate"?declaration:'')+'</p:embeddedFontLst>';
    presentation=presentation.replace('<p:defaultTextStyle>',list+'<p:defaultTextStyle>');
    expect(presentation).toContain('p:embeddedFontLst');
    expect(presentation.match(/saveSubsetFonts=/g)).toHaveLength(1);
    expect(presentation.match(/embedTrueTypeFonts=/g)).toHaveLength(1);
    archive["ppt/presentation.xml"]=strToU8(presentation);
    const rel='ppt/_rels/presentation.xml.rels';
    archive[rel]=strToU8(strFromU8(archive[rel]!).replace('</Relationships>',
      '<Relationship Id="rIdEmbeddedQA" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/font1.fntdata"/></Relationships>'));
    archive["ppt/fonts/font1.fntdata"]=variant === "broken"?bytes.subarray(0,12):bytes;
    const types='[Content_Types].xml';
    archive[types]=strToU8(strFromU8(archive[types]!).replace('</Types>',
      '<Default Extension="fntdata" ContentType="application/x-fontdata"/></Types>'));
    await writeFile(file,(await zipArchive(archive)));
  }
  let session: R7Session|undefined;
  try {
    session=await new R7Application(options).openPresentation(file);
    const driver=new SliderDiagramDriver(session.cdp);
    await driver.openSliderTab(); await driver.openCreateChart();
    await driver.selectChartType("bar"); await driver.createChart();
    const fonts=await session.cdp.evaluate<string[]>(`(() => {
      const frame=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
      const service=frame.contentWindow.SliderChartEditor.registry.getService('fontService');
      if (!service) throw new Error('TESTABILITY_GAP: fontService отсутствует');
      return service.getAllFonts();
    })()`);
    evidence.fonts=fonts;
    if (variant === "none") {
      expect(fonts,"FIXTURE_INVALID: FontAwesome уже системный шрифт").not.toContain("FontAwesome");
    }
    if (variant === "complete" || variant === "duplicate") {
      // Независимая валидность шрифта: load без document.fonts.add.
      // Семейство не регистрируется в тестируемом редакторе или Windows.
      const eot=await readFile(path.resolve("data/common/fonts/fontawesome-complete.eot"));
      const raw=eot.subarray(eot.length-eot.readUInt32LE(4)).toString("base64");
      evidence.validFont=await session.cdp.evaluate<boolean>(`(async () => {
        const bytes=Uint8Array.from(atob(${JSON.stringify(raw)}),c=>c.charCodeAt(0));
        const face=new FontFace('QAValidationOnly',bytes.buffer);
        await face.load();
        return face.status === 'loaded';
      })()`);
      expect(evidence.validFont).toBe(true);
    }
    expect(fonts.length,"прежние шрифты доступны").toBeGreaterThan(0);
    expect(new Set(fonts).size,"семейства без дублей").toBe(fonts.length);
    if (variant === "complete" || variant === "duplicate") {
      expect(fonts,"28812: действительный внедрённый FontAwesome доступен редактору Р‑7").toContain("FontAwesome");
    }
    evidence.passed=true;
  } finally {
    evidence.errors=test.info().errors.map(e=>e.message);
    await writeFile(file.replace(/\.pptx$/,".json"),JSON.stringify(evidence,null,2));
    await session?.close({save:false});
  }
});
}
