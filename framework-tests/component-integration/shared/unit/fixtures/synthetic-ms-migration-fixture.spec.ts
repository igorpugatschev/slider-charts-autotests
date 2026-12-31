import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { strFromU8, unzipSync } from "fflate";
import { createSyntheticMSMigrationFixture, savedVmlGeometryMatches } from "../../../../../src/fixtures/synthetic-ms-migration-fixture.js";

for (const item of [
  { type: "line" as const, extension: "xlsx", scale: 1, width: 127, height: 63.5, pixels: [480, 240] },
  { type: "table" as const, extension: "pptx", scale: 1, width: 95.25, height: 80 * 25.4 / 96, pixels: [360, 80] },
  { type: "table" as const, extension: "pptx", scale: 2, width: 190.5, height: 160 * 25.4 / 96, pixels: [360, 80] }
]) {
  test(`Синтетическая MS metadata: ${item.type}/${item.extension}/scale=${item.scale}`, async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "qa-migration-"));
    const prior = process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE;
    delete process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE;
    try {
      const fixture = await createSyntheticMSMigrationFixture(path.join(directory, `fixture.${item.extension}`), item.type, item.scale);
      expect(fixture.attestation).toBe("SYNTHETIC_COMMON_JSON_NOT_MS_ORIGINAL");
      expect([fixture.widthMm, fixture.heightMm, fixture.xMm, fixture.yMm]).toEqual([item.width, item.height, 10, 15]);
      const zip = unzipSync(await readFile(fixture.file));
      const part = item.extension === "xlsx" ? "xl/drawings/drawing1.xml" : "ppt/slides/slide1.xml";
      const xml = strFromU8(zip[part]!);
      expect(xml).toContain(item.extension === "xlsx" ? "<xdr:nvSpPr>" : "<p:nvSpPr>");
      expect(xml).toContain('name="SLIDERAIWATERFALLCHART!QA_SYNTHETIC"');
      expect(xml).toContain(`cx="${Math.round(item.width * 36000)}" cy="${Math.round(item.height * 36000)}"`);
      expect(xml).toContain('x="360000" y="540000"');
      const encoded = xml.match(/ title="([^"]+)"/)?.[1];
      expect(encoded).toBeTruthy();
      const model = JSON.parse(encoded!.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      expect(model.chartType).toBe(item.type);
      expect(model.dataLinks).toEqual([]);
      expect(model.dependencies).toEqual([]);
      if (item.type === "table") {
        expect(model.data.values.map((row: Array<{value:{v:string}}>) => row.map(cell => cell.value.v))).toEqual([["A", "B", "C"], ["11", "22", "33"]]);
        expect(model.data.columns.sizes).toEqual([120,120,120]);
        expect(model.data.rows.sizes).toEqual([40,40]);
        for(const row of model.data.values)for(const cell of row)expect(cell.customFormat.border).toEqual({all:null,top:null,right:null,bottom:null,left:null});
      } else {
        expect(model.dataLabels).toEqual(["A","B","C"]);
        expect(model.datasets[0].values).toEqual([11,22,33]);
        expect(model.datasets[0].colors).toEqual(Array.from({length:3},()=>({type:"solid",colors:[{value:"#225588"},{value:"#225588"}]})));
      }
      // Проверяем все внутренние relationship targets, а не только созданное изображение.
      for (const [name, bytes] of Object.entries(zip)) {
        if (!name.endsWith(".rels")) continue;
        const base = name === "_rels/.rels" ? "" : path.posix.dirname(name).replace(/\/_rels$/, "");
        for (const relation of strFromU8(bytes).matchAll(/<Relationship\b[^>]*\/>/g)) {
          if (relation[0].includes('TargetMode="External"')) continue;
          const target = relation[0].match(/Target="([^"]+)"/)?.[1];
          expect(target, name).toBeTruthy();
          const resolved = target!.startsWith("/") ? target!.slice(1) : path.posix.normalize(path.posix.join(base, target!));
          expect(zip[resolved], `${name} -> ${resolved}`).toBeDefined();
        }
      }
      expect(strFromU8(zip["[Content_Types].xml"]!)).toContain('ContentType="image/png"');
      const png = Buffer.from(zip[item.extension === "xlsx" ? "xl/media/qa-ms-preview.png" : "ppt/media/qa-ms-preview.png"]!);
      expect([...png.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);
      expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual(item.pixels);
      const compressed: Buffer[] = [];
      for (let offset=8; offset<png.length;) {
        const size=png.readUInt32BE(offset), body=png.subarray(offset+4,offset+8+size);
        // Independent CRC validation verifies transport integrity of every PNG chunk.
        let crc=0xffffffff;
        for(const byte of body){crc ^= byte;for(let bit=0;bit<8;bit++)crc=(crc & 1) ? ((crc >>> 1)^0xedb88320) : (crc >>> 1);}
        expect(png.readUInt32BE(offset+8+size)).toBe((crc ^ 0xffffffff)>>>0);
        if(body.subarray(0,4).toString()==="IDAT")compressed.push(body.subarray(4));
        offset += size+12;
      }
      const raw=inflateSync(Buffer.concat(compressed)), [width,height]=item.pixels as [number,number];
      expect(raw.length).toBe((width*4+1)*height);
      expect([...raw.subarray(1,5)]).toEqual([0,0,0,255]);
      const pixel=(width*4+1)+1+4;
      expect([...raw.subarray(pixel,pixel+4)]).toEqual([182,56,84,255]);
    } finally {
      if(prior===undefined)delete process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE;else process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE=prior;
      await rm(directory,{recursive:true,force:true});
    }
  });
}

