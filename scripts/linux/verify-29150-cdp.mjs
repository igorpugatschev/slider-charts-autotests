import { clearTimeout, setTimeout } from 'node:timers';
import { URL } from 'node:url';

const targets = (await (await fetch('http://127.0.0.1:8080/json/list', { signal: globalThis.AbortSignal.timeout(3000) })).json())
  .filter(t => t.type === 'page' && new URL(t.url).searchParams.get('title') === process.argv[3]);
if (targets.length !== 1) throw Error('Не определён собственный QA-документ');
const ws = new globalThis.WebSocket(targets[0].webSocketDebuggerUrl);
await new Promise((res, rej) => { const timer = setTimeout(() => { ws.close(); rej(Error('CDP connection timeout')); }, 4000); ws.onopen = () => { clearTimeout(timer); res(); }; ws.onerror = (error) => { clearTimeout(timer); rej(error); }; });
const expression = `(async () => {
 const d=document.querySelector('iframe[name=frameEditor]')?.contentDocument;
 if(!d) throw Error('iframe Р-7 недоступен');
 ` + ({
 probe: `return {nodes:[...d.querySelectorAll('button,a,[role=tab],[title]')]
  .map(x=>({id:x.id,title:x.title,text:x.innerText?.trim()}))
  .filter(x=>/слайдер|выгруз|slider|export/i.test(JSON.stringify(x))).slice(0,25),
  frames:[...d.querySelectorAll('iframe')].map(i=>({name:i.name,src:i.src}))};`,

 open: `const b=[...d.querySelectorAll('button,[role=button]')].filter(x=>x.textContent.replace(/\\s/g,'')==='Выгрузитьлоги'&&x.getBoundingClientRect().width); if(b.length!==1)throw Error('Команда не определена: '+b.length); b[0].click();return 'Вкладка открыла экспорт';`,
 watch: `const win=d.querySelector('iframe[name=pluginFrameEditor]').contentWindow,doc=win.document;
 win.qaSaveStatuses=[];
 const record=()=>{for(const e of doc.querySelectorAll('[role=status],[role=alert],.save-status')){const value=e.textContent.trim();if(value&&!win.qaSaveStatuses.includes(value))win.qaSaveStatuses.push(value);}};
 new win.MutationObserver(record).observe(doc.body,{childList:true,subtree:true,characterData:true});record();return 'Наблюдение уведомлений начато';`,
 status: `return d.querySelector('iframe[name=pluginFrameEditor]').contentWindow.qaSaveStatuses;`,
 select: `const modal=d.querySelector('iframe[name=pluginFrameEditor]'); const doc=modal.contentDocument;
 const fields=[...doc.querySelectorAll('.export-logs-modal input[type=checkbox]')];
 if(fields.length!==6)throw Error('Ожидалось 6 категорий Р-7');
 for(const field of fields){const name=field.closest('label').textContent.trim();const keep=name.startsWith('Версии программ и ОС');if(field.checked!==keep)field.click();}
 return fields.filter(f=>f.checked).map(f=>f.closest('label').textContent.trim());`,
 submit: `const modal=d.querySelector('iframe[name=pluginFrameEditor]'); const doc=modal.contentDocument;
 const selected=[...doc.querySelectorAll('.export-logs-modal input[type=checkbox]:checked')].map(f=>f.closest('label').textContent.trim());
 if(selected.length!==1||!selected[0].startsWith('Версии программ и ОС'))throw Error('Условия архива изменились');
 const b=doc.querySelector('button.export-logs-submit');if(!b||b.disabled)throw Error('Кнопка недоступна');b.click();return 'Запрошен архив одной категории';`,
 tab: `const b=[...d.querySelectorAll('a,[role=tab],button')].filter(x=>x.textContent.trim()==='Слайдер Диаграммы'&&x.getBoundingClientRect().width); if(b.length!==1)throw Error('Вкладка не определена: '+b.length); b[0].click(); return 'Вкладка открыта';`
})[process.argv[2] ?? 'probe'] + '})()';
const result = await new Promise((res,rej) => {
 const timer=setTimeout(()=>rej(Error('CDP timeout')),5000);
 ws.onmessage=e=>{const x=JSON.parse(e.data); if(x.id===1){clearTimeout(timer);res(x);}};
 ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
});
ws.close();
if(result.result?.exceptionDetails)throw Error(JSON.stringify(result.result.exceptionDetails.exception?.description));
console.log(JSON.stringify(result.result?.result?.value));
