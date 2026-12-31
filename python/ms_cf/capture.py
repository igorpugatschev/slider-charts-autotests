"""Read-only CDP capture установленного редактора; бизнес-проверки выполняет Python."""
from __future__ import annotations

import base64
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse

READ = """function(expectedId){
 if(this.length!==1)throw Error('EDITOR_NOT_UNIQUE');
 const c=this[0].chartEditor.getChartController(),d=c.currentChartData,chart=c.currentChart;
 if(d.id!==expectedId)throw Error('WRONG_OWNED_CHART');
 const before=d.serialize(),model=JSON.parse(before);
 const visible=chart.data.datasets.map((dataset,index)=>({dataset,index})).filter(x=>x.dataset.origin?.datasetIndex===0&&!x.dataset.origin?.isSystem&&chart.isDatasetVisible(x.index));
 if(visible.length!==1)throw Error('PRIMARY_NOT_UNIQUE');
 const selected=visible[0],sx=chart.canvas.width/chart.width,sy=chart.canvas.height/chart.height;
 return {model,origin:{...selected.dataset.origin,visible:true,unique:true},stored:d.contexts.colorCells?.colors?.[0],
 canvas:{width:chart.canvas.width,height:chart.canvas.height,chartWidth:chart.width,chartHeight:chart.height},
 samples:chart.getDatasetMeta(selected.index).data.map((el,i)=>{
 if(el.horizontal)throw Error('UNQUALIFIED_HORIZONTAL_GEOMETRY');
 const left=el.x-el.width/2,right=el.x+el.width/2,top=Math.min(el.y,el.base),bottom=Math.max(el.y,el.base);
 return {i,geometry:{left,right,top,bottom},pixels:model.datasets[0].values[i]===0?[]:[.2,.25,.3].map(f=>{
 const x=Math.round((left+el.width*f)*sx),y=Math.floor((top+bottom)/2*sy);
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=chart.canvas.width||y>=chart.canvas.height)throw Error('PROBE_OUTSIDE_CANVAS');
 return{x,y,rgba:[...chart.ctx.getImageData(x,y,1,1).data]};})};}),directUnchanged:before===d.serialize()};
}"""


def is_installed_editor(url: str, editor_file: Path) -> bool:
    parsed = urlparse(url)
    if parsed.scheme != "file" or parsed.netloc:
        return False
    candidate = unquote(parsed.path)
    if len(candidate) > 2 and candidate[0] == "/" and candidate[2] == ":":
        candidate = candidate[1:]
    return Path(candidate).resolve() == editor_file.resolve()


def capture_snapshot(endpoint: str, editor_file: Path, chart_id: str,
                     source: Path, output: Path) -> dict:
    """Подключается только к существующему редактору, не меняет его модель.

    Нужен свободный согласованный GUI/CDP слот. Browser.close не вызывается:
    после чтения отключается только собственный клиент Playwright.
    """
    if not chart_id or output.exists() or output.with_suffix(".png").exists():
        raise ValueError("Нужны owned ID и новые output JSON/PNG")
    endpoint_url = urlparse(endpoint)
    if endpoint_url.scheme != "http" or endpoint_url.hostname not in ("127.0.0.1", "localhost"):
        raise ValueError("Разрешён только локальный CDP endpoint")
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    from playwright.sync_api import sync_playwright
    with sync_playwright() as playwright:
        browser = playwright.chromium.connect_over_cdp(endpoint, timeout=15000)
        pages = [page for context in browser.contexts for page in context.pages
                 if is_installed_editor(page.url, editor_file)]
        if len(pages) != 1:
            raise ValueError("Нужен ровно один установленный editor target")
        page = pages[0]
        page_url = page.url
        page.wait_for_function("typeof SliderChartEditor !== 'undefined'", timeout=15000)
        session = page.context.new_cdp_session(page)
        try:
            prototype = session.send("Runtime.evaluate", {"expression": "SliderChartEditor.prototype", "objectGroup": "python-cf-readonly"})
            prototype_id = prototype.get("result", {}).get("objectId")
            if not prototype_id:
                raise ValueError("Нет prototype редактора")
            objects = session.send("Runtime.queryObjects", {"prototypeObjectId": prototype_id, "objectGroup": "python-cf-readonly"})
            result = session.send("Runtime.callFunctionOn", {
                "objectId": objects["objects"]["objectId"], "functionDeclaration": READ,
                "arguments": [{"value": chart_id}], "returnByValue": True})
            if result.get("exceptionDetails"):
                raise ValueError("Read-only capture не прошёл guards: " + json.dumps(result["exceptionDetails"], ensure_ascii=False))
            raw = result["result"]["value"]
            png = session.send("Page.captureScreenshot", {"format": "png"})["data"]
        finally:
            session.send("Runtime.releaseObjectGroup", {"objectGroup": "python-cf-readonly"})
            session.detach()
    if hashlib.sha256(source.read_bytes()).hexdigest() != source_hash:
        raise ValueError("Источник изменился во время capture")
    raw.update(timestampUtc=datetime.now(timezone.utc).isoformat(), url=page_url,
               readOnly="direct serialize; no facade cache sync or setters", sourceSha256=source_hash)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(raw, stream, ensure_ascii=False, indent=2)
    with output.with_suffix(".png").open("xb") as stream:
        stream.write(base64.b64decode(png, validate=True))
    return raw
