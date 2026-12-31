import {SliderDiagramDriver as SharedSliderDiagramDriver,type SliderCdp,type SliderDriverOptions,type BarRoundedSelectionState} from "../slider/slider-diagram-driver.js";
import {readAppleSelectionPlatform,withMacSelectionModifiers} from "./selection-modifiers.js";
// Остальные runtime exports и types — те же shared объекты; изменён только этот класс.
export * from "../slider/slider-diagram-driver.js";
export class SliderDiagramDriver extends SharedSliderDiagramDriver {
  constructor(private readonly macSelectionCdp:SliderCdp,options:SliderDriverOptions={}){super(macSelectionCdp,options);}
  override async selectBarColumnsForRounding(columnKeys:string[]):Promise<BarRoundedSelectionState>{
    const platform=await readAppleSelectionPlatform(this.macSelectionCdp);
    return withMacSelectionModifiers(this.macSelectionCdp,platform,()=>super.selectBarColumnsForRounding(columnKeys));
  }
}
