import ctypes as c
import os
import subprocess
import sys
import time
from pathlib import Path

x = c.CDLL("libX11.so.6")
xt = c.CDLL("libXtst.so.6")
window = c.c_ulong

def api(library, name, result, *arguments):
    function = getattr(library, name)
    function.restype = result
    function.argtypes = list(arguments)
    return function

display = api(x, "XOpenDisplay", c.c_void_p, c.c_char_p)(None)
if not display:
    raise SystemExit("X11 display unavailable")
root = api(x, "XDefaultRootWindow", window, c.c_void_p)(display)
query = api(x, "XQueryTree", c.c_int, c.c_void_p, window, c.POINTER(window),
            c.POINTER(window), c.POINTER(c.POINTER(window)), c.POINTER(c.c_uint))
release = api(x, "XFree", c.c_int, c.c_void_p)
focus = api(x, "XSetInputFocus", c.c_int, c.c_void_p, window, c.c_int, c.c_ulong)
get_focus = api(x, "XGetInputFocus", c.c_int, c.c_void_p, c.POINTER(window), c.POINTER(c.c_int))
sync = api(x, "XSync", c.c_int, c.c_void_p, c.c_int)
symbol = api(x, "XStringToKeysym", window, c.c_char_p)
code = api(x, "XKeysymToKeycode", c.c_ubyte, c.c_void_p, window)
send = api(xt, "XTestFakeKeyEvent", c.c_int, c.c_void_p, c.c_uint, c.c_int, c.c_ulong)

run = Path(sys.argv[1])
document = run / sys.argv[2]
denied = sys.argv[3] == "denied"
output = run / "versions.zip"
if denied:
    locked = run / "locked"
    locked.mkdir(mode=0o500)
    output = locked / "rejected.zip"
    try:
        with output.open("xb"):
            pass
    except PermissionError:
        print("OS_CONFIRMED_EACCES")
    else:
        raise SystemExit("Каталог доступен для записи")
assert document.is_file()

def owned_windows(save_dialog):
    previous = window()
    parent = window()
    children = c.POINTER(window)()
    size = c.c_uint()
    if not query(display, root, c.byref(previous), c.byref(parent), c.byref(children), c.byref(size)):
        return []
    try:
        windows = [children[i] for i in range(size.value)]
    finally:
        if children:
            release(children)
    matches = []
    for wid in windows:
        properties = subprocess.run(["xprop", "-id", hex(wid), "_NET_WM_NAME", "WM_PROTOCOLS", "_NET_WM_PID"],
                                    capture_output=True, text=True, timeout=2).stdout
        if save_dialog and '"Сохранить как"' not in properties and '"Save As"' not in properties:
            continue
        if not save_dialog and ("WM_DELETE_WINDOW" not in properties or document.name not in properties):
            continue
        line = next((entry for entry in properties.splitlines() if entry.startswith("_NET_WM_PID")), "")
        _, separator, pid = line.partition("=")
        if separator and pid.strip().isdigit():
            process = Path("/proc") / pid.strip()
            if (process.stat().st_uid == os.getuid()
                    and os.readlink(process / "exe").endswith("/DesktopEditors")
                    and os.fsencode(document) in (process / "cmdline").read_bytes().split(b"\0")):
                matches.append((wid, pid.strip()))
    return matches

if sys.argv[3] == "close":
    class ClientMessage(c.Structure):
        _fields_ = [
            ("type", c.c_int), ("serial", c.c_ulong), ("send_event", c.c_int),
            ("display", c.c_void_p), ("window", window), ("message_type", c.c_ulong),
            ("format", c.c_int), ("data", c.c_long * 5),
        ]

    class Event(c.Union):
        _fields_ = [("client", ClientMessage), ("padding", c.c_long * 24)]

    matches = owned_windows(False)
    if len(matches) != 1:
        raise SystemExit(f"Ожидалось одно окно Р-7 для закрытия, найдено {len(matches)}")
    wid, _ = matches[0]
    atom = api(x, "XInternAtom", c.c_ulong, c.c_void_p, c.c_char_p, c.c_int)
    send_event = api(x, "XSendEvent", c.c_int, c.c_void_p, window, c.c_int, c.c_long,
                     c.POINTER(Event))
    event = Event()
    event.client = ClientMessage(
        33, 0, 1, display, wid, atom(display, b"WM_PROTOCOLS", 0), 32,
        (c.c_long * 5)(atom(display, b"WM_DELETE_WINDOW", 0)),
    )
    if not send_event(display, wid, 0, 0, c.byref(event)):
        raise SystemExit("Не удалось отправить WM_DELETE_WINDOW собственному окну")
    sync(display, 0)
    sys.exit(0)

if output.exists():
    raise SystemExit('Целевой архив уже существует')

for _ in range(35):
    matches = owned_windows(True)
    if matches:
        break
    time.sleep(.3)
if len(matches) != 1:
    raise SystemExit(f"Expected one owned Save dialog, found {len(matches)}")
wid, pid = matches[0]
focus(display, wid, 2, 0)
sync(display, 0)
focused = window()
revert_to = c.c_int()
get_focus(display, c.byref(focused), c.byref(revert_to))
if focused.value != wid:
    raise SystemExit("Save dialog did not receive focus")

def key(name, pressed):
    keycode = code(display, symbol(name.encode("ascii")))
    if not keycode or not send(display, keycode, int(pressed), 0):
        raise SystemExit(f"X11 key unavailable: {name}")

def tap(name):
    key(name, True)
    key(name, False)

key("Control_L", True)
tap("a")
key("Control_L", False)
for character in str(output):
    if character.isupper():
        key("Shift_L", True)
        tap(character.lower())
        key("Shift_L", False)
    else:
        tap({"/": "slash", "-": "minus", ".": "period"}.get(character, character))
tap("Return")
sync(display, 0)
if denied:
    time.sleep(10)
    if output.exists():
        raise SystemExit("Архив ошибочно записан в каталог без права записи")
    print(f"NO_ARCHIVE pid={pid} path={output}")
    sys.exit(0)

for _ in range(50):
    if output.exists() and output.stat().st_size:
        print(f"OWNED_SAVE pid={pid} window={wid}")
        break
    time.sleep(.25)
else:
    raise SystemExit("No saved archive")