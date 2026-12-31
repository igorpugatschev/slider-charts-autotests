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

geometry = api(x, "XGetGeometry", c.c_int, c.c_void_p, window, c.POINTER(window), c.POINTER(c.c_int), c.POINTER(c.c_int), c.POINTER(c.c_uint), c.POINTER(c.c_uint), c.POINTER(c.c_uint), c.POINTER(c.c_uint))
motion = api(xt, "XTestFakeMotionEvent", c.c_int, c.c_void_p, c.c_int, c.c_int, c.c_int, c.c_ulong)
mouse = api(xt, "XTestFakeButtonEvent", c.c_int, c.c_void_p, c.c_uint, c.c_int, c.c_ulong)
for _ in range(50):
    previous, parent = window(), window()
    children, count = c.POINTER(window)(), c.c_uint()
    if not query(display, root, c.byref(previous), c.byref(parent), c.byref(children), c.byref(count)):
        time.sleep(.2)
        continue
    try:
        for index in range(count.value):
            wid = children[index]
            local_x, local_y = c.c_int(), c.c_int()
            width, height, border, depth = c.c_uint(), c.c_uint(), c.c_uint(), c.c_uint()
            if not geometry(display, wid, c.byref(previous), c.byref(local_x), c.byref(local_y), c.byref(width), c.byref(height), c.byref(border), c.byref(depth)):
                continue
            if (local_x.value, local_y.value, width.value, height.value) != (0, 0, 566, 112):
                continue
            prop = subprocess.run(
                ["xprop", "-id", hex(wid), "WM_CLASS", "_NET_WM_PID", "_NET_WM_NAME"],
                capture_output=True, text=True, timeout=3)
            if "DesktopEditors" not in prop.stdout:
                continue
            pid_line = next((line for line in prop.stdout.splitlines() if line.startswith("_NET_WM_PID")), "")
            pid = pid_line.partition("=")[2].strip()
            if not pid.isdecimal() or os.getpgid(int(pid)) != int(sys.argv[1]):
                continue
            motion(display, -1, 283, 94, 0)
            mouse(display, 1, 1, 0)
            mouse(display, 1, 0, 0)
            sync(display, 0)
            print(f"OWNED_R7_TRIAL_ACK window={wid}")
            sys.exit(0)
    finally:
        if children:
            release(children)
    time.sleep(.2)
print("Trial notice not displayed or not identified on isolated display")