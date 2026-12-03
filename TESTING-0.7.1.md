# PasteBar 0.7.1: what changed and how to test it

The branch `test/0.7.1` has all the changes together. It is for testing only: the
changes are merged to `main` through their own pull requests.

## All changes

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

Already on `main` since 0.7.0: the first version of Traditional Chinese and a global
hotkey fix (#333), and missing list keys in Quick Paste (#339).

Not included: device sync, Tauri 2, and the "System" color theme on Windows 11 (#319).
The theme will be checked after the move to Tauri 2.

## Start the app

Quit the installed PasteBar first. Only one copy can run.

**Windows**, in the repository folder:

```
git checkout test/0.7.1
git pull
npm start
```

**Mac**, in the repository folder:

```
git fetch
git checkout test/0.7.1
git pull
npm install
npm start
```

If this folder was ever used with the device sync branch, run this once before
`npm start`. Otherwise creating and editing clips fails:

```
cp local.pastebar-db.data local.pastebar-db.before-test.data
sqlite3 local.pastebar-db.data "DROP TRIGGER IF EXISTS trg_items_sync_insert; DROP TRIGGER IF EXISTS trg_items_sync_update; DROP TRIGGER IF EXISTS trg_items_sync_delete;"
```

This version uses the development data in the repository folder, not your real
PasteBar history. The lock and its passcode are shared with the installed PasteBar. For V15 and V16, use the
passcode you already have, or skip them.

Mark each step `[x]` if it works. If not, write down what happened.

## Part A: Windows and Mac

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
- [ ] A22. Open the developer tools (Windows: Ctrl+Shift+I, Mac: Cmd+Option+I), go to
      Network and filter by `stats.pastebar`. Turn the setting off, then copy items and
      open Quick Paste. No new requests appear.
- [ ] A23. Quit and start again. The setting is still off, and there are no requests.
- [ ] A24. Turn it on and change pages. Requests appear.

**Languages (15, 16)**
- [ ] A25. Open the language list in the menu and in User Preferences. The order is English,
      Español, Deutsch, Français, Italiano, Türkçe, 简体中文, Русский, Українська, 繁體中文.
- [ ] A26. 繁體中文 has a small image with 繁, and the other flags look the same as before.
- [ ] A27. Choose 繁體中文. The tray menu is in Chinese, and history times look like
      `5 分鐘前`, not `5分钟前`.
- [ ] A28. Switch back to your language. The tray menu follows.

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

**Everything else still works (2)**
- [ ] A29. Show and hide the main window and Quick Paste with global hotkeys.
- [ ] A30. Copy and paste from the tray menu.
- [ ] A31. Minimize, maximize, close and reopen the main window. Try "always on top".
- [ ] A32. Open the separate history window.
- [ ] A33. Add an image to a clip with the file picker, and with the drop window.
- [ ] A34. Open a link from a clip in the browser.

## Part Q: Quick Paste (12, 13, 19), Windows and Mac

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

**Window position (13)**
- [ ] Q9. Open Quick Paste with the cursor in the middle of the screen, then near each edge
      and in each corner. It opens next to the cursor and is completely visible.

With two or more monitors:
- [ ] Q10. Open it on each monitor. It always opens on the monitor with the cursor.
- [ ] Q11. Open it on one monitor, close it, and open it on the other one. Repeat a few times.
- [ ] Q12. Open it with the cursor close to the border between two monitors. It is completely
      on the monitor with the cursor.
- [ ] Q13. If your monitors have different scales, for example 100% and 150%: the window has
      the normal size on both.
- [ ] Q14. Place one monitor to the left of the main one, or above it, in the display
      settings, and repeat Q10.
- [ ] Q15. Make the window larger, close it with Escape and open it again. It has the same
      size. Repeat with the hotkey and with the close button.
- [ ] Q16. Make it as high as possible on a large monitor, close it, and open it on a smaller
      one. It fits on the screen. Back on the large one, it is high again.
- [ ] Q17. On a Mac, open it with the cursor near the Dock. It does not go behind the Dock.

## Part S: size and position of the main window (17, 18, 21), Windows and Mac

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
- [ ] S10. Minimize it again and open it with the hotkey, and on Windows with a double-click on
      the tray icon. It opens the first time.

## Part V: split view and tray menu (22, 23), Windows and Mac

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
- [ ] V8. Right after the first start of this version: if the view was split before, it still is.

**Tray icon and hotkey, while split**
- [ ] V9. With both windows open, use the show/hide hotkey. Both are hidden. Use it again: both
      are back.
- [ ] V10. Close the history window, then use the hotkey twice. Only the boards come back.
- [ ] V11. Windows: repeat V9 and V10 with the tray icon, with "Double-click toggles app
      visibility", then with "Left-click toggles app visibility".
- [ ] V12. Windows: turn on "Disable left-click context menu". A left-click opens no menu, and a
      right-click does.

**Quick Paste from the tray menu**
- [ ] V13. Click into Notepad or a browser field. Choose Open Quick Paste in the tray menu and
      press Enter on an item. It is pasted there. If not, write down which app was in front.
- [ ] V14. Choose it again while it is open. It stays open and comes to the front.

**Locked**
- [ ] V15. Lock PasteBar. The tray menu has Unlock PasteBar, and not the new commands.
- [ ] V16. While it is locked, use the Quick Paste hotkey. The lock screen opens, not the history.
- [ ] V17. Split the view, hide the history window and choose Quit in the main window's menu.
      PasteBar is gone from the tray.

## Part W: Windows only (11)

- [ ] W1. In Flow Launcher, type `12*12` and press Enter. Do this ten times with different
      numbers. There is no error or delay, and every result is in PasteBar's history.
- [ ] W2. Copy text in a browser, an editor and a terminal. Each copy is in history once.
- [ ] W3. Copy the same text twice, about half a second apart. It is starred, if that
      setting is on.
- [ ] W4. Copy an image with the Snipping Tool, and one with the Print Screen key. Each is in
      history once.
- [ ] W5. Add an app to the excluded apps and copy text and an image from it. Nothing is added
      to history. Do the same with your password manager, and switch to another window right
      after copying.

## Part M: Mac only (1)

- [ ] M1. Use Quick Paste 20 times in at least three apps, such as Notes, a browser and
      Terminal. Each item lands in the app you came from, and PasteBar does not crash.
- [ ] M2. Repeat a few times with the main PasteBar window open before you start.
- [ ] M3. Repeat with a large image.
- [ ] M4. Open Quick Paste and close it with Escape. You return to the previous app.
- [ ] M5. Copy text and a large image. Each is in history once, with the right app.

Write down the macOS version. macOS 26 is the most useful.

## Part C: restarting (2)

PasteBar cannot restart itself under `npm start`, so this part needs a built app. Quit
PasteBar first.

Windows:

```
npx tauri build --debug --bundles none
src-tauri\target\debug\PasteBar.exe
```

Mac:

```
npx tauri build --debug --bundles app
open src-tauri/target/debug/bundle/macos/PasteBar.app
```

- [ ] C1. Create a backup, then restore it. PasteBar closes and opens again by itself.
- [ ] C2. Change the data location to an empty folder. PasteBar restarts and your data is
      there.
- [ ] C3. Change it back to the default location. PasteBar restarts again.

## When you are done

Quit the test version, run `git checkout main` and start your installed PasteBar.
