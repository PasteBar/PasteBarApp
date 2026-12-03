"""Presses a key combination for real: press.py <times> <pause in ms> <virtual key> <virtual key> ..."""
import ctypes
import sys
import time
from ctypes import wintypes as w


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [("wVk", w.WORD), ("wScan", w.WORD), ("dwFlags", w.DWORD), ("time", w.DWORD), ("dwExtraInfo", ctypes.c_size_t)]


class INPUT(ctypes.Structure):
    class _U(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT), ("padding", ctypes.c_ubyte * 32)]

    _anonymous_ = ("u",)
    _fields_ = [("type", w.DWORD), ("u", _U)]


user32 = ctypes.WinDLL("user32", use_last_error=True)


def send(keys, up):
    events = (INPUT * len(keys))()
    for event, key in zip(events, keys):
        event.type = 1
        event.ki = KEYBDINPUT(key, user32.MapVirtualKeyW(key, 0), 2 if up else 0, 0, 0)
    if user32.SendInput(len(keys), events, ctypes.sizeof(INPUT)) != len(keys):
        raise ctypes.WinError(ctypes.get_last_error())


times, pause, *keys = [int(a, 0) for a in sys.argv[1:]]
for _ in range(times):
    send(keys, False)
    time.sleep(0.03)
    send(keys[::-1], True)
    time.sleep(pause / 1000)
