# Comparing two builds of PasteBar

Runs the real program on Windows with made-up data, and writes down what it does: its windows, tray menu and clicks,
pages, commands, settings, backups and hotkeys. The same checks run against two builds, and `compare.js` shows what is
different. It was made for the move from Tauri 1 to Tauri 2.

## How to run it

It needs Windows, Node 22.13 or newer, and Python 3 for the window checks.

The program has to be a **debug build that contains the interface** (feature `custom-protocol`), because only a debug
build keeps its data next to itself. It needs **its own identifier with `compare` in it**, so that it does not use the
data of an installed PasteBar. Such a build must not register
`pastebar://`, and must use its own name to start with Windows. That entry is removed after the test.

```bash
npm install
node run.js --exe <old program> --version v1 --identifier app.example.compare1 --name v1
node run.js --exe <new program> --version v2 --identifier app.example.compare2 --name v2
node compare.js results-v1.json results-v2.json
```

`--only tray,windows` runs some of the scenarios again and keeps the other results. A folder
`pastebar-e2e-<name>` for the data is made in the temporary folder, or in the one given with `--work`. `--port` is for the DevTools protocol, so two builds can be tested at the same time, except for
`hotkeys`. The mouse should not be moved during `quickpaste` and `tray`. A run takes about six minutes.

Expected differences are in `accepted.json`: a pattern for the place, optionally one for the new value (`to`), and the
reason. A rule with `replace` (`[pattern, with]`) accepts only that one change: the old value with it replaced must be
the new value, so another change in the same text is still a difference.

A build made before the version was raised reports the version before: give it with `E2E_APP_VERSION=0.8.0` for its
run, so that its announcement is answered in the data as it is for the other build.

Where the mouse is can change two things: the side on which the tray menu opens (`tray/popup/position`), and a button more
on `/menu` when the mouse is on an item. Put it at the same place for both runs, next to the window.

## What it does not do

- It never copies, pastes or sends keys, except for `press-hotkeys.js`, which presses hotkeys, and `clipboard.js`,
  which uses the clipboard. `lib/app.js` refuses the commands that would. The history capture is off.
- It sets no passcode, because that is saved for all builds together. Locking is tested without one.
- It uses no network. The program cannot reach any other computer.
- It does not open file dialogs, and drops no files.

## Files

- `run.js`, `compare.js`: the two programs
- `scenarios/`: what is checked
- `lib/versions.js`: everything that depends on the version of Tauri
- `lib/app.js`: starts, controls and ends the program
- `lib/win.py`: windows, menus and tray clicks, as Windows sees them
- `lib/data.js`: the made-up data

## The prepared Quick Paste window

`prepared.js` is a check of its own, because only the new version has it:

```bash
node prepared.js <debug program> <its identifier>
```

## The options of 0.8.0

`options.js` checks the small window, the hidden title bar, Escape, the maximum number of history items, the settings
file, moving the window by empty places, and the What's New tour in the real program. It takes about two minutes. Build the interface into `dist-ui`, or copy `dist-ui/assets/markdown` to the folder you
built it into: without it, the page reports an error.

```bash
node options.js <debug program> <its identifier>
```

## The boards of 0.8.0

`boards.js` drags clips to another tab and onto sub-boards with the mouse (also Escape after the tab opened), uses Manage >
Move To > Tab, resizes the pinned board and restarts, presses Board Sizes Reset, and checks the announcement. It takes about
three minutes, and moves the mouse inside the window:

```bash
node boards.js <debug program> <its identifier>
```

## The clipboard of 0.8.1

`clipboard.js` copies and pastes with the real clipboard and keys, with Notepad as the other app: Secret Apps and
concealed copies are saved as Secret, a paste from the main window goes to the app that was in front and hides
PasteBar, a clip with Space after it and a form with Space and Tab, Space, a history item, Quick Clip Paste, and
the option that hides the main window while Quick Paste is open (it comes back behind Notepad, which keeps the focus).
**It writes to the clipboard of the person at this computer and brings Notepad to the front, so run it only when
that is allowed, and do not use the computer meanwhile.** The text that was on the clipboard is put back at the end.
It takes about a minute:

```bash
node clipboard.js <debug program> <its identifier>
```

## Real hotkeys

`press-hotkeys.js` presses `` Ctrl+` `` and Ctrl+Alt+F10 many times, also after a restart, in a folder with a space and
Cyrillic letters. **It sends keys to Windows, so do not use the computer while it runs.** It takes about two minutes:

```bash
node press-hotkeys.js <debug program> <its identifier>
```
