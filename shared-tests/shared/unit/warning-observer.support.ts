import path from "node:path";

export const options={endpoint:'http://127.0.0.1:9335/',editorFile:path.resolve('installed/ChartEditorWeb/editor.html'),chartId:'own',source:path.resolve('fixture.xlsx'),sourceSha256:'a'.repeat(64),output:path.resolve('capture.json'),guiSlotOwned:true};
