"""Reads and controls the windows of one process. One JSON request per line, one answer per line.

It never sends input to the desktop: it only posts messages to windows of the process that is
tested. It does not touch the clipboard.
"""
import ctypes
import json
import sys
import time
from ctypes import wintypes as w

user32 = ctypes.WinDLL("user32", use_last_error=True)
dwmapi = ctypes.WinDLL("dwmapi")
user32.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))

LRESULT = ctypes.c_ssize_t
WNDENUMPROC = ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
user32.EnumWindows.argtypes = [WNDENUMPROC, w.LPARAM]
user32.GetWindowLongPtrW.argtypes = [w.HWND, ctypes.c_int]
user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SendMessageTimeoutW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM, w.UINT, w.UINT, ctypes.POINTER(ctypes.c_size_t)]
user32.SendMessageTimeoutW.restype = LRESULT
user32.PostMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]
user32.GetSubMenu.argtypes = [w.HMENU, ctypes.c_int]
user32.GetSubMenu.restype = w.HMENU
user32.GetMenuItemCount.argtypes = [w.HMENU]
user32.GetMenuStringW.argtypes = [w.HMENU, w.UINT, w.LPWSTR, ctypes.c_int, w.UINT]
user32.GetMenuState.argtypes = [w.HMENU, w.UINT, w.UINT]
user32.GetMenuState.restype = w.UINT
user32.SetWindowPos.argtypes = [w.HWND, w.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, w.UINT]
user32.MonitorFromWindow.restype = w.HMONITOR
user32.MonitorFromWindow.argtypes = [w.HWND, w.DWORD]
user32.MonitorFromPoint.restype = w.HMONITOR
user32.MonitorFromPoint.argtypes = [w.POINT, w.DWORD]
user32.GetForegroundWindow.restype = w.HWND
user32.RegisterHotKey.argtypes = [w.HWND, ctypes.c_int, w.UINT, w.UINT]
dwmapi.DwmGetWindowAttribute.argtypes = [w.HWND, w.DWORD, ctypes.c_void_p, w.DWORD]

GWL_STYLE, GWL_EXSTYLE = -16, -20
WM_GETMINMAXINFO, WM_CANCELMODE, MN_GETHMENU = 0x24, 0x1F, 0x1E1
STYLES = {"caption": 0x00C00000, "sysmenu": 0x00080000, "thickframe": 0x00040000,
          "minimizebox": 0x00020000, "maximizebox": 0x00010000, "popup": 0x80000000}
EX_STYLES = {"topmost": 0x8, "toolwindow": 0x80, "appwindow": 0x40000, "layered": 0x80000,
             "noredirection": 0x200000, "transparent": 0x20}


class MONITORINFO(ctypes.Structure):
    _fields_ = [("cbSize", w.DWORD), ("rcMonitor", w.RECT), ("rcWork", w.RECT), ("dwFlags", w.DWORD)]


class MINMAXINFO(ctypes.Structure):
    _fields_ = [(n, w.POINT) for n in ("reserved", "max_size", "max_position", "min_track", "max_track")]


def rect(r):
    return {"x": r.left, "y": r.top, "width": r.right - r.left, "height": r.bottom - r.top}


def send(hwnd, message, wparam=0, lparam=0, timeout=3000):
    result = ctypes.c_size_t()
    ok = user32.SendMessageTimeoutW(hwnd, message, wparam, lparam, 2, timeout, ctypes.byref(result))
    return result.value if ok else None


def text_of(function, hwnd):
    buffer = ctypes.create_unicode_buffer(512)
    function(hwnd, buffer, 512)
    return buffer.value


def top_level(pid):
    found = []

    def visit(hwnd, _):
        owner = w.DWORD()
        user32.GetWindowThreadProcessId(w.HWND(hwnd), ctypes.byref(owner))
        if owner.value == pid:
            found.append(hwnd)
        return True

    user32.EnumWindows(WNDENUMPROC(visit), 0)
    return found


def window_class(hwnd):
    return text_of(user32.GetClassNameW, w.HWND(hwnd))


