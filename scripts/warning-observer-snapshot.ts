import {readFile} from 'node:fs/promises';
import {observeMsWarning,type WarningObserverOptions} from '../src/desktop-office/warning-observer.js';
// Явный options JSON: endpoint/editorFile/chartId/source/sourceSha256/output/guiSlotOwned.
if(process.argv.length!==3)throw Error('Использование: npx tsx scripts/warning-observer-snapshot.ts options.json');
const options=JSON.parse((await readFile(process.argv[2]!,'utf8')).replace(/^\uFEFF/,'')) as WarningObserverOptions;
const result=await observeMsWarning(options);
console.log(JSON.stringify({output:options.output,snapshot:result.raw},null,2));
