const targets = await (await fetch('http://127.0.0.1:9345/json/list')).json();
const matches = targets.filter(target => target.type === 'page' && decodeURI(target.url) === 'file:///C:/Program Files/Slider/Slider Diagram/Source/ChartEditorWeb/editor.html');
if (matches.length !== 1) throw new Error('Expected one installed editor');
const socket = new WebSocket(matches[0].webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
const actions = {
  range: `(() => {
    const button = document.querySelector('#btApplyExternalRangeSelection');
    if (!button || button.disabled || window.luckysheet?.getSheet?.()?.name !== ${JSON.stringify(process.argv[3])}) return false;
    window.luckysheet.setRangeShow({row:[0,2],column:[0,1]});
    button.click();
    return true;
  })()`,
  merge: `(() => {
    const button = document.querySelector('#btApplyRangeMerge');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`,
  linked: `(() => {
    const data = window.SliderChartEditor?.registry?.getEditorController()?.getChartController()?.currentChartData;
    return !document.querySelector('#btApplyRangeMerge') && data?.getDataLinks?.()?.length === 1;
  })()`,
  save: `(() => {
    const buttons = [...document.querySelectorAll('button')].filter(x=>x.getBoundingClientRect().width && !x.disabled && x.outerHTML.includes('M4 4.8V1.6H1.6'));
    if (buttons.length !== 1) throw Error('Не найдена единственная кнопка сохранения диаграммы');
    setTimeout(()=>buttons[0].click(),0);
    return true;
  })()`,
  links: `(() => {
    const icon = [...document.querySelectorAll('button path')].find(path=>path.getAttribute('d')?.startsWith('M1.67632 1.67632C1.72628'));
    if (!icon) throw Error('Кнопка привязок не найдена');
    icon.closest('button').click();
    return 'Меню привязок';
  })()`,
  inspect: `(() => {
    const data = window.SliderChartEditor?.registry?.getEditorController()?.getChartController()?.currentChartData;
    return {links:data?.getDataLinks?.(),values:data?.getDatasets?.().map(set=>set.values),buttons:[...document.querySelectorAll('button,[role=button],[title]')].filter(x=>x.getBoundingClientRect().width).map(x=>({text:x.textContent.trim(),title:x.title,label:x.getAttribute('aria-label')})).filter(x=>x.text||x.title||x.label).slice(0,60)};
  })()`,
  click: `(() => {
    const pattern = ${JSON.stringify(process.argv[3])};
    const eligible = [...document.querySelectorAll('button,[role=button]')].filter(x=>x.getBoundingClientRect().width && [x.textContent.trim(),x.title,x.getAttribute('aria-label')].includes(pattern));
    if(eligible.length!==1)throw Error('Expected one action, found '+eligible.length);
    setTimeout(()=>eligible[0].click(),0);return pattern;
  })()`
};
try {
 const output = await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('CDP timeout')),5000);
  socket.onmessage = event => {const m=JSON.parse(event.data);if(m.id===1){clearTimeout(timer);resolve(m.result);}};
  socket.send(JSON.stringify({id:1, method:'Runtime.evaluate', params:{expression:actions[process.argv[2]],returnByValue:true}}));
 });
 if (output.exceptionDetails) throw Error(output.exceptionDetails.exception?.description);
 console.log(JSON.stringify(output.result.value,null,2));
} finally {socket.close();}
