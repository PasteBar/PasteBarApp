# GitHub issues and the 0.8.0 release

The state of the issues that 0.8.0 fixes or touches, and what is still to do after the release. Every text posted on GitHub is
shown to the owner first. Never name the people who reported an issue.

## After the release (0.8.0 published on 2026-12-07)

Posted on 2026-12-07 (texts approved by the owner): the discussion "PasteBar App Release 0.8.0"
(https://github.com/orgs/PasteBar/discussions/367, as #283 for 0.7.0) and the pinned issue #368 with all requests and fixes of
0.8.0 and a request to test.

1. **Closed issues (below):** no extra comment with the release link (owner's decision): each already says what 0.8.0 does.
2. **Ask for a test (below):** done on 2026-12-07, a comment on #307, #301, #215 and #319 asking to try 0.8.0. Close only
   after a confirmation, or after a long time without an answer, on the owner's word.
3. **#300 winget:** closed on 2026-12-07. winget had 0.7.0 already (`PasteBar.PasteBar`, updated by a community bot from our
   releases, microsoft/winget-pkgs#420793), so 0.8.0 should come the same way. If it is not there after a week, submit it
   with `wingetcreate update PasteBar.PasteBar` (x64 setup and msi, arm64 setup, as in the 0.7.0 manifest).
4. Update the states in this file. The one request still to verify (#364, hotkeys on a Mac) is in `docs/BACKLOG.md`.

## Closed on 2026-12-06, before the release (owner's word: "Now")

Each got a comment that says what 0.8.0 does and where the option is. The texts were approved by the owner.

| Issue | Title | Closed as | In 0.8.0 |
|---|---|---|---|
| #366 | Find settings: search all settings and go to the option | completed | Search in the settings |
| #365 | macOS: show Quick Paste over an app in full screen | not planned | No change. The owner: the window can be opened at full width and height, which is enough |
| #364 | macOS: hotkeys stop working after a few uses | completed | New hotkeys. Asked to reopen if it still happens (not tested on a Mac over a long time) |
| #363 | Hotkeys do not work in the portable version for Windows | completed | New hotkeys. Asked to reopen if it still happens |
| #362 | Quick Paste: the Down key closes the pinned items | completed | Fixed |
| #361 | Dragging clips is slow on boards with many clips | completed | Fixed |
| #360 | Allow a smaller main window | completed | Option, Compact Window |
| #359 | Hide the main window with Escape | completed | Option, Compact Window |
| #358 | Hide the title bar of the window | completed | Option, Compact Window |
| #357 | Hide the bar below the clipboard history | completed | Hidden by default, a setting brings it back |
| #356 | Show the "+ N lines" label on the right | completed | Option, Compact Window |
| #355 | Hide the times between history items | completed | Option, Compact Window |
| #354 | Quick Paste: do not open links and emails with a click | completed | Option, Quick Paste Window Options |
| #353 | Limit the number of clipboard history items | completed | Option, Clipboard History |
| #352 | Export and import only the settings | completed | Backup and Restore |
| #351 | Fill in today's date in saved clips | completed | Option, Date and Time in Clips |
| #336 | Disable automatic Markdown entries for rich-text clipboard content | completed | Option, Skip a Second Copy of the Same Text |
| #330 | Prevent accidental deletions from double-clicks or double-keypresses | completed | Option, Question before deleting |
| #322 | Crashes on macOS 26 Tahoe | completed | Quick Paste hid the app from a background thread. Asked to reopen if it still crashes |
| #317 | Overridden default Windows hotkeys not restored after remapping | completed | New hotkeys. Asked to reopen if it still happens |
| #295 | Can't use Ctrl + ù to open PasteBar | completed | New hotkeys on all layouts. Asked to try and reopen if needed |
| #293 | Open/preview multiple stored clips | completed | Option, Keep multiple clips open |
| #289 | Security review finding: permissions | completed | Tauri 2 permissions for each window, stricter content security policy |
| #290 | Copy or move multiple clips to another board or tab | completed | Copy To / Move To in the menu of the selected clips (closed later the same day, on the owner's word) |

The localization repository got the texts of 0.8.0 in PasteBar/pastebar-localization#14 (four new languages, folder names
as in the app, `review/` lists for native speakers).

Closed before: #287 and #296 (cursor in the clip name), fixed in 0.8.0.

## Open: ask for a test after the release

| Issue | Title | Why 0.8.0 may fix it |
|---|---|---|
| #307 | Context menu fails to open from the tray icon | In an automatic test the menu of 0.7 opened 5 of 9 times, the one of 0.8.0 every time |
| #301 | Can't open PasteBar | Starting PasteBar again now opens its window, and a message is shown when it cannot start |
| #215 | Conflict with ArcGIS when copying and pasting spatial data | Probably the same cause as #323, fixed in 0.8.0 |
| #319 | The UI coloring scheme ("System" always dark on Windows 11) | Worked in all four combinations on Windows 11; Tauri 2 reads the setting in another way |

## Open: not done in 0.8.0

- #331 Old images on disk: deleting now removes the image files, but files left over from earlier versions are not cleaned up
  yet (`docs/BACKLOG.md`).
- Feature requests in `docs/BACKLOG.md`: #332, #328, #327, #326, #318, #308, #305, #127, #116. (#290 was done in 0.8.0 and
  #300 closed after the release, see above.)
- Questions and other: #335, #256, #138 and #129 closed with an answer on 2026-12-07 (texts approved by the owner). #133 is the
  owner's pinned guide for translators: kept open, steps 4 and 5 updated (folder names without a dash, `review/`, all 17
  tray keys).
