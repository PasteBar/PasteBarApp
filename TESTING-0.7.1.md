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
| 12 | Traditional Chinese is complete | The tray menu was English, times were in Simplified Chinese, and 77 texts were missing | | #344 |
| 13 | Pull requests are built on Windows and macOS | No automatic build | | #340 (merged) |

Already on `main` since 0.7.0: Traditional Chinese and a global hotkey fix (#333), and
missing list keys in Quick Paste (#339).

Not included: device sync, Tauri 2, and the "System" color theme on Windows 11 (#319).
The theme will be checked after the move to Tauri 2.

## Start the app

Quit the installed PasteBar first. Only one copy can run.

**Windows**, in the repository folder:

```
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
PasteBar history. Do not set an app lock or PIN: passwords are shared with the
installed PasteBar.

## Part A: Windows and Mac

Mark each step `[x]` if it works. If not, write down what happened.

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

**History (7, 8, 9)**
- [ ] A13. Select a history item with the keyboard, then click in the search field and
      type a word. Every letter goes into the field.
- [ ] A14. Copy two images. Filter history by images and delete one of them. It
      disappears right away, and the other one stays.
- [ ] A15. Look in `clipboard-images` in the repository folder. The deleted image's file
      is gone, and the other image still opens in PasteBar.
- [ ] A16. Add a history image to a board as a clip, then delete the image from history.
      The clip still shows its image.
- [ ] A16b. Duplicate a clip that has an image and delete the original. The duplicate can
      still be copied and pasted as an image. Repeat, and delete the duplicate instead.
- [ ] A16c. Star one image in history, then clear recent history and keep starred items.
      The starred image is still there and opens. The files of the others are gone.
- [ ] A17. Search for a word and delete one result. It disappears right away.
- [ ] A18. Search in Quick Paste, then delete one of those items in the main window. It
      disappears from Quick Paste, and the same item stays selected.

**Usage statistics (10)**
- [ ] A19. Open User Preferences and find "Usage statistics". The text is clear.
- [ ] A20. Open the developer tools (Windows: Ctrl+Shift+I, Mac: Cmd+Option+I), go to
      Network and filter by `stats.pastebar`. Turn the setting off, then copy items and
      open Quick Paste. No new requests appear.
- [ ] A21. Quit and start again. The setting is still off, and there are no requests.
- [ ] A22. Turn it on and change pages. Requests appear.

**Traditional Chinese (12)**
- [ ] A22a. Open the language list in the menu and in User Preferences. 繁體中文 has a
      square with 繁, and the other flags look the same as before.
- [ ] A22b. Choose 繁體中文. The tray menu is in Chinese, and history times look like
      `5 分鐘前`, not `5分钟前`.
- [ ] A22c. Switch back to your language. The tray menu follows.

**Everything else still works (2)**
- [ ] A23. Show and hide the main window and Quick Paste with global hotkeys.
- [ ] A24. Copy and paste from the tray menu.
- [ ] A25. Minimize, maximize, close and reopen the main window. Try "always on top".
- [ ] A26. Open the separate history window.
- [ ] A27. Add an image to a clip with the file picker, and with the drop window.
- [ ] A28. Open a link from a clip in the browser.

## Part A2: Windows only (11)

- [ ] W1. In Flow Launcher, type `12*12` and press Enter. Do this ten times with different
      numbers. There is no error or delay, and every result is in PasteBar's history.
- [ ] W2. Copy text in a browser, an editor and a terminal. Each copy is in history once.
- [ ] W3. Copy the same text twice, about half a second apart. It is starred, if that
      setting is on.
- [ ] W4. Copy an image, for example with the Snipping Tool. It is in history once.
- [ ] W5. Add an app to the excluded apps and copy from it. Nothing is added to history.

## Part B: Mac only (1)

- [ ] B1. Use Quick Paste 20 times in at least three apps, such as Notes, a browser and
      Terminal. Each item lands in the app you came from, and PasteBar does not crash.
- [ ] B2. Repeat a few times with the main PasteBar window open before you start.
- [ ] B3. Repeat with a large image.
- [ ] B4. Open Quick Paste and close it with Escape. You return to the previous app.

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
