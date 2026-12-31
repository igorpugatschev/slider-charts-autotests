"""Native macOS Office: Accessibility через ctypes, без сторонних зависимостей.

Управление разрешено только явно указанному PID Excel/PowerPoint и документу.
Никаких TCC изменений, force-kill, AppleScript или secret-field dumps.
"""
from __future__ import annotations
import ctypes as C
import hashlib
import json
import subprocess
import time
from pathlib import Path
from urllib.parse import unquote, urlparse

OFFICE = {'Excel': '/Applications/Microsoft Excel.app/Contents/MacOS/Microsoft Excel',
          'PowerPoint': '/Applications/Microsoft PowerPoint.app/Contents/MacOS/Microsoft PowerPoint'}


class NativeOffice:
    def __init__(self, host: str, pid: int, document: Path, *, global_input=False):
        if host not in OFFICE or type(pid) is not int or pid <= 0:
            raise ValueError('OFFICE_OWNER_INVALID')
        self.host, self.pid = host, pid
        self.global_input = global_input
        self.document = document.resolve()
        self.cf = C.CDLL('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
        self.ax = C.CDLL('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices')
        self._bind(self.cf, 'CFStringCreateWithCString', C.c_void_p, C.c_void_p,C.c_char_p,C.c_uint32)
        self._bind(self.cf, 'CFStringGetCString', C.c_bool,C.c_void_p,C.c_char_p,C.c_long,C.c_uint32)
        self._bind(self.cf, 'CFGetTypeID', C.c_ulong,C.c_void_p)
        self._bind(self.cf, 'CFURLGetTypeID', C.c_ulong)
        self._bind(self.cf, 'CFURLGetString', C.c_void_p,C.c_void_p)
        self._bind(self.cf, 'CFStringGetTypeID', C.c_ulong)
        self._bind(self.cf, 'CFArrayGetTypeID', C.c_ulong)
        self._bind(self.cf, 'CFArrayGetCount', C.c_long,C.c_void_p)
        self._bind(self.cf, 'CFArrayGetValueAtIndex', C.c_void_p,C.c_void_p,C.c_long)
        self._bind(self.cf, 'CFRetain', C.c_void_p,C.c_void_p)
        self._bind(self.cf, 'CFRelease', None,C.c_void_p)
        self._bind(self.ax,'AXValueGetValue',C.c_bool,C.c_void_p,C.c_int,C.c_void_p)
        self._bind(self.ax,'AXIsProcessTrusted',C.c_bool)
        self._bind(self.ax,'AXUIElementCreateApplication',C.c_void_p,C.c_int)
        self._bind(self.ax,'AXUIElementCreateSystemWide',C.c_void_p)
        self._bind(self.ax,'AXUIElementGetPid',C.c_int,C.c_void_p,C.POINTER(C.c_int))
        self._bind(self.ax,'AXUIElementCopyAttributeValue',C.c_int,C.c_void_p,C.c_void_p,C.POINTER(C.c_void_p))
        self._bind(self.ax,'AXUIElementPerformAction',C.c_int,C.c_void_p,C.c_void_p)
        self._bind(self.ax,'AXUIElementSetAttributeValue',C.c_int,C.c_void_p,C.c_void_p,C.c_void_p)
        self._bind(self.ax,'AXUIElementPostKeyboardEvent',C.c_int,C.c_void_p,C.c_ushort,C.c_ushort,C.c_bool)
        self.guard_process()
        if not self.ax.AXIsProcessTrusted():
            raise PermissionError('MAC_ACCESSIBILITY_NOT_AUTHORIZED')
        self.app=self.ax.AXUIElementCreateApplication(pid)
        self.refs=[self.app]

    @staticmethod
    def _bind(lib,name,result,*args):
        f=getattr(lib,name);f.restype=result;f.argtypes=list(args)

    def guard_process(self):
        executable=subprocess.check_output(['ps','-p',str(self.pid),'-o','comm='],text=True).strip()
        if executable != OFFICE[self.host]:
            raise RuntimeError('OFFICE_PROCESS_OWNER_CHANGED')

    def string(self,text):
        return self.cf.CFStringCreateWithCString(None,text.encode(),0x08000100)

    def attr(self,element,name):
        key=self.string(name);value=C.c_void_p()
        try:
            error=self.ax.AXUIElementCopyAttributeValue(element,key,C.byref(value))
            if error or not value.value: return None
            self.refs.append(value.value)
            return value.value
        finally: self.cf.CFRelease(key)

    def text(self,ref):
        if not ref:return ''
        if self.cf.CFGetTypeID(ref)==self.cf.CFURLGetTypeID():ref=self.cf.CFURLGetString(ref)
        if self.cf.CFGetTypeID(ref)!=self.cf.CFStringGetTypeID():return ''
        buf=C.create_string_buffer(65536)
        return buf.value.decode() if self.cf.CFStringGetCString(ref,buf,len(buf),0x08000100) else ''

    def children(self,element,attribute='AXChildren'):
        arr=self.attr(element,attribute)
        if not arr or self.cf.CFGetTypeID(arr)!=self.cf.CFArrayGetTypeID(): return []
        return [self.cf.CFArrayGetValueAtIndex(arr,i) for i in range(self.cf.CFArrayGetCount(arr))]

    def nodes(self):
        # Значения полей никогда не собираются в общий dump.
        self.guard_process();out=[]
        def walk(e,depth):
            if depth>24 or len(out)>2500:return
            role=self.text(self.attr(e,'AXRole'))
            if role=='AXSecureTextField':return
            out.append((e,role,self.text(self.attr(e,'AXTitle')),self.text(self.attr(e,'AXDescription'))))
            if role not in ('AXRow','AXLayoutArea'):
                for child in self.children(e):walk(child,depth+1)
        window=self.attr(self.app,'AXFocusedWindow')
        title=self.text(self.attr(window,'AXTitle')) if window else ''
        if title not in (self.document.stem,'Slider Diagram'):
            raise RuntimeError('OFFICE_FOCUSED_WINDOW_NOT_OWNED')
        walk(window,0)
        return out

    def find(self,label,role=None):
        matches=[e for e,r,t,d in self.nodes() if label in (t,d) and (role is None or r==role)]
        if len(matches)!=1:raise RuntimeError(f'AX_NOT_UNIQUE:{label}:{len(matches)}')
        return matches[0]

    def guard_document(self,allow_editor=False):
        self.guard_process()
        windows=self.children(self.app,'AXWindows')
        owned=[]
        for w in windows:
            url=self.text(self.attr(w,'AXDocument'))
            if url.startswith('file:') and Path(unquote(urlparse(url).path)).resolve()==self.document:
                owned.append(w)
        if len(owned)!=1:raise RuntimeError('OFFICE_DOCUMENT_PATH_NOT_OWNED')
        if allow_editor:
            for window in windows:
                url=self.text(self.attr(window,'AXDocument'))
                if url.startswith('file:') and Path(unquote(urlparse(url).path)).resolve()!=self.document:
                    raise RuntimeError('OFFICE_OTHER_DOCUMENT_OPEN')
        focused=self.attr(self.app,'AXFocusedWindow')
        title=self.text(self.attr(focused,'AXTitle')) if focused else ''
        if title==self.document.stem:return
        if allow_editor and title=='Slider Diagram':return
        raise RuntimeError('OFFICE_FOCUSED_WINDOW_NOT_OWNED')

    def restore_editor_size(self):
        self.guard_document(True)
        focused=self.attr(self.app,'AXFocusedWindow')
        windows=([focused] if focused and self.text(self.attr(focused,'AXTitle'))=='Slider Diagram' else
            [w for w in self.children(self.app,'AXWindows') if self.text(self.attr(w,'AXTitle'))=='Slider Diagram'])
        if len(windows)!=1:raise RuntimeError('EDITOR_WINDOW_NOT_UNIQUE')
        before=self.geometry(windows[0])
        if before[2]>=500 and before[3]>=400:return before
        class Size(C.Structure):
            _fields_=[('width',C.c_double),('height',C.c_double)]
        self._bind(self.ax,'AXValueCreate',C.c_void_p,C.c_int,C.c_void_p)
        position=Size(50,50);point=self.ax.AXValueCreate(1,C.byref(position));position_key=self.string('AXPosition')
        try:
            error=self.ax.AXUIElementSetAttributeValue(windows[0],position_key,point)
            if error:raise RuntimeError(f'EDITOR_MOVE:{error}')
        finally:self.cf.CFRelease(point);self.cf.CFRelease(position_key)
        size=Size(1026,862);value=self.ax.AXValueCreate(2,C.byref(size));key=self.string('AXSize')
        try:
            error=self.ax.AXUIElementSetAttributeValue(windows[0],key,value)
            if error:raise RuntimeError(f'EDITOR_RESIZE:{error}')
        finally:self.cf.CFRelease(value);self.cf.CFRelease(key)
        return self.geometry(windows[0])

    def geometry(self,element):
        class Pair(C.Structure):
            _fields_=[('x',C.c_double),('y',C.c_double)]
        values=[]
        for name,kind in [('AXPosition',1),('AXSize',2)]:
            ref=self.attr(element,name);pair=Pair()
            if not ref or not self.ax.AXValueGetValue(ref,kind,C.byref(pair)):
                raise RuntimeError('AX_GEOMETRY_MISSING')
            values.extend([pair.x,pair.y])
        return values

    def press_editor_button(self,index,expected_count):
        self.guard_document(True)
        nodes=self.nodes()
        html=[e for e,r,_,_ in nodes if r=='AXWebArea']
        if len(html)!=1:raise RuntimeError('EDITOR_HTML_NOT_UNIQUE')
        buttons=[e for e,r,t,d in nodes if r=='AXButton' and not t and not d]
        if len(buttons)!=expected_count:raise RuntimeError(f'EDITOR_LAYOUT_CHANGED:{len(buttons)}')
        action=self.string('AXPress')
        try:
            error=self.ax.AXUIElementPerformAction(buttons[index],action)
            if error:raise RuntimeError(f'AX_PRESS:{error}')
        finally:self.cf.CFRelease(action)

    def press(self,label,role=None,allow_editor=False):
        self.guard_document(allow_editor)
        e=self.find(label,role);action=self.string('AXPress')
        try:
            error=self.ax.AXUIElementPerformAction(e,action)
            if error:raise RuntimeError(f'AX_PRESS:{error}')
        finally:self.cf.CFRelease(action)

    def frontmost_pid(self):
        # NSWorkspace — источник активного приложения; AXSystemWide на этом Office
        # не возвращает AXFocusedApplication. Это не разрешение обходить PID guard.
        C.CDLL('/System/Library/Frameworks/AppKit.framework/AppKit')
        objc=C.CDLL('/usr/lib/libobjc.A.dylib')
        self._bind(objc,'objc_getClass',C.c_void_p,C.c_char_p)
        self._bind(objc,'sel_registerName',C.c_void_p,C.c_char_p)
        send=C.CFUNCTYPE(C.c_void_p,C.c_void_p,C.c_void_p)(('objc_msgSend',objc))
        send_int=C.CFUNCTYPE(C.c_int,C.c_void_p,C.c_void_p)(('objc_msgSend',objc))
        workspace=send(objc.objc_getClass(b'NSWorkspace'),objc.sel_registerName(b'sharedWorkspace'))
        app=send(workspace,objc.sel_registerName(b'frontmostApplication'))
        if not app:raise RuntimeError('OFFICE_FRONTMOST_UNAVAILABLE')
        return send_int(app,objc.sel_registerName(b'processIdentifier'))

    def launch_addin_entry(self):
        try:
            self.press('Slider Diagram','AXButton')
            return
        except RuntimeError as error:
            # Только «action unsupported»: неизвестная доставка не разрешает повтор.
            if str(error)!='AX_PRESS:-25200':raise
        element=self.find('Slider Diagram','AXButton')
        x,y,w,h=self.geometry(element)
        wx,wy,ww,wh=self.geometry(self.attr(self.app,'AXFocusedWindow'))
        if not (w>0 and h>0 and ww>0 and wh>0 and wx<=x<x+w<=wx+ww and wy<=y<y+h<=wy+wh):
            raise RuntimeError('OFFICE_ADDIN_ENTRY_NOT_VISIBLE')
        self.click_window((x+w/2-wx)/ww,(y+h/2-wy)/wh)

    def guard_frontmost(self):
        if not self.global_input:raise PermissionError('GLOBAL_INPUT_REQUIRES_EXPLICIT_APPROVAL')
        self.guard_document(True)
        if self.frontmost_pid()!=self.pid:
            raise RuntimeError('OFFICE_NOT_FRONTMOST')

    def click_window(self,x_fraction,y_fraction,editor=False,shift=False):
        self.guard_frontmost()
        window=self.attr(self.app,'AXFocusedWindow')
        expected='Slider Diagram' if editor else self.document.stem
        if self.text(self.attr(window,'AXTitle'))!=expected:raise RuntimeError('WRONG_INPUT_WINDOW')
        if not (0<x_fraction<1 and 0<y_fraction<1):raise ValueError('POINT_OUTSIDE_WINDOW')
        x,y,w,h=self.geometry(window)
        if w<500 or h<400:raise RuntimeError('WINDOW_TOO_SMALL')
        class Point(C.Structure):
            _fields_=[('x',C.c_double),('y',C.c_double)]
        self._bind(self.ax,'CGEventCreateMouseEvent',C.c_void_p,C.c_void_p,C.c_uint,Point,C.c_uint)
        self._bind(self.ax,'CGEventPost',None,C.c_uint,C.c_void_p)
        self._bind(self.ax,'CGEventSetFlags',None,C.c_void_p,C.c_ulonglong)
        for kind in (1,2):
            self.guard_frontmost()
            event=self.ax.CGEventCreateMouseEvent(None,kind,Point(x+w*x_fraction,y+h*y_fraction),0)
            self.ax.CGEventSetFlags(event,(1<<17) if shift else 0)
            try:self.ax.CGEventPost(0,event)
            finally:self.cf.CFRelease(event)

    def click_preview(self,x,y,shift=False):
        self.find('Завершить выбор диапазона','AXButton')
        window=self.attr(self.app,'AXFocusedWindow')
        if self.geometry(window)[2:]!=[1026,862]:raise RuntimeError('PREVIEW_LAYOUT_NOT_QUALIFIED')
        self.click_window(x,y,editor=True,shift=shift)

    def select_shape(self,name):
        raise NotImplementedError('Use click_window with observed owned shape location')

    def select_cell(self,address):
        if address!='B2':raise NotImplementedError('Only qualified B2 address is supported')
        self.guard_frontmost()
        fields=[]
        for e,role,title,description in self.nodes():
            if role!='AXTextArea':continue
            value=self.text(self.attr(e,'AXValue'))
            if value not in ('A1','B2'):continue
            x,y,w,h=self.geometry(e)
            if 40<=w<=160 and 8<=h<=40:fields.append(e)
        if len(fields)!=1:raise RuntimeError('EDITOR_ADDRESS_FIELD_NOT_UNIQUE')
        self.focus_text(fields[0])
        key=self.string('AXValue');value=self.string(address)
        try:
            self.guard_frontmost()
            error=self.ax.AXUIElementSetAttributeValue(fields[0],key,value)
            if error:raise RuntimeError(f'EDITOR_ADDRESS_SET:{error}')
        finally:self.cf.CFRelease(value);self.cf.CFRelease(key)
        self.key(36)

    def focus_editor(self):
        self.guard_document(True)
        focused=self.attr(self.app,'AXFocusedWindow')
        if focused and self.text(self.attr(focused,'AXTitle'))=='Slider Diagram':windows=[focused]
        else:windows=[w for w in self.children(self.app,'AXWindows') if self.text(self.attr(w,'AXTitle'))=='Slider Diagram']
        if len(windows)!=1:raise RuntimeError('EDITOR_WINDOW_NOT_UNIQUE')
        action=self.string('AXRaise')
        try:
            error=self.ax.AXUIElementPerformAction(windows[0],action)
            if error:raise RuntimeError(f'EDITOR_RAISE_FAILED:{error}')
        finally:self.cf.CFRelease(action)

    def focus_text(self,field):
        self.guard_frontmost()
        key=self.string('AXFocused')
        try:
            value=C.c_void_p.in_dll(self.cf,'kCFBooleanTrue').value
            error=self.ax.AXUIElementSetAttributeValue(field,key,value)
            if error:raise RuntimeError(f'EDITOR_FOCUS_FAILED:{error}')
        finally:self.cf.CFRelease(key)

    def focus_editor_value(self):
        # AX focus прокручивает поле в видимую область; canvas координаты не нужны.
        self.guard_frontmost()
        field=self.find('D4','AXTextArea')
        self.focus_text(field)
        x,y,w,h=self.geometry(field)
        window=self.attr(self.app,'AXFocusedWindow');wx,wy,ww,wh=self.geometry(window)
        if not (w>0 and h>0 and wx<=x<x+w<=wx+ww and wy<=y<y+h<=wy+wh):
            raise RuntimeError('EDITOR_VALUE_NOT_VISIBLE')
        self.click_window((x+w/2-wx)/ww,(y+h/2-wy)/wh,editor=True)

    def select_editor_value(self):
        self.guard_frontmost()
        field=self.find('D4','AXTextArea')
        old=self.text(self.attr(field,'AXValue'))
        if len(old)>64:raise RuntimeError('EDITOR_VALUE_TOO_LONG')
        class Range(C.Structure):
            _fields_=[('location',C.c_long),('length',C.c_long)]
        self._bind(self.ax,'AXValueCreate',C.c_void_p,C.c_int,C.c_void_p)
        selected=Range(0,len(old));value=self.ax.AXValueCreate(4,C.byref(selected));key=self.string('AXSelectedTextRange')
        try:
            self.guard_frontmost()
            error=self.ax.AXUIElementSetAttributeValue(field,key,value)
            if error:raise RuntimeError(f'EDITOR_TEXT_SELECTION_FAILED:{error}')
        finally:self.cf.CFRelease(value);self.cf.CFRelease(key)

    def _keyboard(self,keycode,command=False,text=None):
        self.guard_document(True)
        self._bind(self.ax,'CGEventCreateKeyboardEvent',C.c_void_p,C.c_void_p,C.c_ushort,C.c_bool)
        self._bind(self.ax,'CGEventSetFlags',None,C.c_void_p,C.c_ulonglong)
        self._bind(self.ax,'CGEventKeyboardSetUnicodeString',None,C.c_void_p,C.c_ulong,C.POINTER(C.c_ushort))
        self._bind(self.ax,'CGEventPostToPid',None,C.c_int,C.c_void_p)
        self._bind(self.ax,'CGEventPost',None,C.c_uint,C.c_void_p)
        for down in (True,False):
            self.guard_process()
            event=self.ax.CGEventCreateKeyboardEvent(None,keycode,down)
            if not event:raise RuntimeError('KEY_EVENT_MISSING')
            self.ax.CGEventSetFlags(event,(1<<20) if command else 0)
            if text:
                unit=C.c_ushort(ord(text));self.ax.CGEventKeyboardSetUnicodeString(event,1,C.byref(unit))
            try:
                if self.global_input:
                    self.guard_frontmost();self.ax.CGEventPost(0,event)
                else:self.ax.CGEventPostToPid(self.pid,event)
            finally:self.cf.CFRelease(event)

    def key(self,keycode,command=False):
        if keycode not in (0,36,126) or (command and keycode!=0):raise ValueError('KEY_NOT_QUALIFIED')
        focused=self.attr(self.app,'AXFocusedWindow')
        if self.text(self.attr(focused,'AXTitle'))!='Slider Diagram':raise RuntimeError('EDITOR_REQUIRED_FOR_KEY')
        self._keyboard(keycode,command)

    def type_text(self,text):
        focused=self.attr(self.app,'AXFocusedWindow')
        if self.text(self.attr(focused,'AXTitle'))!='Slider Diagram':
            raise RuntimeError('EDITOR_REQUIRED_FOR_TEXT')
        if not text or len(text)>64 or not text.isascii():raise ValueError('NATIVE_TEXT_INVALID')
        codes={'0':29,'1':18,'2':19,'3':20,'4':21,'5':23,'6':22,'7':26,'8':28,'9':25,'-':27,'.':47}
        if any(char not in codes for char in text):raise ValueError('NATIVE_NUMERIC_TEXT_REQUIRED')
        for char in text:self._keyboard(codes[char])

    def save(self,timeout=30):
        self.guard_document();before=self.fingerprint()
        self.press('Сохранить','AXButton')
        deadline=time.monotonic()+timeout
        while time.monotonic()<deadline:
            self.guard_document();after=self.fingerprint()
            if after!=before:return after
            time.sleep(.25)
        raise TimeoutError('OFFICE_SAVE_WRITE_NOT_OBSERVED')

    def fingerprint(self):
        return {'bytes':self.document.stat().st_size,'sha256':hashlib.sha256(self.document.read_bytes()).hexdigest(),
                'mtime_ns':self.document.stat().st_mtime_ns}

    def close(self):
        for ref in reversed(self.refs):self.cf.CFRelease(ref)
        self.refs=[]


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host',choices=OFFICE,required=True)
    parser.add_argument('--pid',type=int,required=True)
    parser.add_argument('--document',type=Path,required=True)
    parser.add_argument('--action',choices=['inspect','save','edit'],default='inspect')
    args=parser.parse_args()
    app=NativeOffice(args.host,args.pid,args.document)
    try:
        app.guard_document()
        if args.action=='save':print(json.dumps(app.save()))
        elif args.action=='edit':
            app.press('Слайдер диаграммы','AXRadioButton');app.press('Изменить диаграмму','AXButton')
        else:print(json.dumps([{'role':r,'title':t,'description':d} for _,r,t,d in app.nodes()
                              if r in ('AXWindow','AXButton','AXRadioButton')],ensure_ascii=False))
    finally:app.close()
