"""Технический AX-доступ только к диалогу, вызванному проверенным сервером."""
import hashlib
import re
import subprocess
from pathlib import Path

SERVER='/Library/Application Support/SliderDiagram/runtime/slider-diagram-macos'
SYSTEM_EVENTS='/System/Library/CoreServices/System Events.app/Contents/MacOS/System Events'

def processes():
    rows=[]
    for line in subprocess.check_output(['ps','-ax','-o','pid=,ppid=,comm='],text=True).splitlines():
        fields=line.split(None,2)
        if len(fields)==3:rows.append((int(fields[0]),int(fields[1]),fields[2]))
    return rows

def qualified_scripts(request,rows):
    pid=request['serverPid'];digest=request['serverSha256']
    if type(pid) is not int or pid<=0 or not re.fullmatch('[a-f0-9]{64}',digest):
        raise ValueError('DIALOG_SERVER_IDENTITY_INVALID')
    if (pid,SERVER) not in [(p,e) for p,_,e in rows]:raise RuntimeError('DIALOG_SERVER_OWNER_CHANGED')
    if hashlib.sha256(Path(SERVER).read_bytes()).hexdigest()!=digest:raise RuntimeError('DIALOG_SERVER_PAYLOAD_CHANGED')
    scripts=[]
    for child,parent,executable in rows:
        if parent!=pid or executable!='/usr/bin/osascript':continue
        args=subprocess.check_output(['ps','-p',str(child),'-o','args='],text=True).replace('\\"','"')
        expected=f'display dialog "{request["message"]}" with title "{request["title"]}"'
        if 'tell app "System Events"' in args and expected in args:scripts.append(child)
    return scripts

def window_nodes(ax,window):
    nodes=[]
    def walk(element,depth):
        if depth>16 or len(nodes)>=500:return
        role=ax.text(ax.attr(element,'AXRole'))
        if role=='AXSecureTextField':return
        title=ax.text(ax.attr(element,'AXTitle')) or ax.text(ax.attr(element,'AXValue'))
        nodes.append((element,role,title))
        for child in ax.children(element):walk(child,depth+1)
    walk(window,0)
    return nodes

def snapshot(ax,request):
    rows=processes();scripts=qualified_scripts(request,rows)
    if len(scripts)>1:return {'state':'ambiguous'},None
    carriers=[pid for pid,_,exe in rows if exe==SYSTEM_EVENTS]
    if len(carriers)>1:return {'state':'ambiguous'},None
    if not carriers:return {'state':'absent'},None
    app=ax.ax.AXUIElementCreateApplication(carriers[0]);ax.refs.append(app)
    windows=[w for w in ax.children(app,'AXWindows') if ax.text(ax.attr(w,'AXTitle'))==request['title']]
    if not windows:return ({'state':'pending','scriptPid':scripts[0]} if scripts else {'state':'absent'}),None
    if len(windows)!=1:return {'state':'ambiguous'},None
    if len(scripts)!=1:return {'state':'foreign'},None
    nodes=window_nodes(ax,windows[0])
    texts=[text for _,role,text in nodes if role=='AXStaticText']
    buttons=[(element,title) for element,role,title in nodes if role=='AXButton']
    message=next((text for text in texts if text==request['message']), '')
    result={'state':'candidate','title':request['title'],'message':message,
            'buttons':[title for _,title in buttons],'scriptPid':scripts[0]}
    cancel=[element for element,title in buttons if title=='Cancel']
    return result,cancel[0] if len(cancel)==1 else None

def cancel(ax,request):
    current,button=snapshot(ax,request)
    expected=request['expectedScriptPid']
    if current.get('scriptPid')!=expected or type(expected) is not int:
        raise RuntimeError('DIALOG_SCRIPT_CHANGED')
    if current.get('message')!=request['message'] or sorted(current.get('buttons',[]))!=['Cancel','Yes'] or not button:
        raise RuntimeError('DIALOG_CONTENT_CHANGED')
    rows=processes()
    if qualified_scripts(request,rows)!=[expected]:raise RuntimeError('DIALOG_SCRIPT_CHANGED')
    action=ax.string('AXPress')
    try:
        error=ax.ax.AXUIElementPerformAction(button,action)
        if error:raise RuntimeError(f'DIALOG_CANCEL_FAILED:{error}')
    finally:ax.cf.CFRelease(action)
    return {'sent':True,'scriptPid':expected}

def server_identity():
    servers=[pid for pid,_,exe in processes() if exe==SERVER]
    if len(servers)!=1:raise RuntimeError('DIALOG_SERVER_NOT_UNIQUE')
    return {'serverPid':servers[0],'serverSha256':hashlib.sha256(Path(SERVER).read_bytes()).hexdigest()}
