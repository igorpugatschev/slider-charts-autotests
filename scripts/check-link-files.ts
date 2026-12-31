import {readFile} from 'node:fs/promises';
import {linkErrors,readBulkSlides,type BulkInput} from '../src/scenarios/data-links/bulk-links.js';
import {checkClosedPivot,checkPercent,readPivot} from '../src/scenarios/data-links/source-refresh.js';

const [mode,...args]=process.argv.slice(2);
if (mode==='closed' && args.length===2) {
  const [before,after]=await Promise.all(args.map(readPivot));
  checkClosedPivot(before!,after!);
} else if (mode==='percent' && args.length===1) {
  const book=await readPivot(args[0]!);
  if (book.sheet!=='ValuesColumns' || !['C4:I13','A3:G12'].includes(book.range)) throw Error('Нет контрольной сводной');
  checkPercent(book.values);
} else if (mode==='53' && args.length>=4) {
  const [small,large,...files]=args;
  const input:BulkInput=JSON.parse(await readFile('data/regression/28670/bulk-links.json','utf8'));
  for (const [i,file] of files.entries()) {
    const errors=linkErrors(input,[small!,large!],await readBulkSlides(file),i===0?input.before:input.after);
    console.log(JSON.stringify({index:i,errors,count:errors.length}));
    if (errors.length) process.exitCode=1;
  }
} else throw Error('Нужно: percent <pptx> | closed <до> <после> | 53 <путь книги 1> <путь книги 2> <до> <после> [повторно сохранённый файл]');
console.log(JSON.stringify({mode,layer:'file',native:'NOT_RUN',status:process.exitCode?'FAIL':'PASS'}));
