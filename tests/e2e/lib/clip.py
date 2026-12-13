"""The clipboard and a Notepad window, for clipboard.js. One JSON request per line, one answer per line.

Unlike win.py this writes to the clipboard of the person at this computer and brings a window to the front: it
is only for clipboard.js, which is run when that is allowed.
"""
import ctypes
import json
import sys
import time
from ctypes import wintypes as w

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

WNDENUMPROC = ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
user32.EnumWindows.argtypes = [WNDENUMPROC, w.LPARAM]
user32.EnumChildWindows.argtypes = [w.HWND, WNDENUMPROC, w.LPARAM]
user32.GetForegroundWindow.restype = w.HWND
user32.SetForegroundWindow.argtypes = [w.HWND]
user32.ShowWindow.argtypes = [w.HWND, ctypes.c_int]
user32.GetWindowThreadProcessId.argtypes = [w.HWND, ctypes.POINTER(w.DWORD)]
user32.AttachThreadInput.argtypes = [w.DWORD, w.DWORD, w.BOOL]
user32.SendMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]
user32.SendMessageW.restype = ctypes.c_ssize_t
user32.OpenClipboard.argtypes = [w.HWND]
user32.SetClipboardData.argtypes = [w.UINT, w.HANDLE]
user32.SetClipboardData.restype = w.HANDLE
user32.GetClipboardData.argtypes = [w.UINT]
user32.GetClipboardData.restype = w.HANDLE
user32.RegisterClipboardFormatW.argtypes = [w.LPCWSTR]
user32.RegisterClipboardFormatW.restype = w.UINT
user32.IsWindowVisible.argtypes = [w.HWND]
kernel32.GlobalAlloc.argtypes = [w.UINT, ctypes.c_size_t]
kernel32.GlobalAlloc.restype = w.HGLOBAL
kernel32.GlobalLock.argtypes = [w.HGLOBAL]
kernel32.GlobalLock.restype = ctypes.c_void_p
kernel32.GlobalUnlock.argtypes = [w.HGLOBAL]

CF_UNICODETEXT, GMEM_MOVEABLE = 13, 0x0002
WM_GETTEXT, WM_GETTEXTLENGTH, WM_SETTEXT = 0x0D, 0x0E, 0x0C


def _open():
    for _ in range(50):
        if user32.OpenClipboard(None):
            return
        time.sleep(0.05)
    raise RuntimeError("the clipboard is busy")


def _global(data):
    handle = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
    pointer = kernel32.GlobalLock(handle)
    ctypes.memmove(pointer, data, len(data))
    kernel32.GlobalUnlock(handle)
    return handle


def set_text(text, concealed=False):
    """Text on the clipboard. Concealed: marked as password managers such as KeePass mark a password."""
    _open()
    try:
        user32.EmptyClipboard()
        user32.SetClipboardData(CF_UNICODETEXT, _global((text + "\0").encode("utf-16-le")))
        if concealed:
            marker = user32.RegisterClipboardFormatW("ExcludeClipboardContentFromMonitorProcessing")
            user32.SetClipboardData(marker, _global(b"\0"))
    finally:
        user32.CloseClipboard()
    return True


def get_text():
    _open()
    try:
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return None
        pointer = kernel32.GlobalLock(handle)
        try:
            return ctypes.wstring_at(pointer)
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()


def is_concealed():
    """Marked by a password manager in any of its ways: put back, it is marked as set_text marks a concealed copy"""
    names = ("ExcludeClipboardContentFromMonitorProcessing", "Clipboard Viewer Ignore", "CanIncludeInClipboardHistory")
    return any(user32.IsClipboardFormatAvailable(user32.RegisterClipboardFormatW(name)) for name in names)


def find_window(pid, class_name):
    found = []

    def visit(hwnd, _):
        owner = w.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        name = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(hwnd, name, 256)
        if owner.value == pid and name.value == class_name and user32.IsWindowVisible(hwnd):
            found.append(hwnd)
        return True

    user32.EnumWindows(WNDENUMPROC(visit), 0)
    return found[0] if found else None


def _child(hwnd, class_names):
    found = []

    def visit(child, _):
        name = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(child, name, 256)
        if name.value in class_names:
            found.append(child)
        return True

    user32.EnumChildWindows(hwnd, WNDENUMPROC(visit), 0)
    return found[0] if found else None


# The text of Notepad: Edit on Windows 10, RichEditD2DPT in the Notepad of Windows 11
EDITORS = ("Edit", "RichEditD2DPT")


def _editor(hwnd):
    edit = _child(hwnd, EDITORS)
    if not edit:
        raise RuntimeError("Notepad has no text field that this test knows")
    return edit


def front(hwnd):
    """Brings a window to the front. Windows allows it to the thread of the window in front."""
    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    current = user32.GetForegroundWindow()
    this_thread = kernel32.GetCurrentThreadId()
    front_thread = user32.GetWindowThreadProcessId(current, None) if current else 0
    if front_thread and front_thread != this_thread:
        user32.AttachThreadInput(this_thread, front_thread, True)
    try:
        user32.BringWindowToTop(hwnd)
        user32.SetForegroundWindow(hwnd)
    finally:
        if front_thread and front_thread != this_thread:
            user32.AttachThreadInput(this_thread, front_thread, False)
    time.sleep(0.3)
    return user32.GetForegroundWindow() == hwnd


def foreground():
    return user32.GetForegroundWindow() or None


user32.GetWindow.argtypes = [w.HWND, w.UINT]
user32.GetWindow.restype = w.HWND


dwmapi = ctypes.WinDLL("dwmapi")


def cloaked(hwnd):
    """Shown, but not seen: DWMWA_CLOAKED"""
    value = w.DWORD()
    dwmapi.DwmGetWindowAttribute(w.HWND(hwnd), 14, ctypes.byref(value), ctypes.sizeof(value))
    return value.value != 0


def minimize(hwnd):
    user32.ShowWindow(hwnd, 6)  # SW_MINIMIZE
    time.sleep(0.5)
    return bool(user32.IsIconic(hwnd))


def above(upper, lower):
    """True when the window upper is in front of the window lower"""
    hwnd = user32.GetWindow(upper, 2)  # GW_HWNDNEXT
    while hwnd:
        if hwnd == lower:
            return True
        hwnd = user32.GetWindow(hwnd, 2)
    return False


def edit_text(hwnd):
    """The text in Notepad"""
    edit = _editor(hwnd)
    length = user32.SendMessageW(edit, WM_GETTEXTLENGTH, 0, 0)
    buffer = ctypes.create_unicode_buffer(length + 1)
    user32.SendMessageW(edit, WM_GETTEXT, length + 1, ctypes.cast(buffer, ctypes.c_void_p).value)
    return buffer.value


def clear_edit(hwnd):
    edit = _editor(hwnd)
    empty = ctypes.create_unicode_buffer("")
    user32.SendMessageW(edit, WM_SETTEXT, 0, ctypes.cast(empty, ctypes.c_void_p).value)
    return True


COMMANDS = {f.__name__: f for f in (set_text, get_text, is_concealed, find_window, front, foreground, above, minimize, cloaked, edit_text, clear_edit)}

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
