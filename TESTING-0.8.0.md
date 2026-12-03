# PasteBar 0.8.0: test handoff

For whoever tests version 0.8.0, a person or an agent. 0.8.0 is everything in
[TESTING-0.7.1.md](TESTING-0.7.1.md), now on **Tauri 2**, with new hotkeys and a cleaner backend.
The branch is `feat/tauri-v2`.

**The aim:** PasteBar behaves as on `test/0.7.1`, except for the [changes you may notice](#changes-you-may-notice).

| Your machine | Read |
|---|---|
| Mac | [Rules](#rules), [Start](#start), [Part 1](#part-1-macos), [Part 4](#part-4-all-systems) |
| Windows 11 | [Rules](#rules), [Start](#start), [Part 2](#part-2-windows), [Part 4](#part-4-all-systems) |
| Windows on ARM | The same, and [Part 3](#part-3-windows-on-arm) |

Letters with numbers such as V13 are steps in TESTING-0.7.1.md. How to report is described there too.

## Rules

- **Only test.** Do not change code, commit, push, or comment on GitHub.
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

## Before the release

These need the real keys, so only the owner can do them:

- [ ] U1. Update from an installed 0.7.0 to a signed 0.8.0: on Windows x64, Windows ARM64 and both Macs.
      History, clips, images, settings, hotkeys, window size and autostart are as before. *Tried on
      Windows x64 with test keys, and everything was kept.*
- [ ] U2. After U1 on a Mac: pasting still works, and the Accessibility permission was not lost.
- [ ] U3. The installers are signed, and Windows and macOS show no warning.
