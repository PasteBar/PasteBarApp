# Backlog: after 0.8.0

Written on 2026-12-03, so that the research does not have to be repeated. The structure of the code is in
[plans/2026-12-03-tauri-2-migration.md](plans/2026-12-03-tauri-2-migration.md).

| | Topic | Size | Why not in 0.8.0 |
|---|---|---|---|
| 1 | Pasting into the right app, reliably | medium | Needs tests with the real clipboard and many apps |
| 2 | Quick Paste opens at once on a Mac too | small | Done for Windows and macOS (`c3420b2d`), also tested after the Mac was asleep |
| 3 | Pasting from the main window | small, after 1 | Uses the same code as 1 |
| 4 | Sync between devices | large | Unfinished, and its database changes break older versions |
| 5 | Requests from users | small to large | New features |
| 6 | Known limits and loose ends | small each | Rare |

## 1. Pasting

### How it works today

- `VKey.press_paste()` in `src-tauri/libs/inputbot` sends the keys.
  - **Windows** (`src/windows/mod.rs`, `send_paste_input`): four separate `SendInput` calls: Ctrl down, V down, V up, Ctrl up, with the key codes `0xA2` and `0x56`.
  - **macOS** (`src/mac/mod.rs`): key code of V with the Command flag, 50 ms, release, 100 ms.
- `paste_clipboard`, `copy_paste*`, `run_form_fill` and `simulate_key_press` in `src/commands/clipboard_commands.rs` call it. All of them answer "ok", also when nothing was pasted.
- **Quick Paste** (`quickpaste_hide_paste_close` in `quick_paste.rs`): hide the window, give the focus back (macOS hides the whole app), wait a fixed 200 ms, copy, paste, close.
- **Tray menu** (`paste` in `tray.rs`): a fixed wait of **3 seconds on Windows**, so that the user can click into the target. Since 0.8.0 on its own thread, so the windows keep working. If something else is copied in these 3 seconds, that is pasted.
- **Main window:** the interface counts down `copyPasteDelay` seconds (2 by default on Windows), and the user clicks into the target in the meantime.

### Problems

