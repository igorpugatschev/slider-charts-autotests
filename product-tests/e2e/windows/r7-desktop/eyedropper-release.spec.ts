import { test } from "@playwright/test";
import { runEyedropperCase } from "../../../../shared-tests/windows/r7-desktop/eyedropper-release.support.js";

export function registerEyedropperPersistence(sample: {color:string;edge:boolean;theme?:boolean}): void {
  test(`28234: пипетка ${sample.color}, ${sample.edge ? "2px от края, только sampling/ESC" : "центр, cancel/apply/restart"}`, async () => { await runEyedropperCase(sample); });
}
