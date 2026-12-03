# PasteBar 0.7.1: test handoff for macOS and Windows 11

For whoever tests version 0.7.1, a person or an agent. The branch `test/0.7.1` has all the
changes together. It is for testing only: the changes go to `main` through their own pull
requests, after these tests.

| Your machine | Read |
|---|---|
| Mac | [Rules](#rules), then [Part 1: macOS](#part-1-macos) |
| Windows 11, also on ARM | [Rules](#rules), then [Part 2: Windows 11](#part-2-windows-11) |

Both parts say which steps of [Part 3](#part-3-steps-for-both) to do, and in which order. The
list of all changes is [at the end](#all-changes). What already passed on Windows 11 is in
[Results so far](#results-so-far).

## Rules

- **Only test.** Do not change code, commit, push, or comment on GitHub. Write down what you
  find.
- **The clipboard is replaced** by almost every step. An agent asks the owner once before it
  starts, and again before it uses the machine while the owner is working on it.
- **Your real PasteBar data is not used.** This version has its own database,
  `local.pastebar-db.data` in the repository folder. Window sizes are shared with the
  installed PasteBar.
- **Lock and passcode are shared** with the installed PasteBar. Never set, change or remove a
  passcode. Use the one the owner already has, or skip V15 and V16.
- **No private content in the results.** No clipboard contents, passwords or personal
  screenshots. The repository is public.
- If a step fails, repeat it once. Then write it down and go on. Stop only if PasteBar
  crashes or freezes again and again, or if data is lost.

### How to report

Give the results to the owner as text, not as a commit:

```
Machine:   macOS 26.1, Apple M3, 2 monitors (Retina + 1x)   or   Windows 11 24H2 build 26100, ARM64, 1 monitor 150%
Version:   output of: git log --oneline -1
Passed:    V1-V7, S1-S4, ...
Skipped:   S6, S7 (only one monitor)

FAILED V13  Open Quick Paste from the tray menu, then Enter
  Steps:     what you did, from a fresh start
  Expected:  pasted into Notepad
  Happened:  nothing was pasted, the item was on the clipboard
  How often: 3 of 3
  Terminal:  the lines that appeared, if any
```

- **Crash:** say what you did in the last seconds. Mac: attach the newest file with `PasteBar` or
  `pastebar-app` in its name from `~/Library/Logs/DiagnosticReports`. Windows: copy the last lines of the terminal.
- **Freeze:** wait 20 seconds first, then end PasteBar.
- **Errors in the interface:** open the developer tools (Windows: Ctrl+Shift+I, Mac:
  Cmd+Option+I) and copy the red lines of the Console.

---

# Part 1: macOS

## Start on a Mac

Needs Xcode Command Line Tools, Rust (stable) and Node 22. Quit the installed PasteBar, then
in the repository folder:

```
git fetch
git checkout test/0.7.1
git pull
npm install
npm start
```

- The first build takes several minutes.
- If `npm install` cannot download from `git@github.com`, this machine has no SSH key for
  GitHub. Ask the owner.
- With Node 26 or later (npm 12), `npm install` stops with `EALLOWGIT`, because npm no longer
  downloads packages from git by default. Run `npm install --allow-git=root` instead.
- macOS asks for the Accessibility permission, which PasteBar needs for pasting. Under
  `npm start` it belongs to the terminal app. Allow it and start again.

Write down the macOS version (macOS 26 is the most useful), the chip, and the monitors.

## Focus on a Mac

Nothing below has ever run on a Mac. It only compiles there. Do it in this order:

| | What | Why | Steps |
|---|---|---|---|
| 1 | **Quick Paste and pasting** | It crashed on macOS 26, and the fix was never tried on a Mac | M1 to M6, V13 |
| 2 | **Split view and tray menu** | New code creates and hides windows | V1 to V10, V13 to V17, M7 to M10 |
| 3 | **Quick Paste position** | New calculation with the Dock and the menu bar | Q9 to Q17 |
| 4 | **Size and position of the main window** | Rewritten | S1 to S10 |
| 5 | **Keyboard in Quick Paste** | Same code as on Windows | Q1 to Q8 |
| 6 | **Text fields** | Safari's engine handles mouse and selection differently | A1 to A7, A35 to A38 |
| 7 | **Everything else still works** | Permissions were reduced | A29 to A34, C1 to C3 |

The other A steps are the same on both systems. Doing them on Windows is enough.

## Steps only for a Mac

**Quick Paste (1)**
- [ ] M1. Use Quick Paste 20 times in at least three apps, such as Notes, a browser and
      Terminal. Each item lands in the app you came from, and PasteBar does not crash.
- [ ] M2. Repeat a few times with the main PasteBar window open before you start.
- [ ] M3. Repeat with a large image.
- [ ] M4. Open Quick Paste and close it with Escape. You return to the previous app.
- [ ] M5. Copy text and a large image. Each is in history once, with the right app.
- [ ] M6. **Split view:** open the history and the boards window, go to another app, and use
      Quick Paste there. Afterwards both PasteBar windows are as they were. Repeat with only
      the history window open. *PasteBar hides itself to give the focus back, so this is a
      likely place for a problem.*

**Windows and menu bar (22, 23)**
- [ ] M7. The menu bar menu starts with Open PasteBar, and Open Quick Paste is right below it.
- [ ] M8. Cmd+W closes the history window and the view stays split. Do it also with the main
      window, and when it is the only open window: let go of W first and of Cmd after it.
      PasteBar does not crash (29). Minimize a window with the minimize button or menu item of
      PasteBar. The menu opens it again.
- [ ] M9. Hide PasteBar with Cmd+H, then open it with the menu and with the hotkey.
- [ ] M10. The red, yellow and green buttons of macOS are not shown in either window (28): at the
      start, after splitting, joining and splitting again, resizing, Cmd+H and opening again,
      minimizing and opening again, and switching between light and dark mode. PasteBar has no
      menu item for full screen: try Fn+F (Globe+F). If the window goes to full screen, the
      buttons are shown there, and hidden again after leaving it.
- [ ] M11. Turn on the option that hides the Dock icon, restart, and repeat V2 and V9.
- [ ] M12. Put the main window in full screen, leave it, and restart. It has its normal size.

**Quick Paste position (13)**
- [ ] Q17. Open it with the cursor near the Dock. It does not go behind the Dock. Repeat with
      the Dock on the left or right, and with the cursor at the top under the menu bar.

**Restarting (2).** Needs a built app, because PasteBar cannot restart itself under
`npm start`. Quit PasteBar first:

```
npx tauri build --debug --bundles app
open src-tauri/target/debug/bundle/macos/PasteBar.app
```

Then do C1 to C3 in Part 3.

**Known on a Mac:** with a Retina and a normal monitor together, a maximized window can open on
the other monitor. Write it down, but it does not stop the release.

---

# Part 2: Windows 11

Also for Windows 10, without the theme check (T).

## Start on Windows 11

Needs the Visual Studio Build Tools with "Desktop development with C++", Rust (stable) and
Node 22. **On ARM**, also select the ARM64 build tools, and install the ARM64 versions of Rust
(`aarch64-pc-windows-msvc`) and Node. Check it with:

```
rustc -vV
node -p process.arch
```

The first shows `host: aarch64-pc-windows-msvc`, the second `arm64`.

Quit the installed PasteBar, then in the repository folder:

```
git fetch
git checkout test/0.7.1
git pull
npm install
npm start
```

- The first build takes several minutes.
- If `npm install` cannot download from `git@github.com`, this machine has no SSH key for
  GitHub. Ask the owner.
- With Node 26 or later (npm 12), `npm install` stops with `EALLOWGIT`, because npm no longer
  downloads packages from git by default. Run `npm install --allow-git=root` instead.
- Windows 11 hides new tray icons. Drag PasteBar's icon out of the `^` menu to the taskbar, so
  that clicks on it can be tested.

Write down the Windows build (`winver`), ARM64 or x64, and the monitors with their scales.

## Focus on Windows 11

| | What | Why | Steps |
|---|---|---|---|
| 1 | **It runs on ARM** | Only tried on x64 until now | T1 |
| 2 | **Copying** | The clipboard capture is new, and so is the source app | W1 to W5, W11 to W15 |
| 3 | **Split view and tray menu** | New, and Windows 11 has another taskbar | V1 to V17, W6 to W9 |
| 4 | **Theme** | Known problem #319, needs facts from Windows 11 | T2 to T9 |
| 5 | **Size and position of the main window** | Rewritten | S1 to S10, W10 |
| 6 | **Quick Paste** | Keyboard and position are new | Q1 to Q16 |
| 7 | **All of Part A** | Best done here, because it is the same on a Mac | A1 to A39 |
| 8 | **Restarting** | Permissions were reduced | C1 to C3 |

## Steps only for Windows

**Runs on ARM**
- [ ] T1. Start PasteBar and open Task Manager > Details. Add the column "Architecture". The
      PasteBar process is ARM64. Copy text and an image, and paste both with PasteBar.

**Color theme on Windows 11 (#319)**

*Known problem: with "System", PasteBar is always dark for some people on Windows 11. It is
**not** fixed in 0.7.1 and does not stop the release. The answers decide whether moving to
Tauri 2 is enough to fix it, so please fill in the table even if everything fails.*

The Windows setting is in Settings > Personalization > Colors > Choose your mode. PasteBar's is
in User Preferences > Application UI Color Theme. "System" should follow the **app** mode of
Windows.

- [ ] T2. In PasteBar choose Light, then Dark. Both work, whatever Windows uses.
- [ ] T3. Choose System in PasteBar and fill in the table. Restart PasteBar after each change of
      the Windows mode.

| Windows mode | Should be | PasteBar is | A | B |
|---|---|---|---|---|
| Light | light | | | |
| Dark | dark | | | |
| Custom: Windows dark, apps light | light | | | |
| Custom: Windows light, apps dark | dark | | | |

  **A** is what Windows has saved. `0x0` is dark and `0x1` is light. In a terminal:

```
reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize /v AppsUseLightTheme
```

  **B** is what PasteBar's page is told. In the Console of its developer tools (Ctrl+Shift+I),
  `true` is dark:

```
matchMedia('(prefers-color-scheme: dark)').matches
```

- [ ] T4. With System, change the Windows mode while PasteBar is running. Does it follow without
      a restart? At once, or only after you click in it?
- [ ] T5. The history window and Quick Paste have the same theme as the main window.
- [ ] T6. The tray icon can be seen well on a light and on a dark taskbar.
- [ ] T7. Open PasteBar's menus, a drop-down list and a tooltip in light and in dark. All texts
      can be read.
- [ ] T8. Restart PasteBar with Light, and with Dark. The choice is kept, and the window does not
      flash in the other color for more than a moment.
- [ ] T9. Write down the Windows edition and build, and whether a contrast theme is on.

**Copying (11)**
- [ ] W1. In Flow Launcher, type `12*12` and press Enter. Do this ten times with different
      numbers. There is no error or delay, and every result is in PasteBar's history.
- [ ] W2. Copy text in a browser, an editor and a terminal. Each copy is in history once.
- [ ] W3. Copy the same text twice, about half a second apart. It is starred, if that
      setting is on.
- [ ] W4. Copy an image with the Snipping Tool, and one with the Print Screen key. Each is in
      history once.
- [ ] W5. Add an app to the excluded apps and copy text and an image from it. Nothing is added
      to history. Do the same with your password manager, and switch to another window right
      after copying. Use a made-up password.

**Copied text and its app (25, 26).** Run the commands in PowerShell.
- [ ] W11. Run `"PasteBar NUL test" | clip`. History shows `PasteBar NUL test`. Paste it
      from PasteBar into Notepad: there is no empty line and no strange character after it.
- [ ] W12. Copy text in a browser and in Notepad. History shows that app, as before.
- [ ] W13. Run this, and click into Notepad within 3 seconds:
      `powershell -STA -c "Start-Sleep 3; Add-Type -A System.Windows.Forms; [Windows.Forms.Clipboard]::SetText('PasteBar owner test')"`.
      History shows `Windows PowerShell` for it, not Notepad: the app that copied, not the app
      in front.
- [ ] W14. Add `Windows PowerShell` to the excluded apps and repeat W13 with another text, for
      example `PasteBar excluded test`. With the same text as before, nothing new would show in
      any case. Search history for it: it is not there, although Notepad was in front. Remove
      the app from the list again.
- [ ] W15. Copy text in WhatsApp, the new Teams or the new Outlook, and in a PasteBar window.
      History shows that app, not `Microsoft Edge WebView2`.

**Tray icon (21, 22, 23).** The settings are in User Preferences > Tray Icon Behavior on
Windows.
- [ ] W6. The tray menu ends with Open Quick Paste, Open PasteBar and Quit, in this order.
- [ ] W7. Do this with the icon on the taskbar, and once with the icon in the `^` menu: open the
      menu with a right-click and choose Open PasteBar. The window comes to the front.
- [ ] V11. Repeat V9 and V10 with the tray icon, with "Double-click toggles app visibility", then
      with "Left-click toggles app visibility".
- [ ] V12. Turn on "Disable left-click context menu". A left-click opens no menu, and a
      right-click does.
- [ ] W8. Minimize the main window and double-click the tray icon. It opens the first time.
- [ ] W9. Split the view. Both windows have their own button on the taskbar, and Alt+Tab shows
      both.

**Windows 11 layouts (17, 18)**
- [ ] W10. Snap the main window to the left half with Win+Left, then restart PasteBar. It opens
      there, or with its normal size, and not tiny or outside the screen. Repeat with the
      window maximized, after restarting Windows itself.

**Restarting (2).** Needs a built app, because PasteBar cannot restart itself under
`npm start`. Quit PasteBar first:

```
npx tauri build --debug --bundles none
src-tauri\target\debug\PasteBar.exe
```

In Git Bash, start it with `./src-tauri/target/debug/PasteBar.exe`. It prints `Appdata path is
...AppData\Roaming\...`, but it still uses the test database in the repository folder.

Then do C1 to C3 in Part 3.

---

# Part 3: steps for both

Mark each step `[x]` if it works. If not, report it as described above. The numbers in
brackets are the changes in the list at the end.

## Part V: split view and tray menu (22, 23)

**Split view**
- [ ] V1. Split the view with the button in the navigation bar. Close the history window. The
      main window still shows only the boards.
- [ ] V2. In the tray menu, choose Open PasteBar > History Window. It opens in the same place.
      Do the same with Boards Window and Both Windows.
- [ ] V3. Minimize a window and open it from the tray menu. It opens in front.
- [ ] V4. Quit from the tray menu and start again. The view is still split, and the windows that
      were open last are open.
- [ ] V5. Give both windows another size and place. Choose Join Windows in the tray menu. The
      main window is as it was before the split. Split again: both are as you left them.
- [ ] V6. Join with Ctrl+N (Mac: Cmd+N), and with the menu of the history window.
- [ ] V7. Split the view, then show only the history panel in User Preferences. The windows are
      joined.
- [ ] V8. Only if the view was split in an earlier version on this machine: it still is after
      the first start of this one.

**Hotkey, while split**
- [ ] V9. With both windows open, use the show/hide hotkey. Both are hidden. Use it again: both
      are back. Do it once while you are typing in a PasteBar window.
- [ ] V10. Close the history window, then use the hotkey twice. Only the boards come back.

V11 and V12 are only for Windows, in Part 2.

**Quick Paste from the tray menu**
- [ ] V13. Click into a text editor (Notepad, TextEdit) or a browser field. Choose Open Quick
      Paste in the tray menu and press Enter on an item. It is pasted there. If not, write down
      which app was in front, and where the item went.
- [ ] V14. Choose it again while it is open. It stays open and comes to the front.

**Locked.** Only with a passcode that the owner already has.
- [ ] V15. Lock PasteBar. The tray menu has Unlock PasteBar, and not the new commands.
- [ ] V16. While it is locked, use the Quick Paste hotkey. The lock screen opens, not the history.

**Quit**
- [ ] V17. Split the view, hide the history window and choose Quit in the main window's menu.
      PasteBar is gone from the tray.

## Part S: size and position of the main window (17, 18, 21)

After each step, wait two seconds before you quit. Then quit from the tray menu and run
`npm start` again.

- [ ] S1. Resize and move the main window, then restart. It has the same size and position.
- [ ] S2. Minimize it, then restart. It opens with the size and position from before.
- [ ] S3. Minimize it, then end PasteBar in Task Manager (Mac: Force Quit) and start it again.
      The result is the same as in S2.
- [ ] S4. Maximize it, then end PasteBar as in S3. It opens maximized. Unmaximize it: it has
      the size from before.
- [ ] S5. Show only the history panel (Panel Visibility in User Preferences), restart, make the
      window narrow, and restart again. It is still narrow. Show both panels and restart: the
      window is wide enough.
- [ ] S6. With two monitors: move the window to the second one, maximize it there and restart.
      It opens maximized on the second one.
- [ ] S7. With two monitors: leave the window on the second one, quit, disconnect that monitor
      and start. The window is in the center of the other one.
- [ ] S8. Close the main window to the tray, wait, and open it again. Nothing has moved.
- [ ] S9. Minimize the main window and choose Open PasteBar in the tray menu. It opens in front.
- [ ] S10. Minimize it again and open it with the hotkey. It opens the first time.

## Part Q: Quick Paste (12, 13, 19)

**Keyboard (12)**. Have at least 100 items in history.
- [ ] Q1. Hold Down until you are far down the list, then press Up a few times. The
      selected item moves one by one and is always visible.
- [ ] Q2. Select an item far down the list. Copy something in another app, go back to Quick
      Paste, wait two seconds and press Up. The same item was still selected, and the one
      above it is selected now. The list does not jump to the top.
- [ ] Q3. Type a word and press Down twice right away, without waiting. The third result is
      selected.
- [ ] Q4. Select an item, scroll away with the mouse wheel and press Down. The list goes back
      to the selected item and moves one further.
- [ ] Q5. Try Page Down, Page Up and Home.
- [ ] Q6. With pinned items: press Up on the first item. The pinned items open, and Up and
      Down move through them and back to the list.
- [ ] Q7. Press Enter. The selected item is pasted, not another one.
- [ ] Q8. Search in Quick Paste, then delete one of those items in the main window. It
      disappears from Quick Paste, and the same item stays selected.

**Window position (13, 19)**
- [ ] Q9. Open Quick Paste with the hotkey, with the cursor in the middle of the screen, then
      near each edge and in each corner. It opens next to the cursor and is completely visible.

With two or more monitors:
- [ ] Q10. Open it on each monitor. It always opens on the monitor with the cursor.
- [ ] Q11. Open it on one monitor, close it, and open it on the other one. Repeat a few times.
- [ ] Q12. Open it with the cursor close to the border between two monitors. It is completely
      on the monitor with the cursor.
- [ ] Q13. If your monitors have different scales, for example 100% and 150%: the window has
      the normal size on both.
- [ ] Q14. Place one monitor to the left of the main one, or above it, in the display
      settings, and repeat Q10.

Size:
- [ ] Q15. Make the window larger, close it with Escape and open it again. It has the same
      size. Repeat with the hotkey and with the close button.
- [ ] Q16. Make it as high as possible on a large monitor, close it, and open it on a smaller
      one. It fits on the screen. Back on the large one, it is high again.

Q17 is only for a Mac, in Part 1.

## Part A: the app itself

**Titles (3, 4)**
- [ ] A1. Rename a clip. The whole name is selected, and typing replaces it.
- [ ] A2. Rename it again and click in the middle of the name. The cursor moves there.
- [ ] A3. Drag across part of the name. The text is selected and the card does not move.
- [ ] A4. Repeat A1 to A3 with a board.
- [ ] A5. Open a clip in the full editor with reordering turned on, and repeat A2 and A3.
- [ ] A6. Shift-click in the title in the full editor. The editor stays open.
- [ ] A7. Stop editing. You can still drag clips to reorder them.

**Templates (5)**
- [ ] A8. Create a template clip with the text `cd {{path}}` and a field named `path`.
      Enter `$HOME/bin`, copy the clip and paste it. You get `cd $HOME/bin`.
- [ ] A9. Repeat with `US$100` and `a$$b`. Both are complete.
- [ ] A10. Add a global template with the value `$HOME/bin` and use it in a normal clip.
      The value is complete.

**Backup (6)**
- [ ] A11. Open the backup settings and untick "Include images in backup". Go to another
      page and back. It is still unticked.
- [ ] A12. Quit, start PasteBar again and look once more. It is still unticked.

**History (7, 8, 9, 14)**
- [ ] A13. Select a history item with the keyboard, then click in the search field and
      type a word. Every letter goes into the field.
- [ ] A14. Copy two images. Filter history by images and delete one of them. It
      disappears right away, and the other one stays.
- [ ] A15. Look in `clipboard-images` in the repository folder. The deleted image's file
      is gone, and the other image still opens in PasteBar.
- [ ] A16. Add a history image to a board as a clip, then delete the image from history.
      The clip still shows its image.
- [ ] A17. Duplicate a clip that has an image and delete the original. The duplicate can
      still be copied and pasted as an image. Repeat, and delete the duplicate instead.
- [ ] A18. Star one image in history, then clear recent history and keep starred items.
      The starred image is still there and opens. The files of the others are gone.
- [ ] A19. Search for a word and delete one result. It disappears right away.
- [ ] A20. Turn off auto-update on capture and scroll down in history. More than 50 items
      are loaded. Copy something: it is announced as new, and the list does not move. Turn
      auto-update on again.

**Usage statistics (10)**
- [ ] A21. Open User Preferences and find "Usage statistics". The text is clear.
- [ ] A22. Open the developer tools, go to Network and filter by `stats.pastebar`. Turn the
      setting off, then copy items and open Quick Paste. No new requests appear.
- [ ] A23. Quit and start again. The setting is still off, and there are no requests.
- [ ] A24. Turn it on and change pages. Requests appear.

**Languages (15, 16, 23)**
- [ ] A25. Open the language list in the menu and in User Preferences. The order is English,
      Español, Deutsch, Français, Italiano, Türkçe, 简体中文, Русский, Українська, 繁體中文.
- [ ] A26. 繁體中文 has a small image with 繁, and the other flags look the same as before.
- [ ] A27. Choose 繁體中文. The tray menu is in Chinese, also the group for the split view, and
      history times look like `5 分鐘前`, not `5分钟前`.
- [ ] A28. Switch back to your language. The tray menu follows.

**Everything else still works (2)**
- [ ] A29. Show and hide the main window and Quick Paste with global hotkeys.
- [ ] A30. Copy and paste from the tray menu.
- [ ] A31. Minimize, maximize, close and reopen the main window. Try "always on top".
- [ ] A32. Open a file or a folder from a clip that contains its path.
- [ ] A33. Add an image to a clip with the file picker, and with the drop window.
- [ ] A34. Open a link from a clip in the browser.

**Several open clips (20)**
- [ ] A35. Open a clip with Shift+click, then another one. The first one closes, as before.
- [ ] A36. Turn on "Keep multiple clips open" in User Preferences. Open clips on two boards and
      on another tab. All stay open, and Shift+click closes only the one you click.
- [ ] A37. Do the same with Open and Close in the clip menu, with the arrow keys, and with
      pinned clips.
- [ ] A38. With two clips open, put the mouse on one of them and press Ctrl+F, or Cmd+F on a
      Mac. The search field opens in that clip only.
- [ ] A39. Quit and start again. The option is still on. Turn it off: only the clip you opened
      last stays open.

## Part C: restarting (2)

With the built app from Part 1 or Part 2.

- [ ] C1. Create a backup, then restore it. PasteBar closes and opens again by itself.
- [ ] C2. Change the data location to an empty folder. PasteBar restarts and your data is
      there.
- [ ] C3. Change it back to the default location. PasteBar restarts again.

## When you are done

Quit the test version, run `git checkout main` and start the installed PasteBar.

---

# Results so far

**Windows 11** Home 26H1 build 28000.3501, ARM64 (Snapdragon), 1 monitor 1920x1080 at 100%,
WebView2 158.0.4370.45, no contrast theme. Before changes 25 and 26.

| Passed | Notes |
|---|---|
| T1 | PasteBar runs as an ARM64 process |
| T2 to T9 | "System" follows the app mode of Windows in all four rows. #319 did not happen on this machine |
| Part of W1 to W4 | Only copied by a script: 10 copies 0.4 s apart without an error, each in history once, double copy starred, two images saved once each. Flow Launcher, the browser, the Snipping Tool and Print Screen are still open |
| C1 to C3 | Restore, and data location there and back |

Checked by commands on the same machine:

- `cargo test`: all tests pass
- `cargo clippy`: no errors, no new warnings in the changed code
- TypeScript: the same 408 errors as on `main`, none new. `npx tsc --noEmit` in
  `packages/pastebar-app-ui` stops first with TS6305, also on `main`
- Pull request builds on Windows x64, Windows ARM64 and macOS pass

Still open on Windows: W1 to W15 with the real apps, V, S, Q and A. The owner also used the app
with the first version of changes 25 and 26, and it worked well.

**macOS** 27.2.1, Apple M6, 1 monitor (4K). Rust 1.99, Node 26.13 with npm 11.20: `npm install`
worked without `--allow-git`.

| Passed | Notes |
|---|---|
| V4, part of V1 and V2 | After a restart, only the window that was open last opens: history only, boards only, or both. Failed at first in `npm start`, fixed by change 27 |
| M10 at the start and after a restart | The buttons of macOS were shown over the logo of the main window. Fixed by change 28 |
| Part of M8 | Cmd+W crashed a debug build when it hid the last window. Fixed by change 29 |

Checked by commands on the same machine:

- `cargo test`: all 25 tests pass. A fresh checkout first needs `npm run build` in
  `packages/pastebar-app-ui`: without `dist-ui`, `generate_context!` stops the build
- `cargo clippy`: no errors. The changed code has warnings, but only on a Mac: deprecated `cocoa`
  calls in `quickpaste_position.rs`, as elsewhere, and a few style warnings
- TypeScript: the same 408 errors as on `main`, none new

After these tests, changes 27 and 29 were changed a little. Please repeat these on a Mac:

- Restart with only the history window open. The boards window stays closed, in `npm start` too.
- M8, with the main window as the only open one.
- S7, if there is a second monitor.

Still open on a Mac: M1 to M7, M9, M11, M12, Q, S, the rest of V, and A. Changes 25 and 26 only
affect Windows. On a Mac, M5 checks that the app shown in history is still right.

---

# All changes

| # | Change | Before | Issue | PR |
|---|---|---|---|---|
| 1 | Quick Paste no longer crashes on macOS 26 Tahoe | PasteBar could crash right after a Quick Paste | #322 (first crash) | #341 |
| 2 | The app window can only use the system features PasteBar needs | It could use all of them | #289 | #292 |
| 3 | You can click and select text in clip and board titles | Clicking did nothing, or dragged the card | #296 | #292 |
| 4 | Renaming a clip or board selects the whole name | You had to delete it letter by letter | #287 | #288 |
| 5 | Template values keep text after `$` | `$HOME/bin` became `/bin` | #338 | #343 |
| 6 | "Include images in backup" is remembered | It was ticked again every time | #306 | #343 |
| 7 | Deleted items disappear from a filtered list right away | They stayed until you reset the filter | #329 | #343 |
| 8 | You can type in history search while an item is selected | The field lost focus after each letter | #285 | #343 |
| 9 | Deleting an image also deletes its file, unless another clip uses it | The file stayed on disk | probably #331 | #343 |
| 10 | Usage statistics can be turned off | There was no setting | | #342 |
| 11 | Other Windows apps can copy while PasteBar runs | Copying in Flow Launcher and similar apps could hang for a second and fail | #323 | #345 |
| 12 | Quick Paste: the arrow keys work reliably | The selection could jump to the top or to another item, or move out of view | | #346 |
| 13 | Quick Paste: the window opens next to the cursor, on the right monitor | It could open on another monitor or partly outside the screen | #299 | #346 |
| 14 | History loads older items when auto-update on capture is off | Only the first 50 were shown | | #346 |
| 15 | Traditional Chinese is complete | The tray menu was English, times were in Simplified Chinese, and 77 texts were missing | | #344 (merged) |
| 16 | Simplified Chinese comes before Russian in the language lists | It came after Ukrainian | | #344 (merged) |
| 17 | The main window opens with its last size and position | After it was minimized, it could open very small and in another place | | #347 |
| 18 | The main window opens maximized if it was | Only if PasteBar was quit from its menu, not after a Windows restart | | #347 |
| 19 | Quick Paste remembers its size however it is closed | Only when closed with its close button | | #347 |
| 20 | New option: keep multiple clips open | Opening a clip always closed the other one | | #348 |
| 21 | The main window opens from the tray menu, tray icon and hotkey when it is minimized | It stayed minimized | | #347 |
| 22 | History and Boards stay in separate windows until you join them | Closing the history window joined them | | #349 |
| 23 | The tray menu opens the history window, the boards window or both, joins them, and opens Quick Paste | It only opened PasteBar | | #349 |
| 24 | Pull requests are built on Windows and macOS | No automatic build | | #340 (merged) |
| 25 | Windows: copied text no longer ends with invisible characters | Text from `clip` and some other apps was saved with NUL characters and a line break at the end | | #345 |
| 26 | Windows: history shows the app that copied | It showed the app in front, which is wrong for scripts and password managers, and the exclusion list missed those | | #345 |
| 27 | macOS, development builds: a closed main window stays closed at the start | The developer tools opened it, and both windows were then saved as open | | #349 |
| 28 | macOS: the red, yellow and green buttons stay hidden | They could appear over the logo, for example after a restart or a split | | #349 |
| 29 | macOS, debug builds: Cmd+W no longer crashes PasteBar when it hides the last window, nor does a window that is on no screen | Letting go of W ended PasteBar with "null reference produced" | | #349 |

Already on `main` since 0.7.0: the first version of Traditional Chinese and a global
hotkey fix (#333), and missing list keys in Quick Paste (#339).

Not included: device sync, Tauri 2, and a fix for the "System" color theme on Windows 11
(#319). The theme is only checked here (T2 to T9), and fixed with the move to Tauri 2.

# If the repository folder was used with the device sync branch

Run this once before `npm start`. Otherwise creating and editing clips fails:

```
cp local.pastebar-db.data local.pastebar-db.before-test.data
sqlite3 local.pastebar-db.data "DROP TRIGGER IF EXISTS trg_items_sync_insert; DROP TRIGGER IF EXISTS trg_items_sync_update; DROP TRIGGER IF EXISTS trg_items_sync_delete;"
```
