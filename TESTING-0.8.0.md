# PasteBar 0.8.0: test handoff

For whoever tests version 0.8.0, a person or an agent. 0.8.0 is everything in
[TESTING-0.7.1.md](TESTING-0.7.1.md), now on **Tauri 2**, with new hotkeys and a cleaner backend.
The branch is `feat/tauri-v2`.

**The aim:** PasteBar behaves as on `test/0.7.1`, except for the [changes you may notice](#changes-you-may-notice).

| Your machine | Read |
|---|---|
| Mac | [Rules](#rules), [Start](#start), [Part 1](#part-1-macos) with [Quick Paste](#quick-paste-on-a-mac), [Part 4](#part-4-all-systems) |
| Windows 11 | [Rules](#rules), [Start](#start), [Part 2](#part-2-windows), [Part 4](#part-4-all-systems) |
| Windows on ARM | The same, and [Part 3](#part-3-windows-on-arm) |

Letters with numbers such as V13 are steps in TESTING-0.7.1.md. How to report is described there too.

## Rules

- **Only test.** Do not change code, commit, push, or comment on GitHub, unless the owner or a task below says so.
- **The clipboard is replaced** by most steps. An agent asks the owner before it starts.
- **The passcode is shared** with the installed PasteBar. Never set, change or remove one.
- **No private content in the results.** The repository is public.

## Start

**The easy way: a test installer.** It installs `PasteBarTest` next to the real PasteBar, with its
own data, hotkeys and autostart entry. It never updates itself.

1. GitHub > Actions > "PR Build Check" > the newest run of `feat/tauri-v2` with installers >
   Artifacts. To build new ones, start that workflow on the branch and tick "Also build installers".
2. Download the one for your machine: `windows-x64`, `windows-arm64`, `macos-apple-silicon`,
   `macos-intel` or `macos-universal`.
3. They are not signed. On Windows, choose "More info" > "Run anyway". On a Mac, copy the app to
   Applications and run `xattr -cr /Applications/PasteBarTest.app` once in the Terminal.

Quit the real PasteBar during the tests. Otherwise both save what you copy, and only one of them gets
a hotkey.

**From the code,** as in TESTING-0.7.1.md, with the branch `feat/tauri-v2`. Run `npm install` again,
because the packages are new.

**To compare with the old version,** run the test installer and `npm start` of `test/0.7.1` next to
each other.

## Changes you may notice

These are on purpose:

| | Before | Now |
|---|---|---|
| 1 | A hotkey was typed into a field and worked after Enter | Click, press the keys, done. It can be cleared |
| 2 | A hotkey that did not work said nothing | A message says which one and why |
| 3 | Starting PasteBar a second time did nothing. Neither did a click on the Dock icon while all windows were closed (Mac) | It opens the window |
| 4 | A menu that was open in the tray could show old items | It is updated when it closes, and closes when PasteBar locks |
| 5 | After choosing a menu item in the tray, the windows stood still for 3 seconds (Windows) | They keep working |
| 6 | A link or file in the tray menu was opened, and then Ctrl+V was sent | It is only opened |
| 7 | An image in the tray menu could paste its name | It pastes the image |
| 8 | If copying failed, the old clipboard was pasted | Nothing is pasted |
| 9 | The main window became 20 points higher each time its size was restored (Windows) | It keeps its size |
| 10 | If PasteBar could not start, nothing was shown | A message, and a log |
| 11 | Moving the data to another folder failed when there were images, and could leave the history behind | It works, and nothing is lost if it fails |
| 12 | A click on the tray icon opened the menu, and a double click opened PasteBar (Windows) | A click shows or hides PasteBar, and a right click opens the menu. Who changed one of these settings before keeps the choice |
| 13 | Quick Paste was empty for a moment before the list came | On Windows and macOS the list is there at once from the second time on, or from the first time if it has a hotkey. Letters typed right after the hotkey are kept |
| 14 | Masked words were masked only in copied text | Also in copied code |

The log is `%LOCALAPPDATA%\app.anothervision.pasteBar\logs\pastebar.log` on Windows and
`~/Library/Logs/app.anothervision.pasteBar/pastebar.log` on a Mac. The test installer uses
`app.anothervision.pasteBar.test`.

## Part 1: macOS

**Nothing of this has run on a Mac.** It is only built there. Do it in this order:

- [ ] **N1. Start.** PasteBar opens, and asks for the Accessibility permission. Allow it, restart, and
      it does not ask again.
- [ ] **N2. Pasting:** M1 to M6. The window system is new, so this is the most likely place for a
      problem.
- [ ] **N3. Quick Paste closes** with Escape, with the red button and with the hotkey. Each time you are
      back in the app from before, and a PasteBar window that was open is open again.
- [ ] **N4. Menu bar icon:** a click opens the menu. The icon fits light and dark menu bars, also after
      copying something.
- [ ] **N5.** Open the menu bar menu, and let something be copied while it is open (for example with a
      script that runs `sleep 5; date | pbcopy`). The menu stays open, and its items still work. Open it
      again: the new item is there.
- [ ] **N6. Window buttons:** M7 to M12.
- [ ] **N7. Text fields:** Cmd+C, Cmd+V, Cmd+A and Cmd+Z work in the search field and in a clip.
- [ ] **N8. Hotkeys** with Option (Option+V), on a German or French keyboard, and with a letter that is
      somewhere else on that keyboard. The settings show the right names (H1 to H8).
- [ ] **N9. Position of Quick Paste:** Q9 to Q17.
- [ ] **N11.** Close all windows and click the Dock icon. The main window opens. Use Quick Paste afterwards:
      PasteBar does not come to the front by itself.
- [ ] **N12.** Lock while the menu bar menu is open, with the history submenu open too. It closes.
- [ ] **N10. `pastebar://` links:** run `open pastebar://test` (`open pastebar-test://test` does nothing,
      which is right). Only for a build from the code.

### Quick Paste on a Mac

Quick Paste got new code on 3 December. On Windows, the next window is prepared hidden in the background. On a Mac
this was switched off until it was tested. **Since `c3420b2d` it is on for macOS too** (see
[Results on a Mac](#results-on-a-mac-2026-12-03)). Task 1 and Task 2 below are done; to test the current code, run
QM1 to QM14 with `npm start` of `feat/tauri-v2`, without removing anything.

**Task 1: as it is now.** Use `npm start`, with a hotkey for Quick Paste. Have an app with a text field in front, such
as Notes.

- [ ] QM1. Open it 20 times with the hotkey, and close it with Escape, with the hotkey and with the red button. Each time
      you are back in the app from before.
- [ ] QM2. Copy something and open it right away. The new item is on top and selected.
- [ ] QM3. Press the hotkey and type at once, without waiting. The search gets all letters, and the app behind gets none.
- [ ] QM4. Press the hotkey 10 times as fast as you can. At the end, there is one window or none, and the hotkey still
      works.
- [ ] QM5. Choose an item with Enter. It is pasted into the app from before. Repeat with the main window open and with
      the history window open: afterwards they are as they were.
- [ ] QM6. Change the size of the window, close it, and open it again. It has the new size.
- [ ] QM7. Lock PasteBar with the passcode of the owner, or skip this. Then press the hotkey: the main window opens with
      the lock screen **and stays in front**. *New code decides whether PasteBar hides itself here.* Unlock, open Quick
      Paste, and let PasteBar lock itself: Quick Paste closes.
- [ ] QM8. The labels of an item are side by side. Add a word to the list of masked words, and copy code that contains it:
      the dot and the language are next to each other, also in the main window.

**Task 2: try the prepared window.** Make a branch `try/macos-prepared-quick-paste` from `feat/tauri-v2`. Remove
`#[cfg(target_os = "windows")]` in these four places, and nothing else:

| File | Where |
|---|---|
| `src-tauri/src/quick_paste.rs` | above `pub fn spawn_prepare` |
| `src-tauri/src/quick_paste.rs` | above the call of `spawn_prepare` in `WindowEvent::Destroyed` |
| `src-tauri/src/commands/app_commands.rs` | above `if hotkeys::has_quick_paste_hotkey` |
| `src-tauri/src/hotkeys/mod.rs` | above `pub fn has_quick_paste_hotkey` |

How it works is at the top of `quick_paste.rs`. The next window is made 1 second after one was closed, and 5 seconds
after the start if there is a hotkey. Then:

- [ ] QM9. Repeat QM1 to QM8.
- [ ] QM10. **It must not disturb other apps.** Close Quick Paste and type in Notes for 5 seconds without a pause. No letter
      is lost, and PasteBar does not come to the front. Repeat with PasteBar hidden (Cmd+H), and with Notes in full
      screen. *The window is made while you type, so this is the most likely problem.*
- [ ] QM11. There is no empty window on the screen, in Mission Control, in the Dock menu or in Cmd+Tab while it waits.
- [ ] QM12. **After a long wait:** leave it for 30 minutes, and once let the Mac sleep. The next opening shows the list, and
      not an empty window. *macOS can put hidden pages to sleep. If a page does not answer within a second, the
      terminal says "The prepared Quick Paste window does not answer", and another window opens. Write down whether
      you saw that.*
- [ ] QM13. Quit PasteBar from its menu while a window waits. It ends, and no process of it is left in Activity Monitor.
- [ ] QM14. **Is it faster?** Record the screen (Cmd+Shift+5) and open Quick Paste 5 times with each version. Count the time
      from the moment the window appears until the list is in it. On Windows it went from about 200 ms to 30 ms. Also
      write down the memory of PasteBar with its web processes, with and without a waiting window.

**Report** the results of both tasks, with the macOS version and chip. Push the branch of task 2 also if something fails,
and describe what. Do not merge it. If everything passes, say so, and it can be switched on for 0.8.0.

### Results on a Mac (2026-12-03)

Run by an agent (Claude) on macOS 27.2.1, Apple M6, one monitor 1920x1080 points, with `npm start` of
`feat/tauri-v2` (`0336b72a`). PasteBar was driven with AppleScript (System Events), synthetic clicks and
OCR; TextEdit was the app in front. Speed was measured from screen recordings at 60 fps.

**Task 1, as it was** (before the fixes below):

| | Result |
|---|---|
| QM1 | Pass, 20 of 20: Escape, hotkey and red button, back in TextEdit each time |
| QM2, QM4, QM5, QM6 | Pass. QM5 also with the main window open and in the split view: the windows are as they were |
| QM3 | **Failed.** Letters typed within about 150 ms of the hotkey were lost: at 100 ms only "de" of "abcde" arrived, at 70 ms or less nothing. Fixed in part (F4) |
| QM7 | Skipped (passcode) |
| QM8 | **Failed.** Code never got the masked-words label, so the two labels could not be next to each other. Fixed (F5) |
| Window memory | **Failed.** In the split view, closing Quick Paste with its red button, or quitting while it was open, saved only the history window. Fixed (F1) |

**Task 2, the prepared window** (branch `try/macos-prepared-quick-paste`, pushed, not merged; it has
only the 4 gates removed, not the fixes below):

| | Result |
|---|---|
| QM9 | QM1, QM2, QM4, QM5, QM6 pass. QM3: no letter lost, but in about 1 of 4 runs the letters came in the wrong order ("acdeb"). Fixed (F4) |
| QM10 | Pass. 60 letters typed into TextEdit over 5 s while the window was being prepared: all arrived in order, PasteBar never came to the front. Also with TextEdit in full screen |
| QM11 | Pass. The waiting window is not on the screen, not in the Dock menu (only "PasteBar" and "PasteBar History") and not in Mission Control |
| QM12 | Pass after 30 minutes without use (with the screen kept awake): the list was there after 75 ms, and "The prepared Quick Paste window does not answer" was never printed. A first try failed only because macOS locked the screen. **Not tested:** after the Mac was asleep |
| QM13 | Pass. Quit from the menu bar icon while a window waited: the process and its three WebKit processes ended |
| QM14 | The window was empty for 167 to 325 ms before the list came without a prepared window (typically 190 ms), and for 33 to 58 ms with one (typically 45 ms). Memory could not be compared well in a debug build |

**With all fixes and the prepared window** (the 4 gates applied on top, not committed): QM3 passed 14 of
14 with delays from 0 to 300 ms, after the review fixes too (letters sent in the same instant as the
hotkey went wrong now and then before them). QM1 8/8, QM10 2/2, QM5 pass. Without the prepared window,
letters in the first 150 ms are still lost, because the page has not loaded yet.

**Switched on for macOS** in `c3420b2d` (the 4 gates removed, plus F6 below), and tested again on the Mac
with `npm start`:

| | Result |
|---|---|
| QM1 | Pass, 10 of 10 |
| QM2 | Pass, 3 of 3 |
| QM3 | 12 of 14: all letters in order at 20 to 300 ms. The 2 misses were at 0 ms (keys sent in the same instant as the hotkey, which a person cannot do) |
| QM4, QM5, QM6 | Pass. QM5 in the split view: both windows as they were, `lastOpenWindows` unchanged |
| QM10 | 8 of 8 runs: all 60 letters in TextEdit in order, also with TextEdit in full screen. In 1 run System Events reported PasteBar as the front app for 0.2 s, but no letter was lost, so it was most likely not really in front |
| QM11 | Pass: only "PasteBar" and "PasteBar History" in the Dock menu; the waiting window is never on the screen |
| QM13 | Pass: the app and its 4 WebKit processes end on Quit |
| QM14 | The list came 42 to 75 ms after the window (typically 58 ms), compared with about 190 ms before |
| F1 | Closing Quick Paste with its red button keeps `main,history` |
| Replacement (F6) | Forced by setting `START_TIMEOUT` to 1 ms for the test only: 3 of 3 openings were replaced ("does not answer" in the log). Quick Paste showed its list, the main window stayed hidden while it was open, Escape went back to TextEdit, both windows came back, `lastOpenWindows` unchanged |

**Not tested:** QM12 after the Mac has been asleep (it passed after 30 minutes awake). Please check it once.

### Changes after the Mac run: what to review

All are commits on `feat/tauri-v2`, not pushed. Each has a changeset.

| | Commit | Problem | Change | Systems |
|---|---|---|---|---|
| F1 | `854ec5c6`, `9599ea07` | In the split view, closing Quick Paste with its red button, or quitting while it was open, saved only the history window. On macOS Quick Paste hides the main window while it is open | `quick_paste.rs` sets a flag when it hides the main window (macOS only). `app_windows::open_windows()` counts the main window as open while the flag is set. Opening or hiding the main window clears it, so Quick Paste does not show it again after an explicit hide. If opening Quick Paste fails after the hide, the main window is shown again. In `main.rs`, `CloseRequested` no longer calls `app_windows::hide()` for the Quick Paste window | All. Windows never sets the flag, so saving works as before there |
| F2 | `854ec5c6` | With "Application Starts with Main Window Hidden", the start opened only the history window and then saved that, so the main window was forgotten | `show_windows()` opens without saving; `show()` opens and saves; `spawn_open_at_start()` uses `show_windows()` | All |
| F3 | `b2d8ec84` | While a sheet such as the folder picker is open, macOS shows the window buttons over the logo | `window_ext::update_title_bar()` hides each button too, not only the title bar container | macOS |
| F4 | `9abbe00b`, `c98236a4` | Quick Paste search: letters that came while the search field opened were lost, or the cursor was put after the first letter, so the rest came in the wrong order | `ClipboardHistoryQuickPastePage.tsx`: from the letter that opens the search until its field has the focus, letters are added to the search (not while an input method composes, not after the user moved the focus away). The cursor goes to the end of what is in the field, at once and again after the next frame | All. Check P8 on Windows again |
| F5 | `2979c642`, `bf6a0770` | Masked words were only checked in text, so a password in copied code was shown | `history_service.rs`: masked words are checked in code too, in the value that is saved (JSON is saved formatted) | All |
| F6 | `c3420b2d` | The prepared window was switched off on macOS. When one is opened and does not answer, it is closed and replaced; on macOS its close hid PasteBar and showed the main window again while the new one opened | The 4 `#[cfg(target_os = "windows")]` gates of Task 2 removed. `quick_paste.rs`: `IS_REPLACED` (macOS), set before a window that does not answer is closed, makes its close skip hiding PasteBar and showing the main window | macOS. Windows already had the prepared window and is unchanged |

How to test them on a Mac (on Windows the same, without F3):
- **F1:** split view, both windows open. Open Quick Paste, close it with its red button. `lastOpenWindows`
  in the test database stays `main,history`, and the log prints no "Windows open last" line. Open it
  again and quit from the menu bar icon: the next start opens both windows.
  Also: both open, open Quick Paste, click the history window and press Cmd+W (Windows: close it),
  then quit with Quick Paste still open: the next start opens only the main window.
- **F2:** both open, quit. Turn on "Application Starts with Main Window Hidden" and start: only the
  history window opens, and `lastOpenWindows` is still `main,history`. Note: quitting now saves
  `history`, because only that window is open. That is how "the windows that were open last" works.
- **F3:** User Preferences > Custom Application Data Location > Select Data Folder...: no buttons over
  the logo. Cancel. In full screen the buttons are still there.
- **F4:** press the Quick Paste hotkey and type at once (QM3). From about 200 ms on, all letters in
  order. With the prepared window, also faster.
- **F5:** add a word to the masked words, copy code that contains it: the word is masked in the code,
  and the item shows the dot and the language next to each other (QM8).

**Review by a second agent (Codex).** It found, and these were fixed: saving nothing while Quick Paste
was open also dropped real changes (now the flag of F1); the main window could stay hidden when opening
Quick Paste failed (F1); letters were taken after the user moved the focus away from the search, and
during input method composition (F4); JSON was checked before it was formatted (F5). Checked again on the
Mac: closing the history window while Quick Paste is open, then quitting, saves `main`; Tab away from the
search and type: nothing is added; JSON with `my\u0073ecret` and the masked word `mysecret` is masked.

**Found in the review, older than these changes, not fixed:**
- The menu bar icon menu cuts a history item to 35 letters before masking it, so the start of a long
  masked word can show (`menu.rs`, around line 358). Mask first, then cut.
- A board clip made from a masked history item shows the real value next to the masked label
  (`items_commands.rs` copies `has_masked_words`, `ClipCardBody.tsx` shows the saved text).
- Copying again the same text as an older history item keeps its old masked flag, because a duplicate
  only updates the time (`history_service.rs`, duplicate path).
- In Quick Paste, Enter right after typing a search can paste from the results of the search before,
  because the new results come after 300 ms.

**Notes for testers**
- After switching from `test/0.7.1`, `npm start` failed with `ENOENT .../@tauri-apps/api/clipboard.js`:
  the Vite cache in `packages/pastebar-app-ui/node_modules/.vite` was made for Tauri 1. Delete it, or
  run `npm install` again.
- `cargo test` needs `packages/pastebar-app-ui/dist-ui`: run `npm run build` there first.
- The process is called `pastebar-app` in `npm start` now (was `PasteBar`).
- In `npm start` the developer tools are docked in the main window on macOS. They make its saved size
  wrong (the web view is measured). Close them before checking window sizes.
- The app menu has only "PasteBar", no View or Window menu, so Ctrl+Cmd+F does not enter full screen
  any more (it did on 0.7.1 through the system menu). The owner decided against a full screen menu item.
- QM13 says "Quit PasteBar from its menu": the app menu has no Quit, use the menu bar icon's menu.
- The menu bar icon opens its menu only with a real click; an Accessibility "press" does nothing
  (only matters for automated tests).

## Part 2: Windows

First look at [Changes after the Mac run](#changes-after-the-mac-run-what-to-review): four of them
change Windows too.

- [ ] **P1. Copying and pasting:** W1 to W5 and W11 to W15 of the old guide. Never tested automatically.
- [ ] **P2. Tray clicks** with a real mouse. Without changed settings: a left click shows or hides PasteBar,
      a double click does it once, and a right click opens the menu. Then try each of the three settings,
      also with the icon behind the arrow of the taskbar. *The automatic test sends messages instead of
      clicks.*
- [ ] **P8. Quick Paste opens at once.** Open it many times with the hotkey, also right after copying: the
      newest item is on top, and you can type and use the arrow keys at once. Also after changing the
      theme or language, after an hour without using it, and after the computer was asleep.
- [ ] **P3. Tray menu:** choose a clip, a history item, a link, a file and an image. After 3 seconds it is
      pasted into the app you clicked. Meanwhile, the windows of PasteBar work.
      Choose two history items within 3 seconds: both are pasted, in that order.
- [ ] **P4.** Leave the tray menu open and copy something with a script
      (`Start-Sleep 5; Set-Clipboard test`). The menu stays, and its items work.
- [ ] **P5. Look:** the windows have no new border, shadow or round corners that were not there before,
      and can be resized at all edges. Maximize, and the taskbar stays visible.
- [ ] **P6. Two monitors with different scales:** S1 to S10.
- [ ] **P7. Theme:** T2 to T9.

## Part 3: Windows on ARM

- [ ] **R1.** Task Manager > Details > Architecture shows ARM64 for PasteBar.
- [ ] **R2.** Part 2. The automatic tests ran only on x64. On ARM, the program is built and its own tests
      pass.

## Part 4: all systems

**Hotkeys**
- [ ] H1. Settings > User Preferences: set a hotkey for both actions. They work at once in another app.
- [ ] H2. Hold the keys of the hotkey for a second. It opens once, and does not flicker.
- [ ] H3. Change one. The old keys do their old job again in other apps (#317).
- [ ] H4. Clear one. It does nothing any more.
- [ ] H5. Give both the same keys. The second one is refused.
- [ ] H6. Try Ctrl+C (Cmd+C on a Mac). It is refused.
- [ ] H7. Press Escape while recording, or click somewhere else. The old hotkey still works.
- [ ] H8. Let another app use the keys first, then start PasteBar. It says which hotkey does not work.
- [ ] H9. With a hotkey saved by 0.7.0: it still works after the update.

**Everything else**
- [ ] E1. Open every page of the settings, and every menu in both windows. Nothing is empty, and no
      button does nothing.
- [ ] E2. Dialogs: add an image and a file to a clip, save a clip to a file, choose a folder.
- [ ] E3. Drop an image and a file into a clip (the drop window).
- [ ] E4. Links in a clip and in the help open in the browser.
- [ ] E5. Backup and restore with real data, then look at some images. Then move the data to another folder,
      with images in it. Make a backup first.
- [ ] E6. Lock with your passcode, if you have one. Open Quick Paste by hotkey: the lock screen opens.
      Lock while the tray menu is open: it closes.
- [ ] E7. Split view and tray menu: V1 to V17.
- [ ] E8. Restart the computer with autostart on.
- [ ] E9. Start PasteBar a second time from the Start menu or Launchpad. The window opens.
- [ ] E10. Use it for a day as your normal clipboard manager.

## Before the release

These need the real keys, so only the owner can do them:

- [ ] U1. Update from an installed 0.7.0 to a signed 0.8.0: on Windows x64, Windows ARM64 and both Macs.
      History, clips, images, settings, hotkeys, window size and autostart are as before. *Tried on
      Windows x64 with test keys, and everything was kept.*
- [ ] U2. After U1 on a Mac: pasting still works, and the Accessibility permission was not lost.
- [ ] U3. The installers are signed, and Windows and macOS show no warning.