1. **Keys that are still held.** The user often still holds Ctrl+Shift or Alt from the hotkey. Then the target gets Ctrl+Shift+V or Alt+Ctrl+V instead of Ctrl+V. Nothing releases them today.
2. **The target is not known.** PasteBar does not remember which window was in front, and does not check it before pasting. If the user switches apps, or another PasteBar window gets the focus, the text lands there (left open in #341). After opening Quick Paste from the tray menu, the taskbar was in front, not the app.
3. **Fixed waits** are too long on fast computers and too short on slow ones.
4. **Failures are silent.** Windows does not let a normal program send keys to one that runs as administrator. On macOS, password fields can block them. The user sees "pasted".
5. **macOS with Dvorak, Colemak and similar layouts.** The key code of V is the position of V on a US keyboard, and another letter is there. Cyrillic and similar layouts should work, because apps fall back to the Latin letter. On Windows the code means the letter, so there is no problem. Needs a test.
6. `paste_clipboard` waits for `delay` **twice**. The interface always passes 0, so nobody notices. Remove one.

### What to build

1. **One module** for pasting that all places use, with a result that says what happened: pasted, only copied and why, or failed.
2. **Remember the target** when PasteBar comes to the front: the window (`GetForegroundWindow`) on Windows, the process of the frontmost app (`NSWorkspace.frontmostApplication`) on macOS. Not windows of PasteBar, and not the taskbar (`Shell_TrayWnd`, `NotifyIconOverflowWindow`, `TopLevelWindowForOverflowXamlIsland`): keep the one before.
3. **Before pasting,** check what is in front:
   - the target, or another app that the user chose on purpose: paste
   - a window of PasteBar, or the taskbar: bring the target back (`SetForegroundWindow`, or `activateWithOptions:`), wait up to about 50 ms, check again, and try a second time
   - the target is gone: only copy, and tell the user. The texts `quick_paste_copied_only` and `quick_paste_failed` exist already.
4. **Release Shift, Alt, Win/Command and Ctrl first,** wait about 30 ms, then send the keys in **one** `SendInput` call, so that nothing gets in between. Always release the modifier, also after an error. If only the release fails, the paste still worked.
5. **Wait for the state, not for a time:** poll until the target is in front, up to a limit, instead of 200 ms and 3 s. About 60 ms between writing the clipboard and pasting lets slow programs notice the change.
6. **Run as administrator:** compare the integrity level of the target with ours (`OpenProcessToken`, `TokenIntegrityLevel`). If it is higher, only copy and say so.
7. **macOS layouts:** find the key code that gives "v" in the current layout (`TISCopyCurrentKeyboardLayoutInputSource`, `UCKeyTranslate`), and use 9 if there is none.
8. **Option: put the old clipboard back after pasting,** about 150 ms later. Off by default. Text only is easy. Images and formatted text have to be saved completely or not at all, and PasteBar must not add its own restore to the history.

Must keep working: images, formatted text, Enter/Tab after pasting, forms with several fields, sequences of pinned items, copy-only mode, the countdown, and the clipboard capture (it skips what PasteBar writes).

A ready-made library for the keys is `enigo`. With it, always send V by its code (`Key::Other(0x56)` or `Key::Other(9)`), never as a character: on a Russian layout it types "v" instead of pasting.

### How to test

- **Windows:** Notepad, a browser field, Word, Windows Terminal (Ctrl+V and Ctrl+Shift+V), VS Code, a program started as administrator, Remote Desktop.
- **macOS:** Notes, Safari, Terminal, a password field, Stage Manager, full screen, two desktops.
- With Ctrl+Shift+V as the hotkey, still held while pressing Enter. With Russian, German, French and Dvorak layouts.
- Switch apps during the wait. Close the target. Open Quick Paste from the tray menu.
- Large images, and 20 pastes in a row.

## 2. Quick Paste opens at once on a Mac too

**Done for Windows and, since `c3420b2d`, macOS in 0.8.0** (`quick_paste.rs`): the next window is made in the background and stays hidden. Its page has only loaded its program, and starts when the window opens. Measured on a fast PC with the release build and 500 history items, from the command to the list:

| | Time |
|---|---|
| Before | 257 ms, of which the window was empty for about 190 ms |
| Without the boards and the code editor in its program | 219 ms (also on a Mac) |
| Prepared window | 59 ms, for about 29 MB of memory |

The first one is prepared 5 seconds after the start if Quick Paste has a hotkey, otherwise after the first use.

**For the Mac** this is done (see TESTING-0.8.0.md, Results on a Mac). Checked there: the hidden window does not bring PasteBar to the front while the user types elsewhere, the app is still hidden to give the focus back (`return_focus_to_previous_window`), and a page that does not answer within a second is replaced without hiding PasteBar or showing the main window (`IS_REPLACED`). After the Mac was asleep it passed too (tested by the owner).

**Even smaller:** half of the 1.9 MB that Quick Paste loads are the texts of all ten languages.

**Related:** #305 and #308 ask for an overlay that does not switch apps on macOS (Stage Manager). That needs a panel that does not activate the app (`NSPanel` with `nonactivatingPanel`). If it is built, the target keeps the focus, and most of topic 1 is simpler on macOS.

## 3. Paste from the main window

#332 and #318: double-click or a button pastes into the app used before, and closes or hides PasteBar, as Quick Paste does. With topic 1 this is: remember the target, hide the windows, paste. As an option, next to `copyPasteDelay`. #318 also asks to close the window when clicking outside, and for shortcuts to switch tabs.

## 4. Sync between devices (#116, partly #127)

Branch `v2/sync-client-data-db-level-encryption` (also the tag `archive/*`), last change 2026-02-27, about 3,500 lines in `src-tauri/src/sync`. Read there: `docs/sync/README.md`, `docs/plans/2026-02-26-device-sync-and-encryption.md`, `Device_Sync_and_Encryption_Implementation_Review.md`.

**Exists:** pairing, keys and encryption, change log with clocks (HLC), cursors, snapshots, pending and failed changes, a list of missing images, device window.

**Does not work:** history sync and pings. The review in the branch explains it: everything is sent as UDP broadcast. Packets of 48 KB get lost, and with several network adapters the broadcast leaves through the wrong one.

**Plan from that review:** a small HTTP server in the app (`axum`) and `reqwest` as the client, mDNS only to find addresses, the existing encrypted envelope for all bodies, images fetched separately by their hash.

**Before it can be merged:**
- The triggers call `sync_triggers_disabled()`, which only this version of PasteBar defines. **An older version that opens the database can then no longer create or edit clips.** This happened in the development database. Create the triggers when sync is turned on and drop them when it is turned off, so nothing changes for people who do not use sync.
- Triggers exist only for `items`. History, collections and tabs need a decision.
- Excluded apps, masked text and locked collections must never leave the device by accident.
- Port to Tauri 2: commands, events, permissions, and the firewall question of Windows at the first start of the server.

## 5. Requests from users

| Issue | Request | Notes |
|---|---|---|
| #330 | A second click must not confirm a delete | Done in 0.8.0, as a setting |
| #290 | Move or copy several selected clips to another board or tab | Done in 0.8.0: Copy To / Move To in the menu of the selection |
| #326 | Mask text copied from chosen apps, such as KeePass | Since 0.8.0 the app that copied is known also when it is in the background (Windows). A third choice next to "exclude": save it masked. Also respect `ExcludeClipboardContentFromMonitorProcessing`, `CanIncludeInClipboardHistory` (Windows) and `org.nspasteboard.ConcealedType` (macOS), which password managers set |
| #336 | No second history entry with Markdown (Joplin) | Done in 0.8.0, as a setting |
| #328 | Paste as plain text | Pasting from PasteBar is already plain. Say so in the help, or add a hotkey "paste as plain text" |
| #308, #305 | Bar or overlay for Quick Paste | See topic 2 |
| #327 | Newest history item at the bottom | Open question of how it should scroll |
| #215 | ArcGIS cannot paste while PasteBar runs | Probably the same cause as #323, which is fixed in 0.8.0. Ask for a new test first |
| #307 | Tray menu sometimes does not open (Windows 10) | In an automatic test, the menu of the old version opened only 5 of 9 times on repeated clicks, and the one of 0.8.0 every time. Ask for a new test |
| #301 | PasteBar does not start, without a message | Possibly it was running, and starting it again did nothing. In 0.8.0 that opens the window. If it really cannot start, there is a message and a log. Ask for a new test |
| #364 | macOS: a hotkey stops working after a few uses, some 3-key combinations never work | Hotkeys rewritten in 0.8.0 (registered in Rust on the main thread, the old one released when a new one is saved), but the old cause was never found. Still to do: use a free combination (Command+Control+V / P) many times on a Mac, after sleep and after changing it (TESTING-0.8.0.md R39 to R42). The issue is closed with a request to reopen |
| #317, #295 | Hotkeys | Fixed with the new hotkeys in 0.8.0. Ask for a test with `Ctrl+ù` |
| #319 | "System" theme is always dark on Windows 11 | Worked in all four combinations on Windows 11 26H1 ARM64. Tauri 2 reads the setting in another way. Ask the reporter (IoT Enterprise LTSC 24H2, build 26100) |
| #300 | Update winget | With every release |
| #127 | Google Drive, tags | Not decided |

## 6. Known limits and loose ends

**Images**
- If the file of an image is missing, a placeholder image is copied and reported as copied (`IMAGE_NOT_FOUND_BASE64` in `clipboard_commands.rs`). Return an error and show it.
- Files left over from deletions before 0.8.0 are still on disk (#331). Add a clean-up that deletes only files no history item and no clip uses. `services/image_files_service.rs` already decides that for one file. Show the size first, and make a backup or ask.

**Windows**
- Moved and then maximized within one second: unmaximizing goes back to the place before the move.
- A window wider than its monitor can open maximized on the next one.
- macOS with a Retina and a normal monitor: a maximized window can open on the other one, because saved positions are in pixels of the monitor. Save points instead, and convert old files.

**Clipboard (Windows)**
- Programs without a window, and those that copy through WebView2, are not recognized when they copy in the background. For WebView2, the parent process of `msedgewebview2.exe` is the app.

**Quick Paste and history**
- Quick Paste stays open, the same search is made again, and something that matches was copied in between: Enter right after typing can take the first result from before.
- A board clip made from a history item with masked words shows the real value next to the label (`items_commands.rs` copies `has_masked_words`, `ClipCardBody.tsx` shows the saved text).
- Copying a text again that is already in the history keeps its old mark for masked words, because a duplicate only updates the time (`history_service.rs`).
- The tray menu and the list mask words that overlap each other in different ways.
- A Quick Paste window that is open while the language changes keeps its language. The next one has the new one.
- macOS: an "Always on Top" window comes back above a floating window of another app that was above it.
- macOS: switching to another app in the 200 ms before Cmd+V, or while a large image is copied, pastes into that app. Remember the app from before Quick Paste, and check it before the keys are sent (`quickpaste_hide_paste_close`).
- macOS: locking PasteBar in the moment in which Quick Paste opens can skip its clean-up, because `open_window` sets `Phase::Open` before the close handler exists.
- macOS: joining and splitting the windows while Quick Paste is open gives the new history window the place of the old one.
- A search shows at most 100 results. If the last one is selected and another match is copied, the one before it is selected. Keep the selected ID.
- With auto-update off, loading older history gets slower after thousands of new copies. Load after the last shown item (`updated_date`, ID) instead of by position.

- History items that are chosen in the tray menu go through the global templates, because `tray.rs` uses the same code for clips. In the windows they do not.
- Maximum number of history items: with auto-update off, deleted items stay visible in the list until it is loaded again, as with Auto-Clear. The number is checked after each copy by sorting the items that can be deleted, which is fast enough for 10,000.
- "Skip a second copy of the same text": Markdown tables without `|` at the edges, code blocks with indented fences, and two copies within 50 ms are not recognized as the same text.
- Date and time in clips: no badge for `{{date}}` in clips that have links. Copying is right.

**Several open clips**
- The find shortcut prefers a board clip to a pinned one that was opened later. Turning the option off right after deleting a clip in another collection can close one too many.

**Usage statistics:** counts that are slightly wrong, all listed in #342. Decided: not worth more work.

**Texts**
- Missing in `test/0.7.1`: German 87, French 97, Italian 91, Russian 109, Turkish 94, Ukrainian 107, Simplified Chinese 100. Traditional Chinese is complete. Spanish: `esES/settings.yaml` cannot be read by a strict YAML reader (near line 138), so it could not be counted. Fix that first.
- Copy the new texts since #344 to the `pastebar-localization` repository (several open clips, joining windows, usage statistics, hotkeys).
- To ask a native speaker: Traditional Chinese for New (新建立 or 新), Found (已找到 or 結果) and Usage statistics (使用統計資料 or 使用狀況統計). Turkish "Pano Penceresi" for the boards window, because "pano" also means clipboard.
- `ClipEditWebScraping.tsx` has an untranslated `placeholder="Replace Value"`.
- `esES` and `zhCN` are not locales that `Intl.PluralRules` knows, so i18next uses the text without `_one`/`_other` for them (Spanish shows the plural for 1). `ptBR` is mapped to `pt-BR` in `locales.ts` since 0.8.0; the same mapping for `es-ES` and `zh-CN` changes texts that users of those languages see, so check their `_one` texts first.
- The ten languages before 0.8.0 keep `lang="en"` on the page, so screen readers read them with an English voice. The four new ones set their own (`DOCUMENT_LANGUAGES` in `locales.ts`). For the others, check spellcheck and Chinese fonts first.
- Copy To / Move To > Board, in the menu of one clip and of selected clips: a board with sub-boards is chosen by clicking its name, which also opens its sub-boards. On a touch screen a tap meant to open the list chooses the board; by keyboard the board itself cannot be chosen. Better: the board as the first item in its own submenu.
- Copy To / Move To of selected clips: a failed save of the order is only logged (`useUpdateMovedClipsInCollection` uses `mutate`, and `update_moved_clips_in_collection` returns "ok" also when a row fails), as everywhere clips are moved. A clip moved by hand onto the target board while a long copy runs can be put back, because the order is computed from the clips before the copy.
- Native speakers for the machine-translated texts: lists in `pastebar-localization/review/`. Dutch is mostly machine-translated (the contributor's files were mostly the English template).

**Hotkeys**
- Windows: if another app already has a combination, it gets the keys, and the recording sees nothing. A message "Nothing arrived, another app may use these keys" after a few seconds would help.
- macOS: two apps can have the same hotkey, and the system does not say so.
- An input method that hides the key, together with a keyboard that is not QWERTY, can register the wrong key.

**Tray menu**
- `&` in a name is shown as an underlined letter (Windows) or not at all (macOS): "Tom & Jerry". Write `&&` in `build_items` of `tray.rs`. The old version had the same problem.

**macOS**
- The app menu has no Cut, so Cmd+X may not work in text fields. Add `.cut()` in `main_window.rs`.

- A form clip that is pasted (tray menu in paste mode, or a board clip) gets one more Cmd+V / Ctrl+V after the form, because `copy_clip_item` answers `ok` for a finished form and `copy_paste_clip_item_from_menu` and `copy_paste_clip_item` then paste. That pastes the last field once more, and on a Mac without the accessibility permission a form that only opens a link shows the dialog. Let a finished form answer its own value and skip that paste.
- Clips wait for their paste on their own, because they can run a command. A clip and another item that are chosen within 3 seconds can both paste the second one. Solve it together with topic 1.

**Moving the data to another folder** (`data_folder_service.rs`)
- What is copied during the move is missing in the new folder. Stop the capture until the new database is open.
- If the new folder already has PasteBar data and the move fails at the end, its database stays, but its images can be the newer ones.

**Backup**
- `create_backup` copies the database file while it is in use. A copy during a write could be damaged. Use `VACUUM INTO` or the backup function of SQLite.
- Clearing the history deletes all its image files first, and then the items. An image copied in that moment can lose its file.

- Settings file: somebody who edits it can give both hotkeys the same keys, or use a media key. Then one of them does not work, and has to be set again. The import reads the file on the main thread, because the check of the hotkeys needs it, so a file on a very slow network drive stops the windows for a moment.

**Update from 0.7.0**
- 0.7.0 starts one installation for each time it looked for updates. Normally the first one ends PasteBar, and the others with it. On a very fast connection, a second installer can show "Error opening file for writing". Abort is right, because the first one worked.

**Code**
- Commands return errors as text, and some return "ok" or an error in the same text. One error type would be cleaner, but the pages compare these texts.
- 408 TypeScript errors are known and hidden, because `npx tsc --noEmit` stops earlier with TS6305. Fix the project references, then lower the number step by step, and check it in pull requests.
- The local copies `inputbot`, `auto-launch` and `mid-hardware-id` could be replaced. `inputbot` goes away with topic 1. `tray-icon` has one changed line (see `get_tray_rect`). It could be offered to its project.
- Tauri 2.13 needs Rust 1.94.
- Ctrl+P still opens the print dialog while a text field in the embedded support form has the focus. The page does not get its keys. It needs the setting of the webview for browser shortcuts, which also turns off zoom and others.
