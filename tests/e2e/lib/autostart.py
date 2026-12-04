"""Removes the entries that start this program with Windows: python autostart.py <program>"""
import sys
import winreg

BASE = r"Software\Microsoft\Windows\CurrentVersion"
ACCESS = winreg.KEY_READ | winreg.KEY_SET_VALUE
program = sys.argv[1].lower()

with winreg.OpenKey(winreg.HKEY_CURRENT_USER, BASE + r"\Run", 0, ACCESS) as run:
    values = [winreg.EnumValue(run, i) for i in range(winreg.QueryInfoKey(run)[1])]
    names = [name for name, value, _ in values if isinstance(value, str) and program in value.lower()]
    for name in names:
        winreg.DeleteValue(run, name)

for name in names:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, BASE + r"\Explorer\StartupApproved\Run", 0, ACCESS) as approved:
            winreg.DeleteValue(approved, name)
    except FileNotFoundError:
        pass
