#!/bin/bash
# Pastes into real windows on a virtual X11 screen, and tries the Wayland code with a fake desktop portal.
# Needs no root, and nothing appears on the real screen. See docs/HANDOFF-LINUX-PASTE.md for the packages.
cd "$(dirname "$0")/.." || exit 1
cargo build --locked --examples || exit 1
BIN="${CARGO_TARGET_DIR:-target}/debug/examples"; [[ $BIN = /* ]] || BIN="$PWD/$BIN"
CHECKS="$PWD/checks"; TMP=$(mktemp -d); export TMP TOKEN="$TMP/permission/token" GTK_A11Y=none NO_AT_BRIDGE=1
trap 'kill $(jobs -p) 2>/dev/null; rm -rf "${TMP:?}"' EXIT
FAILED=0
is() { if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: got '$2', expected '$3'"; FAILED=$((FAILED + 1)); fi; }

echo "== X11"
unset WAYLAND_DISPLAY XDG_SESSION_TYPE; export DISPLAY=:97 GDK_BACKEND=x11
Xvfb :97 -screen 0 800x600x24 >/dev/null 2>&1 & sleep 1
openbox >/dev/null 2>&1 & sleep 1
xdpyinfo >/dev/null 2>&1 || { echo "FAIL  the virtual screen :97 did not start"; exit 1; }
cat > "$TMP/window.py" <<'PY'
import os, gi
gi.require_version('Gtk', '3.0')
from gi.repository import Gtk
folder = os.environ['TMP']
window = Gtk.Window(title='target'); box = Gtk.Box(); first = Gtk.Entry(); second = Gtk.Entry()
box.add(first); box.add(second); window.add(box); window.show_all()
def save(*_): open(folder + '/text', 'w').write(first.get_text() + '|' + second.get_text())
first.connect('changed', save); second.connect('changed', save)
second.connect('activate', lambda *_: open(folder + '/enter', 'w').write('Enter'))
Gtk.main()
PY
WINDOW=
window() {
  [ -n "$WINDOW" ] && kill "$WINDOW" 2>/dev/null; rm -f "$TMP/text" "$TMP/enter"
  python3 "$TMP/window.py" >/dev/null 2>&1 & WINDOW=$!
  xdotool search --sync --name '^target$' windowfocus --sync >/dev/null 2>&1; sleep 0.5
  echo -n "$1" | xclip -selection clipboard
}
text() { sleep 0.3; cat "$TMP/text" 2>/dev/null; }
window hello; "$BIN/probe" paste >/dev/null; is "paste as $(id -un), without root" "$(text)" "hello|"
window one; "$BIN/probe" form; is "a form: paste, Tab, paste, Enter" "$(text) $(cat "$TMP/enter" 2>/dev/null)" "one|one Enter"
window a; "$BIN/probe" paste space >/dev/null; is "Space" "$(text)" "a |"
window held; xdotool keydown Shift_L keydown Alt_L; "$BIN/probe" paste >/dev/null; is "while Shift and Alt are held" "$(text)" "held|"; xdotool keyup Shift_L keyup Alt_L
for lock in Caps_Lock Num_Lock; do window lock; xdotool key $lock; "$BIN/probe" paste >/dev/null; is "with $lock on" "$(text)" "lock|"; xdotool key $lock; done
for layout in de fr "us -variant dvorak" "us,ru" "ru,us"; do
  setxkbmap -layout $layout; window x; "$BIN/probe" paste >/dev/null; is "keyboard $layout" "$(text)" "x|"
done
kill "$WINDOW"

echo "== Wayland, with a fake portal"
unset DISPLAY; export WAYLAND_DISPLAY=wayland-fake BIN CHECKS
# with_portal <mode> <seconds the question is open> <saved permission> <steps>: fills PROBE and PORTAL
with_portal() {
  rm -rf "${TMP:?}/permission"; mkdir -p "$TMP/permission"; [ -n "$3" ] && echo "$3" > "$TOKEN"
  MODE=$1 DELAY=$2 STEPS=$4 dbus-run-session -- bash -c 'python3 -W ignore "$CHECKS/portal.py" > "$TMP/portal" 2>&1 & sleep 1.5
    timeout 20 "$BIN/probe" $STEPS > "$TMP/probe" 2>/dev/null || echo "no-answer" >> "$TMP/probe"; sleep 0.3; kill %1' 2>/dev/null
  PROBE=$(tr '\n' ' ' < "$TMP/probe"); PORTAL=$(cat "$TMP/portal")
}
count() { grep -c "$1" <<< "$PORTAL"; }
with_portal ok 1 "" "access ask access paste paste"
is "asked once, then pastes without a question" "$PROBE$(count QUESTION) $(count 'v down')" "access=NotAsked ask=Allowed access=Allowed paste=Ok(()) paste=Ok(()) 1 2"
is "only the user can read the permission" "$(stat -c %a "$TOKEN")" 600
with_portal cancel 1 "" "ask access paste"; is "the user says no" "$PROBE$(count KEY)" "ask=NotAsked access=NotAsked paste=Err(NotAllowed) 0"
with_portal dialog 6 old "form 500"; is "late answer: no key of the form goes to the window in front" "$(count KEY)" 0
with_portal dialog 8 old "background-paste access"; is "access answers while a paste waits for the question" "$PROBE" "access=NotAsked "
with_portal slow 0.6 old "background-paste access 500"; is "a normal paste does not look like a question" "$(tr ' ' '\n' <<< "$PROBE" | sort | tr '\n' ' ')" " access=Allowed background-paste=Ok(()) "
with_portal nokeyboard 1 "" "ask access ask"; is "allowed without the keyboard: can be asked again" "$PROBE$(count QUESTION) $(count CLOSED)" "ask=NotAsked access=NotAsked ask=NotAsked 2 2"
with_portal hangregister 1 "" access; is "a desktop that does not answer holds nothing up" "$PROBE" "access=NotAsked "
rm -f "$TOKEN"; is "no portal, as in WSL" "$(dbus-run-session -- timeout 20 "$BIN/probe" access paste 2>/dev/null | tr '\n' ' ')" "access=Unavailable paste=Err(NotAllowed) "

echo; if [ $FAILED = 0 ]; then echo "All passed"; else echo "$FAILED failed"; exit 1; fi