def windows(pid):
    result = []
    foreground = user32.GetForegroundWindow()
    for hwnd in top_level(pid):
        title = text_of(user32.GetWindowTextW, w.HWND(hwnd))
        handle = w.HWND(hwnd)
        style = user32.GetWindowLongPtrW(handle, GWL_STYLE) & 0xFFFFFFFF
        ex_style = user32.GetWindowLongPtrW(handle, GWL_EXSTYLE) & 0xFFFFFFFF
        outer, client, origin = w.RECT(), w.RECT(), w.POINT(0, 0)
        user32.GetWindowRect(handle, ctypes.byref(outer))
        user32.GetClientRect(handle, ctypes.byref(client))
        user32.ClientToScreen(handle, ctypes.byref(origin))
        result.append({
            "hwnd": hwnd, "title": title, "class": window_class(hwnd),
            "visible": bool(user32.IsWindowVisible(handle)),
            "minimized": bool(user32.IsIconic(handle)), "maximized": bool(user32.IsZoomed(handle)),
            "foreground": hwnd == foreground,
            "outer": rect(outer),
            "inner": {"x": origin.x, "y": origin.y, "width": client.right, "height": client.bottom},
            "styles": [n for n, bit in STYLES.items() if style & bit == bit],
            "exStyles": [n for n, bit in EX_STYLES.items() if ex_style & bit],
        })
    return result


def dwm(hwnd, attribute, value):
    hr = dwmapi.DwmGetWindowAttribute(w.HWND(hwnd), attribute, ctypes.byref(value), ctypes.sizeof(value))
    return None if hr else value


def details(hwnd):
    """What is only needed once per window: limits, shadow and corners."""
    info = MINMAXINFO()
    send(hwnd, WM_GETMINMAXINFO, 0, ctypes.addressof(info))
    rendering = dwm(hwnd, 1, ctypes.c_int())
    corner = dwm(hwnd, 33, ctypes.c_int())
    frame = dwm(hwnd, 9, w.RECT())
    return {
        "minTrack": [info.min_track.x, info.min_track.y],
        "maxTrack": [info.max_track.x, info.max_track.y],
        "ncRendering": None if rendering is None else bool(rendering.value),
        "cornerPreference": None if corner is None else corner.value,
        "frame": None if frame is None else rect(frame),
    }


def monitor_at(point):
    info = MONITORINFO(cbSize=ctypes.sizeof(MONITORINFO))
    user32.GetMonitorInfoW(w.HMONITOR(user32.MonitorFromPoint(point, 2)), ctypes.byref(info))
    return {"monitor": rect(info.rcMonitor), "work": rect(info.rcWork)}


def cursor():
    point = w.POINT()
    user32.GetCursorPos(ctypes.byref(point))
    return {"x": point.x, "y": point.y, **monitor_at(point)}


def set_bounds(hwnd, x=None, y=None, width=None, height=None):
    """Like a user who drags the window or its border. x and y, and width and height, go together."""
    flags = 0x4 | 0x10 | (0x2 if x is None else 0) | (0x1 if width is None else 0)
    return bool(user32.SetWindowPos(hwnd, None, x or 0, y or 0, width or 0, height or 0, flags))


def min_size(hwnd):
    """The smallest size that the user can give a window"""
    points = (ctypes.wintypes.POINT * 5)()
    ctypes.windll.user32.SendMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_void_p]
    ctypes.windll.user32.SendMessageW(hwnd, 0x0024, 0, ctypes.addressof(points))  # WM_GETMINMAXINFO
    return [points[3].x, points[3].y]


def post_close(hwnd):
    """What Alt+F4 does"""
    return bool(user32.PostMessageW(w.HWND(hwnd), 0x10, 0, 0))


def tray_window(pid, class_name):
    found = [h for h in top_level(pid) if window_class(h) == class_name]
    return found[0] if found else None


class NOTIFYICONIDENTIFIER(ctypes.Structure):
    _fields_ = [("cbSize", w.DWORD), ("hWnd", w.HWND), ("uID", w.UINT), ("guidItem", ctypes.c_byte * 16)]


