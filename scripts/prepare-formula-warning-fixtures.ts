import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {prepareWarningFixture,warningCases} from '../src/fixtures/unsupported-formula-warning-fixture.js';

const directory=path.resolve(process.argv[2]??'artifacts/retest-warning-20261020');
const fixtures=[];
// Отдельные файлы создаются асинхронно; существующие файлы не перезаписываются.
fixtures.push(...await Promise.all(warningCases.map(id=>prepareWarningFixture(directory,id))));
await writeFile(path.join(directory,'warning-manifest.json'),JSON.stringify({status:'NATIVE_NOT_QUALIFIED',fixtures},null,2),{flag:'wx'});
console.log(JSON.stringify({directory,files:fixtures.map(item=>({id:item.id,file:item.file,sha256:item.sha256,status:item.status}))},null,2));
