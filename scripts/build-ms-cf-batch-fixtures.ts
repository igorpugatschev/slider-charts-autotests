import path from 'node:path';
import {buildMsCfBatchFixtures} from '../src/fixtures/ms-cf-batch-fixture.js';
const args=process.argv.slice(2);if(args.length!==2||args[0]!=='--output'||!args[1])throw Error('Использование: node --import tsx scripts/build-ms-cf-batch-fixtures.ts --output <собственный каталог>');
const directory=path.resolve(args[1]);const manifest=await buildMsCfBatchFixtures(directory);console.log(JSON.stringify({directory,cases:manifest.cells.length,status:'Данные созданы; native runtime не запускался'}));