def tray_rect(pid, tray):
    """Where the icon is. Windows does not always know it. 0 is S_OK, 1 is S_FALSE."""
    identifier = NOTIFYICONIDENTIFIER(hWnd=tray_window(pid, tray["class"]), uID=tray["uid"])
    identifier.cbSize = ctypes.sizeof(identifier)
    found = w.RECT()
    get_rect = ctypes.windll.shell32.Shell_NotifyIconGetRect
    get_rect.restype = ctypes.c_long
    result = get_rect(ctypes.byref(identifier), ctypes.byref(found))
    return {"result": hex(result & 0xFFFFFFFF), "rect": rect(found)}


def tray_post(pid, tray, button):
    """What Explorer sends to the program when the icon is clicked"""
    hwnd = tray_window(pid, tray["class"])
    if hwnd is None:
        raise RuntimeError("no tray window of class " + tray["class"])
    sequence = {
        "left": [0x201, 0x202], "right": [0x204, 0x205],
        "double": [0x201, 0x202, 0x203, 0x202],
        "doubleOnly": [0x203],
    }[button]
    for message in sequence:
        user32.PostMessageW(hwnd, tray["message"], tray["uid"], message)
    return hwnd


def menu_tree(menu):
    items = []
    for i in range(user32.GetMenuItemCount(menu)):
        state = user32.GetMenuState(menu, i, 0x400)
        if state & 0x800 and not state & 0x10:
            items.append({"separator": True})
            continue
        buffer = ctypes.create_unicode_buffer(1024)
        user32.GetMenuStringW(menu, i, buffer, 1024, 0x400)
        item = {"text": buffer.value}
        if state & 0x3:
            item["disabled"] = True
        if state & 0x8:
            item["checked"] = True
        if state & 0x10:
            item["items"] = menu_tree(user32.GetSubMenu(menu, i))
        items.append(item)
    return items


def popup(pid):
    return next((h for h in top_level(pid) if window_class(h) == "#32768"
                 and user32.IsWindowVisible(w.HWND(h))), None)


def wait_popup(pid, timeout):
    end = time.time() + timeout
    while time.time() < end:
        hwnd = popup(pid)
        if hwnd:
            return hwnd
        time.sleep(0.02)
    return None


def close_popup(pid, tray):
    hwnd = tray_window(pid, tray["class"])
    end = time.time() + 3
    while popup(pid) and time.time() < end:
        user32.PostMessageW(hwnd, WM_CANCELMODE, 0, 0)
        time.sleep(0.05)
    return popup(pid) is None


def tray_click(pid, tray, button, wait=0.7):
    """Clicks, and reads and closes the menu if one opens"""
    point = cursor()
    tray_post(pid, tray, button)
    hwnd = wait_popup(pid, wait)
    if hwnd is None:
        return {"menu": None}
    time.sleep(0.1)
    menu = send(hwnd, MN_GETHMENU)
    items = menu_tree(menu) if menu else None
    outer = w.RECT()
    user32.GetWindowRect(w.HWND(hwnd), ctypes.byref(outer))
    near = lambda a, b: abs(a - b) <= 4
    return {
        "menu": items,
        "position": {
            "left": near(outer.left, point["x"]), "right": near(outer.right, point["x"]),
            "top": near(outer.top, point["y"]), "bottom": near(outer.bottom, point["y"]),
        },
        "closed": close_popup(pid, tray),
    }


def hotkey_free(modifiers, key):
    """Only asks: it is released at once"""
    if user32.RegisterHotKey(None, 1, modifiers, key):
        user32.UnregisterHotKey(None, 1)
        return True
    return False


COMMANDS = {f.__name__: f for f in
            (windows, details, cursor, set_bounds, min_size, post_close, tray_rect, tray_click, hotkey_free)}

if __name__ == "__main__":
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    for line in sys.stdin:
        request = json.loads(line)
        try:
            answer = {"result": COMMANDS[request["command"]](**request.get("args", {}))}
        except Exception as error:  # the runner reports it
            answer = {"error": f"{type(error).__name__}: {error}"}
        print(json.dumps({"id": request["id"], **answer}), flush=True)