test("Явный отсутствующий prototype отклоняется, без скрытого fallback", async () => {
  const directory=await mkdtemp(path.join(os.tmpdir(),"qa-migration-negative-"));
  const prior=process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE;
  process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE=path.join(directory,"missing.pptx");
  try { await expect(createSyntheticMSMigrationFixture(path.join(directory,"test.pptx"),"table")).rejects.toThrow(); }
  finally { if(prior===undefined)delete process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE;else process.env.SLIDER_TABLE_MIGRATION_PROTOTYPE=prior;await rm(directory,{recursive:true,force:true}); }
});

test('Saved XLSX VML: identity binding, pt geometry и округление position',()=>{
 const expected={xMm:10,yMm:15,widthMm:127,heightMm:63.5},sheet='<sheetFormatPr defaultRowHeight="14.25"/><oleObject shapeId="2048"><from><xdr:col>0</xdr:col><xdr:colOff>359999</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>178049</xdr:rowOff></from></oleObject><oleObject shapeId="2048"/>',vml='<v:shape id="_x0000_s2048" style="position:absolute;left:28pt;top:42pt;width:360pt;height:180pt;">';
 expect(savedVmlGeometryMatches(sheet,vml,expected)).toBe(true);
 expect(savedVmlGeometryMatches(sheet,vml.replace('s2048','s2049'),expected)).toBe(false);
 expect(savedVmlGeometryMatches('',vml,expected)).toBe(false);
 expect(savedVmlGeometryMatches(sheet.replace(/<from>[\s\S]*?<\/from>/,''),vml,expected)).toBe(false);
 expect(()=>savedVmlGeometryMatches(sheet.replace('<xdr:col>0</xdr:col>','<xdr:col>1</xdr:col>'),vml,expected)).toThrow('TESTABILITY_GAP');
 expect(()=>savedVmlGeometryMatches(sheet+'<row ht="20"/>',vml,expected)).toThrow('TESTABILITY_GAP');
 expect(savedVmlGeometryMatches(sheet.replace('359999','0'),vml,expected)).toBe(false);
 expect(savedVmlGeometryMatches(sheet,vml.replace('width:360pt','width:361pt'),expected)).toBe(false);
 expect(savedVmlGeometryMatches(sheet,vml.replace('height:180pt','height:181pt'),expected)).toBe(false);
});
