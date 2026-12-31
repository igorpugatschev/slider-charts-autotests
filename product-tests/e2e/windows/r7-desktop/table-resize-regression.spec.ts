import { unzipArchive, zipArchive } from "../../../../src/ooxml/async-archive.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { strFromU8, strToU8 } from "fflate";

import { loadR7Options } from "../../../../src/config/r7-options.js";
import type { CdpClient } from "../../../../src/r7/cdp/cdp-client.js";
import { inspectSliderShapes } from "../../../../src/ooxml/pptx-inspector.js";
import { createBlankPresentation } from "../../../../src/presentation/blank-presentation.js";
import { SliderDiagramDriver } from "../../../../src/r7/slider/slider-diagram-driver.js";
import { R7Application, type R7Session } from "../../../../src/r7/windows/r7-application.js";

type Point = { x: number; y: number };
type TableGeometry = {
  width: number;
  height: number;
  columns: number[];
  rows: number[];
  fontSize: number;
  firstCell: Point;
  rightHandle: Point | null;
};

test("Таблица: сжатие сохраняет видимые столбцы и восстанавливается после перезапуска Р‑7", async ({ browserName }, testInfo) => {
  void browserName;
  test.setTimeout(240_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(options.artifactRoot, `table-resize-${Date.now()}.pptx`);
  await createBlankPresentation(presentationPath);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    let slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    const clicked = await session.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector('iframe[name="frameEditor"]')?.contentDocument;
      const button = doc?.querySelector('#btn-create-table button');
      if (!button || typeof button.click !== 'function') return false;
      button.click();
      return true;
    })()`);
    expect(clicked).toBe(true);
    await expect.poll(() => readGeometry(session!)).not.toBeNull();
    const initial = (await readGeometry(session))!;
    expect(initial.width).toBeGreaterThan(0);
    expect(initial.columns.length).toBeGreaterThan(0);
    expect(initial.rows.length).toBeGreaterThan(0);

    await session.cdp.dispatchMouseClick(initial.firstCell.x, initial.firstCell.y);
    if (!(await readGeometry(session))?.rightHandle) {
      await session.cdp.dispatchMouseClick(initial.firstCell.x, initial.firstCell.y);
    }
    const selected = (await readGeometry(session))!;
    expect(selected.rightHandle).not.toBeNull();
    const handle = selected.rightHandle!;
    await session.cdp.dispatchMouseMove(handle.x, handle.y);
    await session.cdp.dispatchMouseDown(handle.x, handle.y);
    for (let step = 1; step <= 5; step++) {
      await session.cdp.dispatchMouseMove(handle.x - 50 * step, handle.y);
    }
    await session.cdp.dispatchMouseUp(handle.x - 250, handle.y);
    const resized = (await readGeometry(session))!;
    expect(resized.columns[0]!).toBeLessThan(initial.columns[0]! - 10);
    expect(resized.width).toBeGreaterThan(0);
    expect(resized.columns.every(value => value >= 19)).toBe(true);
    expect(resized.rows.every(value => value > 0)).toBe(true);
    resized.rows.forEach((value, index) =>
      expect(value).toBeCloseTo(initial.rows[index]!, 0));

    await session.cdp.dispatchMouseClick(resized.firstCell.x, resized.firstCell.y);
    const limitHandle = (await readGeometry(session))?.rightHandle;
    expect(limitHandle).not.toBeNull();
    await session.cdp.dispatchMouseMove(limitHandle!.x, limitHandle!.y);
    await session.cdp.dispatchMouseDown(limitHandle!.x, limitHandle!.y);
    const targetX = Math.max(25, limitHandle!.x - 300);
    for (let step = 1; step <= 5; step++) {
      await session.cdp.dispatchMouseMove(limitHandle!.x + (targetX - limitHandle!.x) * step / 5, limitHandle!.y);
    }
    await session.cdp.dispatchMouseUp(targetX, limitHandle!.y);
    const compressed = (await readGeometry(session))!;
    await testInfo.attach("Сжатие до предела", {
      body: Buffer.from(JSON.stringify({ resized, limitHandle, targetX, compressed }, null, 2)),
      contentType: "application/json"
    });
    expect(compressed.columns[0]!).toBeLessThan(resized.columns[0]! - 20);
    expect(compressed.columns.every(value => value >= 19)).toBe(true);
    expect(compressed.width).toBeGreaterThan(0);

    await slider.saveChart();
    const slideImage = await (session.cdp as CdpClient).call<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await testInfo.attach("Таблица на слайде", {
      body: Buffer.from(slideImage.data, "base64"), contentType: "image/png"
    });
    const slideLayout = await session.cdp.evaluate<{
      shape: { x: number; y: number; width: number; height: number } | null;
      slide: { width: number; height: number };
      zoom: number | null;
      canvases: { id: string; rect: { x: number; y: number; width: number; height: number } }[];
    }>(`(() => {
      const frame = document.querySelector('iframe[name="frameEditor"]');
      const doc = frame?.contentDocument;
      const api = frame?.contentWindow?.Asc?.editor ?? frame?.contentWindow?.editor;
      const logic = api?.WordControl?.m_oLogicDocument;
      const slide = logic?.Slides?.[logic?.CurPage ?? 0];
      const ole = [...(slide?.cSld?.spTree ?? [])].reverse().find(item => item?.isOleObject?.());
      const xfrm = ole?.spPr?.xfrm;
      return {
        shape:xfrm && {x:xfrm.offX,y:xfrm.offY,width:xfrm.extX,height:xfrm.extY},
        slide:{width:logic?.GetWidthMM?.(),height:logic?.GetHeightMM?.()},
        zoom:api?.WordControl?.m_nZoomValue ?? null,
        frame:frame?.getBoundingClientRect().toJSON(),
        canvases:[...(doc?.querySelectorAll('canvas') ?? [])].map(canvas => ({
          id:canvas.id,role:canvas.className,width:canvas.width,height:canvas.height,
          rect:canvas.getBoundingClientRect().toJSON()
        })).filter(canvas => canvas.rect.width > 300 && canvas.rect.height > 200).slice(0,12)
      };
    })()`);
    await testInfo.attach("Границы Таблицы и слайда", {
      body: Buffer.from(JSON.stringify(slideLayout, null, 2)), contentType: "application/json"
    });
    const viewer = slideLayout.canvases.find(canvas => canvas.id === "id_viewer");
    expect(viewer).toBeDefined();
    expect(slideLayout.shape).not.toBeNull();
    expect(slideLayout.zoom).toBeGreaterThan(0);
    const scale = 96 / 25.4 * slideLayout.zoom! / 100;
    const slideLeft = viewer!.rect.x + (viewer!.rect.width - slideLayout.slide.width * scale) / 2;
    const slideTop = viewer!.rect.y + (viewer!.rect.height - slideLayout.slide.height * scale) / 2;
    const shapeLeft = slideLeft + slideLayout.shape!.x * scale;
    const handleX = shapeLeft + slideLayout.shape!.width * scale;
    const handleY = slideTop + (slideLayout.shape!.y + slideLayout.shape!.height / 2) * scale;
    const objectTargetX = Math.max(shapeLeft + 25, handleX - 120);
    await session.cdp.dispatchMouseMove(handleX, handleY);
    await session.cdp.dispatchMouseDown(handleX, handleY);
    for (let step = 1; step <= 5; step++) {
      await session.cdp.dispatchMouseMove(handleX + (objectTargetX - handleX) * step / 5, handleY);
    }
    await session.cdp.dispatchMouseUp(objectTargetX, handleY);
    const readObjectWidth = () => session!.cdp.evaluate<number | null>(`(() => {
      const frame = document.querySelector('iframe[name="frameEditor"]');
      const api = frame?.contentWindow?.Asc?.editor ?? frame?.contentWindow?.editor;
      const logic = api?.WordControl?.m_oLogicDocument;
      const slide = logic?.Slides?.[logic?.CurPage ?? 0];
      return [...(slide?.cSld?.spTree ?? [])].reverse()
        .find(item => item?.isOleObject?.())?.spPr?.xfrm?.extX ?? null;
    })()`);
    await expect.poll(readObjectWidth).toBeLessThan(slideLayout.shape!.width - 5);
    const objectWidth = await readObjectWidth();
    expect(objectWidth).toBeGreaterThan(0);
    await testInfo.attach("Сужение всей Таблицы мышью", {
      body: Buffer.from(JSON.stringify({ before: slideLayout.shape!.width, after: objectWidth,
        handleX, handleY, targetX: objectTargetX }, null, 2)), contentType: "application/json"
    });
    await new Promise(resolve => setTimeout(resolve, 1_500));
    const settledWidth = await readObjectWidth();
    expect(settledWidth).toBeGreaterThan(0);
    expect(settledWidth).toBeLessThan(slideLayout.shape!.width - 5);
    await testInfo.attach("Ширина после пересчёта", {
      body: Buffer.from(JSON.stringify({ afterRelease: objectWidth, settled: settledWidth }, null, 2)),
      contentType: "application/json"
    });
    const afterDragImage = await (session.cdp as CdpClient).call<{ data: string }>("Page.captureScreenshot", { format: "png" });
    await testInfo.attach("Таблица после сужения объекта", {
      body: Buffer.from(afterDragImage.data, "base64"), contentType: "image/png"
    });
    await slider.savePresentation();
    await expect.poll(async () => (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole" && shape.chartType === "table").length).toBe(1);
    await session.close({ save: false });
    session = undefined;

    session = await new R7Application(options).openPresentation(presentationPath);
    slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    await slider.openExistingChart();
    await expect.poll(() => readGeometry(session!)).not.toBeNull();
    const reopened = (await readGeometry(session))!;
    expect(reopened.width).toBeGreaterThan(0);
    expect(reopened.columns.length).toBe(resized.columns.length);
    expect(reopened.rows.length).toBe(resized.rows.length);
    // После reopen весь объект масштабируется под контейнер. Порог 20 px
    // относится к ручному resize ячейки; здесь oracle — видимость/пропорции.
    expect(reopened.columns.every(value => value > 0)).toBe(true);
    await testInfo.attach("Размеры Таблицы", {
      body: Buffer.from(JSON.stringify({ initial, resized, compressed, reopened }, null, 2)),
      contentType: "application/json"
    });
    // После сужения всего объекта минимальная ширина ограничивает дальнейшее
    // пропорциональное сжатие, но изменённый первый столбец остаётся уже второго.
    expect(reopened.columns[0]!).toBeLessThan(reopened.columns[1]!);
    await testInfo.attach("Таблица после изменения размера", {
      path: presentationPath,
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    });
    await slider.saveChart();
  } finally {
    await session?.close({ save: false });
  }
});

test("Таблица: доступны пользовательские настройки шрифта ячейки", async ({ browserName }, testInfo) => {
  void browserName;
  test.setTimeout(120_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(options.artifactRoot, `table-font-${Date.now()}.pptx`);
  await createBlankPresentation(presentationPath);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    const clicked = await session.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector('iframe[name="frameEditor"]')?.contentDocument;
      const button = doc?.querySelector('#btn-create-table button');
      if (!button || typeof button.click !== 'function') return false;
      button.click(); return true;
    })()`);
    expect(clicked).toBe(true);
    await expect.poll(() => readGeometry(session!)).not.toBeNull();
    const initial = (await readGeometry(session))!;
    await session.cdp.dispatchMouseClick(initial.firstCell.x, initial.firstCell.y);
    const menu = await session.cdp.evaluate<string[]>(`(() => {
      const host = document.querySelector('iframe[name="frameEditor"]');
      const plugin = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
      const doc = plugin?.contentDocument;
      return [...(doc?.querySelectorAll('.contextMenu-item, .menu-option_content') ?? [])]
        .filter(item => item.getBoundingClientRect().width > 0)
        .map(item => (item.textContent || '').trim()).filter(Boolean).slice(0, 60);
    })()`);
    await testInfo.attach("Доступные настройки Таблицы", {
      body: Buffer.from(JSON.stringify({ menu }, null, 2)), contentType: "application/json"
    });
    expect(menu.length).toBeGreaterThan(0);
    const opened = await session.cdp.evaluate<boolean>(`(() => {
      const host = document.querySelector('iframe[name="frameEditor"]');
      const plugin = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
      const doc = plugin?.contentDocument;
      const option = doc?.querySelector('.menu-option_name__limited');
      const button = option?.closest('.contextMenu-item');
      if (!button) return false;
      button.dispatchEvent(new PointerEvent('pointerup', {bubbles:true}));
      return true;
    })()`);
    expect(opened).toBe(true);
    const fontMenu = await session.cdp.evaluate<{ visible: boolean; initialSize: string; firstCell: string; changed: boolean }>(`(() => {
      const host = document.querySelector('iframe[name="frameEditor"]');
      const plugin = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
      const doc = plugin?.contentDocument;
      const menu = doc?.querySelector('.menu-option_name__limited')?.closest('.contextMenu-item')?.querySelector('.contextMenu');
      const input = menu?.querySelector('input[type="text"]');
      const initialSize = input?.value || '';
      if (input) {
        input.value = '14';
        input.dispatchEvent(new Event('input', {bubbles:true}));
        input.dispatchEvent(new Event('change', {bubbles:true}));
      }
      return {visible:!!menu && !menu.classList.contains('hidden'), initialSize,
        firstCell:doc?.querySelector('.table_container .cell[data-cell]')?.textContent?.trim() || '',
        changed:!!input};
    })()`);
    await testInfo.attach("Меню шрифта Таблицы", {
      body: Buffer.from(JSON.stringify(fontMenu, null, 2)), contentType: "application/json"
    });
    expect(fontMenu.visible).toBe(true);
    expect(fontMenu.changed).toBe(true);
    const fontSteps: { size: number; rowHeight: number; fontSize: number }[] = [];
    for (const size of [14, 16, 18, 48]) {
      if (size !== 14) {
        // Изменение шрифта закрывает submenu; открываем его перед каждым вводом.
        const cell=(await readGeometry(session!))!.firstCell;
        await session!.cdp.dispatchMouseClick(cell.x,cell.y);
        await session!.cdp.evaluate(`(() => {
          const doc=document.querySelector('iframe[name="frameEditor"]')?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]')?.contentDocument;
          const item=doc?.querySelector('.menu-option_name__limited')?.closest('.contextMenu-item');
          item?.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
        })()`);
        const changed = await session.cdp.evaluate<boolean>(`(() => {
          const host = document.querySelector('iframe[name="frameEditor"]');
          const plugin = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
          const doc = plugin?.contentDocument;
          const menu = doc?.querySelector('.menu-option_name__limited')?.closest('.contextMenu-item')?.querySelector('.contextMenu');
          const input = menu?.querySelector('input[type="text"]');
          if (!input) return false;
          input.value = '${size}';
          input.dispatchEvent(new Event('input', {bubbles:true}));
          input.dispatchEvent(new Event('change', {bubbles:true}));
          return true;
        })()`);
        expect(changed).toBe(true);
      }
      await expect.poll(async () => (await readGeometry(session!))?.fontSize).toBeGreaterThan(size * 1.2);
      const geometry = (await readGeometry(session))!;
      fontSteps.push({ size, rowHeight: geometry.rows[0]!, fontSize: geometry.fontSize });
    }
    for (let index = 1; index < fontSteps.length; index++) {
      expect(fontSteps[index]!.rowHeight).toBeGreaterThanOrEqual(fontSteps[index - 1]!.rowHeight - 1);
    }
    await testInfo.attach("Высота строки при изменении шрифта", {
      body: Buffer.from(JSON.stringify(fontSteps, null, 2)), contentType: "application/json"
    });
    expect(fontSteps.at(-1)!.rowHeight).toBeGreaterThan(initial.rows[0]! + 5);
    const enlarged = (await readGeometry(session))!;
    expect(enlarged.fontSize).toBeGreaterThan(initial.fontSize);
    await session.cdp.dispatchMouseClick(enlarged.firstCell.x, enlarged.firstCell.y);
    await slider.saveChart();
    await slider.savePresentation();
    await expect.poll(async () => (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole" && shape.chartType === "table").length).toBe(1);
    await session.close({ save: false });
    session = undefined;
    session = await new R7Application(options).openPresentation(presentationPath);
    const reopenedSlider = new SliderDiagramDriver(session.cdp);
    await reopenedSlider.openSliderTab();
    await reopenedSlider.openExistingChart();
    await expect.poll(() => readGeometry(session!)).not.toBeNull();
    const reopened = (await readGeometry(session))!;
    await testInfo.attach("Шрифт и высота строки Таблицы", {
      body: Buffer.from(JSON.stringify({ initial, enlarged, reopened }, null, 2)),
      contentType: "application/json"
    });
    expect(reopened.fontSize).toBeCloseTo(enlarged.fontSize, 0);
    expect(reopened.rows[0]).toBeGreaterThan(reopened.fontSize);
    await reopenedSlider.saveChart();
  } finally {
    await session?.close({ save: false });
  }
});

