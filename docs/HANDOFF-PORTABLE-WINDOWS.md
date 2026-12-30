# Handoff: check portable mode on Windows

For the agent or person who tests it on Windows. Branch `feat/windows-portable-mode`, made from `main` at `56e277a7`
(0.8.2, not released yet). It was asked for in
[discussion 370](https://github.com/orgs/PasteBar/discussions/370).

**It was written on a Mac and has never been compiled or started on Windows.** The table at the end says what is
checked already. Everything about Windows itself is open, and that is this job.

## Rules

- Do not commit, push, merge or change the history without the owner's word. Report first.
- No GitHub Actions builds, no uploads. Leave the updater signing keys out of test builds, and never print them.
- **Do not test with the owner's data.** Use the identifier below. A build with the real identifier
  (`app.anothervision.pasteBar`) finds the real clips and offers to copy them.
- Quit an installed PasteBar only if the owner agrees. A build with another identifier runs next to it.
- PasteBar saves what is copied while it runs. Copy nothing private, and delete the test folders afterwards.

## What it should do

With a folder named `pastebar-data` next to the program, all data is in that folder and nothing in AppData:

```
PasteBar\
  PasteBar.exe
  pastebar-data\
    pastebar-db.data          clips, history, settings
    pastebar_settings.yaml    only when something is saved in it
    .windows-state            sizes and positions of the windows
    clip-images\              when there are images
    clipboard-images\
    logs\pastebar.log
    webview\                  WebView2: theme, layout, cache
```

- The first time, when the folder has no database and this computer has PasteBar data, it asks whether to copy it.
  The question is in English, because the language is not known yet.
- With `uninstall.exe` next to the program it is an installed PasteBar, and the folder is ignored.
- Without the folder, everything is as before.
- A `pastebar-data` that is only an **old copy** is ignored: it has a database, was never used in portable mode (no `logs`,
  `webview` or `.windows-state`), and PasteBar uses other data on this computer. The settings make a folder with this name for
  a custom location, and leave it when the user goes back to the default one.
- "portable" is shown after "About PasteBar" in the PasteBar menu, and in the About window between the name and the version.
- It does not turn on its autostart by itself.
- An update opens the page with the downloads instead of starting the installer.
- The data folder cannot be changed in the settings. The card shows where it is.

One change is not only for portable mode: when the **custom data folder** is missing, PasteBar asks whether to start with
the default folder this time. Before, it failed to start, or made an empty folder.

| Part | File |
|---|---|
| When it is on, the question, the WebView2 folder | `src-tauri/src/portable.rs` |
| Where the data is, the missing custom folder | `src-tauri/src/db.rs` (`init`, `check_custom_dir`, `get_data_dir`) |
| Sizes of the windows | `src-tauri/libs/window-state/src/lib.rs` (`with_dir`) |
| Log | `src-tauri/src/start_log.rs` (`log_path`, `write_line`) |
| The three windows | `main_window.rs`, `app_windows.rs`, `quick_paste.rs` |
| Badges | `NavBar.tsx`, `about-pastebar-modal.tsx` |
| Settings card, update, autostart | `CustomDatabaseLocationSettings.tsx`, `settingsStore.ts` (`installUpdate`), `App.tsx`, `NavBar.tsx` |

## 1. Build and automatic tests

PowerShell, in the root of the repository:

```powershell
npm ci
cd packages\pastebar-app-ui; npx tsc --noEmit; npm run build; cd ..\..
cd src-tauri; cargo test; cd ..
cd tests\ui; npm install; node run.js 4466 portable-run; cd ..\..
```

Expected: `tsc` has no errors, all Rust tests pass (`portable::tests` has 7), and `portable-run` passes 12 of 12. Then run
all suites with `node run.js`, and compare failures with `56e277a7`.

The test build has its own identifier, so its AppData folders are its own too. Save this outside of the repository, as
`$env:TEMP\portable-check.json`:

```json
{
  "productName": "PasteBarPortableCheck",
  "mainBinaryName": "PasteBarPortableCheck",
  "identifier": "app.anothervision.pasteBar.portablecheck"
}
```

```powershell
npx tauri build --no-bundle --config "$env:TEMP\portable-check.json"

$id   = "app.anothervision.pasteBar.portablecheck"
$test = "$env:TEMP\PasteBar portable ключ"      # a space and other letters on purpose
New-Item -ItemType Directory "$test\pastebar-data" -Force
Copy-Item src-tauri\target\release\PasteBarPortableCheck.exe $test
```

Between tests: quit PasteBar from its tray menu, then empty `$test\pastebar-data`. The AppData folders of this
identifier are `$env:APPDATA\$id` and `$env:LOCALAPPDATA\$id`. Delete only those two, and look at the path before.

## 2. Checks in the real program

### The most important ones

- [ ] **P1. Nothing in AppData.** Neither folder of the identifier exists. Start the program from `$test`. Copy some text and
  a picture, make a clip, open the history window and Quick Paste, move the main window, change the theme, quit.
  - The files above are in `pastebar-data`, with `webview\EBWebView`
  - Both of these print `False`:
    ```powershell
    Test-Path "$env:APPDATA\$id"; Test-Path "$env:LOCALAPPDATA\$id"
    ```
- [ ] **P2. It comes back.** Start it again: the clip, history, picture, theme, and the size and position of the window are as before.
- [ ] **P3. Another drive letter.** Quit, then start it from a drive letter that is not there otherwise, and after that from another
  one. The history, and the pictures in it, show both times.
  ```powershell
  subst P: $test; Start-Process P:\PasteBarPortableCheck.exe
  # quit PasteBar, then
  subst P: /D; subst Q: $test; Start-Process Q:\PasteBarPortableCheck.exe
  # quit PasteBar, then
  subst Q: /D
  ```
- [ ] **P4. No autostart by itself.** After P1, nothing for this program is printed:
  ```powershell
  Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Run | Format-List *PasteBar*
  ```
  Turned on in the settings, the entry is there with the path of this program. Turned off, it is gone.
- [ ] **P5. Without the folder, as before.** Remove `pastebar-data`, start: the data is in `$env:APPDATA\$id`, and the settings show
  the usual card with its switch. "portable" is nowhere, autostart turns itself on as before, and the log is in
  `$env:LOCALAPPDATA\$id\logs`. Keep this data for P6.

### The question at the first start

- [ ] **P6. No.** With the data of P5 and an empty `pastebar-data`, it asks, and names both folders. The message is in front and can be
  read. After No, PasteBar starts empty. The next start does not ask again.
- [ ] **P7. Yes.** The same with Yes: clips, history, pictures and settings are there. The files in `$env:APPDATA\$id` are not changed
  (compare `Get-FileHash` of `pastebar-db.data` before and after).
- [ ] **P8. From a custom folder.** With `pastebar-data` renamed, choose a custom data folder in the settings and add a clip. Quit, give
  `pastebar-data` its name back, empty it, start: the question names the custom folder, and after Yes the new clip is there.
- [ ] **P9. The workaround of 0.8.0.** Someone may have chosen `pastebar-data` next to the program as the custom folder already.
  With such a folder that has a database, it starts without a question and shows those clips.

### Settings and updates

- [ ] **P10. The card.** User Preferences > Custom Application Data Location says that portable mode is on, with the right folder, and
  has no switch or buttons. The badge is in the PasteBar menu and in About. Look at them in one more language, and in the dark theme.
- [ ] **P11. Update.** Build once more with `"version": "0.7.9"` added to `portable-check.json`, and start it portable. Help > Check for
  Update finds the released version. The item says "Download Update", and opens
  <https://github.com/PasteBar/PasteBarApp/releases/latest> in the browser. No installer starts, and nothing is installed.
- [ ] **P12. A new program over the old one.** Quit, replace only the `.exe`, start: everything is there.
- [ ] **P13. Backup.** Create a backup with images: the zip is in `pastebar-data`. Delete a clip, restore: it is back.

### When something is wrong

- [ ] **P14. An installed PasteBar.** Put an empty file `uninstall.exe` next to the program: it uses AppData, and the folder is
  not changed.
- [ ] **P20. An old copy does not come back.** Start without `pastebar-data`, choose the folder of the program as the custom data folder with
  Copy data (it makes `pastebar-data`), then Revert to Default. Add a clip, quit, start: the new clip is there, "portable" is nowhere,
  and `pastebar-data` is not changed.
- [ ] **P15. A folder that cannot be written.** It says "PasteBar could not start" and why, and does not start with other data:
  ```powershell
  icacls "$test\pastebar-data" /deny "${env:USERNAME}:(OI)(CI)(W)"
  # test, then
  icacls "$test\pastebar-data" /remove:d "$env:USERNAME"
  ```
- [ ] **P16. A missing custom folder (not portable).** Remove `pastebar-data`. Make `P:` with `subst`, choose a folder on it as the custom
  data folder, quit, `subst P: /D`, start:
  - It names the folder. **No** quits, and no process is left. **Yes** starts with the default data
  - In the settings, the custom folder is still set. After `subst P: ...` and a start, its data is there again
  - Revert to Default ends the question
- [ ] **P17. A second start** while it runs opens the window of the first one.

### With the release build

- [ ] **P18.** The setup installs and starts as before, over 0.8.0, with the clips there. `uninstall.exe` is next to its
  `PasteBar.exe`: portable mode depends on this name.
- [ ] **P19.** The portable zip has only `PasteBar.exe`. **Do not add `pastebar-data` to it**: unpacked over an older copy, PasteBar would
  start with an empty history for those who answer No.

## Look at these twice

1. **WebView2 folder.** All three windows must use the same one. When Quick Paste or the history window stays empty or white, look at
   `with_webview_dir` first.
2. **Files that are still written in AppData.** If P1 fails, find what makes them with Process Monitor (filter: process name, path
   contains the identifier).
3. **Paths.** AppData paths start with `\\?\`, the portable one does not. Pictures that do not show would point to this.
4. **The questions** are native messages before there is a window. They must not open behind other windows.

## Known, and not a mistake

- Autostart that the user turns on, `pastebar://` links and passwords in the Credential Manager belong to the computer. The release build
  registers the links at each start, as before.
- The theme, the layout and the window sizes are not copied with P7, only the database and the images.
- An installed and a portable PasteBar cannot run at the same time: the second one opens the window of the first.
- Data that is already in AppData stays there.

## Clean up

Quit the program, remove the `subst` drives, then delete `$test`, `$env:APPDATA\$id`, `$env:LOCALAPPDATA\$id`,
`$env:TEMP\portable-check.json` and the folder of P8.

## Report

Windows version, WebView2 version, x64 or ARM64, the commit, then each of P1 to P20 with passed, failed or not tested. For a failure: the
steps, what happened, and `pastebar-data\logs\pastebar.log`. Say what was not tested.

## Checked on macOS

On 2026-12-30, with the changes of this branch on top of `56e277a7`:

| Check | Result |
|---|---|
| `tsc` | no errors |
| Rust tests | 97 of 97 |
| `portable-run` | 12 of 12 |
| `texts-run`: the new text is in all 14 languages | 42 of 42 |
| All other interface suites | only the 18 failures that were there before, only on macOS: `links-run` 8, `quickclip-run` 4, `history-find-run` 3, `delete-run` 2, `quickpaste-run` 1 |
| The real program, with portable mode turned on for macOS in a test copy | the database, window state and log were in `pastebar-data`, and nothing in Application Support or Logs (WebKit on macOS has a folder of its own, so this says nothing about WebView2). The data was there after the folder was moved. No autostart. `uninstall.exe` turned it off and left the folder unchanged. With a folder that cannot be written, it stopped with the message. Before an answer to each of the two questions, no database or folder was made. Data of this computer was not changed by a portable start. An old copy in `pastebar-data` was ignored and not changed, and PasteBar worked as an ordinary one |
| Yes and No to the copy question | only in the Rust tests |
| WebView2, drive letters, the look of the questions, the update in the real program, anything on Windows | **not done** |
