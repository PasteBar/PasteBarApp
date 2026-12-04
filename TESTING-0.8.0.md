# PasteBar 0.8.0: test handoff

For whoever tests version 0.8.0, a person or an agent. 0.8.0 is everything in
[TESTING-0.7.1.md](TESTING-0.7.1.md), now on **Tauri 2**, with new hotkeys and a cleaner backend.
The branch is `feat/tauri-v2`.

**The aim:** PasteBar behaves as on `test/0.7.1`, except for the [changes you may notice](#changes-you-may-notice).

| Your machine | Read |
|---|---|
| Mac | [Rules](#rules), [Start](#start), [Part 1](#part-1-macos) with [Quick Paste](#quick-paste-on-a-mac), [Part 4](#part-4-all-systems), [Part 5](#part-5-requests-from-users) |
| Windows 11 | [Rules](#rules), [Start](#start), [Part 2](#part-2-windows), [Part 4](#part-4-all-systems), [Part 5](#part-5-requests-from-users) |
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
| 13 | Quick Paste was empty for a moment before the list came | On Windows, the list is there at once from the second time on, or from the first time if it has a hotkey. On a Mac it is a little faster |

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

Quick Paste got new code on 3 December. On Windows, the next window is prepared hidden in the background. **On a Mac
this is switched off**, because nobody has tested it there. So there are two tasks: check that Quick Paste still works as
it is, and then try the prepared window.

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

## Part 2: Windows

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
is a setting that is **off by default**, or a bug fix. So test two things each time: with the setting off, PasteBar is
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

**Compact window (6 to 11).** Settings > User Preferences > "Compact Window", six switches. With all of them off, nothing
is different.
- [ ] R28. (6) "Hide the times between history items": no times in the history and in Quick Paste, and no empty space where
      they were. The rows do not overlap, also after scrolling far down.
- [ ] R29. (7) "Show the number of hidden lines on the right": copy 12 lines of code. "+7 lines" is on the right, next to the
      name of the language, and a click on it opens the item.
- [ ] R30. (8) "Hide the bar below the clipboard history": the list goes down to the end of the window. Drag an item: the trash
      is there. Alt+S for selecting: the bar is there. The Paste Menu page (View > Paste Menu) still has it. The same in the
      separate history window.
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

These need the real keys, so only the owner can do them:

- [ ] U1. Update from an installed 0.7.0 to a signed 0.8.0: on Windows x64, Windows ARM64 and both Macs.
      History, clips, images, settings, hotkeys, window size and autostart are as before. *Tried on
      Windows x64 with test keys, and everything was kept.*
- [ ] U2. After U1 on a Mac: pasting still works, and the Accessibility permission was not lost.
- [ ] U3. The installers are signed, and Windows and macOS show no warning.
