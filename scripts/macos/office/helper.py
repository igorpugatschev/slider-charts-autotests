"""Технический JSON helper; сценарии и ожидания находятся в TypeScript."""
import json
import sys
from pathlib import Path
from native_office import NativeOffice
import system_dialog
from xlsx_slider_evidence import inspect_xlsx, require_first_column

KEYBOARD_ACTIONS={'native-select-cell','native-focus-value','native-select-value','native-key','native-type','native-preview-click','native-addin-control'}
NATIVE_ACTIONS=KEYBOARD_ACTIONS|{'native-observe','native-restore-editor','native-editor-button','native-save','native-read-value','native-dialog-snapshot','native-dialog-cancel','native-server-identity','native-focus-editor'}

def editor_geometry(app):
    focused=app.attr(app.app,'AXFocusedWindow')
    is_editor=focused and app.text(app.attr(focused,'AXTitle'))=='Slider Diagram'
    windows=[focused] if is_editor else app.children(app.app,'AXWindows')
    return [app.geometry(w) for w in windows if app.text(app.attr(w,'AXTitle'))=='Slider Diagram']

def observe(app):
    return {'focusedEditor':app.text(app.attr(app.attr(app.app,'AXFocusedWindow'),'AXTitle'))=='Slider Diagram','editorGeometry':editor_geometry(app),'frontmostPid':app.frontmost_pid(),'elements':[
        {'role':role,'title':title,'description':description}
        for _,role,title,description in app.nodes()
        if role not in ('AXCell','AXRow','AXColumn') and (title or description)]}

def press_editor_button(app,request):
    index=request['index'];count=request['expectedCount']
    if type(index) is not int or type(count) is not int or not 0<=index<count<=32:
        raise ValueError('EDITOR_BUTTON_INDEX_INVALID')
    app.press_editor_button(index,count)

def press_addin_control(app,request):
    controls={'home':('Главная','AXRadioButton'),'addins':('Надстройки','AXButton'),
              'entry':('Slider Diagram','AXButton'),'ribbon':('Слайдер диаграммы','AXRadioButton')}
    if request.get('control') not in controls:raise ValueError('OFFICE_ADDIN_CONTROL_INVALID')
    if request['control']=='entry':app.launch_addin_entry()
    else:app.press(*controls[request['control']])

def native_operation(app,request):
    actions={
        'native-preview-click':lambda:app.click_preview(request['x'],request['y'],request.get('shift') is True),
        'native-select-cell':lambda:app.select_cell(request['address']),
        'native-focus-value':app.focus_editor_value,
        'native-focus-editor':app.focus_editor,
        'native-addin-control':lambda:press_addin_control(app,request),
        'native-server-identity':system_dialog.server_identity,
        'native-select-value':app.select_editor_value,
        'native-key':lambda:app.key(request['keycode'],request.get('command') is True),
        'native-type':lambda:app.type_text(request['text']),
        'native-editor-button':lambda:press_editor_button(app,request),
        'native-save':lambda:app.save(timeout=10),
        'native-read-value':lambda:app.text(app.attr(app.find('D4','AXTextArea'),'AXValue')),
        'native-restore-editor':lambda:{'before':editor_geometry(app),'after':app.restore_editor_size()},
        'native-observe':lambda:observe(app),
        'native-dialog-snapshot':lambda:system_dialog.snapshot(app,request)[0],
        'native-dialog-cancel':lambda:system_dialog.cancel(app,request)
    }
    result=actions[request['action']]()
    return True if result is None else result

def native_request(request):
    if request.get('allowNative') is not True:raise PermissionError('OFFICE_NATIVE_OPT_IN_REQUIRED')
    keyboard=request['action'] in KEYBOARD_ACTIONS
    if keyboard and request.get('globalInput') is not True:
        raise PermissionError('GLOBAL_INPUT_REQUIRES_EXPLICIT_APPROVAL')
    app=NativeOffice(request['host'],request['pid'],Path(request['path']),global_input=keyboard)
    try:
        app.guard_document(True)
        return native_operation(app,request)
    finally:app.close()

def main():
    request=json.loads(sys.stdin.read())
    try:
        action=request['action']
        if action=='inspect-xlsx':result=inspect_xlsx(Path(request['path']))
        elif action=='column':result=require_first_column(request['receipt'],request['expected'])
        elif action in NATIVE_ACTIONS:result=native_request(request)
        elif action=='validate-owner':
            app=NativeOffice(request['host'],request['pid'],Path(request['path']))
            app.close();result=True
        elif action=='selection-approval-guard':
            app=NativeOffice.__new__(NativeOffice);app.global_input=False
            app.select_cell('B2');result=True
        else:raise ValueError('UNKNOWN_HELPER_ACTION')
        print(json.dumps({'ok':True,'result':result}))
    except Exception as error:
        print(json.dumps({'ok':False,'error':str(error)}))

if __name__=='__main__':main()