test("Таблица: узкий объект презентации остаётся видимым", async ({ browserName }, testInfo) => {
  void browserName;
  test.setTimeout(180_000);
  const options = loadR7Options();
  test.skip(!options.enabled, "desktop R7 выключен");
  await mkdir(options.artifactRoot, { recursive: true });
  const presentationPath = path.join(options.artifactRoot, `table-narrow-${Date.now()}.pptx`);
  await createBlankPresentation(presentationPath);
  let session: R7Session | undefined;
  try {
    session = await new R7Application(options).openPresentation(presentationPath);
    const slider = new SliderDiagramDriver(session.cdp);
    await slider.openSliderTab();
    const clicked = await session.cdp.evaluate<boolean>(`(() => {
      const doc = document.querySelector('iframe[name="frameEditor"]')?.contentDocument;
      const button = doc?.querySelector('#btn-create-table button');
      if (!button || typeof button.click !== 'function') return false;
      button.click(); return true;
    })()`);
    expect(clicked).toBe(true);
    await expect.poll(() => readGeometry(session!)).not.toBeNull();
    for (let row = 0; row < 3; row++) {
      await slider.setDataCell(row, 0, null);
      await slider.setDataCell(row, 1, "A");
    }
    const cellTexts = await session.cdp.evaluate<string[][]>(`(() => {
      const host = document.querySelector('iframe[name="frameEditor"]');
      const plugin = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
      const table = plugin?.contentDocument?.querySelector('.table_container');
      return [...(table?.querySelectorAll('.table_row') ?? [])].map(row =>
        [...row.querySelectorAll('.cell[data-cell]')].map(cell => cell.textContent?.trim() || ''));
    })()`);
    await testInfo.attach("Короткие данные Таблицы", {
      body: Buffer.from(JSON.stringify(cellTexts, null, 2)), contentType: "application/json"
    });
    expect(cellTexts.slice(0, 3).every(row => row[0] === "" && row[1] === "A")).toBe(true);
    const initial = (await readGeometry(session))!;
    await slider.saveChart();
    await slider.savePresentation();
    await expect.poll(async () => (await inspectSliderShapes(presentationPath))
      .filter(shape => shape.storage === "ole" && shape.chartType === "table").length).toBe(1);
    await session.close({ save: false });
    session = undefined;

    const archive = (await unzipArchive(new Uint8Array(await readFile(presentationPath))));
    const xml = strFromU8(archive["ppt/slides/slide1.xml"]!);
    const extents = [...xml.matchAll(/<a:ext cx="(\d+)" cy="(\d+)"/g)];
    expect(extents.length).toBeGreaterThanOrEqual(3);
    const originalWidth = Number(extents[1]![1]);
    const narrowWidth = Math.max(200_000, Math.round(originalWidth / 12));
    const changed = xml.replace(/<a:ext cx="(\d+)" cy="(\d+)"/g, (match, width: string, height: string, offset: number) => {
      if (offset <= xml.indexOf("<p:graphicFrame>")) return match;
      return `<a:ext cx="${narrowWidth}" cy="${height}"`;
    });
    expect(changed).not.toBe(xml);
    archive["ppt/slides/slide1.xml"] = strToU8(changed);
    await writeFile(presentationPath, (await zipArchive(archive)));

    session = await new R7Application(options).openPresentation(presentationPath);
    const reopenedSlider = new SliderDiagramDriver(session.cdp);
    await reopenedSlider.openSliderTab();
    await reopenedSlider.openExistingChart();
    await expect.poll(() => readGeometry(session!)).not.toBeNull();
    const narrow = (await readGeometry(session))!;
    await testInfo.attach("Узкая Таблица", {
      body: Buffer.from(JSON.stringify({ cellTexts, initial, originalWidth, narrowWidth, narrow }, null, 2)),
      contentType: "application/json"
    });
    expect(narrow.width).toBeGreaterThan(0);
    expect(narrow.columns.every(value => value > 0)).toBe(true);
    expect(Math.max(...narrow.rows) - Math.min(...narrow.rows)).toBeLessThan(5);
    await reopenedSlider.saveChart();
  } finally {
    await session?.close({ save: false });
  }
});

async function readGeometry(session: R7Session): Promise<TableGeometry | null> {
  return session.cdp.evaluate<TableGeometry | null>(`(() => {
    const host = document.querySelector('iframe[name="frameEditor"]');
    const plugin = host?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
    const doc = plugin?.contentDocument;
    const table = doc?.querySelector('.table_container');
    const first = table?.querySelector('.cell[data-cell]');
    if (!table || !first) return null;
    const offset = [host, plugin].map(frame => frame.getBoundingClientRect());
    const point = element => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return {x:offset[0].x+offset[1].x+box.x+box.width/2,
        y:offset[0].y+offset[1].y+box.y+box.height/2};
    };
    const box = table.getBoundingClientRect();
    const row = table.querySelector('.table_row');
    return {
      width:box.width, height:box.height,
      columns:[...(row?.querySelectorAll('.cell[data-cell]') ?? [])]
        .map(cell => cell.getBoundingClientRect().width),
      rows:[...table.querySelectorAll('.table_row')]
        .map(item => item.getBoundingClientRect().height),
      fontSize:parseFloat(getComputedStyle(first).fontSize),
      firstCell:point(first),
      rightHandle:point(table.querySelector('.selection_handles [data-handle-side="right"]'))
    };
  })()`);
}
