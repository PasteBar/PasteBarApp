# PasteBar on Tauri 2

Done in December 2026 on the branch `feat/tauri-v2`, for version 0.8.0. This says what changed, why,
and what to know before changing it again. How to test it is in [TESTING-0.8.0.md](../../TESTING-0.8.0.md),
what is left for later in [BACKLOG.md](../BACKLOG.md).

## Versions

| | Now |
|---|---|
| `tauri` | 2.12 |
| `tao`, `wry`, `tray-icon`, `muda` | What Tauri brings |
| Rust | 1.90 or newer |

**Tauri 2.13** only works with `tauri-plugin-dialog` 2.9, which needs Rust 1.94. To update: `rustup update`,
then remove the two `~` in `src-tauri/Cargo.toml`, run `cargo update`, and set the same versions of
`@tauri-apps/api`, `cli` and the plugins in both `package.json` files. The npm and the Rust package of a
plugin must have the same minor version.

## What replaced the local copies

| Copy in `src-tauri/libs` | Now |
|---|---|
| `tao` 0.16.7, changed for tray clicks and macOS crashes | Not needed. The crash fixes are in the new `tao`, and left-click menus can be switched off with `set_show_menu_on_left_click` |
| (new) `tray-icon` 0.25.1 | **One changed line**, in `get_tray_rect`. Without it, all clicks are ignored while the icon is behind the arrow of the taskbar. When Tauri needs a newer version, copy that one and change the line again, or the patch silently has no effect. Check with `cargo tree -i tray-icon` |
| `deep-link`, `single-instance` | The official plugins |
| `window-state` | Still our own. It has two layouts for the main window, centers a window whose monitor is gone, and never asks a window for anything while its list is locked. It also makes Windows remember where a maximized window was. The official plugin does none of that. The file `.windows-state` has the same format |

## What is easy to break

- **`close()` only asks.** It sends `CloseRequested`, which hides the main and history windows. To really
  close a window, use `destroy()`.
- **Saved browser data belongs to the address of the page.** On Windows that is `https://tauri.localhost`,
  so every window needs `use_https_scheme(true)`. Without it, the theme and other saved values are gone.
- **`mainBinaryName` must stay `PasteBar`.** Autostart entries, shortcuts and the macOS permission point to
  that file.
- **Events do not say which window sent them.** `lib/window-events.ts` adds the window to the payload, for
  events between pages. Events from Rust must not use these names.
- **`emit` reaches all windows.** For one window use `emit_to`, and `appWindow.listen` in the page.
- **Every call from a page needs a permission** in `src-tauri/capabilities`. Without it, the call fails only
  when it is used.
- **The tray menu must not be replaced while it is open.** That would close it, and the click would be lost.
  `tray.rs` waits until it is closed.
- **`src-tauri/icons/*.png`** for the app must have an alpha channel (RGBA), or macOS builds fail.

## Structure of the backend

| File | What it does |
|---|---|
| `main.rs` | Plugins, start, and the list of commands |
| `main_window.rs` | Creates the main window |
| `app_windows.rs` | Opens, hides, splits and joins the main and history windows |
| `quick_paste.rs`, `quickpaste_position.rs` | The Quick Paste window. On Windows, the next one is prepared in the background |
| `tray.rs`, `menu.rs` | The tray icon, and what its menu shows as plain data |
| `hotkeys/` | Global hotkeys |
| `app_lock.rs` | Whether PasteBar is locked |
| `deep_links.rs` | `pastebar://` |
| `start_log.rs` | Log, and the message when PasteBar cannot start |
| `services/settings_service.rs` | `AppSettings`: the settings in memory. `all()` gives a copy, so nothing waits for a lock |

**Commands return text errors,** because the pages compare them. There is no error type of its own.

## Releasing

- Build with `npm run build` or the `app:build:*` scripts, as before. The files have the same names as in
  0.7.0, so the update server needs no change.
- **The update key is now in `TAURI_SIGNING_PRIVATE_KEY`** (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), not in
  `TAURI_PRIVATE_KEY`. It has to be the same key as before, or 0.7.0 refuses the update.
- `createUpdaterArtifacts: "v1Compatible"` makes the `.nsis.zip` that 0.7.0 needs. It can become `true`
  when nobody uses 0.7.x any more. Tauri 3 removes it.
- **MSI:** add `--bundles msi`. **Portable zip:** put `PasteBar.exe` from `target/<target>/release` into a zip.
- Test installers with their own name: the workflow "PR Build Check" with "Also build installers".

## How it was checked

`tests/e2e` starts the real program, controls it from outside and writes down what it does: commands and
their results, windows, tray menu and clicks, pages, settings, backups, hotkeys. The same test ran against
the last Tauri 1 version and this one. `accepted.json` lists every difference and its reason.

An update from a test build of 0.7.0 to a test build of this version was done on Windows x64. History,
clips, settings, hotkeys, saved browser data, autostart entry and program name were kept.
