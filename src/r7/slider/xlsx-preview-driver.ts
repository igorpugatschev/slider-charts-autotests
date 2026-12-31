import { sliderSelectors } from "./selectors.js";
import {
  SliderDiagramDriver,
  type BarXlsxLinkState,
  type SliderCdp
} from "./slider-diagram-driver.js";

const context = `const outer = document.querySelector(${JSON.stringify(sliderSelectors.editorFrame)});
  const frame = outer?.contentDocument?.querySelector(${JSON.stringify(sliderSelectors.pluginEditorFrame)});
  const doc = frame?.contentDocument;
  const win = frame?.contentWindow;`;

// Интеграционный маршрут: файловый диалог не автоматизируется этим адаптером.
export class XlsxPreviewDriver {
  constructor(private readonly cdp: SliderCdp) {}

  async importFile(filePath: string, sheet: string, range: string): Promise<BarXlsxLinkState> {
    if (!/^[A-Z]+[1-9][0-9]*:[A-Z]+[1-9][0-9]*$/i.test(range)) {
      throw new Error("Нужен прямоугольный диапазон XLSX, например A1:D4");
    }
    await this.cdp.evaluate(`(() => {
      ${context}
      const editor = win?.SliderChartEditor?.registry.getEditorController?.();
      if (!editor?.openXLSXSpreadsheetPreview) throw new Error("Предпросмотр XLSX недоступен");
      void editor.openXLSXSpreadsheetPreview({path:${JSON.stringify(filePath)},isAbsolutePath:true});
    })()`);
    await this.waitFor(`win.luckysheet?.getAllSheets?.()?.some(item => item.name === ${JSON.stringify(sheet)})`);
    await this.cdp.evaluate(`(() => {
      ${context}
      const order = win.luckysheet.getAllSheets().findIndex(item => item.name === ${JSON.stringify(sheet)});
      win.luckysheet.setSheetActive(order);
    })()`);
    await this.waitFor(`win.luckysheet?.getSheet?.()?.name === ${JSON.stringify(sheet)}`);
    await this.cdp.evaluate(`(() => {
      ${context}
      const decode = address => {
        const [, letters, row] = /^([A-Z]+)([0-9]+)$/i.exec(address);
        let column = 0;
        for (const letter of letters.toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
        return {row:Number(row)-1,column:column-1};
      };
      const [start,end] = ${JSON.stringify(range)}.split(':').map(decode);
      win.luckysheet.setRangeShow({row:[start.row,end.row],column:[start.column,end.column]});
    })()`);
    await this.dismissWarningWindows();
    await this.clickWhenReady("doc.querySelector('#btApplyExternalRangeSelection')");
    await this.waitFor("Boolean(doc.querySelector('#btApplyRangeMerge')) && win.luckysheet?.getSheetData?.()?.length > 1");
    await this.clickWhenReady("doc.querySelector('#btApplyRangeMerge')");
    await this.waitFor(`!doc.querySelector('#btApplyRangeMerge') &&
      !doc.querySelector('#btApplyExternalRangeSelection')`);
    await this.openDataEditor();
    const cells = await new SliderDiagramDriver(this.cdp).readBarSpreadsheetCells();
    const state = await this.cdp.evaluate<Omit<BarXlsxLinkState, "cells">>(`(() => {
      ${context}
      const data = win.SliderChartEditor.registry.getEditorController().getChartController().currentChartData;
      const links = data.getDataLinks().map(item => ({...item}));
      const link = links.find(item => item.path === ${JSON.stringify(filePath)} &&
        item.sheet === ${JSON.stringify(sheet)} && item.range === ${JSON.stringify(range)});
      if (!link) throw new Error("Подтверждённая привязка не найдена");
      return {path:link.path,sheet:link.sheet,range:link.range,linkId:link.id,
        links,model:JSON.parse(data.serialize())};
    })()`);
    return {...state,cells};
  }

  async openDataEditor(): Promise<void> {
    const selected = await this.cdp.evaluate<boolean>(`(() => {
      ${context}
      return doc?.querySelector('button.panel_button')?.classList.contains('selected') === true;
    })()`);
    if (!selected) await this.clickWhenReady("doc.querySelector('button.panel_button')");
    await this.waitFor("doc.querySelector('button.panel_button')?.classList.contains('selected') === true");
  }

  // Модальное предупреждение о неподдерживаемых формулах/правилах CF блокирует клики.
  private async dismissWarningWindows(): Promise<void> {
    const open = "doc.querySelector('dialog[open].warning-window')";
    while (await this.cdp.evaluate<boolean>(`(() => { ${context} return Boolean(${open}); })()`)) {
      await this.clickWhenReady("doc.querySelector('dialog[open].warning-window .warning-confirm')");
      await this.waitFor(`!${open}`);
    }
  }

  private async clickWhenReady(element: string): Promise<void> {
    await this.waitFor(`Boolean(${element})`);
    // Luckysheet создаёт вкладки и перемещает панель несколькими отложенными шагами.
    // Координаты снимаем после отрисовки, результат действия проверяет вызывающий код.
    await new Promise(resolve => setTimeout(resolve, 500));
    const point = await this.cdp.evaluate<{x:number;y:number}>(`(() => {
      ${context}
      const element = ${element};
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height || element.disabled) throw new Error("Элемент скрыт или недоступен");
      const host = outer.getBoundingClientRect(), plugin = frame.getBoundingClientRect();
      return {x:host.x+plugin.x+rect.x+rect.width/2,y:host.y+plugin.y+rect.y+rect.height/2};
    })()`);
    await this.cdp.dispatchMouseClick(point.x, point.y);
  }

  private async waitFor(condition: string): Promise<void> {
    const until = Date.now() + 15_000;
    do {
      if (await this.cdp.evaluate<boolean>(`(() => { ${context} return Boolean(doc && (${condition})); })()`)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    } while (Date.now() < until);
    throw new Error("Не дождались состояния предпросмотра XLSX: " + condition);
  }
}
