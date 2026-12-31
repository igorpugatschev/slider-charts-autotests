import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {createBlankPresentation} from '../src/presentation/blank-presentation.js';

// Только подготовка независимых документов; запуск/GUI выполняется native runtime.
const root=path.resolve(process.argv[2]??`artifacts/owned-host-qualification-${randomUUID()}`);
const executables={powerpoint:'C:/Program Files/Microsoft Office/root/Office16/POWERPNT.EXE',excel:'C:/Program Files/Microsoft Office/root/Office16/EXCEL.EXE','r7-presentation':'C:/Program Files/R7-Office/Editors-2025.4.1/editors.exe','r7-sheet':'C:/Program Files/R7-Office/Editors-2025.4.1/editors.exe'};
const cases=await Promise.all(Object.entries(executables).flatMap(([host,executable])=>['success','body-error'].map(async mode=>{
 const runRoot=path.join(root,`${host}-${mode}-${randomUUID()}`);await mkdir(runRoot,{recursive:true});
 const document=path.join(runRoot,`own-${host}-${mode}.${host==='excel'||host==='r7-sheet'?'xlsx':'pptx'}`);
 if(document.endsWith('.xlsx')){const workbook=new ExcelJS.Workbook();workbook.addWorksheet('Проверка').getCell('A1').value='Независимый документ проверки завершения';await workbook.xlsx.writeFile(document);}else await createBlankPresentation(document);
 return{host,mode,executable,document,runRoot,...(host.startsWith('r7-')?{launcherExecutable:path.join(path.dirname(executable),'DesktopEditors.exe')}: {})};
})));
await writeFile(path.join(root,'manifest.json'),JSON.stringify({scope:'OWNED_HOST_SHUTDOWN_ONLY; не функциональный release PASS',cases},null,2));
console.log(path.join(root,'manifest.json'));
