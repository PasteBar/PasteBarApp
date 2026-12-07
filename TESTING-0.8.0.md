# PasteBar 0.8.0: test handoff

For whoever tests version 0.8.0, a person or an agent. 0.8.0 is everything in
[TESTING-0.7.1.md](TESTING-0.7.1.md), now on **Tauri 2**, with new hotkeys and a cleaner backend.
The branch is **`test/0.8.0`**, the candidate for `main`. `feat/tauri-v2` is the same commit.

**The aim:** PasteBar behaves as on `test/0.7.1`, except for the [changes you may notice](#changes-you-may-notice).

| Your machine | Read |
|---|---|
| Mac | [Rules](#rules), [Start](#start), [Part 1](#part-1-macos) with [Quick Paste](#quick-paste-on-a-mac), [Part 4](#part-4-all-systems), [Part 5](#part-5-requests-from-users) |
| Windows 11 | [Rules](#rules), [Start](#start), [Part 2](#part-2-windows), [Part 4](#part-4-all-systems), [Part 5](#part-5-requests-from-users) |
| Windows on ARM | The same, and [Part 3](#part-3-windows-on-arm) |

Letters with numbers such as V13 are steps in TESTING-0.7.1.md. How to report is described there too.

## Final test on a Mac: `test/0.8.0`

The last test before `test/0.8.0` goes into `main`. Everything is in it: `test/0.7.1`, Tauri 2, React 19 and Vite 8, and all fixes
up to the Windows review of 2026-12-06. Only test and report: no commits, unless the owner asks for a fix.

**Rules:** as in [Rules](#rules). Ask the owner before anything that replaces the clipboard. Never set, change or remove a passcode.
Nothing is built on GitHub: every build is made on the Mac (see "Builds" in CLAUDE.md).

**1. Automated, on the latest commit of `test/0.8.0`:**
- `npm install`, then in `src-tauri`: `cargo build`, `cargo test`, `cargo clippy` (no new warning in the files of 0.8.0).
- `node tests/ui/run.js` (all files). `drag-run` "tab: to another board" is an old unsteady check: run it again once if it fails.

**2. A test installer from an empty state** (`npx tauri build --config src-tauri/tauri.test.conf.json --bundles dmg`, then install
`PasteBarTest`, with nothing left of an earlier PasteBarTest):
- The first start: the language, the question for the permissions, the welcome tour at its first step, then the announcement
  (TalkBar) after the tour was taken, skipped or put off with Later (since `619ec564`). What's New is not offered to a new installation. This failed once on the Mac (the tour began on a late step, and What's New
  came after it), and was fine on Windows. Repeat it twice.
- Copy a few texts and an image, paste with Quick Paste into TextEdit (asking first), restart: everything is kept.

**3. New since the last Mac run, by hand:**
- **W26:** organize a board, hold a clip over another tab until it opens, press Escape: the clip is back on its own tab at once, and
  not on the other one, without a restart. Also after dragging it over a board of the other tab first.
- **W27:** pass over another tab with a clip and back within half a second: the tab does not open, and it is not marked afterwards.
- **W16 / QM16:** the history window on another space stays there when Quick Paste opens and closes; the main window comes back.
- **W17:** drag the window by an empty place and release at once, 20 times, also right after Quick Paste: it stays where it was let go.
- W12 to W15, W18, W19 once each (the hidden title bar during tours, the list of fixes and the link in small windows, the keys during a
  slow tour step).

**4. Still open from the earlier lists:** R60 (Cmd+F in the split view), QM15, QM17, QM19, R54, R55, R58, R63 to R65.

**5. A short pass over the rest**, as far as time allows, most important first: pasting (N2, M1 to M6), Quick Paste (QM1 to QM6),
hotkeys (N8), window buttons (N6), the menu bar icon (N4, N5), and W20 to W25 (boards, Board Sizes Reset, the announcement).

**Report** as text: the machine and macOS version, `git log --oneline -1`, then Passed, Skipped (with the reason) and FAILED (steps,
expected, what happened, how often, and the cause if found). Last line: **ready for `main`: yes or no**, and why.

## Rules

- **Only test.** Do not change code, commit, push, or comment on GitHub, unless the owner or a task below says so.
- **The clipboard is replaced** by most steps. An agent asks the owner before it starts.
- **The passcode is shared** with the installed PasteBar. Never set, change or remove one.
- **No private content in the results.** The repository is public.

## Start

**The easy way: a test installer.** It installs `PasteBarTest` next to the real PasteBar, with its
own data, hotkeys and autostart entry. It never updates itself.

It is built on the test computer, never on GitHub (see "Builds" in CLAUDE.md):

1. On the branch `feat/tauri-v2`, run `npm install`.
2. Windows: `npx tauri build --config src-tauri/tauri.test.conf.json --bundles nsis`. macOS:
   the same with `--bundles dmg`. Leave the updater signing keys out.
3. The installer is in `src-tauri/target/release/bundle/` (`nsis/` or `dmg/`). It is not signed. On
   Windows, choose "More info" > "Run anyway".

Quit the real PasteBar during the tests. Otherwise both save what you copy, and only one of them gets
a hotkey.

**From the code,** as in TESTING-0.7.1.md, with the branch `feat/tauri-v2`. Run `npm install` again,
because the packages are new.

**The interface is now built with React 19 and Vite 8,** on the same branch. Vite 8 needs Node 20.19, 22.12 or newer. Stop
`npm start`, pull, run `npm install`, and start it again. Nothing should look or work differently. So go through all pages
and menus once with the console open (right click > Inspect), and report new warnings, and everything that feels slower.
Dragging on a large board starts later with `npm start` than in a test installer, so judge the speed there.

**New since the last Mac test:** R30, and R54 to R65 in [Part 5](#part-5-requests-from-users).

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
| 15 | Enter right after typing a search in Quick Paste pasted an item of the list from before | It waits for the results, up to 3 seconds. Another key, a click or another app takes it back |
| 16 | The tray menu showed the start of a masked word that was cut at the end of a title | It is masked |
| 17 | | A page over the whole main window can present a new app or service, once after each update and in a new installation. Nothing is shown as long as `packages/pastebar-app-ui/src/announcement` has no `en.md` |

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
| QM12 | Pass after 30 minutes without use (with the screen kept awake): the list was there after 75 ms, and "The prepared Quick Paste window does not answer" was never printed. A first try failed only because macOS locked the screen. **Not tested:** after the Mac was asleep. After the Mac was asleep: passed, tested by the owner with the prepared window on (`c3420b2d`) |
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

**QM12 after the Mac has been asleep:** passed, tested by the owner. With that, Task 2 is complete.

### Changes after the Mac run: what to review

All are commits on `feat/tauri-v2`. Each has a changeset.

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
- **Fixed since** (see [the review on Windows](#results-of-the-review-on-windows-2026-12-04)): the menu
  bar icon menu cut a history item to 35 letters before masking it, so the start of a long masked word
  could show.
- A board clip made from a masked history item shows the real value next to the masked label
  (`items_commands.rs` copies `has_masked_words`, `ClipCardBody.tsx` shows the saved text).
- Copying again the same text as an older history item keeps its old masked flag, because a duplicate
  only updates the time (`history_service.rs`, duplicate path).
- **Fixed since:** in Quick Paste, Enter right after typing a search could paste from the results of the
  search before, because the new results come after 300 ms.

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

### Changes after the second Mac run: for the Windows agent to review and test

Two commits on `feat/tauri-v2`, apart from each other and from the fixes above, so either can be
taken back on its own: L1 `e9171582`, F7 `29a5d672`. Each has a changeset. F7 tested on the Mac by the
owner.

| | Problem | Change | Systems |
|---|---|---|---|
| L1 | Every page (main window, history window, Quick Paste) loaded the texts of all ten languages, about half of what Quick Paste loads | `lib/i18n-vite-loaded/loader.ts`: `virtual:i18next-loader` has only English; each other language is its own module `virtual:i18next-loader/<lang>`, loaded with `import()`. `locales/locales.ts`: a small i18next backend loads a language when it is needed; `i18nReady` is the start; `main.tsx`, `history-main.tsx` and `quickpaste-main.tsx` render after it (a prepared Quick Paste window before it starts). `switchLanguage()` replaces every `i18n.changeLanguage()`: it loads the texts first, applies only the latest request, and keeps the language if its texts could not be loaded. The language a page starts with is no longer saved or sent to the menu (it is not the user's choice). The dev-only missing-key handler skips a language whose texts are not loaded | All |
| F7 | Quick Paste hides the main window while it is open (macOS). When it closed, it hid PasteBar to give the focus back, and then showed the main window. A hidden app shows no window, so the main window stayed closed until PasteBar was opened again. Other open PasteBar windows (the history window) were hidden the same way | New `window_order.rs` (macOS only): before the main window is hidden, the place of each PasteBar window in the order on the screen is saved (the window of any app right above it). After Quick Paste has hidden PasteBar, PasteBar is shown again without being activated (`unhideWithoutActivation`), and each window is put below the window that was above it, or else below the front window of the app that has the focus. The app from before keeps the focus, so the paste still goes there. If PasteBar could not give the focus back (the "copied only" case), the main window is shown as before | macOS only. On Windows Quick Paste does not hide the main window, so nothing changed there |

**What to check on Windows**
- L1, code: read `loader.ts`, `locales.ts` and the three entry files. Build (`npm run build` in
  `packages/pastebar-app-ui`): `dist-ui/assets` has one chunk for each language except English, and
  `quickpaste-index.html` loads no language chunk itself.
- L1, tests: `node tests/ui/run.js`. On the Mac: `find-run` 35/35, `quickpaste-run` 33/33.
  `links-run` has the same 8 failures with and without L1 (Ctrl+click, the Mac). `delete-run` 2
  failures, compared with the code before L1 still to do.
- L1, by hand: interface in another language (for example Russian), restart. The main window, the
  history window and Quick Paste show that language from the first frame. Change the language in the
  main window with Quick Paste open: Quick Paste keeps its language until it closes, as before. Close it, change the language, open it
  with the hotkey (prepared window): the new language. Find settings: a word in that language and an
  English word both find the setting. Restart: the language chosen stays. Quick Paste still opens as
  fast as before (P-timing of Part 2).
- F7, code: only `quick_paste.rs` (`WINDOW_ORDER`, the `Destroyed` handler) and `window_order.rs`.
  Check that every new line is macOS-only and that the Windows build has no new warning.

**What to check on a Mac (F7)** main window open next to another app (also behind it), open Quick
Paste with the hotkey, then paste, or close it with Esc: the app keeps the focus, the paste goes into
it, and the main window is back where it was, in front of or behind that app as before. The same in
the split view (both windows back), with PasteBar in front when the hotkey is pressed (the main window
comes back behind the app that gets the focus), and with PasteBar hidden (Cmd+H) before: it stays
hidden.

**F7, fixed after the Mac test run and a review by Codex (one more commit, macOS only):**
- Closing Quick Paste with Esc, its hotkey or its red button left all PasteBar windows hidden: macOS
  hides an app a moment after it is asked to, so showing PasteBar again came before the hide and did
  nothing. Only a paste worked, because there the hide is 200 ms earlier. Now `show_again()` waits
  until PasteBar is hidden, shows it again without activation, waits until it is shown, and then puts
  the windows back.
- In the split view the history window came back above the main window: the main window had just
  been put back and was not on the list of the screen yet. A window put back in the same pass now
  counts.
- A prepared window that does not answer is replaced, and the replacement saved the order again
  while the main window was already hidden, so the main window came back in another place. The
  replacement now keeps the order from before (`show(..., is_replacement)`).
- With no PasteBar window on the screen, opening the main window while Quick Paste was open left it
  hidden after Quick Paste closed. Now PasteBar is always shown again (without activation) after
  Quick Paste hid it, unless PasteBar was hidden (Cmd+H) before Quick Paste opened: then it stays
  hidden.
- The main window also comes back when it was on another desktop (Space) when Quick Paste opened. It
  comes back on the current one, as before F7.
- The order is saved on the main thread. `BOOL` from Objective-C is read as `BOOL`.

Tested on the Mac (TextEdit in front, split view): Esc, hotkey and red button 15 times, and 6 pastes:
the app keeps the focus, the paste goes into it, and the order of all windows on the screen is the
same as before. Also: PasteBar behind TextEdit and Terminal (comes back below Terminal), PasteBar in
front when the hotkey is pressed (comes back below TextEdit, which gets the focus), PasteBar hidden
with Cmd+H before (stays hidden). Typing right after the hotkey: from 50 ms on all letters in the
search, none in TextEdit (0 ms misses, as before).

Full `tests/ui` run on the Mac after L1 and F7: all pass except 8 in `links-run` and 2 in
`delete-run`. These 10 fail the same way on the code before L1: they Ctrl+click, which Chrome on a
Mac turns into a right click (the tests are written for Windows).

Found in that review, older than F7 or very unlikely, not fixed:
- A paste can outlast its Quick Paste window: during the 200 ms before Cmd+V, or a slow copy of a
  large image, the user can switch apps or lock PasteBar, and Cmd+V still goes to whatever has the
  focus (`quickpaste_hide_paste_close`). Remember the app before Quick Paste, check it before the keys.
- Locking PasteBar in the moment between Quick Paste becoming open and its close handler being set
  can skip the clean-up (`open_window` sets `Phase::Open` before `on_window_event`).
- Joining and splitting the windows again while Quick Paste is open makes a new history window, which
  gets the place of the old one.

### Results of the review on Windows (2026-12-04)

Run by an agent (Claude) on Windows 10 with the real program, real hotkeys and made-up data, and reviewed by Codex.

| | Result |
|---|---|
| F1, F2 | Pass. Both windows come back, also after closing Quick Paste with its close button and after quitting while it is open |
| F4 | Pass: letters sent 20 to 500 ms after the hotkey all arrive, in order, 42 of 42. As on the Mac, the first one is lost only when it is sent in the same instant |
| F5 | Pass in the main window and in Quick Paste |
| F6, F7 | Nothing in them runs on Windows |
| **Does Windows need F7?** | **No.** Quick Paste was opened and closed with the hotkey, Escape, its close button, and hidden as before a paste. PasteBar was behind the app, behind two apps, and in front, with both windows open. Each time the app from before had the focus within 150 ms, and the order and the places of all windows were the same. Windows does that itself, because the main window is never hidden |
| L1, size | Quick Paste loads 1.13 MB instead of 2.17 MB in English, and 0.09 to 0.15 MB more in another language |
| L1, speed | The same with a prepared window (58 ms until the list is there). Without one, about 210 ms instead of 225 ms |
| L1, languages | Pass for all 10 in the main window, the history window and Quick Paste: the only one that is loaded, never English first, after switching and after a restart. "Find settings" finds every setting in all of them |

**Changed after the review.** These are new on a Mac and **not tested there** (only built, and their unit tests pass):

| | Problem | Change |
|---|---|---|
| F8 | Quick Paste hid the main window and did not show it again when it had "Always on Top", was on another space, or when the prepared window did not answer and was replaced | `window_order.rs` knows windows that are always on top or on another space. The order is saved once for each opening, and on the main thread |
| L2 | In the split view, a language that was still loading could win against a newer choice in the other window | The newer one wins, and it is not sent back |

- [ ] QM15. **F8:** pin the main window ("Always on Top"), and open and close Quick Paste with the hotkey, Escape and by pasting. The main
      window is back and still on top, and the other app has the focus. The same with the history window pinned, and with both.
- [ ] QM16. **F8:** main window on one space, another app on a second one. Open and close Quick Paste on the second one. The main window is
      not lost: it can be behind the app on this space now. Write down where it is. The history window stays on its space.
- [ ] QM17. **F8:** repeat the test "Replacement (F6)" with the main window open: it comes back when Quick Paste closes.
- [ ] QM18. F7 as before: the steps under "What to check on a Mac (F7)" again, because the code was changed.
- [ ] QM19. **F9, new after the fixes of F7 (`34b7dc76`), not tested on a Mac:** Quick Paste that is opened again at once, while
      macOS still hides PasteBar and shows it again, found PasteBar hidden, and left all its windows hidden when it closed. Now it opens
      only after they are back (`CHANGE` in the `Destroyed` handler of `quick_paste.rs`). Main and history window open next to TextEdit:
      press the hotkey 6 times as fast as you can, and then until Quick Paste is closed. Repeat it 10 times. Both windows are back, TextEdit
      has the focus, and the log has no "PasteBar was not hidden in time" or "not shown in time". Then open Quick Paste 1 second
      after a close: it opens as fast as before.
      The same fast presses with PasteBar hidden (Cmd+H) before: it stays hidden.

**Merged with F7 (`34b7dc76`), and tested on a Mac (2026-12-04).** F8 and the later F7 fixes changed
`window_order.rs` at the same time. The merge keeps both: the positions of F8 (on top, on another
space, kept for a replaced window) and the waits of F7 (PasteBar is shown again only after macOS has
hidden it, and the windows are put back only after it is shown), the order of windows put back in the
same pass, and "PasteBar was hidden before (Cmd+H): it stays hidden". The replaced window keeps the
order with `show(..., is_replacement)` instead of `!is_main_hidden()`, so this also holds when only the
history window was open.

| | Result |
|---|---|
| QM15 | **History window pinned: pass.** Escape, paste and the hotkey: it stays on top (layer 5), TextEdit keeps the focus, the paste goes into it. **Main window pinned: not tested.** In the split view the main window has no menu bar, so "Show Always on Top" cannot be reached there; it needs the joined view |
| QM16 | Not tested (another space cannot be set up by the test scripts) |
| QM17 | Not tested on the merged code. The replacement was tested before F7 by setting `START_TIMEOUT` to 1 ms |
| QM18 | **Pass.** PasteBar behind TextEdit (Escape and paste), behind TextEdit and Terminal, in front when the hotkey is pressed, hidden with Cmd+H before. Then Escape, the hotkey and the red button 15 times and 5 pastes: the order of all windows on the screen the same as before each time, the focus in TextEdit, each paste in it |

Also: `cargo test` 81 passed, clippy no errors, TypeScript 408 errors as before, the UI build works.

### Changes after the third Mac run (2026-12-04): for the Windows agent to review and test

One commit on `feat/tauri-v2`, tested on the Mac by the owner. Each change has a changeset.

| | Problem | Change | Systems |
|---|---|---|---|
| W1 | With "Hide the title bar", a drag on the scrollbar of the history or the boards moved the window. SimpleBar's track has `pointer-events: none`, so the press went to the element below it, which counted as an empty place | `hooks/use-move-window-by-space.ts`: `isOnScrollbar()`, a press inside a visible `.simplebar-track` is not an empty place | All |
| W2 | No quick way to hide or show the title bar | View > Options > "Hide Title Bar" (`layout/NavBar.tsx`), the same setting as "Hide the title bar" in the settings. Text in all 10 `navbar.yaml`, short enough for the menu (measured in all languages: one line, at least 30 px left) | All |
| W3 | macOS: moving the window by the title bar sometimes did nothing, or the window jumped with its corner under the mouse, mostly on the first drag after Quick Paste. tao starts the drag with the event that macOS handled last, which is not always the press | New `lib/window-drag.ts`: on macOS only, a press in a `data-tauri-drag-region` (one click; a double click still maximizes through Tauri) or on an empty place moves the window with `setPosition`, by as much as the mouse has moved. `capabilities/app-windows.json`: `allow-outer-position`, `allow-scale-factor`, `allow-set-position` | macOS only. On Windows `dragWindow()` calls `startDragging()` as before, and the listener is not added |
| W4 | With the title bar hidden, a board could not move the window anywhere | `Board.tsx`: `data-keeps-mouse` moved from the whole card to the board header. The empty part of a board's body moves the window; the header, clips, buttons and scrollbars do not | All |
| W5 | macOS, split view: Quick Paste hid the main window while it was open, but not the history window | `quick_paste.rs`: each open window (main, history) is hidden and noted (`IS_MAIN_HIDDEN`, `IS_HISTORY_HIDDEN`), and only those come back (`window_order::restore(.., &take_hidden())`). A window the user closed stays closed. `app_windows.rs`: `forget_hidden(label)` when the user opens, hides or joins a window | macOS only. On Windows nothing is hidden, so the flags are never set |

**What to check on Windows**
- Build: `cargo build` and `cargo clippy` in `src-tauri`, no new warning in `quick_paste.rs` and
  `app_windows.rs`. The Mac cannot compile for Windows. `cargo test`: 82 passed on the Mac.
- `node tests/ui/run.js`: `compact-run` 106/106 on the Mac, with the new checks (scrollbar, board body
  and header, the menu item, the macOS drag with a Mac user agent).
- By hand, title bar shown and hidden:
  - W1: drag the scrollbar thumb and click the track, in the history and in a board with many clips. It
    scrolls, and the window stays.
  - W2: View > Options > Hide Title Bar, on and off. The checkmark, and the switch in User Preferences >
    Compact Window, follow. Also in German or Ukrainian: the item fits on one line.
  - W3 (must be unchanged): move the window by the title bar and by empty places, also right after Quick
    Paste. Double-click the title bar: maximize and restore.
  - W4: with the title bar hidden, drag the empty part of a board: the window moves. Drag its header,
    a clip, and a clip in Organize Layout: the window does not move, the clip and the board move as before.
    A click on the empty part without moving is still only a click.
  - W5 (must be unchanged): split view, Quick Paste opens and closes. The main and the history window
    stay as they were, and "windows open last" after a restart is the same.

### Changes after the fourth Mac run (2026-12-05): for the Windows agent to review and test

One commit on `feat/tauri-v2`, tested on the Mac by the owner (dev build and a PasteBarTest release
build). Each change has a changeset.

| | Problem | Change | Systems |
|---|---|---|---|
| W6 | The link "What's New in 0.8.0" sat next to Back in the settings sidebar | `pages/settings/AppSettings.tsx`: at the bottom of the sidebar, on the right (`mt-auto`), id `app-settings-whats-new` | All |
| W7 | What's New, "Limit Your History" to "Compact Window": on a Mac the first visit to User Preferences keeps the page busy for about 1.5 s (dev and release; WebKit's first layout of that page, React renders it in under 30 ms; not fixed). A second Next pressed meanwhile was handed over after the new step appeared and skipped it | `layout/WhatsNewTour.tsx`: a press on Next/Previous, or → ← Enter, is ignored while a step changes and when it happened (`event.timeStamp`) before the step on the screen appeared. Escape still ends the tour. The step waits at most 500 ms for its card to stop moving (`MAX_SETTLE`), and for 2.5 s scrolls to it again if cards above it move it (`FOLLOW_TIME`) | All |
| W8 | Nothing showed that the next step was loading | Next gets the class `boarding-loading` at once; `assets/styles/boarding.css` shows a spinner on it only after 600 ms (`animation-delay`), as a CSS animation, so it also turns while the page is busy. Only for Next, removed when the step appears | All. On Windows the steps are quick, so it should never be seen |
| W9 | The step "Compact Window" looked for `[data-setting="Compact Window"]` | `CompactWindowSettings.tsx`: the card has `id="CompactWindow"` (`data-setting` stays, Find in the settings uses it). The step in all 10 `tours.yaml` is `#CompactWindow`; a step written as `#id` is looked up with `getElementById` | All |
| W10 | Two leftover `console.log` calls on every render of Clipboard History Settings | Removed (`ClipboardHistorySettings.tsx`) | All |
| W11 | macOS 27 renamed the accessibility list to "Device Control and Data Access". The old link `com.apple.preference.security?Privacy_Accessibility` sometimes opened Wi-Fi, Apple Account or the top of Privacy & Security. The user had to add PasteBar to the list by hand | `app_commands.rs`: the link uses `com.apple.settings.PrivacySecurity.extension` on macOS 13 and later (6 of 6 right on macOS 27). `app_ready` only checks the permission. `ask_for_accessibility()` asks macOS (it adds PasteBar to the list, switched off, and asks once in a run) and notes it; used by the tray, the paste commands and the new command `ask_osx_accessibility`, which the dialog calls 1 s after it opens on its own. The button asks the first time, later it opens the list. `system-permissions-osx-modal.tsx`: text "Click the button below, then turn on PasteBar in", on macOS 27 the path "... -> Device Control and Data Access" and the picture `pastebar-accessibility-settings-golden-gate.gif`. New texts in all 10 `common.yaml` (macOS's own names) | macOS only. On Windows `ask_osx_accessibility` does nothing, the other code is behind `cfg(target_os = "macos")`, and the dialog is never shown |

**What to check on Windows**
- Build: `cargo build` and `cargo clippy` in `src-tauri`, no new warning in `app_commands.rs` (the body of
  `ask_osx_accessibility` is empty on Windows), `tray.rs` and `clipboard_commands.rs`.
- `node tests/ui/run.js`: on the Mac `whats-new-run` 66/66 (new checks: the next step on another page comes
  quickly, a card that moves later is followed, three presses while a step changes move one step, the
  spinner), `tours-run` 13/13, `find-run` 35/35, `announcement-run` 31/31.
- By hand:
  - W6: Settings, the link is at the bottom right of the sidebar, also in a small window and in German.
    It starts the tour.
  - W7: What's New after a restart, on "Limit Your History" press Next twice quickly, and → twice: the
    tour goes to "Compact Window" and stays there. Previous and Next work afterwards. Also the regular
    settings tour.
  - W8: no spinner on quick steps. If a step is slow on Windows, the spinner turns on Next until it appears.
  - W9: the step "Compact Window" highlights the card, in English and one other language.
  - W11 (must be unchanged): no permission dialog on Windows; pasting from the tray, Quick Paste and the
    history works as before.

### Results of the review on Windows (2026-12-05)

Both commits of the third and fourth Mac run (`ca9d284b`, `d42e535a`), reviewed and tested on Windows 10 x64.

- Build and `cargo clippy`: no new warnings. `cargo test`: 89 passed.
- All page checks pass. The real program (`tests/e2e/options.js`, 47 checks, 12 new ones): moving the window by the space between
  the panels and by the empty part of a board, not by a board header, a clip or the scrollbar thumb (which scrolls); the What's New
  link at the bottom right; every step of the tour in less than 600 ms, so the spinner is never seen; the frame around
  `#CompactWindow`; `ask_osx_accessibility` does nothing on Windows, and no dialog. `prepared.js`: 22 of 22.
- W2 (the menu item) is tested in the page checks only: in the real program the menu does not react to simulated presses.

Fixed on Windows after the review, each also for the Mac:

| | Problem | Change |
|---|---|---|
| W12 | With "Hide the title bar", the bar was shown during a tour over the page, and covered the history search in the first step | `layout/TitleBar.tsx`: during a tour it is in its place, as with the option off, and hidden again after it |
| W13 | The list of fixes at the end of What's New could not be scrolled in a small window. A style turns off `overflow-y-auto` while a dialog is open | `layout/WhatsNewFixes.tsx`: the list scrolls with an inline style |
| W14 | In a short window (620 px, German), the What's New link was below the sidebar | `pages/settings/AppSettings.tsx`: the menu of the sidebar scrolls, and the link stays at the bottom |
| W15 | A press of ↓ or ↑ during a slow step could still skip the next one. Escape right after Next went back into the settings | `layout/WhatsNewTour.tsx`: ↓ ↑ are ignored like → ←, and no page opens after the tour is closed |
| W16 | macOS: the separate history window on another space was hidden by Quick Paste and came back on this space (QM16) | `quick_paste.rs`: a history window that the saved order has on another space is left there (`Saved::is_elsewhere`) |
| W17 | macOS: a move of the window could still be sent after a newer drag began | `lib/window-drag.ts`: an older drag sets no position, and a press without a move sets none at all. A move from just before the release is still done |
| W18 | A key pressed while a step was slow, and released after the next step appeared, still skipped it | `layout/WhatsNewTour.tsx`: the release of an ignored key is ignored too |
| W19 | The settings tour pointed at "Back" while it was out of the scrolled sidebar (W14) | `boarding-js/.../utils.ts`: a step that a scrolled part of the page cuts off is scrolled into view, not only one outside the window |

**For the Mac:** W12 to W15, W18 and W19 again on the Mac (W19: the settings tour in German at the smallest height), and QM16 with the history window on another space: it stays there, and the main
window comes back. W17: drag the window by the title bar and release it at once, many times: it stays where it was released.

### Results on a Mac (2026-12-05): review of `07c5fc4c`, and the changes after it: for the Windows agent

**Review of the four Windows commits up to `07c5fc4c`:** read in full, nothing wrong. Notes: the change of `isInView` in
`boarding-js/.../utils.ts` counts for every tour (an element in a part of the page that hides its overflow now counts as cut off, so
a tour may scroll to it); during any tour the title bar is shown even when it is set to hidden (W12, intended). Rust: 83 tests pass,
no new clippy warning. The release build (PasteBarTest) starts from an empty state: new database with all 7 migrations, default
settings, copies are saved and code is detected.

`drag-run` "tab: to another board" fails in about one run of three on the Mac. It failed as often before the changes of this week
(2 of 5 at `efd5701a`), so it is an old unstable check, not a regression. It would be worth making it steady.

Changes on the Mac after `07c5fc4c` (one commit), tested by the owner in the dev build and in PasteBarTest:

| | Problem | Change | Systems |
|---|---|---|---|
| W20 | Pinned board: only snapped between its smallest and largest size, or could not be resized at all. Cause: a saved layout `{"1:4,2:10":[4,10]}` that does not add up to 100. How it came: the Dashboard called `collapse()` on the pinned panel before the group had its sizes, the result `[NaN, NaN]` was saved as `[null, null]` and loaded as the smallest sizes | `react-resizable-panels/src/PanelGroup.ts`: `isWholeLayout()`; a saved layout that does not add up to 100 (also after `validatePanelGroupLayout`) is not used, the default is; such a layout is never saved; `collapsePanel`, `expandPanel` and `resizePanel` do nothing before the sizes are known. `Dashboard.tsx`: the pinned board is not collapsible any more (owner's choice), and the effect that expanded or collapsed it is gone | All |
| W21 | No way back to the default sizes of the boards | User Preferences > "Board Sizes Reset" (after "Panel Visibility"), button "Reset Board Sizes to Default": `lib/board-sizes.ts` removes `PanelGroup:sizes:ClipsDashboard` and `PanelGroup:sizes:*-panel-group-<n>` from localStorage, the history width stays. In Find settings (`settingsMap.ts`), 4 new keys in all 10 `settings2.yaml` | All |
| W22 | A clip dropped on another tab went to a new board "Moved Clips Panel" | `Dashboard.tsx`: a clip held over another tab for 600 ms (`TAB_OPEN_DELAY`) is put at the top of the first board of that tab and the tab opens, while the drag goes on; it can be dropped on any board there. Dropped on the tab at once: the top of its first board. "Moved Clips Panel" only for a tab without boards. Escape puts it back (the clips are loaded again) | All |
| W23 | A clip dragged onto a sub-board went to the board around it, unless the sub-board had a clip to aim at | `Dashboard.tsx`: for a dragged clip, the collision takes the smallest droppable under the pointer; a sub-board next to the clip is entered, not used to reorder the clip around it | All |
| W24 | Menu of a clip, Manage > Move To > Tab: a tab went to "Moved Clips Panel" | `ClipsCardContextMenu.tsx`: a tab with boards opens its boards (and sub-boards); a tab without boards still gets "Moved Clips Panel". Copy To is unchanged | All |
| W25 | The announcement of 0.8.0 had no content | `src/announcement/`: TalkBar in all 10 languages (owner's texts, without the platforms), the logo for light (`image.svg`) and dark (`image-dark.svg`), four labels (`tags:`). Russian opens talkbar.ru, the others talkbar.app. New in the overlay (`announcement-overlay.tsx`, `announcement/index.ts`, README): `image-dark.*` for the dark theme, the `tags:` line, only the text scrolls (SimpleBar) while the logo, title and labels stay; below 520 px of height everything scrolls (`globals.css`); "Skip" is "Maybe Later". Help > "Learn About TalkBar" shows it again (`NavBar.tsx`, `isAnnouncementRequested`, `use-announcement.ts`); only while there is an announcement | All |

**What to check on Windows**
- `node tests/ui/run.js`: two new files, `tab-drag-run` (21 checks: holding over a tab, dropping on it, Escape, passing over it,
  sub-boards in this and the other tab, the menu with and without boards) and `board-sizes-run` (10: broken saved layouts, resizing
  the pinned board with and without pinned clips, the reset button).
- By hand:
  - W20: resize the pinned board up and down in small steps, with and without pinned clips. Restart: the size stays.
  - W21: User Preferences > Board Sizes Reset > Reset Board Sizes to Default, then back to the boards: default sizes; the width
    of the history panel stays. Also in German (longest texts).
  - W22: organize a board (long press) or the tab, drag a clip onto another tab, hold: the tab opens with the clip; drop it on any
    board. Drop on a tab at once. Escape after the tab opened. Pass over a tab quickly: it does not open.
  - W23: drag a clip onto an empty sub-board and onto one with clips, in this tab and in another tab.
  - W24: Manage > Move To > Tab > a tab > a board and a sub-board; a tab without boards.
  - W25: with `VITE_SHOW_ANNOUNCEMENT=true` in `packages/pastebar-app-ui/.env`: the TalkBar announcement in light and dark (the logo
    changes), in a few languages, in a small window (only the text scrolls) and the smallest one; "Maybe Later"; the button opens
    talkbar.app (talkbar.ru in Russian); Help > Learn About TalkBar shows it again. `announcement-run`: 34 checks.

**Still open on the Mac**
- A first start of the release build from an empty state: the welcome tour once began on a late step, and What's New ran after it
  although it is not offered to a new installation. It could not be reproduced in the page checks, and may have come from automated
  presses. To be checked by hand on a fresh start.
- Local builds are signed ad hoc: after each new build, macOS asks for the accessibility permission again
  (`tccutil reset Accessibility app.anothervision.pasteBar.test`). Not a problem of the signed release.

### Results of the review on Windows (2026-12-06): `9b21409c` (W20 to W25)

Reviewed in full and tested on Windows 10 x64, on the commit as it came and again with the fixes below.

- `cargo build`, `cargo test` (89 passed), `cargo clippy`: the commit changes no Rust, no new warning.
- All page checks pass, also `tab-drag-run` (21) and `board-sizes-run` (now 12). `drag-run` "tab: to another board" failed once in
  six runs here too: the old unsteady check the Mac report names.
- The real program (debug build with the interface):
  - `run.js` and `compare.js` against the last accepted run: every difference comes from what was added since then, by choice: the bar
    below the history hidden by default (one more history line, its "Clipboard History / Paste Menu" switch is not in the text), the
    What's New link in the settings, Board Sizes Reset and the switch of the bar in User Preferences, "Date and Time in Clips", the
    What's New tour in the skipped list, the saved version of the announcement, and the side of the tray menu and of Quick Paste, which
    depend on where the mouse is.
  - `options.js` 47 of 47, `prepared.js` 22 of 22, `press-hotkeys.js` 15 of 15.
  - New `boards.js` (30 checks), for the hand checks of W20 to W25 with a real mouse in the real program: a clip held over another tab
    (passing over it does not open it), dropped on its board, Escape after the tab opened, dropped on the tab at once, onto an empty
    sub-board of this tab and onto a sub-board of another tab; Manage > Move To > Tab > tab > board > sub-board, and a tab without
    boards; the pinned board in small steps up and down, saved filling the group and the same after a restart; Board Sizes Reset (the
    sizes go, the width of the history stays, the default size comes back); the announcement after an update with its title, logo and
    four labels, "Maybe Later", and not again after a restart. The button of the website is only looked at: it would open the browser.
  - A first start from nothing: the choice of the language, then the announcement, then the welcome tour at step 1 of 6. What's New is
    not offered (saved as `WHATS_NEW_0_8_NOT_OFFERED`). The welcome tour on a late step, seen once on the Mac, did not happen here.

Fixed on Windows (Codex review, each confirmed or covered by a check):

| | Problem | Change |
|---|---|---|
| W26 | Escape after the other tab opened: the clip stayed on that tab and was missing on its own until the boards were loaded again. Loading changes nothing that the page notices, because the database still has the old places. Seen in the real program with the code of `9b21409c` | `Dashboard.tsx`: the places of all clips are copied when a drag begins; Escape puts every clip back there. Other changes made in the meantime (such as the result of a command clip) stay, and a move that was still waiting is cancelled |
| W27 | A clip passed over another tab and came back to the open one before 600 ms: the other tab still opened, with the clip in it. The left tab also stayed marked | `Dashboard.tsx`: the timer stops and the mark goes when the open tab is under the clip again |
| W28 | Help > Learn About TalkBar, and the announcement could not be loaded: the tours waited for it until a restart | `use-announcement.ts`: the request is cleared then |
| W29 | Move To > Tab built the boards of all tabs each time the mouse went over a clip (the menu is made on hover) | `ClipsCardContextMenu.tsx`: the boards of a tab only when its submenu opens |
| W30 | `board-sizes-run`: the case "0 pinned" still had two pinned clips | `clips.cjs` has `noPinned`, and the check counts the pinned clips first |

**Left as they are (rare, in `docs/BACKLOG.md` if wanted):**
- Move To > Tab shows boards two levels deep, as the menus of this tab always did. A board inside a sub-board is not offered.
- A drop goes by where the mouse is. When the clip leaves the top of a board, that board gets shorter and a sub-board below moves up
  under a mouse that does not move: the outline shows the clip in the sub-board, but it is dropped on the board around it. Any small
  move of the mouse makes them agree. This is how the drag library works, also before 0.8.0.

**For the Mac:** W26 and W27 by hand: hold a clip over another tab until it opens, press Escape: the clip is back on its tab at once,
without a restart. Pass over another tab and back in less than a second: it does not open. `node boards.js` needs Windows.

### Results of the review on Windows (2026-12-06): `619ec564` and `c01bdd8e` (announcement after the tours)

Reviewed in full and tested on Windows 10 x64, with the fix below (`9d11662a`).

- `cargo build`, `cargo test` (89 passed), `cargo clippy`: no new warning. TypeScript: no new error.
- All page checks: 681 of 681, with the new check below.
- The real program (debug build): `boards.js`, `options.js`, `prepared.js` and `press-hotkeys.js` all pass. `run.js` and `compare.js`
  against the run of `9b21409c`: two differences, the side of the tray menu and of Quick Paste, which depend on where the mouse is.

Fixed on Windows (Codex review):

| | Problem | Change |
|---|---|---|
| W31 | Only one message is shown at a time. When another one, such as "Hotkey does not work" at the start, pushed out the welcome tour or the What's New offer, nothing answered it: the announcement, and Help > Learn About TalkBar, waited for the rest of the session | `use-toast.ts`: a message can be told that it was pushed out (`onPushedOut`). The two tour offers count that as Later. Other messages, such as the update error, are not affected |
| W32 | The welcome tour shown again with the same id (its effect runs again when a setting changes) kept the X of the first one, and the removal of the first one could take it away after 12 seconds | `use-toast.ts`: a message shown again gets its own X, and an earlier removal of its id is cancelled |

**Left as it is:** the welcome tour message closes by itself after 12 seconds, as in 0.7.0 (`duration: 0` is the default of the page,
12 seconds). The announcement then comes as after Later.

**For the Mac:** the first start (step 2 above): welcome tour first, then the announcement. A hotkey that does not work at the first
start: its message replaces the welcome tour, and the announcement still comes.

### Found by the owner in the signed 0.8.0 build on Windows (2026-12-06)

| | Problem | Change |
|---|---|---|
| W33 | The error page at step 7 of the tour What's New, and on Settings > Backup and Restore, whenever there is a backup in the list: `Cannot read properties of undefined (reading 'concat')`. `react-time-ago` keeps its defaults in `defaultProps`, which React 19 no longer applies to function components rendered with JSX. Not seen in development, because a debug build has its own data folder, without backups. The page checks had no backup either | `TimeAgo.tsx` gives the defaults explicitly. `settings-file-run.cjs` and the tour check now have a backup in the list. No other component of the app depends on `defaultProps` (checked in the built code) |
| W34 | The error page was see-through in the light theme (70 % of a light red over a transparent window), and Quick Paste had no error page: an error left an empty window. Its report sent only the minified stack | Opaque background. Quick Paste shows the error page too (release builds only, as the other windows). The report adds the components, the window, the page, the build commit and the React version. `node scripts/decode-error-stack.cjs <report>` turns the stack into source lines, see `CLAUDE.md`. `error-page-run.cjs` checks it on a production build |

**For the Mac (release build):** with at least one backup (Backup Now), go through the tour What's New (Help menu) to the end, and open
Settings > Backup and Restore: the list shows "… ago" for each backup, with its date as a tooltip, and no error page.

### Results of the review on Windows (2026-12-06): `6ad2947f` (a paste without the accessibility permission)

Codex found five cases; all are changed. The macOS parts could not be compiled on Windows: **compile on the Mac first.**

| | Problem | Change |
|---|---|---|
| W35 | A sequence paste (several selected history items or clips) never finished when a paste answered `no_accessibility`: its promise waited forever, so the selection was not cleared | A paste that did nothing ends the sequence, without `onPasted` (`use-copypaste-history-item.ts`, `use-copypaste-clip-item.ts`) |
| W36 | Quick Paste with "Auto-close window after action" off: the dialog opened in the main window behind the Quick Paste window, which stays on top, and closing Quick Paste then hid PasteBar | `can_press_keys` first closes a Quick Paste window that is on the screen, without hiding PasteBar (`quick_paste::close_shown_without_hiding`, macOS only). A prepared, hidden window stays |
| W37 | Form fill went on after a paste failed for want of the permission (taken away during a delay of the form): it pressed the keys of the field and wrote the next fields to the clipboard | It stops at that field and answers `no_accessibility` |
| W38 | A form that only opens a link, or only waits, asked for the permission, although it presses no keys | Only a form with a field that pastes or presses keys asks |
| W39 | In split windows the history window opened a second dialog, which stayed after "Later" in the main window | The event is used only in the window `main` (`App.tsx`) |

**For the Mac (release or debug build), with the permission turned off** (System Settings > Privacy & Security >
Accessibility, PasteBar off): the dialog appears once, in the main window, after each of these, and nothing is pasted:
1. A paste of a history item, of a clip, and from the menu bar.
2. Sequence pastes: with three pinned history items, paste them in sequence: the dialog appears once and the sequence
   stops after the first item. With three selected clips on a board, paste them in sequence: the dialog appears once and
   the selection is cleared. In both cases another paste works after "Later" (PasteBar does not hang).
3. Quick Paste with "Auto-close window after action" **on**, and again with it **off**: the Quick Paste window closes,
   and the main window with the dialog is in front, not hidden.
4. Split windows (history and boards apart): only the main window shows the dialog.
5. A form clip that only opens a link: the link opens, no dialog. A form with a text field: the dialog, and nothing typed.
Then turn the permission on: all of the above paste as before.

### Four new languages (2026-12-06): Japanese, Brazilian Portuguese, Indonesian, Dutch

The community translated them in `pastebar-localization` (#7 dai, #8 gabrln, #9 agrinfauzi, #11 jediha), but they were never
added to the app. Now they are, with the missing texts machine-translated and reviewed by Codex for meaning and length.

| | Change |
|---|---|
| W40 | Codes `ja`, `ptBR`, `id`, `nl` in `languges.ts`, time labels, date formats, first-run detection, tray menu (`translations.yaml`), announcement files. Flags for nl, pt-BR and ja are pictures (the flag font of the app has none for them) |
| W41 | Japanese uses Japanese fonts (`html:lang(ja)` in `globals.css`): Yu Gothic UI / Meiryo on Windows, Hiragino Sans on a Mac. The new languages set `lang` on the page; the ten older ones keep `lang="en"` as before |
| W42 | Brazilian Portuguese plural forms come from `pt-BR` (`locales.ts`): "1 campo encontrado", not "1 campos" |
| W43 | The language submenu (View > Language) scrolls in a small window, as it has 14 rows now |

**For the Mac (release build):** View > Language > 日本語: the menus, settings and Quick Paste are in Japanese, and the kanji
look Japanese (Hiragino), not Chinese. The tray menu is in Japanese too. Then Português (Brasil), Bahasa Indonesia and
Nederlands: each shows its flag in the menu, and no English text in the main window, the settings and Quick Paste. Back to
English: all as before.

### Copy and move selected clips (#290, 2026-12-06)

| | Change |
|---|---|
| W44 | The menu of the selected clips (the icon with the number, next to the tabs) has **Copy To ...** and **Move To ...** after Star Selected, with Tab... and Board... as in the menu of one clip. The same texts, so all languages have them |
| W45 | The clips go to the top of the target board in the order in which they were selected (the numbers on the clips). Copy To > Tab puts the copies on the board "Moved Clips Panel" of that tab, made first if it has none. Move To > Tab shows the boards of each tab. The other tab opens, and the selection ends |

Page test: `tests/ui/selected-move-run.cjs` (14 checks). **By hand, on both systems:** select three clips of two
boards (right click > Select), then:
1. Move To > Tab > another tab > a board: the three are at the top of that board, in the order of selection, and gone from where they were.
2. Copy To > Board > a board of this tab: three copies ("Copy of ...") at its top, the originals stay.
3. Copy To > Tab > a tab: the copies are on "Moved Clips Panel" of that tab. Restart PasteBar: all of it is still there, in the same order.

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

## Part 5: requests from users

For all systems. They are described in [PASTEBAR-USER-REQUESTS.md](docs/PASTEBAR-USER-REQUESTS.md). Everything new here
is a setting that is **off by default** (only R30 is on), or a bug fix. So test two things each time: with the setting off, PasteBar is
as before, and with it on, it does what is described. *Text like this says what is new code on a Mac.*

**Dragging on boards (14, 13).** A bug fix, without a setting. Use a board with at least 40 clips of 20 to 30 lines.
- [ ] R1. Right-click the tab > Organize Layout. Grab clips quickly, without waiting. Each drag starts at once, and the new
      order is still there after a restart. The same with a board and a tab, by their dots.
- [ ] R2. Drag a clip to another board, to another tab, and to the pinned clips.
- [ ] R3. Press Escape during a drag. The clip goes back.
- [ ] R4. Done Organize. Hold the mouse on a clip for a second: the clips of this board can be moved, after holding one for
      0.6 seconds, as before.
- [ ] R5. While organizing: a right click on a clip opens its menu, and all its actions work. Rename a clip and select
      text with the mouse: the clip does not move.
- [ ] R6. Drag an item from the history to a board.

**Pinned items in Quick Paste (15).** A bug fix, without a setting. Pin three history items first.
- [ ] R7. Open Quick Paste and click "3 Pinned". The first pinned item is selected. Down goes to the second and third, and
      then to the first item of the history. Enter takes the marked item.
- [ ] R8. Press Up on the first item of the history: the last pinned item is selected. Then type a letter: the search
      opens, and Enter takes the first result, not a pinned item.
- [ ] R9. Change the order of the pinned items in the main window. Quick Paste has the same order, and Up and Enter
      take the marked item.

**Question before deleting (12, #330).** Settings > User Preferences > "Question before deleting".
- [ ] R10. First choice (default): everything is as before. The second click deletes, also a double click.
- [ ] R11. "Ask, and ignore double clicks": double-click Delete in the menus of a history item, a clip, an empty board and
      an item of the Paste Menu, and with several selected history items. Nothing is deleted. A second click after a
      second deletes. Holding the Delete key deletes nothing.
- [ ] R12. "Delete history items without asking": one click deletes a history item. Select one with the arrow keys and
      press Delete (on a Mac, the Backspace key): it is gone, and the next one is selected. Holding the key deletes
      only one. A clip still asks.
- [ ] R13. With the history in its own window: change the setting in the main window. It works in both at once.

**Second copy of the same text (1, #336).** Settings > Clipboard History > "Skip a Second Copy of the Same Text".
Needs Joplin with the rich text editor. The rule needs the name of the app, which is found in another way on a Mac,
so please test it there too.
- [ ] R14. Switch off (default): copy a text with bold words and a list in Joplin. Note how many history items appear.
- [ ] R15. Switch on: the same copy gives one item, the plain text. Also with a heading, a link, a table and a code block.
      If two appear, write down both texts exactly, and the app name shown in the menu of the items.
- [ ] R16. Switch on: copy the same text twice within a second in another app. It gets a star, as before. Copy two
      different texts quickly one after the other: both are there.

**Date and time in clips (2).** Settings > User Preferences > "Date and Time in Clips".
- [ ] R17. Switch off (default): a clip with the text `Today is {{date}}` is copied exactly like that.
- [ ] R18. Switch on: copy the clip with the mouse, with a double click, from the tray menu (after adding it to the Paste
      Menu), and paste it. Each time the current date is in it. `{{time}}`, `{{datetime}}` and `{{date:D.M.YY}}` too.
- [ ] R19. Switch on: a clip with code and a history item with `{{date}}` are copied without a change. In a template, the
      tab "Result" shows the date. With a global template named `date`, its value is used.
- [ ] R20. Change both formats in the settings. The next copy uses them, also from the tray menu.

**Links in Quick Paste (5).** Settings > User Preferences > Quick Paste Window Options > "Do not open links with a click".
- [ ] R21. Switch off (default): links are blue and underlined, and open as before.
- [ ] R22. Switch on: copy a link, an email address and a YouTube link. In Quick Paste they look like text. A click only
      selects them, a double click pastes them. With "Single Click Copy/Paste action", one click pastes and nothing opens.
- [ ] R23. Switch on: hold Ctrl. The links become blue and underlined, also the name and address of a link card, and the
      address below a video. Ctrl+click opens the link. Let go of Ctrl: they look like text again, also after switching to
      another app while holding it. *On a Mac it is Cmd, and that is new code there. Also check it when the hotkey for Quick Paste has Cmd in it.*

**Maximum number of history items (4).** Settings > Clipboard History > "Maximum Number of History Items".
Use a test profile, because this deletes history items.
- [ ] R24. Switch off (default): nothing is deleted, however many items there are.
- [ ] R25. With more than 100 items, choose 100 and turn it on. The question shows the right number. Cancel: it stays off,
      and nothing is deleted. Confirm: 100 items are left, and the oldest ones are gone.
- [ ] R26. Copy something new. It is at the top, and the oldest item is gone. Copy an image too, and look at
      `clipboard-images` in the data folder: the files of deleted images are gone.
- [ ] R27. Pin an old item, with "Keep Pinned Items" on. It stays after many new copies.

**Compact window (6 to 11).** Settings > User Preferences > "Compact Window", five switches. With all of them off, nothing
is different.
- [ ] R28. (6) "Hide the times between history items": no times in the history and in Quick Paste, and no empty space where
      they were. The rows do not overlap, also after scrolling far down.
- [ ] R29. (7) "Show the number of hidden lines on the right": copy 12 lines of code. "+7 lines" is on the right, next to the
      name of the language, and a click on it opens the item.
- [ ] R30. (8) "Hide the bar below the clipboard history" has a card of its own, above "Compact Window", and is **on** in a new
      installation and after an update. The list goes down to the end of the window, without the bar.
      Move the mouse to the bottom edge of the history and wait a moment: the bar slides in over the end of the list, and the
      list does not move. Move up: it is gone. Open its menu: it stays until the menu is closed. Click "Paste Menu", and there
      "Clipboard History": the bar is still under the mouse. Moving over the last items, or at the bottom of the boards, does
      not show it. Drag an item: the trash is there. Alt+S, and select items: the bar is there, and the list ends above it.
      It goes away after "Deselect All", "Add to Board" and Delete. On a touch screen, tap the bottom edge.
      The same in the separate history window, with "Show History Panel Only", and with the simplified layout off.
      With the switch off, the bar is always there, as in 0.7.0.
      *On a Mac, check the last pixels of the window: the bar must also come when the mouse is at the very edge.*
- [ ] R59. "Hide the search above the clipboard history" is a card below that one, and **off** by default. Turn it on: the list
      begins at the top. Move the mouse to the narrow space above the list and wait a moment: the search slides in over the
      start of the list. Click into it: it is above the list, as without the option, and stays there while you search, also when
      the mouse leaves. Clear it with its X, with Escape or with a click on "found": it is hidden again (with the X, when the
      mouse leaves it). Emptied with Backspace, it stays until you click somewhere else or press Escape. It also stays while a
      filter is on. Click into the search, and then double-click an item: the right item is copied.
      Drag an item while nothing is pinned: the place to pin it is at the top.
      Do it again with "Hide the title bar" on, where both come at the same time, and in the separate history window.
      *On a Mac, all of this is new code. Check the X in the search and Escape.*
- [ ] R60. **Ctrl+F** (Cmd+F on a Mac) puts the cursor into "Find in history", also when it is hidden, and the search of the browser
      never opens. With the history in its own window, do it there, and in the main window: the history window comes to the front
      with the cursor in its search. Close the history window, quit and start PasteBar, and press it in the main window: the same.
      In the settings and on the Paste Menu page, the cursor goes to the search there. An open clip is searched as before, unless
      the mouse is on the history. *On a Mac, Ctrl+F in a text field still moves the cursor.*
- [ ] R61. **Found items with the keyboard.** Type something in "Find in history" and press Arrow down, also right after the last
      letter: the first found item is selected. Arrow up and down move, and up from the first one goes back to the search.
      Enter copies, Alt+Enter (Cmd+Enter on a Mac) pastes. After that, the search is empty and the whole history is back. The same
      after a double click, and after a click with "Single Click Copy/Paste". With "Special Copy" in the menu of an item too.
- [ ] R62. **Typing starts a search.** Select a history item with Arrow down and type a word quickly: it is in "Find in history", with all
      letters, also when that search is hidden. Arrow down into the found items and type on: the letters are added. Press Tab to go to
      the boards, and type: the global search opens with the word. Without a selected item, typing does nothing. Space still marks an
      item, and "/" still opens the global search. While a clip name or a text is edited, typing goes there.
- [ ] R31. (9) "Hide the title bar": the bar is gone at once. Move the mouse to the top edge and wait a moment: it is there.
      Open View, and move down into the menu: both stay. Drag the window by the bar, minimize, maximize and close it. Resize
      the window at its top edge. The same in the separate history window, and with a maximized window.
      In a narrow window, the place to drag it by is the PasteBar logo on the left, as before.
      *On a Mac, all of this is new code. Also check that the three window buttons do not appear.*
      Drag the window by the space between the history and the boards, and by an empty place in both panels: it moves. The grip
      in the middle of that space still resizes the panels. Dragging history items, clips, boards and tabs is as before, and so
      is the bar below the pinned clips. With the switch off, the whole space resizes the panels.
      *On a Mac, moving starts with the press, as macOS wants it. Check that the window follows the mouse, and that the next
      click works. Click an empty place without moving: an open menu closes, and a text field is no longer active.*
- [ ] R32. (10) "Hide the window with Escape": Escape hides the window, and the hotkey or the tray icon opens it again. With a
      text in the search, an open menu, a large view or a clip that is being edited, Escape does not hide the window.
      While an item is dragged, Escape only ends that. *On a Mac, check that the app before it gets the focus back.*
- [ ] R33. (11) "Allow a smaller window": with View > "Show History Panel Only", the window can be made 300 × 400 at once. Restart
      PasteBar: it has the same size. Turn the switch off: it grows to 620 in height. Turn it on, make it small, and show both
      panels again: it grows to 720 × 620.

**Settings file (3).** Settings > Backup and Restore > "Export and Import Settings".
- [ ] R34. Change some settings, the theme, the font size and a hotkey, and export them. Open the file in an editor: no
      passcode, no clips, no history.
- [ ] R35. Change them back, or use another computer, and import the file. It asks, PasteBar restarts, and all of them are as
      in the file. The hotkey works. Clips and history are still there. *The save dialog, the open dialog and the restart on a
      Mac are new code there. Also take a file from Windows to a Mac, and the other way around.*
- [ ] R36. With a passcode on the second computer: it is still the same after the import.
- [ ] R37. Import another JSON file, or one with `"historyLimit": 1`: an error, and nothing is changed.
- [ ] R38. Import a file with Auto-Clear or the maximum number of items turned on, while it is off: the question says that old
      items are deleted automatically.

**Enter right after typing in Quick Paste.** A bug fix, without a setting. For all systems.
- [ ] R54. Copy `first note`, `second note` and then something else. Open Quick Paste, and type `second` and Enter as fast as you can: `second
      note` is pasted, and not what was copied last. Type something that does not exist, and Enter: nothing is pasted.
- [ ] R55. Type a search and press Enter and then at once Escape: nothing is pasted. One letter and Enter takes the first item, as before.
- [ ] R58. **Ctrl+P** (Cmd+P on a Mac), without a hotkey for Quick Paste: in the main window, it opens Quick Paste. Again: Quick Paste closes, also
      while searching. In both windows, also with the cursor in a text field, the print dialog never opens.
- [ ] R56. **Announcement**, with `npm start` and data of your own (`README.md` in `packages/pastebar-app-ui/src/announcement`). Without changes: no
      announcement, and the welcome tour as before. Then add `VITE_SHOW_ANNOUNCEMENT=once` to `packages/pastebar-app-ui/.env` and start again:
      "Meet Example App" covers the whole main window, with its buttons, and the window moves by the upper edge.
      "Try it for free" opens example.com in the browser. "Skip", the X at the top right and Escape close it. It does not come again after a
      restart, also when PasteBar was quit while it was open. It comes again after an update: change `version` in the main `package.json`
      for a moment. With `true` instead of `once`, it comes at each start.
- [ ] R57. The same in a new installation: the language, then on a Mac the question for the permissions, then the announcement in that
      language (German, or English for the others), then the welcome tour. Locked with a passcode screen, it waits for the unlocking.
      At the end, remove the line from `.env`.
- [ ] R63. **What's new.** With data from 0.7.0 or a test build before this one, the main window asks once after the start whether you
      want a short tour of the new features. With an announcement, only after that is closed. "Later" asks again after the next start.
      "Start Tour" goes through 8 steps and a list of fixes: the search, the bar below the history and the button for separate windows, then five places
      in the settings. The frame is around the right place each time, and the text does not cover it. Go back with "Previous" and the
      arrow keys too, also from the settings to the main window. The last screen is the
      list, over the main window. On a Mac, its last line is about macOS 26 Tahoe, and on Windows about copying in other apps.
      After "Done", the main window is back, and a restart does not ask.
      Also: Escape and the X of a step end it, and then it is not offered again. Help > App Guided Tours > "What's New in 0.8.0" starts it again,
      and so does "What's New in 0.8.0" at the bottom left in the settings.
      Try it in a second language, in dark mode, and in a small window.
- [ ] R64. The same with separate windows: they stay separate, the question is only in the main window, and the two steps about the
      history are left out. With "Hide the title bar" and "Hide the search above the clipboard history": both are shown during the tour,
      and are hidden again after it. In a new installation, the welcome tour is offered, and not this one.
- [ ] R65. **The regular tours** (Help > App Guided Tours) say more: "Clipboard History Tour" about searching with the keyboard and about the bar
      that can hide, "Navigation Bar Tour" about the separate windows, and "PasteBar Settings Tour" about the limit, the compact window and
      the date. The settings tour has two new steps, "Find a Setting" and "Backup and Restore Settings", so 7 in all.

**Find settings.** The field at the top of the sidebar in the settings. It is always there, without a switch. *The same code
runs on a Mac, and only the Dock icon is in the list there and not the tray of Windows.*
- [ ] R50. Click it: all settings are listed by page. Type `hotkey`, and choose a result with the mouse. Its page opens, scrolls
      to it, and it is yellow for a moment while its card grows a little. The same with the arrow
      keys and Enter. Also search for `dark mode`, `telemetry` and `base64`, which are not in a title.
- [ ] R51. Change the language of PasteBar. The search finds settings with words in that language and in English, such as
      `theme`. With an English word, the English name is below the result.
- [ ] R52. Turn "Capture History" off and search for `trim`. The result says what to turn on first, and goes there.
- [ ] R53. Escape closes the list, and the next Escape empties the field. *On a Mac, also try it with an input method such as
      Pinyin: Enter chooses the characters, and not a setting.*

**Hotkeys on a Mac (17).** The report was: a hotkey works a few times and then stops, and some combinations of three keys
never work. Use `npm start`, and write down the keyboard layout.
- [ ] R39. Set Command+Control+P for the main window and Command+Control+V for Quick Paste. Press each of them 50 times, with
      Notes in front, and count how often the window opened or closed. Both must be 50 of 50.
- [ ] R40. Repeat 20 times each: with the windows closed with Escape, with the red button, and after pasting an item. Then
      after 10 minutes without touching PasteBar, after the Mac slept, and after locking and unlocking the screen.
- [ ] R41. Three keys: Command+Option+V, Command+Shift+V, Control+Option+V and Control+Shift+Space. Each one opens Quick
      Paste 5 times, or the settings say why it cannot be used. *macOS does not say when two apps use the same hotkey. If one
      does nothing, try it in another app, and quit apps such as Raycast, Alfred and Paste.*
- [ ] R42. Change a hotkey: the old one does nothing in PasteBar and works in other apps again. Then press the new one 20 times.
      Restart PasteBar, and press it 5 times.

If a hotkey stops, do not restart PasteBar. Write down what was done just before, whether the other hotkey still works,
whether it works again after opening Settings > User Preferences, and the output of the terminal.

**Quick Paste over a full-screen app, only on a Mac (18).** This is an experiment and not needed for 0.8.0. Do it after
everything else. Make a branch `try/macos-quick-paste-full-screen` from `feat/tauri-v2`.

First the setting, so that nothing changes without it:
1. Add `isQuickPasteOverFullScreen: false` to `defaultOptions` in `packages/pastebar-app-ui/src/store/options.ts`.
2. Add it to `SETTINGS` in `src-tauri/src/services/settings_file_service.rs`, or a Rust test fails.
3. Add an `OptionSwitchCard` for it next to the other Quick Paste options, only on a Mac, with the texts in all languages.
4. Read it in `show()` in `src-tauri/src/quick_paste.rs`, before `quickpaste_window.show()`.

Then try these in this order, and stop at the first one that passes all tests. Each one is a commit of its own:

| | What | Why |
|---|---|---|
| A | `set_visible_on_all_workspaces(true)`, and add `NSWindowCollectionBehaviorFullScreenAuxiliary` to the collection behavior of the window (`ns_window()`, on the main thread) | The smallest change. It may only work when PasteBar has no Dock icon, so test with "Hide the App Dock Icon" on and off |
| B | A, and a higher window level, such as `NSPopUpMenuWindowLevel` | In case the window is there but behind the full-screen app |
| C | Make it an `NSPanel` with the style `NonactivatingPanel`, which can become the key window | PasteBar does not become the active app, so macOS has no reason to change the space. This is how other launchers do it. Closing then must not hide PasteBar, because the other app never lost the focus |

- [ ] R43. Setting off: QM1 to QM8 as before.
- [ ] R44. Setting on, Safari in full screen: the hotkey shows Quick Paste over it, and the space does not change. Typing goes
      into the search. Escape closes it, and typing goes into Safari again.
- [ ] R45. The same, and Enter pastes the item into a text field of the full-screen app.
- [ ] R46. With the main window open in another space, with two monitors, with two apps in split view, and with Stage Manager:
      there is never an empty space, a second window, or a main window that moved.
- [ ] R47. QM1 to QM8 with the setting on, and no app in full screen.

**Report** which of A, B and C worked, with the macOS version, and push the branch. Do not merge it.

**Hotkeys in the portable version for Windows (16).** Tested automatically on Windows 10.
- [ ] R48. On Windows 11, start the portable version from a folder with a space in its name. Set Ctrl+` for the main window and
      Ctrl+Alt+V for Quick Paste. If the settings say that another program uses the keys, take others. Press each 20 times, restart
      PasteBar, and press them again.
- [ ] R49. With a French or Belgian keyboard: Ctrl+ù has its name in the settings and works.

## Before the release

Signing:

- **Windows:** the Certum certificate in `src-tauri/tauri.release.conf.json` is the new one, valid until 2028-01-08. The one before
  expired on 2026-11-09. SimplySign Desktop has to be connected at the end of the build, when the files are signed. "No certificates
  were found" means that it is not.
- **Updates:** Tauri 2 reads `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and no longer `TAURI_PRIVATE_KEY`. It
  has to be the key that signed 0.7.0, with the ID `97F13C09D32E8491`. Set the password also when it is empty.

These need the real keys, so only the owner can do them:

- [ ] U1. Update from an installed 0.7.0 to a signed 0.8.0: on Windows x64, Windows ARM64 and both Macs.
      History, clips, images, settings, hotkeys, window size and autostart are as before. *Tried on
      Windows x64 with test keys, and everything was kept.*
- [ ] U2. After U1 on a Mac: pasting still works, and the Accessibility permission was not lost.
- [ ] U3. The installers are signed, and Windows and macOS show no warning.
